import math
from datetime import timedelta
from decimal import Decimal

from django.conf import settings
from django.contrib.auth.models import User
from django.db import IntegrityError, transaction
from django.db.models import Max
from django.db.models import Q
from django.utils import timezone
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework_simplejwt.tokens import RefreshToken

from . import nidos
from . import terrain
from .bootstrap import bootstrap_colony, needs_bootstrap
from .catalogo import INCURSION, MURALLA, OBRAS, ORUGA, PILONES, SAQUEO
from .models import (
    Averia, BuildingBlueprint, BuildingKind, ConquistaAutomata, ConquistaJugada, Cuenta, Expedicion,
    Incursion, IncursionAutomata, Parcel, Planeta, Player, Resource, Soldier, SoldierType,
    Visita, ZonaDeNiebla, Saqueo, SaqueoAutomata,
)
from .motor import (
    expedicion, incursion, modulos, muralla, niebla, obras, oruga, pilones, planeta, reservas, saqueo, toma,
    zonas,
)
from .serializers import (
    alturas_de_celda, azar_de_celda, cuadrilla_libre, dificultad_de_muralla, escuadra_propuesta, serialize_briefing,
    catalogo_de_modulos, serialize_game, serialize_parcel, serialize_player, serialize_modulo, serialize_soldier_type,
    nombre_de_plano, serialize_premio,
    tipo_de_celda,
)
from .premios import (
    anillo_de_reto, aplicar_mejora, factor_de_paga, material_de_celda, mejora_de_celda, plano_de_celda,
    premio_de_nido)

INSUFFICIENT_RESOURCES = 'Recursos insuficientes'
ALREADY_TAKEN = 'Esta parcela ya está conquistada'
OUT_OF_WORLD = 'Ahí no hay nada: esa celda está fuera del sector'
ALREADY_WORKING = 'Aquí ya hay una obra en marcha'
ONLY_ONE = 'La colonia solo puede tener uno de estos'
NO_DEPOSIT = 'Aquí no hay yacimiento: la perforadora solo se pone encima de uno'
BURIED = 'Esto no se construye: está enterrado por el mapa, y se consigue tomando su celda'
# Lo que se contesta a quien pide una fábrica cuyo chasis todavía no ha desenterrado. Nombra la
# causa y el remedio, porque las dos están en el mapa.
NOT_LEARNED = ('Todavía no sabes construir esto: hace falta la máquina que lo consume, y está '
               'enterrada ahí fuera.')
# Lo que contesta una ruta de depuración cuando el servidor no las concede. Ver `_instant`.
NO_DEBUG = 'Las herramientas de depuración están apagadas en este servidor'
# Lo que se contesta a quien pide un edificio retirado. Ver `support.RETIRED`.
RETIRED_BUILDING = 'Este edificio está retirado.'
# ── las cocheras ─────────────────────────────────────────────────────────────
#
# Una cochera no es un edificio suelto: es **un trozo del taller al que se pega**. Así que se
# construye tocando uno, se muda con él y solo da plaza a ése. Los tres mensajes dicen la misma
# regla desde los tres sitios donde se puede romper. Ver `models.Parcel.attached_to`.
GARAGE_NEEDS_HOST = ('Una cochera es parte de un taller: tiene que tocar uno. Ponla en una casilla '
                     'pegada al taller cuyas máquinas quieras mejorar.')
GARAGE_HOST_FULL = 'Ese taller ya tiene todas sus mejoras'
BAD_UPGRADE = 'Esa mejora no le sirve a este taller'
UPGRADE_TAKEN = 'Ese taller ya tiene esa mejora'

GARAGE_NOT_TOUCHING = 'Esa casilla no toca ese taller'
NOT_A_GARAGE = 'Eso no es una cochera'
NOT_A_WORKSHOP = 'Eso no es un taller'
GARAGE_LEAVES_HOST = ('Una cochera no se separa de su taller. Muévela a otra casilla pegada a él, o '
                      'muda el taller y se irá con él.')
# Lo que se contesta cuando el bloque no cabe. Nombra **qué** falta, porque las dos causas se
# arreglan de formas distintas: conquistar, o hacer sitio.
NO_ROOM_FOR_BLOCK = ('Ahí no cabe el taller con sus {count}: hacen falta las casillas de alrededor, '
                     'libres y tuyas.')
COVERED_GROUND = 'Esa casilla es el patio de un edificio grande'
NO_ROOM_FOR_FOOTPRINT = ('Este edificio ocupa {side}×{side} casillas y no caben: hacen falta las de '
                         'la derecha y las de abajo, libres y tuyas.')
ARCHIVED_GAME = 'Esa partida está archivada: ya no se puede jugar'
ONLY_GAME = 'Es tu única partida: para volver a empezar, usa «Empezar de nuevo»'
NO_SUCH_GAME = 'En esa ranura no hay ninguna partida'
NOT_ADJACENT = (
    'Esa celda no toca tu ciudad. La muralla encierra un solo recinto, así que solo puedes '
    'conquistar terreno pegado a lo que ya tienes (las diagonales cuentan).'
)
IN_FOG = 'Esa celda está en la niebla: destruye su nido para verla.'
GAME_HERE = 'Ya hay una partida abierta en esa celda'
NO_FREE_AUTOMATA = 'No tienes ningún autómata libre: están jugando o averiados'
BAD_SQUAD = 'Elige de 1 a {maximo} autómatas libres'
NO_GAME = 'Esa partida ya no está abierta'
GAME_REFUSED = {
    muralla.ALTURAS: 'Faltan las alturas de los tramos, de 0 a 1',
    muralla.DURACION: 'La duración no cuadra con la partida',
    muralla.SIN_CERRAR: 'La partida no está ganada: queda muro por cerrar',
    muralla.CERRADA: 'Con el muro cerrado, la partida está ganada',
    muralla.CAIDOS: 'Los autómatas caídos no son de esta partida',
    pilones.PILONES: 'Los pilones encendidos no cuadran con la partida',
    oruga.TRAMOS: 'Los tramos levantados no cuadran con la partida',
}
NOT_IN_RANGE = 'Ese nido no está a tiro'
BAD_ESCORT = 'Esa escolta no está libre'
RAID_HERE = 'Ya hay una incursión abierta a ese nido'
NO_RAID = 'Esa incursión ya no está abierta'
RUN_OPEN = 'Ya hay un saqueo abierto'
NO_RUN = 'Ese saqueo ya no está abierto'
RUN_REFUSED = {
    saqueo.FINAL: 'No se sabe cómo ha acabado el saqueo',
    saqueo.VETAS: 'Las vetas no cuadran con el saqueo',
    saqueo.DURACION: 'La duración no cuadra con el saqueo',
    saqueo.BOTIN: 'El botín no cuadra con las vetas',
    saqueo.CAIDOS: 'Los autómatas caídos no son de este saqueo',
}
RAID_REFUSED = {
    incursion.TUNELES: 'Los túneles sellados no cuadran con la incursión',
    incursion.DURACION: 'La duración no cuadra con la incursión',
    incursion.CAIDOS: 'Los autómatas caídos no son de esta incursión',
}


EXPEDITION_REFUSED = {
    expedicion.YA_ALCANZADO: 'Esa expedición ya ha llegado',
    expedicion.YA_EN_CAMINO: 'Ya hay una expedición en camino',
    expedicion.SIN_PUERTO: 'Hace falta un puerto terminado en Marte',
    expedicion.SIN_DINERO: INSUFFICIENT_RESOURCES,
}


def is_origin(x, y):
    return (x, y) == tuple(settings.GAME_ORIGIN)


def _coords(request):
    try:
        return int(request.data.get('x')), int(request.data.get('y'))
    except (TypeError, ValueError):
        return None, None


def _active_player(user):
    """**La partida que esta cuenta está jugando.** El embudo por el que pasa todo.

    La cuenta puede tener todavía varias colonias sin elegir (ver `models.Player`), así que «el
    jugador» es una elección. Se resuelve **aquí y en un solo sitio**, y por eso las vistas que hacen
    `_player_for_update(request.user)` no saben nada de eso: la pregunta que hacen —dame mi colonia—
    sigue teniendo una respuesta. Las archivadas no cuentan.

    Y es tolerante a propósito. Si no hay ninguna marcada se coge la de la ranura más baja y se
    marca; si no hay ninguna, se crea. Un servidor que contesta 400 «elige una partida» a cada
    petición es un servidor en el que un dato raro se convierte en una pantalla vacía.
    """
    games = Player.sin_archivar(user.pk)
    player = games.filter(active=True).order_by('slot').first() or games.order_by('slot').first()
    if player is None:
        # Con archivadas y ninguna viva —solo se llega tocando la base de datos—, su número sigue
        # ocupado: la nueva va detrás.
        last = Player.objects.filter(user=user).aggregate(Max('slot'))['slot__max'] or 0
        return Player.objects.create(user=user, slot=last + 1, active=True)
    if not player.active:
        Player.objects.filter(pk=player.pk).update(active=True)
        player.active = True
    return player


def _player_for_update(user):
    """Lock the player row: every action reads and writes balances, so two requests
    landing at once must not both spend the same resources."""
    while True:
        pk = _active_player(user).pk
        # Si mientras esperábamos el candado la han archivado, se vuelve a buscar.
        player = Player.objects.select_for_update().filter(pk=pk, archivada=False).first()
        if player is not None:
            return player


def _tick(player):
    """Advance the colony to now - finish works, fill storage - and persist.

    Avanzan **todos los planetas** de la partida. Devuelve las parcelas y los autómatas del que se
    mira.

    Las obras se cierran **antes** de leer las parcelas activas, y ese orden importa: lo que
    terminó hace media hora tiene que estar en la lista, y la respuesta no puede enseñar una obra que
    ya no existe.
    """
    now = timezone.now()
    _expire_games(player, now)
    parcels = player.active_parcels()
    soldiers = player.soldiers(parcels)
    return now, parcels, soldiers


def _repair_seconds(player, anillo):
    """Lo que dura la avería de quien cae ahora. Su módulo de reparación la acorta luego, máquina
    a máquina (`_averiar`)."""
    return muralla.segundos_de_averia(anillo, reglas=MURALLA, factor=1)


def _expire_games(player, now):
    """Cerrar las conquistas jugadas que se quedaron abiertas y borrar las averías ya pasadas."""
    limit = MURALLA['duracion']['maxima'] + MURALLA['duracion']['margen']
    player.conquistas.filter(
        resultado=ConquistaJugada.ABIERTA, iniciada_en__lt=now - timedelta(seconds=limit),
    ).update(resultado=ConquistaJugada.CADUCADA, terminada_en=now)
    limit = INCURSION['duracion']['maxima'] + INCURSION['duracion']['margen']
    player.incursiones.filter(
        resultado=Incursion.ABIERTA, iniciada_en__lt=now - timedelta(seconds=limit),
    ).update(resultado=Incursion.CADUCADA, terminada_en=now)
    limit = SAQUEO['duracion']['maxima'] + SAQUEO['duracion']['margen']
    player.saqueos.filter(
        resultado=Saqueo.ABIERTO, iniciada_en__lt=now - timedelta(seconds=limit),
    ).update(resultado=Saqueo.CADUCADO, terminada_en=now)
    Averia.objects.filter(soldier__parcel__owner=player, hasta__lte=now).delete()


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
    _, parcels, soldiers = _tick(player)
    return Response(serialize_player(player, parcels, soldiers))


@api_view(['GET'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def get_overview(request):
    """**El mapa entero en pequeño**: todas las celdas de esta colonia, sin detalle.

    > «Quiero un botón que abra un mapa y que me muestre el mapa entero en pequeño, para yo ver cómo
    > voy del juego.»

    El mapa normal viaja por ventanas (`get_map`, un radio alrededor de la cámara) y eso es correcto:
    el sector son 10.201 celdas y mandarlas todas para pintar una pantalla sería absurdo. Pero para
    la pregunta «¿cómo voy?» hace falta lo contrario — todo, y de nada sirve el detalle.

    Así que esto manda **una fila por celda conquistada y tres números**: coordenada y un código de
    qué hay. Doscientas celdas son cuatro kilobytes, y con eso el cliente dibuja el sector completo.
    Lo que no viaja porque no hace falta: silos, consumos, niveles, obras a medias. Un mapa de dos
    píxeles por celda no puede enseñar un nivel.

    Los códigos, de menos a más: 0 suelo tuyo sin construir, 1 un edificio, 2 un taller (los talleres
    son los que dicen dónde está tu ejército), 3 una obra en marcha.
    """
    player = _player_for_update(request.user)
    _tick(player)
    cells = []
    for parcel in player.terreno().select_related('blueprint'):
        if parcel.blueprint_id is None:
            code = 0
        elif parcel.level < 1:
            code = 3
        elif parcel.blueprint.kind == BuildingKind.SOLDIER:
            code = 2
        else:
            code = 1
        cells.append([parcel.x, parcel.y, code])
    return Response({
        'cells': cells,
        'radius': terrain.world_radius(player.cuerpo_actual),
        'owned': len(cells),
        'total': terrain.world_cells(player.cuerpo_actual),
    })


def _games_payload(user):
    games = list(Player.sin_archivar(user.pk).order_by('slot'))
    return {'slots': [serialize_game(game) for game in games]}


def _locked_games(user):
    """Todas las partidas de la cuenta, por ranura, con candado: elegir y borrar miran unas filas y
    escriben otras, y dos peticiones a la vez podrían dejar la cuenta sin ninguna."""
    return {game.slot: game for game in
            Player.objects.select_for_update().filter(user=user).order_by('slot')}


def _requested_game(request):
    """La partida que nombra la petición, o la respuesta que la rechaza."""
    try:
        slot = int(request.data.get('slot'))
    except (TypeError, ValueError):
        return None, Response({'error': 'Falta la ranura'}, status=400)
    player = _locked_games(request.user).get(slot)
    if player is None:
        return None, Response({'error': NO_SUCH_GAME}, status=404)
    if player.archivada:
        return None, Response({'error': ARCHIVED_GAME}, status=400)
    return player, None


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def list_games(request):
    """Las colonias de esta cuenta que aún se pueden jugar. Con más de una, hay que elegir."""
    return Response(_games_payload(request.user))


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def select_game(request):
    """**Elegir con qué colonia se sigue.** Las demás quedan archivadas, sin borrar nada.

    No crea partidas: la de una cuenta nueva aterriza al registrarse.
    """
    player, refusal = _requested_game(request)
    if refusal:
        return refusal

    Player.sin_archivar(request.user.pk).exclude(pk=player.pk).update(archivada=True, active=False)
    player.active = True
    player.save(update_fields=['active'])
    if needs_bootstrap(player):
        bootstrap_colony(player)

    _tick(player)
    return Response({
        'game': serialize_game(player),
        'player': serialize_player(player),
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def delete_game(request):
    """Borrar una de las colonias que están por elegir.

    La única que queda no se borra: para volver a empezar está `reset_game`. Borra la fila de la
    partida; con ella caen sus autómatas y sus obras, y **el mapa se cura**: las celdas que eran
    suyas pierden dueño y sus edificios se arrasan por el disparador `raze_abandoned_colony`.

    Sin confirmación en el servidor, como el reinicio. Por eso es POST y nunca GET — nada que borre
    una partida puede viajar en un enlace.
    """
    player, refusal = _requested_game(request)
    if refusal:
        return refusal
    if not Player.sin_archivar(request.user.pk).exclude(pk=player.pk).exists():
        return Response({'error': ONLY_GAME}, status=400)

    player.delete()
    return Response(_games_payload(request.user))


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
    # El tope de la ventana es **el sector**, no una cifra suelta: aquí había un 50 escrito a mano,
    # que era el radio del mundo de entonces, y al recortar el sector a 20 se quedó pidiendo dos veces
    # y media más celdas de las que existen. La consulta las filtraba igual, pero el número mentía.
    edge = terrain.world_radius(player.cuerpo_actual)
    radius = min(int(request.query_params.get('radius', 15)), edge)

    # Recortada al sector. La ventana que pide el cliente puede asomar por fuera del mundo — pasa
    # siempre que se pasea por el borde — y devolver filas de ahí sería devolver celdas que no
    # existen. No pueden existir hoy, pero la consulta es lo que impide que existan mañana.
    # **Del planeta que se mira.** La coordenada no identifica una celda: identifica una celda *en
    # un planeta*. Ver `models.Parcel`.
    parcels = player.celdas().filter(
        x__gte=max(cx - radius, -edge), x__lte=min(cx + radius, edge),
        y__gte=max(cy - radius, -edge), y__lte=min(cy + radius, edge),
    ).filter(
        # **Tu colonia y el suelo libre, y nada más.** Este juego es de un jugador: el mapa es tuyo,
        # así que una celda que sea de otra colonia no tiene por qué salir en él — y salía. La causa
        # de que hubiera otra colonia está arreglada en `bootstrap.py`, pero el filtro se queda: es
        # lo que garantiza que una fila de otro dueño, venga de donde venga, no llegue al mapa.
        Q(owner__isnull=True) | Q(owner=player),
    ).select_related('blueprint__soldier_type', 'soldier')

    # De una celda en la niebla solo se dice que existe.
    hidden = player.niebla()
    return Response([
        {'x': p.x, 'y': p.y, 'estado': 'niebla'} if hidden(p.x, p.y)
        else serialize_parcel(p, player, now, colony=active)
        for p in parcels
    ])


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_config(request):
    origin_x, origin_y = settings.GAME_ORIGIN
    # El tamaño del sector y el reparto de yacimientos son los del cuerpo que se mira.
    cuerpo = _active_player(request.user).cuerpo_actual
    return Response({
        # Las herramientas de pruebas (reiniciar la partida), solo donde el servidor las concede.
        'debug': {
            'tools': settings.GAME_DEBUG_TOOLS, 'rapida': _puede_ganar_sin_jugar(request.user)},
        # The map is mostly cells nobody has touched, which have no row in the database,
        # so the client works out their defence from these numbers. It only shades tiles
        # with them; the authority on any single cell is /parcels/briefing/.
        'defence': {
            'base': str(settings.GAME_DEFENCE_BASE),
            'growth': str(settings.GAME_DEFENCE_GROWTH),
            'spread': str(settings.GAME_DEFENCE_SPREAD),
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
        # Lo que se construye en una celda tuya, con sus precios (§23).
        'obras': OBRAS,
        'modulos': catalogo_de_modulos(),
        'world': {
            'radius': terrain.world_radius(cuerpo),
            'cells': terrain.world_cells(cuerpo),
        },
        # Cada cuántas celdas hay un cofre: el mapa los marca calculando en el cliente la misma
        # aritmética que `terrain.has_chest`. Viaja aquí y no en el jugador porque es geografía.
        'chests': {
            'odds': settings.GAME_CHEST_ODDS,
        },
        'caches': {
            # Para repartir como `terrain.cache_map`: el borde del sector y dónde se aterriza.
            'radius': settings.GAME_WORLD_RADIUS,
            'landing': list(niebla.celda_de_aterrizaje(ajustes=settings)),
            'separation': terrain.SEPARACION_DE_TALLERES,
            'bands': [
                {'from': band[0], 'to': band[1], 'key': band[2],
                 'count': band[3] if len(band) > 3 else 1}
                for band in settings.GAME_CACHE_BANDS
            ],
        },
        # El nivel del jugador: la curva, para que la barra de experiencia sepa dibujarse.
        'levels': {
            'xp_step': settings.GAME_XP_STEP,
            'max_level': settings.GAME_XP_MAX_LEVEL,
        },
        'origin': {'x': origin_x, 'y': origin_y, 'name': settings.GAME_ORIGIN_NAME},
    })


def _get_owned_parcel(player, x, y):
    return player.celdas().select_related('blueprint', 'owner__user').get(
        x=x, y=y, owner=player)


def _cell(player, x, y):
    """La celda (x, y) **del planeta que se mira**, creándola si todavía no existía.

    El suelo libre no tiene fila hasta que alguien lo mira: el mapa sale de las coordenadas, así que
    una celda intacta no tiene nada que guardar. Este es el único sitio donde nace una, y lleva la
    planeta puesto desde el primer momento — una celda sin mundo sería una celda que no está en
    ningún mapa. Ver `models.Parcel`.
    """
    return Parcel.objects.get_or_create(planeta=Planeta.de(player), x=x, y=y)[0]


def _target_coords(request, source=None):
    """Coordinates of a cell that can still be attacked, or an error to answer with."""
    getter = source if source is not None else request.data
    try:
        x, y = int(getter.get('x')), int(getter.get('y'))
    except (TypeError, ValueError):
        return None, None, 'Faltan coordenadas'
    if is_origin(x, y):
        return None, None, f'{settings.GAME_ORIGIN_NAME} es terreno neutral y no se puede conquistar'
    # Y el mundo se acaba. Se comprueba aquí, que es por donde pasan el informe y la obra, para
    # que ninguna de las dos pueda sembrar una fila fuera del sector: `Parcel` no tiene forma de
    # saber dónde está el borde, así que la única defensa es que nadie le pida una de fuera.
    if not terrain.in_world(x, y, _active_player(request.user).cuerpo_actual):
        return None, None, OUT_OF_WORLD
    return x, y, None


def _maquinas_de(player, chasis):
    """Las máquinas de este chasis que tiene la partida en el planeta que se mira, por antigüedad."""
    return list(Soldier.objects.filter(
        parcel__owner=player, parcel__planeta=Planeta.de(player), parcel__level__gte=1,
        parcel__blueprint__key=chasis).order_by('pk'))


def _montar(soldier, premio):
    soldier.modulos = modulos.montar(soldier.modulos, premio)
    soldier.save(update_fields=['modulos'])


def _apuntar_montado(player, guardado, soldier):
    """La celda de la que salió este módulo guardado recuerda en qué máquina ha quedado."""
    celda = player.parcels.filter(pk=guardado.get('celda')).first()
    if celda is not None and celda.premio:
        celda.premio = {**celda.premio, 'soldier': soldier.pk}
        celda.save(update_fields=['premio'])


def _guardados_para(player, chasis):
    """Los módulos guardados a la espera de una máquina de este chasis."""
    return [one for one in player.modulos_guardados or [] if one['chasis'] == chasis]


def _maquina_dormida(parcel, player):
    """La máquina apagada dentro de una celda con taller, o `None` si la celda no lo tiene. Va con
    los módulos que tendrá al ganarla (ver `_premiar`). Todavía no es del jugador: no se crea nada.
    """
    found = terrain.cache_key(parcel.x, parcel.y, player.map_seed)
    blueprint = (BuildingBlueprint.objects.filter(key=found, kind=BuildingKind.SOLDIER).first()
                 if found else None)
    if blueprint is None:
        return None
    montados = {}
    if not _maquinas_de(player, blueprint.key):
        for premio in _guardados_para(player, blueprint.key):
            montados = modulos.montar(montados, premio)
    kind = blueprint.soldier_type
    return {
        'chasis': kind.key, 'nombre': kind.name, 'nivel': 1,
        **muralla.estadisticas(kind.key, montados, reglas=MURALLA)}


def _premiar(parcel, player, taller):
    """Lo que se descubre al ganar una celda (#831), ya guardado en `player` (sin `save`).

    Un **taller** es una máquina nueva; si es la primera de su chasis, se le montan los módulos que
    estuvieran guardados para él. Cualquier otra celda da **material** y, a veces, un **plano**
    (§23) o, cuando ya no falta ninguno, una **mejora** de un módulo (#943).
    """
    if taller is not None:
        chasis = taller.parcel.blueprint.key
        primera = len(_maquinas_de(player, chasis)) == 1
        if primera:
            suyos = _guardados_para(player, chasis)
            for premio in suyos:
                taller.modulos = modulos.montar(taller.modulos, premio)
                _apuntar_montado(player, premio, taller)
            if suyos:
                taller.save(update_fields=['modulos'])
                player.modulos_guardados = [
                    one for one in player.modulos_guardados if one['chasis'] != chasis]
        return {'taller': chasis, 'nombre': taller.parcel.blueprint.soldier_type.name,
                'soldier': taller.pk}
    if parcel.is_origin:
        return None
    plano = plano_de_celda(parcel, player)
    material, cantidad = material_de_celda(parcel, player, plano)
    if plano and not player.planos:
        # El primer plano llega con lo que cuesta levantarlo y subirlo un nivel: el tutorial hace
        # las dos cosas al momento.
        coste = obras.coste_de_modulo(plano['modulo'], reglas=OBRAS)
        player.earn(Resource.MONEY.value, Decimal(
            coste[Resource.MONEY.value] + obras.precio_de_subir(1, reglas=OBRAS)))
    player.earn(material, Decimal(cantidad))
    mejora = None if plano else mejora_de_celda(parcel, player)
    if plano:
        player.planos = [*player.planos, plano]
    if mejora:
        aplicar_mejora(mejora)
    parcel.premio = {
        'plano': plano and plano['modulo'], 'chasis': plano and plano['chasis'],
        'material': material, 'cantidad': cantidad, **({'mejora': mejora} if mejora else {})}
    return serialize_premio(parcel, player)


def _averiar(unit, repair, now):
    """La máquina de esta plaza cae: se avería lo que toque, menos lo que acorte su módulo."""
    factor = muralla.estadisticas(
        unit.soldier.soldier_type.key, unit.soldier.modulos, reglas=MURALLA)['averia']
    unit.caido = True
    unit.save(update_fields=['caido'])
    Averia.objects.create(
        soldier_id=unit.soldier_id, hasta=now + timedelta(seconds=max(1, round(repair * factor))))


def _take_cell(parcel, player, now):
    """La celda pasa a ser tuya, con todo lo que eso paga. Devuelve las monedas y lo descubierto
    (ver `_premiar`).

    **Compartido por la partida ganada y el atajo de depuración**: ganar una celda paga botín, experiencia
    y lo que estuviera enterrado en ella —un cofre o un hallazgo del convoy—, y esas reglas no
    pueden tener dos versiones.
    """
    found = terrain.cache_key(parcel.x, parcel.y, player.map_seed)
    blueprint = (BuildingBlueprint.objects.filter(key=found).first()
                 if found else None)
    # Qué paga la celda y qué pasa con lo enterrado lo decide `motor.toma.tomar`. Se pregunta
    # antes de `capture`, que borra la defensa de la celda.
    prize = toma.tomar(
        parcel.max_defence(),
        anillo=parcel.ring,
        jefe=parcel.is_boss,
        hay_cofre=terrain.has_chest(parcel.x, parcel.y, player.map_seed),
        enterrado=(toma.Enterrado(found, blueprint.kind == BuildingKind.SOLDIER)
                   if blueprint is not None else None),
        conocidos=player.unlocked,
        ajustes=settings,
        factor=factor_de_paga(parcel, player.map_seed),
    )
    parcel.capture(player, now)
    player.earn(Resource.MONEY.value, prize.botin)
    player.earn(Resource.MONEY.value, prize.cofre)
    player.award_xp(prize.experiencia)
    taller = None
    if prize.levanta:
        parcel.blueprint = blueprint
        parcel.level = 1
        if prize.aprende:
            player.learn(prize.aprende)
        if blueprint.kind == BuildingKind.SOLDIER:
            # La máquina vive en su celda, así que la celda se guarda antes.
            parcel.save()
            taller = Soldier.objects.create(parcel=parcel)
    found = _premiar(parcel, player, taller)
    player.save()
    return prize.botin, found


@api_view(['GET'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def get_briefing(request):
    """What a cell looks like before you commit: its ground, and what is coming.

    Reads an unsaved Parcel when nobody has ever touched the cell, so scrolling the map
    does not seed a database row for every tile the player glances at.
    """
    x, y, error = _target_coords(request, request.query_params)
    if error:
        return Response({'error': error}, status=400)

    player = _player_for_update(request.user)
    now, _, soldiers = _tick(player)
    if player.niebla()(x, y):
        return Response({'error': IN_FOG}, status=400)

    parcel = (player.celdas().filter(x=x, y=y).first()
              or Parcel(planeta=Planeta.de(player), x=x, y=y))
    if parcel.owner_id is not None:
        return Response({'error': ALREADY_TAKEN}, status=400)

    wanted = request.query_params.get('escuadra')
    return Response(serialize_briefing(parcel, player, wanted.split(',') if wanted else None))


def _game_at(player, x, y):
    return player.conquistas.filter(
        resultado=ConquistaJugada.ABIERTA, parcel__x=x, parcel__y=y,
        parcel__planeta__cuerpo=player.cuerpo_actual).first()


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def start_game(request):
    """Empezar a jugar la conquista de una celda (`docs/diseno.md` §18 y §21).

    Entran los de `escuadra` (una lista de chasis, uno por autómata, todos libres y como mucho los
    de `muralla.json`), que quedan ocupados hasta que se termine; sin ella, la propuesta (ver
    `motor.muralla.proponer`). Devuelve el `tipo`, la semilla, la dificultad, los autómatas y, según
    el tipo, las alturas de las que se parte y el tirador o las reglas del nido. En una muralla
    sobre una celda con taller va además `dormida`, la máquina apagada de dentro (#859).
    """
    x, y, error = _target_coords(request)
    if error:
        return Response({'error': error}, status=400)

    player = _player_for_update(request.user)
    now, active, soldiers = _tick(player)
    if player.niebla()(x, y):
        return Response({'error': IN_FOG}, status=400)
    if not player.touches_colony(x, y):
        return Response({'error': NOT_ADJACENT}, status=400)
    parcel = _cell(player, x, y)
    if parcel.owner_id is not None:
        return Response({'error': ALREADY_TAKEN}, status=400)
    running = _game_at(player, x, y)
    if running is not None:
        return Response({'error': GAME_HERE, 'partida': running.pk}, status=400)

    free = cuadrilla_libre(soldiers)
    if not free:
        return Response({'error': NO_FREE_AUTOMATA}, status=400)
    wanted = request.data.get('escuadra')
    if wanted is None:
        crew = escuadra_propuesta(free, player)
    else:
        chassis = [soldier.soldier_type.key for soldier, _ in free]
        chosen = muralla.elegir(chassis, wanted, reglas=MURALLA)
        if chosen is None:
            return Response({'error': BAD_SQUAD.format(maximo=MURALLA['escuadra'])}, status=400)
        crew = [free[i] for i in chosen]
        player.escuadra = muralla.recordar(chassis, chosen, reglas=MURALLA)
        player.save(update_fields=['escuadra'])

    seed = player.map_seed
    reto = anillo_de_reto(parcel, seed)
    kind = tipo_de_celda(parcel, player)
    crew_stats = [stats for _, stats in crew]
    if kind == pilones.NIDO:
        heights = None
        difficulty = pilones.dificultad(
            reto, azar=azar_de_celda(x, y, seed), cuadrilla=crew_stats, reglas=PILONES)
    elif kind == pilones.ORUGA:
        heights = None
        difficulty = oruga.dificultad(
            reto, azar=azar_de_celda(x, y, seed), cuadrilla=crew_stats, reglas=ORUGA)
    else:
        heights = alturas_de_celda(parcel, seed)
        difficulty = dificultad_de_muralla(
            reto, nido=parcel.is_boss, guardia=terrain.is_guarded(x, y, seed),
            alturas=heights, cuadrilla=crew_stats, azar=azar_de_celda(x, y, seed))
    game = ConquistaJugada.objects.create(
        player=player, parcel=parcel, iniciada_en=now,
        semilla=terrain.cell_hash(x + seed, y + seed * 7), dificultad=difficulty,
        tirador=dict(player.tirador or {}))
    automata = []
    for soldier, stats in crew:
        unit = ConquistaAutomata.objects.create(
            conquista=game, soldier=soldier, modulos=dict(soldier.modulos or {}))
        automata.append({
            'id': unit.pk, 'soldier': soldier.pk, 'chasis': soldier.soldier_type.key,
            'nombre': soldier.soldier_type.name, 'nivel': soldier.level, **stats})

    if kind == pilones.NIDO:
        how = {'reglas': {clave: PILONES[clave] for clave in ('reglas', 'pilon', 'respira')}}
    elif kind == pilones.ORUGA:
        how = {'reglas': {clave: ORUGA[clave] for clave in ('reglas', 'descarga')}}
    if kind in pilones.A_PIE:
        how['tirador'] = modulos.tirador_a_pie(player.tirador, reglas=MURALLA)
    else:
        how = {'alturas': heights, 'tirador': muralla.tirador(player.tirador, reglas=MURALLA)}
        dormida = _maquina_dormida(parcel, player)
        if dormida is not None:
            how['dormida'] = dormida
    return Response({
        'partida': game.pk, 'tipo': kind, 'x': x, 'y': y, 'semilla': game.semilla,
        'dificultad': game.dificultad, 'automatas': automata, **how,
        'player': serialize_player(player, active),
    }, status=201)


# ── lo que se guarda de cada partida para medir la dificultad ────────────────

def _valor_de_detalle(valor):
    if valor is None or isinstance(valor, (bool, int)):
        return True
    if isinstance(valor, float):
        return math.isfinite(valor)
    return isinstance(valor, str) and len(valor) <= 40


def _detalle(request, previo, transcurrido):
    """El `detalle` de una partida al cerrarla: lo que ya hubiera, lo que cuenta el cliente y los
    segundos de reloj. Es solo para medir: lo que no tenga buena pinta se deja fuera, sin rechazar
    la partida por ello.
    """
    detalle = dict(previo or {})
    cuenta = request.data.get('detalle')
    if isinstance(cuenta, dict) and len(cuenta) <= 32:
        for clave, valor in cuenta.items():
            if not isinstance(clave, str) or len(clave) > 24 or clave in ('reloj', 'rechazos'):
                continue
            if _valor_de_detalle(valor) or (
                    isinstance(valor, list) and len(valor) <= 12
                    and all(_valor_de_detalle(one) for one in valor)):
                detalle[clave] = valor
    detalle['reloj'] = round(transcurrido, 1)
    return detalle


def _apunta_rechazo(partida, motivo, request):
    """Dejar en la partida, que sigue abierta, por qué no valió un cierre y qué se mandó: sin esto,
    una partida que acaba cerrándose a cero no dice qué pasó.
    """
    detalle = dict(partida.detalle or {})
    rechazos = list(detalle.get('rechazos', []))
    if len(rechazos) >= 5:
        return
    rechazos.append({
        'motivo': str(motivo),
        'enviado': {
            str(clave)[:24]: repr(valor)[:120] for clave, valor in list(request.data.items())[:12]
            if clave != 'detalle'},
    })
    detalle['rechazos'] = rechazos
    partida.detalle = detalle
    partida.save(update_fields=['detalle'])


def _duracion_sabida(duracion, detalle):
    """Una partida abandonada que se cierra a cero no duró cero: no se sabe."""
    return None if detalle.get('abandonada') and not duracion else duracion


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def finish_game(request):
    """Terminar una conquista jugada. Pide `partida`, `ganada`, `duracion`, `caidos` (los `id` de
    autómata que dio `start_game`) y, según el tipo, las `alturas` del muro, los `pilones`
    encendidos o los `tramos` que levantó la oruga.

    Ganada, la celda es tuya. Perdida, se queda con sus tramos (a pie, no) y los
    caídos se averían un rato, más largo cuanto más lejos está la celda (`averia_segundos` en la
    respuesta). Rendirse es perder.
    """
    game_id, won = request.data.get('partida'), request.data.get('ganada')
    if type(game_id) is not int or type(won) is not bool:
        return Response({'error': 'Faltan la partida y si está ganada'}, status=400)

    player = _player_for_update(request.user)
    now, _, _ = _tick(player)
    game = player.conquistas.filter(
        pk=game_id, resultado=ConquistaJugada.ABIERTA).select_related('parcel__planeta').first()
    if game is None:
        return Response({'error': NO_GAME}, status=400)

    units = {unit.pk: unit for unit in game.automatas.all()}
    kind = game.dificultad.get('tipo')
    a_pie = kind in pilones.A_PIE
    common = {
        'ganada': won, 'duracion': request.data.get('duracion'),
        'caidos': request.data.get('caidos', []), 'automatas': units,
        'transcurrido': (now - game.iniciada_en).total_seconds(), 'dificultad': game.dificultad,
    }
    if kind == pilones.ORUGA:
        result = oruga.revisar(**common, tramos=request.data.get('tramos'), reglas=ORUGA)
    elif kind == pilones.NIDO:
        result = pilones.revisar(**common, pilones=request.data.get('pilones'), reglas=PILONES)
    else:
        result = muralla.revisar(**common, alturas=request.data.get('alturas'), reglas=MURALLA)
    if isinstance(result, (muralla.Rechazo, pilones.Rechazo)):
        _apunta_rechazo(game, result.motivo, request)
        return Response({'error': GAME_REFUSED[result.motivo]}, status=400)

    game.resultado = ConquistaJugada.GANADA if won else ConquistaJugada.PERDIDA
    game.terminada_en = now
    game.detalle = _detalle(request, game.detalle, common['transcurrido'])
    game.duracion = _duracion_sabida(result.duracion, game.detalle)
    game.save(update_fields=['resultado', 'terminada_en', 'duracion', 'detalle'])

    parcel = game.parcel
    loot, found, ganado = Decimal('0'), None, None
    repair = _repair_seconds(player, game.dificultad['anillo'])
    with player.en(parcel.planeta.cuerpo):
        if won:
            loot, found, ganado = _ganar(parcel, player, now)
        else:
            # Una celda a pie perdida empieza de cero: no hay nada que guardar en la celda.
            if not a_pie:
                parcel.muralla = result.alturas
                parcel.save(update_fields=['muralla'])
            for pk in result.caidos:
                _averiar(units[pk], repair, now)

    active = player.active_parcels()
    # La forma del muro de la celda sale de la semilla de su planeta.
    with player.en(parcel.planeta.cuerpo):
        celda = serialize_parcel(parcel, player, now, active)
    return Response({
        'ganada': won,
        'botin': str(loot),
        # Lo descubierto: un taller (una máquina nueva) o un módulo, montado o por montar.
        'premio': found,
        'ganado': ganado,
        'averia_segundos': repair,
        'parcel': celda,
        'player': serialize_player(player, active),
    })


def _ganar(parcel, player, now):
    """Ganar la celda y lo que dan los extractores. Devuelve `(botin, premio, ganado)`; `ganado` es
    todo lo que te llevas, para anunciarlo."""
    antes = player.money
    loot, found = _take_cell(parcel, player, now)
    parcel.save()
    materiales = _extraer(player)
    premio = found or {}
    if premio.get('material'):
        materiales[premio['material']] = materiales.get(premio['material'], 0) + premio['cantidad']
    ganado = {
        'monedas': str(player.money - antes),
        'materiales': materiales,
        'plano': (_plano_ganado({'chasis': premio['chasis'], 'modulo': premio['plano']})
                  if premio.get('plano') else None),
        'mejora': _mejora_ganada(premio.get('mejora')),
        'maquina': ({'soldier': premio['soldier'], 'nombre': premio['nombre']}
                    if premio.get('taller') else None),
    }
    return loot, found, ganado


def _plano_ganado(plano):
    return {
        'nombre': nombre_de_plano(plano['chasis'], plano['modulo']),
        'efecto': modulos.efecto(plano['chasis'], plano['modulo'], 1, reglas=MURALLA)}


def _mejora_ganada(mejora):
    """Lo que se anuncia de una mejora: qué módulo ha subido y a qué nivel."""
    return mejora and {
        'nombre': nombre_de_plano(mejora['chasis'], mejora['modulo']), 'nivel': mejora['nivel']}


def _cobrar_nido(player, x, y):
    """Lo que paga despejar un nido (#940) y lo que dan los extractores, ya guardado. Devuelve todo
    lo que te llevas, como `_ganar`."""
    da = premio_de_nido(player, x, y)
    player.earn(Resource.MONEY.value, Decimal(da['monedas']))
    player.earn(da['material'], Decimal(da['cantidad']))
    if da['plano']:
        player.planos = [*(player.planos or []), da['plano']]
    if da['mejora']:
        aplicar_mejora(da['mejora'])
    player.save(update_fields=['money', 'planos'])
    materiales = _extraer(player)
    materiales[da['material']] = materiales.get(da['material'], 0) + da['cantidad']
    return {
        'nido': True, 'monedas': str(da['monedas']), 'materiales': materiales,
        'plano': _plano_ganado(da['plano']) if da['plano'] else None,
        'mejora': _mejora_ganada(da['mejora']), 'maquina': None}


# ── la conquista rápida (para probar) ────────────────────────────────────────

NOT_A_TESTER = 'Tu cuenta no puede ganar sin jugar'


def _puede_ganar_sin_jugar(user):
    return (settings.GAME_DEBUG_TOOLS or user.is_staff
            or user.get_username() in settings.GAME_TESTERS)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def quick_conquest(request):
    """Dar por ganada la conquista de una celda sin jugarla. Pide `x` e `y`. Paga lo mismo que
    jugarla."""
    if not _puede_ganar_sin_jugar(request.user):
        return Response({'error': NOT_A_TESTER}, status=403)
    x, y, error = _target_coords(request)
    if error:
        return Response({'error': error}, status=400)
    player = _player_for_update(request.user)
    now, _, _ = _tick(player)
    if player.niebla()(x, y):
        return Response({'error': IN_FOG}, status=400)
    if not player.touches_colony(x, y):
        return Response({'error': NOT_ADJACENT}, status=400)
    parcel = _cell(player, x, y)
    if parcel.owner_id is not None:
        return Response({'error': ALREADY_TAKEN}, status=400)
    running = _game_at(player, x, y)
    if running is not None:
        running.resultado, running.terminada_en = ConquistaJugada.PERDIDA, now
        running.save(update_fields=['resultado', 'terminada_en'])
    loot, _, ganado = _ganar(parcel, player, now)
    return Response({
        'botin': str(loot),
        'ganado': ganado,
        'parcel': serialize_parcel(parcel, player),
        'player': serialize_player(player),
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def quick_raid(request):
    """Dar por despejada la zona del nido de la celda `x`, `y` sin jugar la incursión."""
    if not _puede_ganar_sin_jugar(request.user):
        return Response({'error': NOT_A_TESTER}, status=403)
    x, y = _coords(request)
    if x is None:
        return Response({'error': 'Faltan coordenadas'}, status=400)
    player = _player_for_update(request.user)
    now, _, _ = _tick(player)
    seen = player.conocidas()
    mapa, saved, in_range = nidos.a_tiro(player, seen)
    index = mapa.de.get((x, y))
    if index not in in_range:
        return Response({'error': NOT_IN_RANGE}, status=400)
    card = nidos.ficha(player, mapa, saved, index, conocidas=seen, torres=[])
    zone = ZonaDeNiebla.objects.get_or_create(
        planeta=Planeta.de(player), x=card['x'], y=card['y'])[0]
    zone.incursiones.filter(resultado=Incursion.ABIERTA).update(
        resultado=Incursion.PERDIDA, terminada_en=now)
    zone.despejada_en = now
    zone.save(update_fields=['despejada_en'])
    player.recordar(mapa.zonas[index].celdas)
    ganado = _cobrar_nido(player, card['x'], card['y'])
    return Response({'ganado': ganado, 'player': serialize_player(player)})


# ── lo que se construye ──────────────────────────────────────────────────────

BAD_MATERIAL = 'Ese material no existe'
NOT_EMPTY = 'Aquí no cabe nada más'
NO_MONEY = 'No te llegan las monedas'
NOTHING_BUILT = 'Aquí no hay nada que demoler'
NO_PLAN = 'No tienes su plano'
NO_WORKSHOP = 'Tiene que tocar un taller tuyo'
WRONG_MODULE = 'Ese módulo no le sirve a esa máquina'
ALREADY = 'Esa máquina ya lo lleva'
NO_MODULE = 'Aquí no hay ningún módulo'
MAXED = 'Ese módulo ya está al máximo'
NO_FUNDS = 'No te llega para pagarlo'
NOTHING_TO_MOVE = 'Aquí no hay nada que mover'
NO_ROOM = 'Ahí no cabe'
TOO_CLOSE = 'Demasiado cerca de otro taller'
NOT_ITS_WORKSHOP = 'Un módulo no se separa de su taller'


def _extraer(player):
    """Lo que dan los extractores del planeta que se mira al ganar una batalla (§23), ya guardado
    en las reservas. Las monedas no cambian."""
    suyos = player.parcels.filter(planeta=Planeta.de(player)).exclude(extractor='')
    dado = obras.extraido(suyos.values_list('extractor', flat=True), reglas=OBRAS)
    for material, cantidad in dado.items():
        player.earn(material, Decimal(cantidad))
    return dado


def _respuesta_de_obra(player, parcel):
    return Response({
        'parcel': serialize_parcel(parcel, player),
        'player': serialize_player(player),
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def build_extractor(request):
    """Construir un extractor en una celda tuya y vacía. Pide `x`, `y` y `material`."""
    x, y, error = _target_coords(request, request.data)
    if error:
        return Response({'error': error}, status=400)
    material = request.data.get('material')
    if material not in reservas.CLASES:
        return Response({'error': BAD_MATERIAL}, status=400)
    player = _player_for_update(request.user)
    _tick(player)
    parcel = player.celdas().filter(x=x, y=y).first()
    if parcel is None or not obras.se_puede_construir(
            tuya=parcel.owner_id == player.pk, origen=parcel.is_origin,
            con_edificio=bool(parcel.blueprint_id or parcel.covered),
            ocupada=parcel.extractor or parcel.modulo):
        return Response({'error': NOT_EMPTY}, status=400)
    coste = {Resource.MONEY.value: Decimal(OBRAS['extractor']['monedas'])}
    if not player.can_afford(coste):
        return Response({'error': NO_MONEY}, status=400)
    player.spend(coste)
    player.save(update_fields=['money'])
    parcel.extractor = material
    parcel.save(update_fields=['extractor'])
    return _respuesta_de_obra(player, parcel)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def build_module(request):
    """Construir un módulo a nivel 1 en una celda tuya y vacía pegada a un taller (§24). Pide `x`,
    `y` y `modulo`; la máquina es la del taller."""
    x, y, error = _target_coords(request, request.data)
    if error:
        return Response({'error': error}, status=400)
    key = request.data.get('modulo')
    player = _player_for_update(request.user)
    _tick(player)
    parcel = player.celdas().filter(x=x, y=y).first()
    if parcel is None or not obras.se_puede_construir(
            tuya=parcel.owner_id == player.pk, origen=parcel.is_origin,
            con_edificio=bool(parcel.blueprint_id or parcel.covered),
            ocupada=parcel.extractor or parcel.modulo):
        return Response({'error': NOT_EMPTY}, status=400)
    taller = obras.taller_de(
        parcel, player.terreno().filter(blueprint__isnull=False).select_related('blueprint'))
    soldier = taller and Soldier.objects.filter(parcel=taller).first()
    if soldier is None:
        return Response({'error': NO_WORKSHOP}, status=400)
    chasis = soldier.soldier_type.key
    if key not in [one['key'] for one in modulos.sirven(chasis, reglas=MURALLA)]:
        return Response({'error': WRONG_MODULE}, status=400)
    if {'chasis': chasis, 'modulo': key} not in player.planos:
        return Response({'error': NO_PLAN}, status=400)
    if (soldier.modulos or {}).get(key):
        return Response({'error': ALREADY}, status=400)
    coste = {r: Decimal(v) for r, v in obras.coste_de_modulo(key, reglas=OBRAS).items()}
    if not player.can_afford(coste):
        return Response({'error': NO_FUNDS}, status=400)
    player.spend(coste)
    player.save(update_fields=['money'])
    soldier.modulos = {**(soldier.modulos or {}), key: 1}
    soldier.save(update_fields=['modulos'])
    parcel.modulo, parcel.modulo_soldier = key, soldier
    parcel.save(update_fields=['modulo', 'modulo_soldier'])
    return _respuesta_de_obra(player, parcel)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def upgrade_module(request):
    """Subir un nivel el módulo de una celda, con monedas y su material (§24). Pide `x` e `y`."""
    x, y, error = _target_coords(request, request.data)
    if error:
        return Response({'error': error}, status=400)
    player = _player_for_update(request.user)
    _tick(player)
    parcel = player.celdas().filter(x=x, y=y, owner=player).first()
    soldier = parcel.modulo_soldier if parcel is not None and parcel.modulo else None
    nivel = (soldier.modulos or {}).get(parcel.modulo, 0) if soldier else 0
    if not nivel:
        return Response({'error': NO_MODULE}, status=400)
    if nivel >= OBRAS['modulo']['tope']:
        return Response({'error': MAXED}, status=400)
    coste = {r: Decimal(v) for r, v in obras.coste_de_subir(parcel.modulo, nivel, reglas=OBRAS).items()}
    if not player.can_afford(coste):
        return Response({'error': NO_FUNDS}, status=400)
    player.spend(coste)
    player.save(update_fields=['money'])
    soldier.modulos = {**soldier.modulos, parcel.modulo: nivel + 1}
    soldier.save(update_fields=['modulos'])
    return _respuesta_de_obra(player, parcel)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def demolish(request):
    """Demoler lo construido en una celda tuya; vuelve la mitad de lo gastado y el módulo se le
    quita a su máquina. Pide `x` e `y`."""
    x, y, error = _target_coords(request, request.data)
    if error:
        return Response({'error': error}, status=400)
    player = _player_for_update(request.user)
    _tick(player)
    parcel = player.celdas().filter(x=x, y=y, owner=player).first()
    if parcel is None or not (parcel.extractor or parcel.modulo):
        return Response({'error': NOTHING_BUILT}, status=400)
    if parcel.extractor:
        coste = {Resource.MONEY.value: OBRAS['extractor']['monedas']}
    else:
        soldier = parcel.modulo_soldier
        puestos = dict(soldier.modulos or {}) if soldier else {}
        coste = obras.invertido(parcel.modulo, puestos.pop(parcel.modulo, 1), reglas=OBRAS)
        if soldier is not None:
            soldier.modulos = puestos
            soldier.save(update_fields=['modulos'])
    parcel.extractor, parcel.modulo, parcel.modulo_soldier = '', '', None
    parcel.save(update_fields=['extractor', 'modulo', 'modulo_soldier'])
    for recurso, cantidad in coste.items():
        player.earn(recurso, Decimal(obras.devuelve(cantidad)))
    player.save(update_fields=['money'])
    return _respuesta_de_obra(player, parcel)


# Lo que se lleva un edificio al cambiar de celda. La celda se queda con lo suyo: dueño y premio.
LO_QUE_SE_MUDA = ('blueprint_id', 'level', 'stored', 'mejora',
                  'extractor', 'modulo', 'modulo_soldier_id')


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def move_building(request):
    """Mudar gratis lo construido en `x`, `y` a la celda `a_x`, `a_y`, tuya y vacía.

    Un **taller** se muda con sus módulos, cada uno en el mismo sitio a su alrededor, y su 3×3 no
    puede pisar el de otro, tampoco el de los que siguen por encontrar. Un **módulo** solo cambia de
    hueco en su taller. Un **extractor** va a cualquier celda.
    """
    x, y, error = _target_coords(request, request.data)
    if error:
        return Response({'error': error}, status=400)
    a_x, a_y, error = _target_coords(
        request, {'x': request.data.get('a_x'), 'y': request.data.get('a_y')})
    if error:
        return Response({'error': error}, status=400)
    player = _player_for_update(request.user)
    _tick(player)
    mias = {(one.x, one.y): one for one in player.terreno().select_related('blueprint')}
    desde = mias.get((x, y))
    soldier = Soldier.objects.filter(parcel=desde).first() if desde and desde.blueprint_id else None
    if desde is None or not (soldier or desde.extractor or desde.modulo):
        return Response({'error': NOTHING_TO_MOVE}, status=400)
    grupo = [desde]
    if soldier:
        grupo += [one for one in mias.values()
                  if one.modulo and one.modulo_soldier_id == soldier.pk]
    destinos = [mias.get((one.x + a_x - x, one.y + a_y - y)) for one in grupo]
    if not all(one is not None and obras.se_puede_construir(
            tuya=True, origen=one.is_origin,
            con_edificio=one not in grupo and bool(one.blueprint_id or one.covered),
            ocupada=one not in grupo and bool(one.extractor or one.modulo)) for one in destinos):
        return Response({'error': NO_ROOM}, status=400)
    if soldier:
        otros = [cell for cell, one in mias.items() if one.blueprint_id and one is not desde]
        otros += [cell for cell in terrain.cache_map(player.map_seed) if cell not in mias]
        if not obras.lejos_de_talleres(
                (a_x, a_y), otros, separacion=terrain.SEPARACION_DE_TALLERES):
            return Response({'error': TOO_CLOSE}, status=400)
    elif desde.modulo:
        taller = obras.taller_de(destinos[0], mias.values())
        if taller is None or taller.pk != desde.modulo_soldier.parcel_id:
            return Response({'error': NOT_ITS_WORKSHOP}, status=400)

    llevan = [{campo: getattr(one, campo) for campo in LO_QUE_SE_MUDA} for one in grupo]
    for one in grupo:
        one.blueprint_id, one.level, one.stored, one.mejora = None, 0, Decimal('0'), ''
        one.extractor, one.modulo, one.modulo_soldier_id = '', '', None
    for one, lleva in zip(destinos, llevan):
        for campo, valor in lleva.items():
            setattr(one, campo, valor)
    tocadas = {one.pk: one for one in [*grupo, *destinos]}
    for one in tocadas.values():
        one.save(update_fields=LO_QUE_SE_MUDA)
    if soldier:
        soldier.parcel = destinos[0]
        soldier.save(update_fields=['parcel'])
    return Response({
        'parcels': [serialize_parcel(one, player) for one in Parcel.objects.filter(pk__in=tocadas)],
        'player': serialize_player(player),
    })


# ── los módulos y el tirador ─────────────────────────────────────────────────

BAD_MODULE = 'Ese módulo no está guardado'
BAD_MACHINE = 'Esa máquina no es de su chasis'
BAD_BAR = 'Esa mejora no existe'
BAR_FULL = 'Esa mejora ya está al máximo'


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def mount_module(request):
    """Montar un módulo guardado en una máquina de su chasis (#831). Pide `indice`, su sitio en
    `modulos_guardados`, y `soldier`, la máquina. Repetido en la misma, sube de nivel.
    """
    index, target = request.data.get('indice'), request.data.get('soldier')
    player = _player_for_update(request.user)
    kept = list(player.modulos_guardados or [])
    if type(index) is not int or not 0 <= index < len(kept):
        return Response({'error': BAD_MODULE}, status=400)
    premio = kept[index]
    soldier = next((one for one in _maquinas_de(player, premio['chasis']) if one.pk == target), None)
    if soldier is None:
        return Response({'error': BAD_MACHINE}, status=400)
    _montar(soldier, premio)
    _apuntar_montado(player, premio, soldier)
    del kept[index]
    player.modulos_guardados = kept
    player.save(update_fields=['modulos_guardados'])
    body = {'player': serialize_player(player)}
    # Y la celda de la que salió, para que su ficha enseñe la máquina sin esperar a la recarga.
    celda = player.parcels.filter(pk=premio.get('celda')).select_related('planeta').first()
    if celda is not None:
        with player.en(celda.planeta.cuerpo):
            body['parcel'] = serialize_parcel(celda, player)
    return Response(body)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def upgrade_gunner(request):
    """Subir un nivel una barra del tirador, con monedas (#831). Pide `barra`."""
    key = request.data.get('barra')
    player = _player_for_update(request.user)
    _tick(player)
    one = modulos.barra(key, reglas=MURALLA) if isinstance(key, str) else None
    if one is None:
        return Response({'error': BAD_BAR}, status=400)
    level = (player.tirador or {}).get(key, 0)
    if modulos.sube(one, level) >= one.get('max', float('inf')):
        return Response({'error': BAR_FULL}, status=400)
    cost = {Resource.MONEY.value: Decimal(modulos.precio(key, level, reglas=MURALLA))}
    if not player.can_afford(cost):
        return Response({'error': INSUFFICIENT_RESOURCES}, status=400)
    player.spend(cost)
    player.tirador = {**(player.tirador or {}), key: level + 1}
    player.save()
    return Response({'player': serialize_player(player)})


# ── las incursiones ───────────────────────────────────────────────────────


@api_view(['GET'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def list_nests(request):
    """Los nidos a tiro del planeta que se mira."""
    player = _player_for_update(request.user)
    _tick(player)
    return Response(nidos.fichas(player))


def _raid_crew(soldiers, chosen):
    """Qué máquinas te siguen a una incursión: de una a `incursion.ESCOLTA`, del chasis que sea.

    `chosen` son los `id` de los autómatas elegidos (repetido, dos plazas del mismo taller), o
    `None` para que entren los primeros libres. Devuelve `(cuadrilla, error)`.
    """
    free = cuadrilla_libre(soldiers)
    if not free:
        return None, NO_FREE_AUTOMATA
    if chosen is None:
        return free[:incursion.ESCOLTA], None
    if (not isinstance(chosen, list) or not 1 <= len(chosen) <= incursion.ESCOLTA
            or not all(type(one) is int for one in chosen)):
        return None, BAD_ESCORT
    crew = []
    for pk in chosen:
        found = next((one for one in free if one[0].pk == pk), None)
        if found is None:
            return None, BAD_ESCORT
        free.remove(found)
        crew.append(found)
    return crew, None


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def start_raid(request):
    """Empezar una incursión al nido de la zona de la celda `x`, `y`.

    Vas tú y te sigue la `escolta` elegida (ver `_raid_crew`), que queda ocupada hasta que se
    termine. Devuelve la semilla, el nivel, los túneles (cuántos y cuáles ya sellados), si es la
    primera y los autómatas.
    """
    x, y = _coords(request)
    if x is None:
        return Response({'error': 'Faltan coordenadas'}, status=400)

    player = _player_for_update(request.user)
    now, active, soldiers = _tick(player)
    seen = player.conocidas()
    mapa, saved, in_range = nidos.a_tiro(player, seen)
    index = mapa.de.get((x, y))
    if index not in in_range:
        return Response({'error': NOT_IN_RANGE}, status=400)
    card = nidos.ficha(player, mapa, saved, index, conocidas=seen, torres=[])
    zone = ZonaDeNiebla.objects.get_or_create(
        planeta=Planeta.de(player), x=card['x'], y=card['y'])[0]
    running = zone.incursiones.filter(resultado=Incursion.ABIERTA).first()
    if running is not None:
        return Response({'error': RAID_HERE, 'incursion': running.pk}, status=400)

    crew, error = _raid_crew(soldiers, request.data.get('escolta'))
    if error:
        return Response({'error': error}, status=400)

    first = not player.incursiones.filter(resultado=Incursion.GANADA).exists()
    seed = player.map_seed
    raid = Incursion.objects.create(
        player=player, zona=zone, iniciada_en=now,
        semilla=terrain.cell_hash(card['x'] + seed, card['y'] + seed * 13),
        anillo=zonas.anillo(card['x'], card['y']), nivel=card['nivel'], tuneles=card['tuneles'],
        tirador=dict(player.tirador or {}))
    automata = []
    for soldier, stats in crew:
        unit = IncursionAutomata.objects.create(
            incursion=raid, soldier=soldier, modulos=dict(soldier.modulos or {}))
        automata.append({
            'id': unit.pk, 'soldier': soldier.pk, 'chasis': soldier.soldier_type.key,
            'nombre': soldier.soldier_type.name, 'nivel': soldier.level, **stats})

    return Response({
        'incursion': raid.pk, 'x': card['x'], 'y': card['y'], 'semilla': raid.semilla,
        'nivel': raid.nivel, 'tuneles': raid.tuneles, 'sellados': zone.sellados,
        'primera': first, 'pista': card['pista'], 'automatas': automata,
        'tirador': modulos.tirador_a_pie(player.tirador, reglas=MURALLA),
        'player': serialize_player(player, active),
    }, status=201)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def finish_raid(request):
    """Entregar una incursión. Pide `incursion`, `ganada`, `sellados` (todos los túneles sellados,
    también los de antes), `duracion` y `caidos` (los `id` de autómata que dio `start_raid`).

    Ganada, la zona queda despejada y vista, y paga (`ganado`, ver `_cobrar_nido`). Perdida o retirada, guarda los túneles sellados y los
    caídos se averían, como en la muralla.
    """
    raid_id, won = request.data.get('incursion'), request.data.get('ganada')
    if type(raid_id) is not int or type(won) is not bool:
        return Response({'error': 'Faltan la incursión y si está ganada'}, status=400)

    player = _player_for_update(request.user)
    now, _, _ = _tick(player)
    raid = player.incursiones.filter(
        pk=raid_id, resultado=Incursion.ABIERTA).select_related('zona__planeta').first()
    if raid is None:
        return Response({'error': NO_RAID}, status=400)

    units = {unit.pk: unit for unit in raid.automatas.all()}
    result = incursion.revisar(
        sellados=request.data.get('sellados'), antes=raid.zona.sellados, ganada=won,
        tuneles=raid.tuneles, duracion=request.data.get('duracion'),
        caidos=request.data.get('caidos', []), automatas=units,
        transcurrido=(now - raid.iniciada_en).total_seconds(), reglas=INCURSION)
    if isinstance(result, incursion.Rechazo):
        _apunta_rechazo(raid, result.motivo, request)
        return Response({'error': RAID_REFUSED[result.motivo]}, status=400)

    raid.resultado = Incursion.GANADA if won else Incursion.PERDIDA
    raid.terminada_en = now
    raid.detalle = _detalle(request, raid.detalle, (now - raid.iniciada_en).total_seconds())
    raid.duracion = _duracion_sabida(result.duracion, raid.detalle)
    raid.save(update_fields=['resultado', 'terminada_en', 'duracion', 'detalle'])

    raid.zona.sellados = result.sellados
    if won:
        raid.zona.despejada_en = now
    raid.zona.save(update_fields=['sellados', 'despejada_en'])

    repair = _repair_seconds(player, raid.anillo)
    ganado = None
    if won:
        with player.en(raid.zona.planeta.cuerpo):
            mapa = player.reparto()
            player.recordar(mapa.zonas[mapa.de[raid.zona.x, raid.zona.y]].celdas)
            ganado = _cobrar_nido(player, raid.zona.x, raid.zona.y)
    else:
        for pk in result.caidos:
            _averiar(units[pk], repair, now)

    return Response({
        'ganada': won,
        'ganado': ganado,
        'sellados': result.sellados,
        'averia_segundos': repair,
        'player': serialize_player(player, player.active_parcels()),
    })


# ── el saqueo ─────────────────────────────────────────────────────────────


def _loot_crew(soldiers, chosen):
    """Quién sale a un saqueo: tú y hasta `saqueo.ESCOLTA` más, como en la incursión (`chosen`, ver
    `_raid_crew`). Sin un Trípode libre se sale igual, con uno de repuesto que no es de la colonia:
    `(None, estadísticas)`. Devuelve `(cuadrilla, error)`.
    """
    free = cuadrilla_libre(soldiers)
    leader = next((one for one in free if one[0].soldier_type.key == saqueo.LIDER), None)
    if leader is None:
        base = SoldierType.objects.get(key=saqueo.LIDER)
        leader = (None, muralla.estadisticas(base.key, reglas=MURALLA))
    else:
        free.remove(leader)
    if chosen is None:
        return [leader, *free[:saqueo.ESCOLTA]], None
    if (not isinstance(chosen, list) or len(chosen) > saqueo.ESCOLTA
            or not all(type(one) is int for one in chosen)):
        return None, BAD_ESCORT
    crew = [leader]
    for pk in chosen:
        found = next((one for one in free if one[0].pk == pk), None)
        if found is None:
            return None, BAD_ESCORT
        free.remove(found)
        crew.append(found)
    return crew, None


def _paga_de_saqueo(player):
    """La vara con la que se mide lo que paga un saqueo: la mejora más barata que le queda al
    tirador, que es en lo único que se gastan las monedas."""
    niveles = player.tirador or {}
    precios = [modulos.precio(one['key'], niveles.get(one['key'], 0), reglas=MURALLA)
               for one in modulos.barras(reglas=MURALLA)]
    return min(precios)


def _loot_runs(player):
    """Los tres destinos de ahora, con su nivel, que sale de lo lejos que llega la colonia, y lo que
    vale cada veta."""
    hechos = player.saqueos.filter(
        planeta=Planeta.de(player)).exclude(resultado=Saqueo.ABIERTO).count()
    money = _paga_de_saqueo(player)
    lejos = max((terrain.cell_ring(x, y) for x, y in player.cells_held()), default=1)
    out = saqueo.destinos(
        semilla=player.map_seed, cuerpo=player.cuerpo_actual, hechos=hechos,
        clases=reservas.CLASES, reglas=SAQUEO)
    for one in out:
        one['nivel'] = saqueo.nivel(lejos, arriba=one['arriba'], reglas=SAQUEO)
        one['valores'] = saqueo.valores(
            one, nivel=one['nivel'], mejora_monedas=money, mejora_material=0, reglas=SAQUEO)
    return out


def _first_runs(player):
    """Si todavía se dan consejos: en los dos primeros viajes de los que se vuelve."""
    return player.saqueos.filter(resultado=Saqueo.GANADO).count() < 2


@api_view(['GET'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def list_loot_runs(request):
    """Los tres destinos, para la `escolta` que se dice (`?escolta=1,2`; vacía, solo tú)."""
    player = _player_for_update(request.user)
    _, _, soldiers = _tick(player)
    asked = request.query_params.get('escolta')
    chosen = None
    if asked is not None:
        chosen = [int(one) for one in asked.split(',') if one.isdigit()]
    crew, error = _loot_crew(soldiers, chosen)
    if error:
        crew, _ = _loot_crew(soldiers, None)
    return Response({
        'repuesto': crew[0][0] is None,
        'destinos': [
            {
                'recurso': one['recurso'], 'tipo': one['tipo'], 'arriba': one['arriba'],
                'nivel': one['nivel'],
                'nombre': SAQUEO['tipos'][one['tipo']]['nombre'],
                'lema': SAQUEO['tipos'][one['tipo']]['lema'],
                'monedas': sum(one['valores']['monedas']),
                'material': sum(one['valores']['material']),
            }
            for one in _loot_runs(player)
        ],
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def start_loot_run(request):
    """Salir de saqueo al `destino` (0 a 2), con la `escolta` elegida (ver `_loot_crew`). No cuesta
    nada y no hay límite de veces.
    """
    index = request.data.get('destino')
    if type(index) is not int or not 0 <= index < 3:
        return Response({'error': 'Falta el destino'}, status=400)

    player = _player_for_update(request.user)
    now, active, soldiers = _tick(player)
    running = player.saqueos.filter(resultado=Saqueo.ABIERTO).first()
    if running is not None:
        return Response({'error': RUN_OPEN, 'saqueo': running.pk}, status=400)
    crew, error = _loot_crew(soldiers, request.data.get('escolta'))
    if error:
        return Response({'error': error}, status=400)

    target = _loot_runs(player)[index]
    run = Saqueo.objects.create(
        player=player, planeta=Planeta.de(player), iniciada_en=now, semilla=target['semilla'],
        tipo=target['tipo'], recurso=target['recurso'], nivel=target['nivel'],
        valores=target['valores'], tirador=dict(player.tirador or {}))
    automata = []
    for soldier, stats in crew:
        if soldier is None:
            automata.append(
                {'id': 0, 'chasis': saqueo.LIDER, 'nombre': 'Trípode', 'nivel': 1, **stats})
            continue
        unit = SaqueoAutomata.objects.create(
            saqueo=run, soldier=soldier, modulos=dict(soldier.modulos or {}))
        automata.append({
            'id': unit.pk, 'soldier': soldier.pk, 'chasis': soldier.soldier_type.key,
            'nombre': soldier.soldier_type.name, 'nivel': soldier.level, **stats})

    return Response({
        'saqueo': run.pk, 'semilla': run.semilla, 'tipo': run.tipo, 'recurso': run.recurso,
        'nivel': run.nivel, **run.valores, 'pica': SAQUEO['pica'], 'salva': SAQUEO['salva'],
        'pleno': SAQUEO['pleno'], 'primeros': _first_runs(player), 'automatas': automata,
        'player': serialize_player(player, active),
    }, status=201)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def finish_loot_run(request):
    """Volver de un saqueo. Pide `saqueo`, `fin` (`ganas`, `caes` o `retirada`), `picado` (cuánto de
    cada veta), `monedas` y `material` (lo que había en la bodega), `duracion` y `caidos` (los `id`
    de autómata que dio `start_loot_run`).

    El botín va a la cartera y a los materiales. Los caídos se averían.
    """
    run_id = request.data.get('saqueo')
    if type(run_id) is not int:
        return Response({'error': 'Falta el saqueo'}, status=400)

    player = _player_for_update(request.user)
    now, _, _ = _tick(player)
    run = player.saqueos.filter(
        pk=run_id, resultado=Saqueo.ABIERTO).select_related('planeta').first()
    if run is None:
        return Response({'error': NO_RUN}, status=400)

    units = {unit.pk: unit for unit in run.automatas.all()}
    fallen = request.data.get('caidos', [])
    # El de repuesto (id 0) no es de la colonia: no se avería.
    if isinstance(fallen, list):
        fallen = [one for one in fallen if one != 0]
    result = saqueo.revisar(
        fin=request.data.get('fin'), picado=request.data.get('picado'),
        monedas=request.data.get('monedas'), material=request.data.get('material'),
        duracion=request.data.get('duracion'), caidos=fallen, automatas=units,
        transcurrido=(now - run.iniciada_en).total_seconds(), valores=run.valores, reglas=SAQUEO)
    if isinstance(result, saqueo.Rechazo):
        _apunta_rechazo(run, result.motivo, request)
        return Response({'error': RUN_REFUSED[result.motivo]}, status=400)

    player.earn(Resource.MONEY, Decimal(result.monedas))
    # Los materiales no tienen techo (`docs/diseno.md` §23): entra todo lo que se traía.
    stored = result.material if run.recurso != saqueo.MONEDAS else 0
    if stored:
        player.earn(run.recurso, Decimal(stored))
    player.save(update_fields=['money'])
    if request.data.get('fin') == saqueo.GANAS:
        with player.en(run.planeta.cuerpo):
            _extraer(player)

    run.resultado = Saqueo.GANADO if request.data.get('fin') == saqueo.GANAS else Saqueo.PERDIDO
    run.terminada_en = now
    run.detalle = _detalle(request, run.detalle, (now - run.iniciada_en).total_seconds())
    run.duracion = _duracion_sabida(result.duracion, run.detalle)
    run.vetas = result.vetas
    run.monedas = result.monedas
    run.material = stored
    run.save(update_fields=[
        'resultado', 'terminada_en', 'duracion', 'vetas', 'monedas', 'material', 'detalle'])

    repair = _repair_seconds(player, run.nivel)
    for pk in result.caidos:
        _averiar(units[pk], repair, now)

    return Response({
        'botin': {
            'monedas': result.monedas, 'recurso': run.recurso, 'material': stored,
            'perdido': result.perdido, 'extra': result.extra, 'vetas': result.vetas,
            'pleno': result.pleno,
        },
        'averia_segundos': repair,
        'player': serialize_player(player, player.active_parcels()),
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def set_on_foot(request):
    """El interruptor «Conquistas a pie» de los ajustes: `activas`. Es de cada partida."""
    wanted = request.data.get('activas')
    if type(wanted) is not bool:
        return Response({'error': 'Falta si se encienden'}, status=400)
    player = _player_for_update(request.user)
    _tick(player)
    if player.conquistas_a_pie != wanted:
        player.conquistas_a_pie = wanted
        player.save(update_fields=['conquistas_a_pie'])
    return Response({'player': serialize_player(player)})


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def list_soldier_types(request):
    return Response([serialize_soldier_type(t) for t in SoldierType.objects.all()])


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def set_tutorial(request):
    """Guardar en la cuenta si se enseña el tutorial: `{"activo": true|false}`.

    `true` es «Sí» y «Volver a ver»; `false` es «No», cerrarlo y terminarlo.
    """
    active = request.data.get('activo')
    if not isinstance(active, bool):
        return Response({'error': 'Falta «activo»: verdadero o falso'}, status=400)

    player = _player_for_update(request.user)
    Cuenta.poner_tutorial(request.user.pk, Cuenta.TUTORIAL_SI if active else Cuenta.TUTORIAL_NO)
    _, parcels, soldiers = _tick(player)
    return Response({'player': serialize_player(player, parcels, soldiers)})


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def reset_game(request):
    """Empezar de nuevo: la colonia se borra y se vuelve a aterrizar.

    ### Qué se borra y qué no

    Se borra **la partida**, no la cuenta. El usuario, su contraseña y sus tokens siguen valiendo:
    lo que desaparece es todo lo que la partida ha producido —las celdas conquistadas con sus
    edificios y sus obras, los autómatas y el historial de experiencia— y el jugador
    vuelve a salir con lo mismo que sale una cuenta recién registrada. Reutiliza `bootstrap_colony`
    a propósito: si el aterrizaje cambia algún día, el reinicio cambia con él sin que nadie se
    acuerde de tocar dos sitios.

    ### El mundo también se cura

    Las celdas que no son de nadie guardan una cosa: el daño de una obra que no llegó a tomarlas,
    que se cura solo con el tiempo. Se pone a cero aquí. Sin eso, una partida nueva empezaría con
    un rastro de la anterior —celdas medio machacadas, más baratas de tomar de lo que su terreno
    dice— y «volver a empezar» tiene que significar el mismo mapa que la primera vez. No se borran
    las filas, se les quita el daño: son casi todas del mundo generado y volverían a nacer iguales.

    ### Por qué no hay confirmación aquí

    La confirmación es del cliente y es de dos pasos; ver `HelpPanel`. Este extremo hace lo que se
    le pide sin preguntar, que es lo que se espera de una API — pero por eso mismo es POST y nunca
    GET: nada que borre una partida puede viajar en un enlace.
    """
    player = _player_for_update(request.user)

    # Las celdas de este mundo entero, no solo las conquistadas: con ellas caen los
    # edificios, las obras y los autómatas que viven dentro de su celda (`Soldier.parcel`, en
    # cascada), **y el daño del suelo libre**, que antes había que curar a mano porque las celdas
    # libres eran de todos. Ahora son de esta partida y se van con ella: empezar de nuevo es
    # empezar con el planeta intacto, que es lo que «volver a empezar» tiene que significar.
    Parcel.objects.filter(planeta__partida=player).delete()
    # Los planetas se borran y el primero se crea de nuevo al leerlo.
    Planeta.objects.filter(partida=player).delete()
    Expedicion.objects.filter(partida=player).delete()
    player.mirando = planeta.MARTE
    # Y la foto de la última visita: una partida recién empezada no tiene parte que dar.
    Visita.objects.filter(partida=player).delete()

    # Los valores de salida se leen del modelo, no se copian aquí: son la definición de «cuenta
    # nueva», y dos sitios que dicen con cuánto dinero se empieza acaban discrepando.
    fields = Player._meta
    player.money = fields.get_field('money').default
    player.de_perforadoras = Decimal('0')
    player.unlocked = []
    player.modulos_guardados = []
    player.planos = []
    player.tirador = {}
    player.escuadra = {}
    player.xp = 0
    player.colonos = 0
    player.colonos_con_casa = 0
    player.last_tick_at = timezone.now()
    player.save()

    bootstrap_colony(player)
    # Quien empezó el tutorial ya lo ha visto: en la partida nueva no vuelve solo.
    Cuenta.objects.filter(user=request.user, tutorial=Cuenta.TUTORIAL_SI).update(
        tutorial=Cuenta.TUTORIAL_NO)

    return Response({'player': serialize_player(player)})
