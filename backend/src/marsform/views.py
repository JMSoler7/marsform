from decimal import Decimal

from django.conf import settings
from django.contrib.auth.models import User
from django.db import IntegrityError, transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework_simplejwt.tokens import RefreshToken

from . import siege as siege_engine
from . import support
from . import terrain
from .bootstrap import bootstrap_colony, needs_bootstrap
from .models import (
    BuildingBlueprint, BuildingKind, Parcel, Player, Resource, Siege, SiegeUnit, Soldier,
    SoldierType,
)
from .serializers import (
    serialize_blueprint, serialize_briefing, serialize_parcel, serialize_player,
    serialize_siege, serialize_soldier_type, serialize_unit,
)

INSUFFICIENT_RESOURCES = 'Recursos insuficientes'
NO_SOLDIERS = 'No tienes autómatas con los que atacar'
ALREADY_TAKEN = 'Esta parcela ya está conquistada'
NO_SIEGE = 'No tienes ningún asedio en marcha'
OUT_OF_WORLD = 'Ahí no hay nada: esa celda está fuera del sector'
NO_CREW = ('Todas tus cuadrillas están ocupadas. Espera a que acaben, o levanta una grúa para '
           'tener otra.')
ALREADY_WORKING = 'Aquí ya hay una obra en marcha'
# Lo que se contesta a quien intenta mover o retirar una máquina con el asalto empezado. La
# colocación es un borrador **hasta que lanzas la primera oleada**, y a partir de ahí es una
# decisión: lo que está puesto, está puesto. Ver la sección 5.4 del plan del asedio.
COMMITTED = 'El asalto ya ha empezado: lo que está plantado se queda donde está'
ONLY_ONE = 'La colonia solo puede tener uno de estos'
NO_WORK = 'Aquí no hay ninguna obra'
ONE_SIEGE = 'Ya tienes un asedio en marcha. Termínalo o abandónalo antes de empezar otro.'
NOT_ADJACENT = (
    'Esa celda no toca tu ciudad. La muralla encierra un solo recinto, así que solo puedes '
    'conquistar terreno pegado a lo que ya tienes (las diagonales cuentan).'
)


def is_origin(x, y):
    return (x, y) == tuple(settings.GAME_ORIGIN)


def _coords(request):
    try:
        return int(request.data.get('x')), int(request.data.get('y'))
    except (TypeError, ValueError):
        return None, None


def _player_for_update(user):
    """Lock the player row: every action reads and writes balances, so two requests
    landing at once must not both spend or collect the same resources."""
    player, _ = Player.objects.get_or_create(user=user)
    return Player.objects.select_for_update().get(pk=player.pk)


def _tick(player):
    """Advance the colony to now - finish works, fill storage - and persist.

    Las obras se cierran **antes** de leer las parcelas activas, y ese orden importa: un banco que
    terminó hace media hora tiene que estar en la lista para que se cuente lo que ha producido, y
    para que la respuesta no enseñe una obra que ya no existe.
    """
    now = timezone.now()
    player.finish_works(now)
    parcels = player.active_parcels()
    soldiers = player.soldiers(parcels)
    touched = player.advance(now, parcels)
    for parcel in touched:
        parcel.save(update_fields=['stored'])
    player.save()
    return now, parcels, soldiers


@api_view(['POST'])
@permission_classes([AllowAny])
def register(request):
    username = (request.data.get('username') or '').strip()
    password = request.data.get('password') or ''

    if not username or not password:
        return Response({'error': 'Usuario y contraseña son obligatorios'}, status=400)
    if len(password) < 8:
        return Response({'error': 'La contraseña debe tener al menos 8 caracteres'}, status=400)

    try:
        user = User.objects.create_user(username=username, password=password)
    except IntegrityError:
        return Response({'error': 'Ese usuario ya existe'}, status=400)

    player = Player.objects.create(user=user)
    # A colony with no soldier has no legal first move, since land can only be taken by
    # force. Landing them is part of creating the account, not a bonus.
    bootstrap_colony(player)
    refresh = RefreshToken.for_user(user)

    return Response({
        'access': str(refresh.access_token),
        'refresh': str(refresh),
        'player': serialize_player(player),
    }, status=201)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def get_player(request):
    player = _player_for_update(request.user)
    # Colonies that predate the war - or that somehow ended up with nothing - get their
    # landing site here, so no account can ever be stuck without a first move.
    if needs_bootstrap(player):
        bootstrap_colony(player)
    # Con la obra instantánea encendida **no hay obras**, ni las que ya estaban. Si no, encender el
    # interruptor dejaría la cuadrilla ocupada media hora con lo último que se hubiera lanzado, que
    # es justo lo que el interruptor viene a quitar de en medio. Se hace aquí, en la sincronización
    # periódica, así que basta con encenderlo para que la cola se vacíe.
    if _instant(request):
        for parcel in player.works():
            parcel.finish_work()
            parcel.save(update_fields=['level', 'pending_level', 'ready_at'])
    _, parcels, soldiers = _tick(player)
    return Response(serialize_player(player, parcels, soldiers))


@api_view(['GET'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def get_map(request):
    # Ticks too: otherwise the map could report storage from an older tick than the
    # one the client already knows about, making the harvest appear to go backwards.
    player = _player_for_update(request.user)
    now, active, _ = _tick(player)
    cx = int(request.query_params.get('cx', 0))
    cy = int(request.query_params.get('cy', 0))
    radius = min(int(request.query_params.get('radius', 15)), 50)

    # Recortada al sector. La ventana que pide el cliente puede asomar por fuera del mundo — pasa
    # siempre que se pasea por el borde — y devolver filas de ahí sería devolver celdas que no
    # existen. No pueden existir hoy, pero la consulta es lo que impide que existan mañana.
    edge = settings.GAME_WORLD_RADIUS
    parcels = Parcel.objects.filter(
        x__gte=max(cx - radius, -edge), x__lte=min(cx + radius, edge),
        y__gte=max(cy - radius, -edge), y__lte=min(cy + radius, edge),
    ).filter(
        # **Tu colonia y el suelo libre, y nada más.** Este juego es de un jugador: el mapa es tuyo,
        # así que una celda que sea de otra colonia no tiene por qué salir en él — y salía. La causa
        # de que hubiera otra colonia está arreglada en `bootstrap.py`, pero el filtro se queda: es
        # lo que garantiza que una fila de otro dueño, venga de donde venga, no llegue al mapa.
        Q(owner__isnull=True) | Q(owner=player),
    ).select_related('blueprint__soldier_type', 'soldier')

    return Response([serialize_parcel(p, player, now, colony=active) for p in parcels])


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_config(request):
    origin_x, origin_y = settings.GAME_ORIGIN
    return Response({
        # The map is mostly cells nobody has touched, which have no row in the database,
        # so the client works out their defence from these numbers. It only shades tiles
        # with them; the authority on any single cell is /parcels/briefing/.
        'defence': {
            'base': str(settings.GAME_DEFENCE_BASE),
            'growth': str(settings.GAME_DEFENCE_GROWTH),
            'spread': str(settings.GAME_DEFENCE_SPREAD),
            'recovery_seconds': str(settings.GAME_DEFENCE_RECOVERY),
        },
        # Los nidos de jefe. El cliente los calcula igual que la defensa - de las coordenadas -
        # así que necesita el tamaño del bloque y el anillo mínimo para pintarlos en el mismo
        # sitio que el servidor los ve. Los multiplicadores van hoy a 1: ver GAME_BOSS_DEFENCE.
        'boss': {
            'block': settings.GAME_BOSS_BLOCK,
            'min_ring': settings.GAME_BOSS_MIN_RING,
            'defence': str(settings.GAME_BOSS_DEFENCE),
            'loot': str(settings.GAME_BOSS_LOOT),
        },
        # Las máquinas perdidas. Hay **una por chasis**, y está en un sitio distinto para cada
        # colonia — son piezas de tu propio convoy, ver `terrain.cache_cell` — así que el cliente
        # necesita las bandas *y* la semilla para calcular la misma celda que el servidor. Las
        # bandas viajan porque son la curva de progresión: qué chasis está a qué distancia es
        # información que el jugador tiene que poder leer del mapa.
        # **El sector, y su tamaño.** El cliente lo necesita para dos cosas distintas: para no
        # dibujar mundo donde no hay mundo, y para poder decir «has conquistado 312 de 10.200»,
        # que es la frase que convierte una partida sin final en una campaña.
        'world': {
            'radius': settings.GAME_WORLD_RADIUS,
            'cells': terrain.world_cells(),
        },
        # Si este servidor concede las herramientas de depuración. El mapa enseña el interruptor
        # de obra instantánea **solo si esto es cierto**: un interruptor que no hace nada es peor
        # que no tener interruptor, y así en producción no aparece sin que nadie tenga que
        # acordarse de esconderlo.
        'debug': {
            'tools': settings.GAME_DEBUG_TOOLS,
        },
        # Lo que los edificios de apoyo cambian y el cliente necesita saber. Hoy solo el alcance
        # de la vigía: la niebla se dibuja en el cliente, así que el radio tiene que estar en los
        # dos lados y **el servidor es quien lo decide** — ver `support.WATCHTOWER_SIGHT`.
        'support': {
            'watchtower_sight': support.WATCHTOWER_SIGHT,
        },
        'caches': {
            'bands': [
                {'from': lo, 'to': hi, 'key': key}
                for lo, hi, key in settings.GAME_CACHE_BANDS
            ],
        },
        'siege': {
            # La geometría de la colocación. Vive en el servidor y viaja porque el cliente tiene que
            # poder decir «aquí no» **antes** de pulsar: el que decide sigue siendo el servidor, y
            # tener los tres números en un solo sitio es lo que evita que las dos respuestas se
            # separen. Ver `siege.spot_trouble`.
            'track_half': siege_engine.TRACK_HALF,
            'footprint': siege_engine.FOOTPRINT,
            # A qué se engancha el cursor, en casillas. Un octavo: se siente libre y sigue siendo
            # una cifra corta de mandar y de guardar.
            'snap': 0.125,
            'control': str(settings.GAME_SIEGE_CONTROL),
            'hold_at': str(settings.GAME_SIEGE_HOLD),
            'drain': str(settings.GAME_SIEGE_DRAIN),
            'pressure': str(settings.GAME_SIEGE_PRESSURE),
            # Roughly how much defence one point of damage-per-tick lets you hold, measured
            # by playing sieges out. Only used to shade the map - see
            # frontend/src/game/terrain.js. Measured per point of damage rather than per
            # head, because a soldier's worth is now his level: two rasos and one level 3
            # raso are close to the same army and the heat map has to agree.
            'hold_per_power': '3.5',
            # Milisegundos por tick de la grabación. Lo decide el servidor porque también lo usa
            # para saber por dónde va el cabezal cuando llega un refuerzo en caliente: si el
            # cliente lo tuviera cableado aparte, las unidades entrarían en un tick distinto del
            # que el jugador vio y no habría forma de notarlo leyendo el código.
            'tick_ms': settings.GAME_SIEGE_TICK_MS,
            'wave_bonus': str(settings.GAME_SIEGE_WAVE_BONUS),
        },
        # El nivel del jugador: la curva, para que la barra de experiencia sepa dibujarse y el
        # panel pueda decir con cuánto empezará el próximo asedio.
        'levels': {
            'xp_step': settings.GAME_XP_STEP,
            'max_level': settings.GAME_XP_MAX_LEVEL,
            'funds_base': str(settings.GAME_SIEGE_FUNDS_BASE),
            'funds_per_level': str(settings.GAME_SIEGE_FUNDS_PER_LEVEL),
        },
        'resources': [{'key': r.value, 'label': r.label} for r in Resource],
        'origin': {'x': origin_x, 'y': origin_y, 'name': settings.GAME_ORIGIN_NAME},
        'market': {
            'stipend_rate': str(settings.GAME_STIPEND_RATE),
            'stipend_cap': str(settings.GAME_STIPEND_CAP),
        },
    })


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def list_blueprints(request):
    """El menú de construcción: productores y edificios de apoyo.

    Los talleres de los autómatas no se construyen. Cada chasis está en una máquina perdida por el
    mapa y tomar esa celda es lo que levanta su taller — ver `_finish_siege` — así que listarlos
    aquí sería ofrecer algo que no se puede comprar y contar de paso lo que el jugador tiene que
    encontrar.
    """
    player = Player.objects.filter(user=request.user).first()
    buildable = BuildingBlueprint.objects.exclude(kind=BuildingKind.SOLDIER)
    return Response([serialize_blueprint(b, player) for b in buildable])


def _rate_delta(after, before):
    """Lo que un nivel más consume **de más**, recurso a recurso."""
    keys = set(after) | set(before)
    return {
        key: Decimal(after.get(key, 0)) - Decimal(before.get(key, 0))
        for key in keys
    }


# La cabecera con la que el cliente pide obra instantánea. Va en cabecera y no en el cuerpo a
# propósito: es un modo de la sesión, no un argumento de la acción, así que viaja igual en las tres
# peticiones que le hacen caso sin que ninguna tenga que declararlo.
INSTANT_HEADER = 'HTTP_X_MARSFORM_INSTANT'


def _instant(request):
    """Si esta petición pide construir al momento, y el servidor lo permite.

    **Las dos condiciones, y en este orden.** El cliente pide; el servidor concede. Con
    `GAME_DEBUG_TOOLS` apagado — que es el caso en producción, porque solo lo enciende
    `settings/development.py` — la cabecera se ignora y no hay forma de saltarse el reloj desde
    fuera. Lo contrario, guardar el modo en el jugador, dejaría una fila capaz de hacer trampas y
    habría que acordarse de no exponerla nunca.
    """
    return (settings.GAME_DEBUG_TOOLS
            and request.META.get(INSTANT_HEADER) == '1')


def _already_has(player, blueprint):
    """Si la colonia ya tiene uno de estos, **contando las obras a medias**.

    Contar la obra es la mitad de la regla: sin eso se lanzan dos arsenales a la vez y cuando
    terminan hay dos, que es exactamente lo que `unique` viene a impedir.
    """
    return player.parcels.filter(blueprint=blueprint).filter(
        Q(level__gte=1) | Q(ready_at__isnull=False)).exists()


def _no_capacity(missing):
    """El aviso de que no hay caudal, en las unidades en las que el jugador lo ve.

    Por hora, como los indicadores: decirle que le faltan «0,04 por segundo» le obliga a hacer una
    multiplicación para comparar con lo que tiene delante en la pantalla.
    """
    labels = {r.value: r.label for r in Resource}
    parts = ', '.join(
        f'{labels.get(resource, resource).lower()} +{amount * 3600:.1f}/h'
        for resource, amount in sorted(missing.items())
    )
    return f'No te da la producción: te falta {parts}'


def _get_owned_parcel(player, x, y):
    return Parcel.objects.select_related('blueprint', 'owner__user').get(x=x, y=y, owner=player)


def _target_coords(request, source=None):
    """Coordinates of a cell that can still be attacked, or an error to answer with."""
    getter = source if source is not None else request.data
    try:
        x, y = int(getter.get('x')), int(getter.get('y'))
    except (TypeError, ValueError):
        return None, None, 'Faltan coordenadas'
    if is_origin(x, y):
        return None, None, f'{settings.GAME_ORIGIN_NAME} es terreno neutral y no se puede conquistar'
    # Y el mundo se acaba. Se comprueba aquí, que es por donde pasan el informe y el asedio, para
    # que ninguna de las dos pueda sembrar una fila fuera del sector: `Parcel` no tiene forma de
    # saber dónde está el borde, así que la única defensa es que nadie le pida una de fuera.
    if not terrain.in_world(x, y):
        return None, None, OUT_OF_WORLD
    return x, y, None


def _active_siege(player):
    return (
        Siege.objects
        .filter(player=player, outcome=Siege.ACTIVE)
        .select_related('parcel')
        .first()
    )


def _siege_payload(player, siege, wave=None):
    return {
        'player': serialize_player(player),
        'siege': serialize_siege(siege),
        'wave': wave,
    }


def _release_units(siege):
    """Saca del tablero a todos los soldados.

    Se llama en cualquier final - ganado, perdido o abandonado. Ya no hay nada que devolver:
    un soldado no tiene vida, así que volver a casa es solo dejar de estar en una casilla.
    """
    siege.units.all().delete()


def _apply_wave(siege, wave, number, result):
    """Escribir en el asedio lo que dio una oleada resuelta.

    Se llama igual la primera vez que se resuelve la oleada y cada vez que un refuerzo en
    caliente obliga a rehacerla, y por eso parte siempre de las **fotos** - `wave_control` y
    `wave_budget` - en vez de acumular sobre lo que ya había. Sumar sobre el estado actual
    funcionaría la primera vez y cobraría dos veces a la segunda.

    El desenlace queda en `pending` y no se aplica: cerrar un asedio captura la celda y paga el
    botín, y eso no se puede deshacer si todavía puede llegar un refuerzo.
    """
    siege.control = result['control']
    siege.clear_kills(wave)
    siege.record_kills(wave, result['frames'])

    spent = sum((Decimal(str(join.get('cost', '0'))) for join in siege.joins), Decimal('0'))
    earned = result['earned']
    if result['cleared']:
        # Prima por cerrar la oleada, creciente: aguantar la tercera paga más que la primera, así
        # que el dinero llega cuando el tablero se pone difícil.
        earned += settings.GAME_SIEGE_WAVE_BONUS * number
    siege.budget = siege.wave_budget - spent + earned

    if siege.control <= 0:
        siege.pending = Siege.LOST
    elif number >= siege.total_waves:
        siege.pending = Siege.WON if siege.held else Siege.LOST
    else:
        siege.pending = ''
    return earned


def _replay_wave(siege):
    """Rehacer la oleada en curso con los refuerzos apuntados hasta ahora.

    Es lo que hace posible desplegar en caliente sin un simulador vivo: la oleada es una función
    pura de (tablero, fuerza, unidades, control, refuerzos), así que volver a evaluarla con un
    refuerzo más da exactamente los mismos ticks hasta el tick del refuerzo. El cliente sustituye
    su grabación y sigue reproduciendo donde estaba, sin salto.
    """
    # `siege.wave` ya cuenta la oleada en curso como resuelta, así que la que se rehace es la
    # anterior en la lista.
    number = siege.wave
    wave = siege.waves[number - 1]
    units = list(siege.units.select_related('soldier__parcel__blueprint__soldier_type'))
    # Los que entraron en caliente ya viajan en `joins` con su tick; meterlos también como
    # dotación inicial los pondría en el tablero desde el tick 0.
    initial = [unit.to_fighter() for unit in units if unit.since == 0]

    result = siege_engine.simulate_wave(
        siege.board, wave, initial, siege.wave_control, siege.joins,
        ceiling=siege.ceiling, charges=siege.blasts, wires=siege.wires)
    _apply_wave(siege, wave, number, result)
    siege.wave_ticks = len(result['frames'])
    siege.save(update_fields=['control', 'waves', 'budget', 'pending', 'wave_ticks'])
    return wave, units, result


def _settle_replay(siege, player, now):
    """Cerrar la grabación de la última oleada: contarla como vista y aplicar su desenlace.

    Se llama al principio de todo lo que toca un asedio, así que una pestaña cerrada a mitad de
    oleada no deja nada colgado: la siguiente petición la liquida. Devuelve el botín si el asedio
    se ha cerrado aquí, o `None`.
    """
    if siege.wave_at is None:
        return None
    outcome = siege.pending
    siege.wave_at = None
    siege.wave_ticks = 0
    siege.joins = []
    siege.blasts = []
    # Las alambradas duran una oleada: la que se acaba de ver. Se limpian aquí y no al empezar la
    # siguiente porque se ponen **entre** oleadas, así que borrarlas al arrancar sería borrar las
    # que el jugador acaba de pagar.
    siege.wires = []
    siege.pending = ''
    siege.save(update_fields=['wave_at', 'wave_ticks', 'joins', 'blasts', 'wires', 'pending'])
    if not outcome:
        return None
    return _finish_siege(siege, player, outcome, now)


def _finish_siege(siege, player, outcome, now):
    """Close a siege and settle up with the cell. Returns the coins it paid out.

    Winning pays: the garrison's stores come off the cell, worth what its defence was.
    That is the colony's first real income - the banco is a long way off when all you own
    is a soldier - and it makes pushing into harder ground the thing that funds the
    buildings that let you push further.

    A siege that fell short is not wasted either: whatever share of the attacking force it
    destroyed comes off the cell's defence, which then heals slowly. Coming back soon
    means meeting less resistance.
    """
    _release_units(siege)
    siege.outcome = outcome
    siege.finished_at = now
    siege.save(update_fields=['outcome', 'finished_at'])

    parcel = siege.parcel
    loot = Decimal('0')
    if outcome == Siege.WON:
        # Read before capture(), which clears the cell's defence - and the defence is what
        # the payout is measured against.
        loot = parcel.loot()
        parcel.capture(player, now)
        player.earn(Resource.MONEY.value, loot)
        # Y experiencia, por punto de defensa: empujar hacia la frontera dura sube de nivel más
        # rápido que repetir una celda blanda, igual que paga más botín. Es la fuente principal,
        # porque tomar terreno es de lo que va el juego.
        player.award_xp(parcel.max_defence() * settings.GAME_XP_PER_DEFENCE)
        # La máquina que hubiera enterrada en la celda. Es el premio que hace que empujar en una
        # dirección concreta signifique algo: el mapa dice dónde cayó cada chasis y tomar esa celda
        # es conseguirlo.
        #
        # Y el taller **se levanta aquí, en la celda que acabas de tomar**, no se desbloquea en el
        # menú de construcción. Es la diferencia entre encontrar una máquina y comprarla: lo que
        # hay ahí es la máquina, así que lo que aparece es su taller, montado a su alrededor. Si
        # estorba donde está, se muda como cualquier otro edificio.
        learned = terrain.cache_key(parcel.x, parcel.y, player.map_seed)
        if learned and player.learn(learned):
            workshop = BuildingBlueprint.objects.filter(key=learned).first()
            if workshop is not None:
                parcel.blueprint = workshop
                parcel.level = 1
                Soldier.objects.create(parcel=parcel)
        player.save()
    else:
        remaining = parcel.current_defence(now) * (1 - siege.damage_dealt())
        parcel.record_assault(remaining, now)
    parcel.save()
    return loot


@api_view(['GET'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def get_briefing(request):
    """What a cell looks like before you commit: its arena, and what is coming.

    Reads an unsaved Parcel when nobody has ever touched the cell, so scrolling the map
    does not seed a database row for every tile the player glances at.
    """
    x, y, error = _target_coords(request, request.query_params)
    if error:
        return Response({'error': error}, status=400)

    player = _player_for_update(request.user)
    now, _, soldiers = _tick(player)

    parcel = Parcel.objects.filter(x=x, y=y).first() or Parcel(x=x, y=y)
    if parcel.owner_id is not None:
        return Response({'error': ALREADY_TAKEN}, status=400)

    active = _active_siege(player)
    return Response(serialize_briefing(parcel, player, soldiers, now, active))


@api_view(['GET'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def get_siege(request):
    """The siege in progress, if there is one.

    A battle is a thing standing on a cell with soldiers in it, not a modal that dies with
    the tab, so the client asks for it on load and picks up exactly where it left off.
    """
    player = _player_for_update(request.user)
    _tick(player)
    siege = _active_siege(player)
    return Response({'siege': serialize_siege(siege) if siege else None})


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def start_siege(request):
    """Land a foothold on a cell and freeze the arena you will be fighting on."""
    x, y, error = _target_coords(request)
    if error:
        return Response({'error': error}, status=400)

    player = _player_for_update(request.user)
    now, active, soldiers = _tick(player)

    if _active_siege(player) is not None:
        return Response({'error': ONE_SIEGE}, status=400)
    if not soldiers:
        return Response({'error': NO_SOLDIERS}, status=400)
    # Checked before the cell is even given a row: an illegal target should leave no trace
    # on the map.
    if not player.touches_colony(x, y):
        return Response({'error': NOT_ADJACENT}, status=400)

    Parcel.objects.get_or_create(x=x, y=y)
    # Bloqueada mientras se lee. Ya no es contra otra colonia — este juego es de un jugador — sino
    # contra dos pestañas del mismo: la defensa vive en la celda, y dos asedios que arrancaran a la
    # vez pelearían cada uno contra una copia intacta de ella.
    parcel = Parcel.objects.select_for_update().get(x=x, y=y)
    if parcel.owner_id is not None:
        return Response({'error': ALREADY_TAKEN}, status=400)

    board = siege_engine.build_board(x, y)
    # **Lo que la colonia trae puesto.** El búnker sube el terreno que se puede perder y el arsenal
    # el presupuesto: son los dos edificios de conquista que entran por aquí, cada uno en una línea,
    # y ninguno de los dos toca el motor del asedio. Ver `support.py`.
    ceiling = support.siege_control(active)
    funds = player.siege_funds() + support.siege_funds_bonus(active)
    siege = Siege.objects.create(
        player=player,
        parcel=parcel,
        board=board,
        # **La defensa ablandada.** Es el único sitio donde el bombardeo decide algo: la fuerza de
        # la oleada sale de aquí, y de aquí en adelante el asedio no sabe que hubo un cañón. El
        # botín no baja — `Parcel.loot` se mide contra la defensa completa a propósito — así que la
        # batería se paga con munición y no con un recorte escondido en la recompensa.
        waves=siege_engine.plan_waves(
            support.softened(parcel.current_defence(now), active, x, y, now),
            parcel.ring, board['entries'], x, y),
        control=ceiling,
        ceiling=ceiling,
        # El presupuesto sale del nivel del jugador y muere con el asedio. Ver levels.siege_funds.
        budget=funds,
        wave_control=ceiling,
        wave_budget=funds,
    )
    return Response(_siege_payload(player, siege), status=201)


def _siege_for_update(player):
    siege = _active_siege(player)
    if siege is None:
        return None
    return Siege.objects.select_for_update().select_related('parcel').get(pk=siege.pk)


def _rounded(value):
    """Una coordenada del tablero, a milésimas de casilla.

    El cliente engancha a octavos —0,125— así que tres decimales lo representan exacto y de paso
    ponen un techo a lo que se puede guardar: sin esto, una petición hecha a mano podría meter
    veinte decimales en la base de datos.
    """
    return Decimal(str(round(float(value), 3)))


def _unit_at(siege, where, tolerance=0.4):
    """El autómata que hay en un punto, o None.

    Por proximidad y no por igualdad: el cliente manda dónde ha pulsado el jugador, no la posición
    exacta de la máquina, y con coordenadas continuas «igual» no vuelve a pasar nunca.
    """
    try:
        x, y = float(where.get('x')), float(where.get('y'))
    except (TypeError, ValueError):
        return None
    best = None
    closest = tolerance
    for unit in siege.units.all():
        gap = siege_engine.distance(x, y, float(unit.x), float(unit.y))
        if gap <= closest:
            best, closest = unit, gap
    return best


def _pick_soldier(player, data):
    """Which soldier is being sent to the front, out of the ones still at home.

    By id when the tray names one, because which man it is matters the moment they stop
    being interchangeable - a level 4 raso is a different unit from a level 1. A type key
    still works and picks the best free soldier of that kind, which is what "send a raso"
    means when there is nothing to choose between them.
    """
    free = [soldier for soldier in player.soldiers() if not soldier.deployed]
    identifier = data.get('soldier')
    if identifier is not None:
        return next((soldier for soldier in free if str(soldier.pk) == str(identifier)), None)

    key = data.get('type')
    if key:
        free = [soldier for soldier in free if soldier.soldier_type.key == key]
    return max(free, key=lambda soldier: soldier.level, default=None)


def _wave_response(player, siege, wave, roster, result, loot=None, since=0):
    """La grabación de una oleada, tal como la reproduce el navegador."""
    return {
        'player': serialize_player(player),
        'siege': serialize_siege(siege),
        'wave': {
            # Lo que pagó la celda, viajando con la oleada que la ganó. Nulo mientras queden
            # oleadas, y llega al liquidar la grabación, no al resolverla: ver _settle_replay.
            'loot': str(loot) if loot is not None else None,
            'number': siege.wave,
            # Cuántas veces se ha rehecho esta oleada. El cliente lo usa para distinguir «oleada
            # nueva, empieza a reproducir» de «misma oleada con un refuerzo, sigue donde estabas».
            'revision': len(siege.joins),
            # Desde qué tick vale esta grabación: el tick en el que entró el último refuerzo.
            'since': since,
            'enemies': [{'id': e['id'], 'health': e['health'],
                         'caste': e.get('caste', 'milicia'), 'bounty': e.get('bounty', '0')}
                        for e in wave],
            'units': roster,
            'frames': result['frames'],
            'leaked': str(result['leaked']),
            'earned': str(result['earned']),
            'cleared': result['cleared'],
            'survivors': result['survivors'],
        },
        'parcel': serialize_parcel(siege.parcel, player, now=timezone.now()) if loot is not None
        else None,
    }


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def deploy_unit(request):
    """Plantar un soldado en el tablero, o mover a uno que ya está.

    Plantar **cuesta dinero del asedio**, y ahí está el juego que antes no existía: con el
    presupuesto de tu nivel no caben todos, así que hay que elegir a quién llevas y dónde. Mover
    a uno que ya está no cuesta nada - ya se pagó por él - y sacarlo devuelve el dinero, porque
    antes de la oleada nada de eso ha pasado todavía.

    **Y se puede plantar en caliente**, con la oleada corriendo. Eso no cuesta más, pero cuesta
    tarde: el refuerzo entra en el tick que dice el reloj del *servidor* y no hace nada de lo
    que ya pasó. Ver `Siege.playhead` para por qué el tick no lo manda el cliente.
    """
    player = _player_for_update(request.user)
    now, _, _ = _tick(player)
    siege = _siege_for_update(player)
    if siege is None:
        return Response({'error': NO_SIEGE}, status=400)

    replaying = siege.replaying(now)
    if not replaying:
        # La grabación anterior ya se ha visto: liquidarla antes de tocar el tablero, que es lo
        # que puede cerrar el asedio.
        _settle_replay(siege, player, now)
        if not siege.active:
            return Response({'error': NO_SIEGE}, status=400)

    try:
        x, y = float(request.data.get('x')), float(request.data.get('y'))
    except (TypeError, ValueError):
        return Response({'error': 'Faltan coordenadas'}, status=400)

    # Las posiciones ya no son casillas: son puntos, y lo que decide si un punto vale es
    # `siege.spot_trouble` — dentro del tablero, fuera de la roca, fuera del camino salvo el
    # rodillo, y a `FOOTPRINT` de cualquier otra máquina. Devuelve el motivo y no un sí o un no,
    # porque con el tablero entero pulsable un «no» sin explicación es un misterio.
    taken = [(unit.x, unit.y) for unit in siege.units.all()]

    moving = request.data.get('from')
    if isinstance(moving, dict):
        if replaying:
            return Response({'error': 'No se puede mover a nadie en mitad de la oleada'},
                            status=400)
        # Y tampoco entre oleadas, una vez empezado. Antes se podía recolocar entre una oleada y la
        # siguiente; con la colocación libre eso convertía cada pausa en una reoptimización de todo
        # el tablero, y la decisión de dónde plantar —que es *el* juego— dejaba de comprometer a
        # nada. Reforzar sí sigue siendo posible: lo que se congela es mover, no añadir.
        if siege.wave >= 1:
            return Response({'error': COMMITTED}, status=400)
        unit = _unit_at(siege, moving)
        if unit is None:
            return Response({'error': 'No hay ningún autómata ahí'}, status=400)
        # Al mudarse no se estorba a sí mismo.
        taken = [spot for spot in taken if (unit.x, unit.y) != spot]
        trouble = siege_engine.spot_trouble(
            siege.board, x, y, unit.soldier_type.role, taken)
        if trouble:
            return Response({'error': trouble}, status=400)
        unit.x, unit.y = _rounded(x), _rounded(y)
        unit.save(update_fields=['x', 'y'])
        return Response(_siege_payload(player, siege))

    soldier = _pick_soldier(player, request.data)
    if soldier is None:
        return Response({'error': NO_SOLDIERS}, status=400)
    if soldier.deployed:
        return Response({
            'error': f'Ya tienes {soldier.slots} en el tablero: es lo que da su taller de '
                     f'nivel {soldier.level}',
        }, status=400)
    trouble = siege_engine.spot_trouble(
        siege.board, x, y, soldier.soldier_type.role, taken)
    if trouble:
        return Response({'error': trouble}, status=400)

    cost = soldier.soldier_type.deploy_cost
    if siege.budget < cost:
        return Response({'error': f'No te llega: cuesta {cost:.0f} y tienes '
                                  f'{siege.budget:.0f}'}, status=400)

    tick = siege.playhead(now) if replaying else 0
    unit = SiegeUnit.objects.create(
        siege=siege, soldier=soldier, x=_rounded(x), y=_rounded(y), since=tick)
    siege.budget -= cost

    if not replaying:
        siege.save(update_fields=['budget'])
        return Response(_siege_payload(player, siege))

    # En caliente: se apunta el refuerzo con su tick y se rehace la oleada. El coste viaja en el
    # apunte porque rehacer parte de la foto del presupuesto y tiene que volver a descontarlo.
    siege.joins = [*siege.joins,
                   {'tick': tick, 'cost': str(cost), 'unit': unit.to_fighter()}]
    siege.save(update_fields=['joins'])
    wave, units, result = _replay_wave(siege)
    roster = [serialize_unit(u) for u in units]
    return Response(_wave_response(player, siege, wave, roster, result, since=tick))


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def lay_wire(request):
    """Poner o quitar una alambrada en una casilla del camino.

    **Alterna.** Pulsar donde ya hay una la quita y devuelve el dinero, igual que retirar a un
    autómata: colocar tiene que seguir siendo un borrador y no un compromiso, o el jugador aprende a
    no probar. Y por eso solo entre oleadas — con la oleada corriendo, lo que está hecho está hecho.

    Va **en el camino** y solo en el camino: lo que hace es enfriar a lo que la pisa, así que
    ponerla fuera de la ruta sería pagar por nada.
    """
    player = _player_for_update(request.user)
    now, _, _ = _tick(player)
    siege = _siege_for_update(player)
    if siege is None:
        return Response({'error': NO_SIEGE}, status=400)
    if siege.replaying(now):
        return Response({'error': 'No se puede cablear en mitad de la oleada'}, status=400)
    _settle_replay(siege, player, now)
    if not siege.active:
        return Response({'error': NO_SIEGE}, status=400)

    try:
        x, y = int(request.data.get('x')), int(request.data.get('y'))
    except (TypeError, ValueError):
        return Response({'error': 'Faltan coordenadas'}, status=400)

    wires = [list(wire) for wire in siege.wires]
    if [x, y] in wires:
        wires.remove([x, y])
        siege.budget += support.WIRE_COST
    else:
        if [x, y] not in [list(cell) for cell in siege.board.get('route', [])]:
            return Response(
                {'error': 'La alambrada va en el camino: fuera de él no pisa nadie'}, status=400)
        if siege.budget < support.WIRE_COST:
            return Response({'error': f'No te llega: cuesta {support.WIRE_COST:.0f}'}, status=400)
        wires.append([x, y])
        siege.budget -= support.WIRE_COST

    siege.wires = wires
    siege.save(update_fields=['wires', 'budget'])
    return Response(_siege_payload(player, siege))


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def drop_charge(request):
    """Soltar una carga de demolición sobre una casilla del tablero.

    **Una por asedio.** Su trabajo es ser un momento, no una rotación: una carga que se pudiera
    usar cada dos oleadas sería una torreta más y borraría la colocación, que es el juego.

    Y solo con la oleada corriendo, porque es cuando hay algo que reventar. Entra por la misma
    puerta que un refuerzo en caliente — un apunte con su tick y la oleada rehecha desde ahí — así
    que no hace falta ningún motor nuevo: ver `Siege.blasts` y `simulate_wave`.
    """
    player = _player_for_update(request.user)
    now, active, _ = _tick(player)
    siege = _siege_for_update(player)
    if siege is None:
        return Response({'error': NO_SIEGE}, status=400)
    if not siege.replaying(now):
        return Response(
            {'error': 'Una carga se suelta con la oleada corriendo: no hay nada que reventar'},
            status=400)
    if siege.charges_used >= 1:
        return Response({'error': 'Ya has gastado la carga de este asedio'}, status=400)

    try:
        x, y = int(request.data.get('x')), int(request.data.get('y'))
    except (TypeError, ValueError):
        return Response({'error': 'Faltan coordenadas'}, status=400)
    if not (0 <= x < siege.board['width'] and 0 <= y < siege.board['height']):
        return Response({'error': 'Esa casilla no está en el tablero'}, status=400)

    silo = next((parcel for parcel in active
                 if parcel.blueprint.key == support.MAGAZINE and parcel.stored >= 1), None)
    if silo is None:
        return Response({'error': 'No tienes ninguna carga fabricada'}, status=400)

    # Lo que revienta se mide contra **la propia oleada**: la vida media de lo que viene. Así
    # escala con el anillo sin ninguna fórmula nueva, que es la regla 2 — lo que toca al enemigo es
    # proporción y no una cifra fija que en el anillo 2 sería el fin del mundo y en el 50 nada.
    wave = siege.waves[siege.wave - 1]
    healths = [Decimal(enemy['health']) for enemy in wave] or [Decimal('1')]
    power = support.MAGAZINE_BLAST * sum(healths) / len(healths)

    silo.stored -= 1
    silo.save(update_fields=['stored'])
    siege.charges_used += 1
    siege.blasts = [*siege.blasts, {
        'tick': siege.playhead(now), 'x': x, 'y': y,
        'power': str(power), 'splash': support.MAGAZINE_SPLASH,
    }]
    siege.save(update_fields=['blasts', 'charges_used'])

    wave_spec, units, result = _replay_wave(siege)
    roster = [serialize_unit(unit) for unit in units]
    return Response(_wave_response(player, siege, wave_spec, roster, result,
                                   since=siege.blasts[-1]['tick']))


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def recall_unit(request):
    """Sacar a un soldado del tablero, y recuperar lo que costó plantarlo.

    Solo antes de la oleada. Devolver el dinero es lo que hace que colocar sea un borrador y no
    un compromiso: probar tres reparticiones antes de darle a oleada tiene que ser gratis, o el
    jugador aprende a no probar. Con la oleada corriendo ya no, claro - lo que está hecho está
    hecho.
    """
    player = _player_for_update(request.user)
    now, _, _ = _tick(player)
    siege = _siege_for_update(player)
    if siege is None:
        return Response({'error': NO_SIEGE}, status=400)
    if siege.replaying(now):
        return Response({'error': 'No puedes retirar a nadie en mitad de la oleada'}, status=400)
    _settle_replay(siege, player, now)
    if not siege.active:
        return Response({'error': NO_SIEGE}, status=400)
    # Retirar es la otra mitad del borrador, así que se cierra con él: hasta la primera oleada se
    # puede probar y deshacer gratis, y a partir de ahí no.
    if siege.wave >= 1:
        return Response({'error': COMMITTED}, status=400)

    # Por proximidad: el jugador pulsa sobre la máquina, no sobre su posición exacta, y con
    # coordenadas continuas «igual» no vuelve a pasar nunca. Ver `_unit_at`.
    unit = _unit_at(siege, request.data)
    if unit is None:
        return Response({'error': 'No hay ningún autómata ahí'}, status=400)

    siege.budget += unit.soldier_type.deploy_cost
    siege.save(update_fields=['budget'])
    unit.delete()
    return Response(_siege_payload(player, siege))


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def settle_wave(request):
    """La grabación se ha terminado de ver: aplicar lo que estaba pendiente.

    Lo llama el cliente cuando la oleada acaba de reproducirse, y es donde el asedio se cierra
    de verdad - se captura la celda, se cobra el botín y se suma la experiencia. El servidor no
    depende de esta llamada: cualquier otra petición liquida una grabación caducada igual. Esto
    solo hace que el jugador vea el resultado en el momento en que termina de verlo pasar.
    """
    player = _player_for_update(request.user)
    now, _, _ = _tick(player)
    siege = (
        Siege.objects.select_for_update()
        .filter(player=player, outcome=Siege.ACTIVE).select_related('parcel').first()
    )
    if siege is None:
        return Response({'error': NO_SIEGE}, status=400)

    loot = _settle_replay(siege, player, now)
    return Response({
        'player': serialize_player(player),
        'siege': serialize_siege(siege),
        'loot': str(loot) if loot is not None else None,
        'parcel': serialize_parcel(siege.parcel, player, now=now) if loot is not None else None,
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def run_wave(request):
    """Resolve the next wave and hand back every tick of it to be played out.

    The whole wave happens here, in one pass, from state the client cannot reach. That is
    what makes this honest: the browser is showing a recording, not deciding an outcome.

    Lo que **no** se hace aquí es cerrar el asedio: el desenlace queda en `pending` y se aplica
    cuando la grabación se termina de ver. Mientras se ve, todavía puede entrar un refuerzo en
    caliente y cambiarlo, y capturar una celda no se puede deshacer.
    """
    player = _player_for_update(request.user)
    now, _, _ = _tick(player)
    siege = _siege_for_update(player)
    if siege is None:
        return Response({'error': NO_SIEGE}, status=400)
    if siege.replaying(now):
        return Response({'error': 'La oleada anterior sigue en curso'}, status=400)
    _settle_replay(siege, player, now)
    if not siege.active:
        return Response({'error': NO_SIEGE}, status=400)

    wave = siege.next_wave()
    if wave is None:
        return Response({'error': 'No quedan oleadas'}, status=400)

    # Las fotos de las que partirá cada rehecho de esta oleada.
    siege.wave_control = siege.control
    siege.wave_budget = siege.budget
    siege.joins = []
    siege.blasts = []
    # Un refuerzo de la oleada anterior está en el tablero desde el principio de esta.
    siege.units.update(since=0)

    units = list(siege.units.select_related('soldier__parcel__blueprint__soldier_type'))
    # The roster travels with the log, exactly like the attackers' does.
    roster = [serialize_unit(unit) for unit in units]

    result = siege_engine.simulate_wave(
        siege.board, wave, [unit.to_fighter() for unit in units], siege.control,
        ceiling=siege.ceiling, charges=siege.blasts, wires=siege.wires)

    _apply_wave(siege, wave, siege.wave + 1, result)
    siege.wave += 1
    siege.wave_at = now
    siege.wave_ticks = len(result['frames'])
    siege.save(update_fields=[
        'control', 'waves', 'budget', 'pending', 'wave', 'wave_control', 'wave_budget',
        'joins', 'blasts', 'wave_at', 'wave_ticks',
    ])

    return Response(_wave_response(player, siege, wave, roster, result))


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def abandon_siege(request):
    """Call it off. Soldiers come home, and the cell keeps the damage they did."""
    player = _player_for_update(request.user)
    now, _, _ = _tick(player)
    siege = _siege_for_update(player)
    if siege is None:
        return Response({'error': NO_SIEGE}, status=400)

    _finish_siege(siege, player, Siege.ABANDONED, now)
    return Response({
        'player': serialize_player(player),
        'siege': serialize_siege(siege),
        'parcel': serialize_parcel(siege.parcel, player, now=now),
    })


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def list_soldier_types(request):
    return Response([serialize_soldier_type(t) for t in SoldierType.objects.all()])


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def build_on_parcel(request):
    x, y = _coords(request)
    blueprint_key = request.data.get('blueprint')

    player = _player_for_update(request.user)
    now, active, _ = _tick(player)
    try:
        parcel = _get_owned_parcel(player, x, y)
    except Parcel.DoesNotExist:
        return Response({'error': 'No tienes esa parcela'}, status=404)

    if parcel.level >= 1:
        return Response({'error': 'Esta parcela ya tiene una construcción'}, status=400)
    if parcel.working:
        return Response({'error': ALREADY_WORKING}, status=400)

    blueprint = BuildingBlueprint.objects.filter(key=blueprint_key).first()
    if blueprint is None:
        return Response({'error': 'Tipo de construcción desconocido'}, status=400)

    # Único quiere decir único, y hasta ahora nadie lo comprobaba: el flag solo lo llevaban los
    # talleres, que no se pueden construir, así que la regla no tenía por dónde romperse. Con tres
    # edificios de apoyo únicos sí la tiene, y una obra a medias cuenta — si no, se lanzan dos y se
    # tienen dos.
    if blueprint.unique and _already_has(player, blueprint):
        return Response({'error': ONLY_ONE}, status=400)

    # Y la cuadrilla. Es lo que convierte cada temporizador en una elección en vez de un impuesto:
    # con una sola, subir un taller y poner un banco compiten por el mismo reloj.
    instant = _instant(request)
    if not instant and len(player.works()) >= support.crews(active):
        return Response({'error': NO_CREW}, status=400)

    # Un taller no se construye: se encuentra. El chasis está en una máquina perdida por el mapa y
    # tomar esa celda es lo que lo levanta, así que aquí no hay nada que ofrecer — y la comprobación
    # se queda aunque el menú ya no los liste, porque una petición no viene solo del menú.
    if blueprint.kind == BuildingKind.SOLDIER:
        return Response(
            {'error': 'Los talleres no se construyen: se encuentran por el mapa'}, status=400)

    cost = blueprint.cost_at(0)
    if not player.can_afford(cost):
        return Response({'error': INSUFFICIENT_RESOURCES}, status=400)

    # **La regla nueva del juego.** Energía, agua y comida no se pagan: se sostienen. Un edificio
    # que consumiría más de lo que la colonia produce no se construye — en vez de dejarlo levantar
    # y castigar después apagándolo, no se deja levantar. La misma información llega antes y sin
    # castigo, y de paso la colonia no puede entrar en déficit nunca.
    #
    # Se cuenta lo que el edificio **aporta** además de lo que se lleva: un pozo bebe luz y da
    # agua, así que preguntar solo por el consumo diría que no cabe cuando sí cabe.
    ok, missing = player.can_support(
        blueprint.upkeep_at(1),
        credit={blueprint.produces: blueprint.rate_at(1)} if blueprint.produces else None,
    )
    if not ok:
        return Response({'error': _no_capacity(missing)}, status=400)

    player.spend(cost)
    parcel.blueprint = blueprint
    # **Empieza la obra.** El edificio no existe todavía: nivel 0 hasta que la cuadrilla termine,
    # así que no produce nada. Lo que sí hace desde este minuto es consumir — ver
    # `Parcel.pending_upkeep` — porque si no, dos obras aprobadas por separado dejarían la colonia
    # en déficit al terminar juntas.
    if instant:
        parcel.level = 1
    else:
        parcel.start_work(1, now)
    parcel.save()
    # La experiencia se cobra al empezar, con el dinero. Lo que se paga es la decisión, y esperar
    # a que termine la obra para darla solo movería el mismo número más tarde.
    player.award_xp(settings.GAME_XP_BUILD)
    player.save()

    parcel_data = serialize_parcel(parcel, player, colony=player.active_parcels())

    return Response({'player': serialize_player(player), 'parcel': parcel_data})


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def aim_battery(request):
    """Apuntar una batería a una celda enemiga, o mandar alto el fuego.

    Sin coordenadas de objetivo es alto el fuego. Y apuntar a otra celda **empieza de cero**: la
    supresión se calcula desde la hora en la que se apuntó, así que cambiar de objetivo tira las
    horas de bombardeo acumuladas. Eso es lo que hace que un cañón sea poder *en una dirección* y no
    poder a secas.
    """
    x, y = _coords(request)
    player = _player_for_update(request.user)
    now, active, _ = _tick(player)
    try:
        battery = _get_owned_parcel(player, x, y)
    except Parcel.DoesNotExist:
        return Response({'error': 'No tienes esa parcela'}, status=404)

    if (battery.blueprint_id is None or battery.blueprint.key != support.BATTERY
            or battery.level < 1):
        return Response({'error': 'Ahí no hay una batería'}, status=400)

    raw = request.data.get('target')
    if not raw:
        battery.cease()
        battery.save(update_fields=['target_x', 'target_y', 'aimed_at'])
        return Response({
            'player': serialize_player(player),
            'parcel': serialize_parcel(battery, player, now=now, colony=active),
        })

    try:
        tx, ty = int(raw.get('x')), int(raw.get('y'))
    except (TypeError, ValueError):
        return Response({'error': 'Faltan coordenadas del objetivo'}, status=400)

    if not terrain.in_world(tx, ty):
        return Response({'error': OUT_OF_WORLD}, status=400)
    if not support.in_battery_range(battery, tx, ty):
        return Response(
            {'error': f'Fuera de alcance: la batería llega a {support.BATTERY_RANGE} casillas'},
            status=400)
    if is_origin(tx, ty):
        return Response({'error': 'El Núcleo no se bombardea'}, status=400)
    target = Parcel.objects.filter(x=tx, y=ty).first()
    if target is not None and target.owner_id is not None:
        return Response({'error': 'Esa celda ya está conquistada'}, status=400)

    battery.aim(tx, ty, now)
    battery.save(update_fields=['target_x', 'target_y', 'aimed_at'])
    return Response({
        'player': serialize_player(player),
        'parcel': serialize_parcel(battery, player, now=now, colony=active),
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def cancel_work(request):
    """Parar una obra y recuperar lo pagado.

    **Devuelve el dinero entero**, y no es generosidad: no hay nada que ganar empezando una obra y
    cancelándola, así que cobrar por ello sería cobrar por un error de clic. Lo que sí se pierde es
    el tiempo que llevaba, que es el coste de verdad.

    Cancelar una obra de nivel deja el edificio como estaba, funcionando al nivel que tenía.
    """
    x, y = _coords(request)
    player = _player_for_update(request.user)
    _tick(player)
    try:
        parcel = _get_owned_parcel(player, x, y)
    except Parcel.DoesNotExist:
        return Response({'error': 'No tienes esa parcela'}, status=404)
    if not parcel.working:
        return Response({'error': NO_WORK}, status=400)

    refund = parcel.blueprint.cost_at(parcel.level)
    for resource, amount in refund.items():
        player.earn(resource, amount)
    parcel.ready_at = None
    parcel.pending_level = 0
    # Si lo que se cancela es un edificio que todavía no existía, la parcela vuelve a estar vacía.
    if parcel.level < 1:
        parcel.blueprint = None
    parcel.save()
    player.save()

    parcel_data = serialize_parcel(parcel, player, colony=player.active_parcels())
    return Response({'player': serialize_player(player), 'parcel': parcel_data})


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def rush_work(request):
    """Terminar una obra ahora, pagando.

    A mal precio a propósito: lo que queda de obra, en proporción del coste del edificio, por
    `GAME_RUSH_FACTOR`. Es una salida de emergencia y un sumidero de dinero para el juego tardío,
    no una forma de jugar — y escala solo, porque se mide contra el coste de lo que se construye.
    """
    x, y = _coords(request)
    player = _player_for_update(request.user)
    now, _, _ = _tick(player)
    try:
        parcel = _get_owned_parcel(player, x, y)
    except Parcel.DoesNotExist:
        return Response({'error': 'No tienes esa parcela'}, status=404)
    if not parcel.working:
        return Response({'error': NO_WORK}, status=400)

    price = parcel.rush_price(now)
    cost = {Resource.MONEY.value: price}
    if not player.can_afford(cost):
        return Response({'error': INSUFFICIENT_RESOURCES}, status=400)

    player.spend(cost)
    parcel.finish_work()
    parcel.save()
    player.save()

    parcel_data = serialize_parcel(parcel, player, colony=player.active_parcels())
    return Response({
        'player': serialize_player(player),
        'parcel': parcel_data,
        'paid': str(price),
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def relocate_building(request):
    """Mudar un edificio terminado a otra parcela vacía de la misma colonia.

    Es una *mudanza*, no una reconstrucción: el edificio llega con su nivel, con lo que
    tuviera en el silo y, si es un puesto, con su soldado y los puntos de vida que le queden.
    Y es gratis, a propósito. La distribución de la ciudad no tiene hoy ningún efecto
    mecánico - no hay bonus por adyacencia - así que cobrar por reordenarla sería un peaje a
    cambio de nada. Lo que sí tiene es efecto visual: las sendas y las etapas de
    terraformación salen de la forma del recinto, y ordenar la ciudad es la clase de cosa que
    un jugador quiere poder hacer sin pagar una multa.

    Lo único que no se puede mudar es el puesto de un soldado que está en el frente: no está
    en casa para recoger.
    """
    player = _player_for_update(request.user)
    _tick(player)

    source_coords = request.data.get('from') or {}
    target_coords = request.data.get('to') or {}
    try:
        sx, sy = int(source_coords.get('x')), int(source_coords.get('y'))
        tx, ty = int(target_coords.get('x')), int(target_coords.get('y'))
    except (TypeError, ValueError):
        return Response({'error': 'Faltan coordenadas'}, status=400)

    if (sx, sy) == (tx, ty):
        return Response({'error': 'Ya está en esa parcela'}, status=400)
    if is_origin(sx, sy) or is_origin(tx, ty):
        return Response({'error': 'El Núcleo no se toca'}, status=400)

    try:
        source = _get_owned_parcel(player, sx, sy)
        target = _get_owned_parcel(player, tx, ty)
    except Parcel.DoesNotExist:
        return Response({'error': 'No tienes esa parcela'}, status=404)

    if source.level < 1 or source.blueprint_id is None:
        return Response({'error': 'Ahí no hay nada que mudar'}, status=400)
    if target.level >= 1:
        return Response({'error': 'La parcela de destino ya está construida'}, status=400)
    # Ni se muda una obra ni se muda algo a una parcela que tiene una. Un edificio a medio construir
    # no está para llevárselo, y el destino con obra ya está ocupado aunque todavía no se vea.
    if source.working or target.working:
        return Response({'error': ALREADY_WORKING}, status=400)

    # Solo se muda el autómata de un **taller**. Una fila de autómata colgando de una parcela que
    # ya no lo es está huérfana, y llevársela con el huerto sería mudar una máquina a un
    # invernadero.
    soldier = (
        Soldier.objects.filter(parcel=source).first()
        if source.blueprint.kind == BuildingKind.SOLDIER else None
    )
    # `at_front` y no `deployed`: lo que impide mudar es que **alguna** de sus máquinas esté
    # peleando, no que no le queden plazas libres. Ver `Soldier.at_front`.
    if soldier is not None and soldier.at_front:
        return Response({'error': 'Ese autómata está en el frente: no puede mudarse'}, status=400)

    target.blueprint = source.blueprint
    target.level = source.level
    target.stored = source.stored
    # A mano y no con raze(), que borra el soldado: aquí el soldado se muda con su puesto.
    source.blueprint = None
    source.level = 0
    source.stored = Decimal('0')
    source.save()
    target.save()
    if soldier is not None:
        soldier.parcel = target
        soldier.save(update_fields=['parcel'])

    around = player.active_parcels()
    parcels = [serialize_parcel(source, player, colony=around),
               serialize_parcel(target, player, colony=around)]
    return Response({'player': serialize_player(player), 'parcels': parcels})


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def upgrade_parcel(request):
    x, y = _coords(request)

    player = _player_for_update(request.user)
    now, active, _ = _tick(player)
    try:
        parcel = _get_owned_parcel(player, x, y)
    except Parcel.DoesNotExist:
        return Response({'error': 'No tienes esa parcela'}, status=404)

    if parcel.level < 1 or parcel.blueprint_id is None:
        return Response({'error': 'Esta parcela no tiene construcción'}, status=400)
    if parcel.level >= parcel.blueprint.max_level:
        return Response({'error': 'Nivel máximo alcanzado'}, status=400)
    if parcel.working:
        return Response({'error': ALREADY_WORKING}, status=400)
    instant = _instant(request)
    if not instant and len(player.works()) >= support.crews(active):
        return Response({'error': NO_CREW}, status=400)

    # Harvest first: what the building already made can help pay for its own upgrade.
    collected = parcel.collect(player)

    cost = parcel.blueprint.cost_at(parcel.level)
    if not player.can_afford(cost):
        return Response({'error': INSUFFICIENT_RESOURCES}, status=400)

    # Subir un nivel también sube el consumo, así que pasa por la misma puerta. Lo que se compara
    # es la **diferencia**: lo que va a consumir de más menos lo que va a producir de más, porque
    # el consumo de ahora ya está contado en el margen.
    blueprint = parcel.blueprint
    extra = _rate_delta(blueprint.upkeep_at(parcel.level + 1),
                        blueprint.upkeep_at(parcel.level))
    gain = (
        {blueprint.produces: blueprint.rate_at(parcel.level + 1)
         - blueprint.rate_at(parcel.level)}
        if blueprint.produces else None
    )
    ok, missing = player.can_support(extra, credit=gain)
    if not ok:
        return Response({'error': _no_capacity(missing)}, status=400)

    player.spend(cost)
    # El taller **sigue funcionando mientras sube**: el nivel no se toca hasta que la obra acaba,
    # así que su autómata sigue disponible con los números de ahora. Es lo justo, porque ya estaba;
    # y lo contrario dejaría a la colonia sin ejército justo cuando invierte en tenerlo mejor.
    if instant:
        parcel.level += 1
    else:
        parcel.start_work(parcel.level + 1, now)
    parcel.save()
    # Por nivel nuevo: subir un puesto a 5 da más que subirlo a 2, que es también lo que cuesta.
    player.award_xp(settings.GAME_XP_UPGRADE * max(parcel.level, parcel.pending_level))
    # Ascender un puesto es ascender al hombre que está en él, y no hace falta tocar su fila:
    # su nivel y su daño se leen del parcel, así que subir el parcel ya le ha ascendido.
    player.save()

    parcel_data = serialize_parcel(parcel, player, colony=player.active_parcels())

    return Response({
        'player': serialize_player(player),
        'parcel': parcel_data,
        'collected': str(collected),
        'collected_resource': parcel.blueprint.produces,
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def collect_parcel(request):
    x, y = _coords(request)

    player = _player_for_update(request.user)
    _tick(player)
    try:
        parcel = _get_owned_parcel(player, x, y)
    except Parcel.DoesNotExist:
        return Response({'error': 'No tienes esa parcela'}, status=404)

    if parcel.level < 1 or parcel.blueprint_id is None:
        return Response({'error': 'Esta parcela no tiene construcción'}, status=400)

    collected = parcel.collect(player)
    parcel.save(update_fields=['stored'])
    player.save()

    return Response({
        'player': serialize_player(player),
        'parcel': serialize_parcel(parcel, player, colony=player.active_parcels()),
        'collected': str(collected),
        'collected_resource': parcel.blueprint.produces,
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def collect_all(request):
    """Recolectar todos los bancos de una vez, más la subvención.

    Solo los bancos tienen algo que recolectar: es lo único que se acumula. Los demás edificios
    producen un caudal que se consume en el momento, así que no hay nada dentro que sacar.
    """
    player = _player_for_update(request.user)
    _, parcels, _ = _tick(player)

    collected = []
    for parcel in parcels:
        amount = parcel.collect(player)
        if amount > 0:
            parcel.save(update_fields=['stored'])
            collected.append({
                'x': parcel.x,
                'y': parcel.y,
                'amount': str(amount),
                'resource': parcel.blueprint.produces,
            })

    stipend = player.claim_stipend()
    if stipend > 0:
        origin_x, origin_y = settings.GAME_ORIGIN
        collected.append({
            'x': origin_x,
            'y': origin_y,
            'amount': str(stipend),
            'resource': Resource.MONEY.value,
        })
    player.save()

    return Response({
        'player': serialize_player(player, parcels),
        'parcels': [serialize_parcel(p, player, colony=parcels) for p in parcels],
        'collected': collected,
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def claim_stipend(request):
    """Collect the origin's stipend - the colony's guaranteed minimum income."""
    player = _player_for_update(request.user)
    _tick(player)

    claimed = player.claim_stipend()
    if claimed <= 0:
        return Response({'error': 'No hay subvención acumulada todavía'}, status=400)
    player.save()

    return Response({
        'player': serialize_player(player),
        'collected': str(claimed),
        'collected_resource': Resource.MONEY.value,
    })


"""Aquí vivía el mercado de comida.

Vendía existencias de comida a un precio deliberadamente malo, y era la única forma de convertir
producción en monedas antes de tener un banco. Se ha ido con las existencias: la comida ya no se
acumula, así que no hay nada que vender — lo que hay es un caudal, y un caudal se sostiene o no se
sostiene.
"""
