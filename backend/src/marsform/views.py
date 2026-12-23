import uuid
from collections import Counter
from datetime import timedelta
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

from . import arena as arena_engine
from . import operations as works_engine
from . import siege as siege_engine
from . import support
from . import terrain
from .bootstrap import bootstrap_colony, needs_bootstrap
from .models import (
    BuildingBlueprint, BuildingKind, Operation, OperationUnit, Parcel, Player, Resource, Robot,
    Siege, SiegeUnit, Soldier, SoldierType,
)
from . import brigade
from .serializers import (
    blueprint_levels, serialize_blueprint, serialize_briefing, serialize_game, serialize_operation,
    serialize_parcel, serialize_player, serialize_robot, serialize_siege, serialize_soldier_type,
    serialize_unit,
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
BURIED = 'Esto no se construye: está enterrado por el mapa, y se consigue tomando su celda'
# Lo que se contesta a quien pide una fábrica cuyo chasis todavía no ha desenterrado. Nombra la
# causa y el remedio, porque las dos están en el mapa.
NOT_LEARNED = ('Todavía no sabes construir esto: hace falta la máquina que lo consume, y está '
               'enterrada ahí fuera.')
NO_HARVESTER = ('Cobrar es ir al banco. Para cobrarlos todos de una vez hace falta un recolector, '
                'y hay uno enterrado ahí fuera.')
NO_WORK = 'Aquí no hay ninguna obra'
# Lo que contesta una ruta de depuración cuando el servidor no las concede. Ver `_instant`.
NO_DEBUG = 'Las herramientas de depuración están apagadas en este servidor'
# Lo que se contesta a quien pide «deja una sola» cuando ya hay una sola. No es un error de verdad
# —el estado que pedía ya es el que hay— pero contestarlo evita que el panel se redibuje por nada.
ONLY_ONE_LEFT = 'Ya solo hay una de ésas en esta obra'
# Lo que se contesta a quien pide un edificio del tower defence en una partida de obras. Nombra la
# razón y no la mecánica: lo que le importa al jugador es que ahí no haría nada.
WRONG_MODE_SIEGE_ONLY = ('Esto solo sirve en un asedio, y esta colonia conquista con obras: aquí no '
                         'haría nada.')
# ── las cocheras ─────────────────────────────────────────────────────────────
#
# Una cochera no es un edificio suelto: es **un trozo del taller al que se pega**. Así que se
# construye tocando uno, se muda con él y solo da plaza a ése. Los tres mensajes dicen la misma
# regla desde los tres sitios donde se puede romper. Ver `models.Parcel.attached_to`.
GARAGE_NEEDS_HOST = ('Una cochera es parte de un taller: tiene que tocar uno. Ponla en una casilla '
                     'pegada al taller cuyas máquinas quieras doblar.')
GARAGE_NOT_TOUCHING = 'Esa casilla no toca ese taller'
NOT_A_GARAGE = 'Eso no es una cochera'
NOT_A_WORKSHOP = 'Eso no es un taller'
GARAGE_LEAVES_HOST = ('Una cochera no se separa de su taller. Muévela a otra casilla pegada a él, o '
                      'muda el taller y se irá con él.')
# Lo que se contesta cuando el bloque no cabe. Nombra **qué** falta, porque las dos causas se
# arreglan de formas distintas: conquistar, o hacer sitio.
NO_ROOM_FOR_BLOCK = ('Ahí no cabe el taller con sus {count}: hacen falta las casillas de alrededor, '
                     'libres y tuyas.')
ANNEXE_WORKING = 'Una de sus cocheras está en obra. Espera a que termine y se mudan juntas.'
# ── la arena y el autómata ───────────────────────────────────────────────────
NO_ROBOT = ('Todavía no tienes autómata. Se construye su taller —La Fragua, de 2×2 casillas— y sale '
            'de él.')
NO_ARENA = ('Aquí no hay nada que pelear: esta celda se toma con una obra. Las arenas son las celdas '
            'que esconden algo — un hallazgo o un cofre.')
IS_ARENA = ('Esta celda esconde algo y se toma **peleando**, no trabajando: entra con tu autómata.')
COVERED_GROUND = 'Esa casilla es el patio de un edificio grande'
NO_ROOM_FOR_FOOTPRINT = ('Este edificio ocupa {side}×{side} casillas y no caben: hacen falta las de '
                         'la derecha y las de abajo, libres y tuyas.')
PART_AT_TOP = 'Esa pieza ya está al tope'
NO_SUCH_PART = 'Esa pieza no existe'
BAD_NAME = 'El nombre no puede estar vacío'
# ── abrir muchas obras de una vez ────────────────────────────────────────────
#
# Un tope al tamaño de la petición. No es por rendimiento —cada celda es una consulta corta— es
# porque una lista sin tope es una puerta abierta: la marca la hace el jugador con el ratón y
# cincuenta es más de lo que cabe en la pantalla del mapa a cualquier zoom.
MANY_CAP = 50
TOO_MANY_CELLS = 'Demasiadas celdas de una vez: el tope son {n}'
NO_SWEEP = ('No hay por dónde barrer desde ahí: hace falta una celda libre pegada a tu colonia y '
            'una máquina libre de lo que pida.')
NO_SUCH_SLOT = 'Esa ranura de partida no existe'
NO_SUCH_GAME = 'En esa ranura no hay ninguna partida'
ONE_SIEGE = 'Ya tienes un asedio en marcha. Termínalo o abandónalo antes de empezar otro.'
NOT_ADJACENT = (
    'Esa celda no toca tu ciudad. La muralla encierra un solo recinto, así que solo puedes '
    'conquistar terreno pegado a lo que ya tienes (las diagonales cuentan).'
)
# ── los dos modelos de conquista ─────────────────────────────────────────────
#
# `GAME_CONQUEST_MODE` decide **por qué puerta se entra**, y nada más: los dos modelos siguen
# enteros en el código. Lo que se contesta al llamar a la puerta cerrada es un 409 y una frase que
# dice qué se juega aquí: un 404 haría pensar que el extremo no existe, y existe.
WRONG_MODE_SIEGE = ('Esta colonia conquista con obras, no con asedios. Abre una obra en la celda '
                    '(GAME_CONQUEST_MODE=siege devuelve el tower defence).')
WRONG_MODE_WORKS = ('Esta colonia conquista con asedios. Inicia el asedio de la celda '
                    '(GAME_CONQUEST_MODE=operations devuelve las obras).')
NO_OPERATION = 'Aquí no hay ninguna obra de conquista'
TOO_MANY_FRONTS = ('Ya tienes {n} obras abiertas, que son todas las que la brigada puede atender. '
                   'Termina una o abandónala.')
# Lo que se contesta a quien intenta abrir una obra sin poder poner **una máquina de cada oficio
# que la celda pide**. Nombra los chasis que faltan, porque el remedio es distinto según cuál sea:
# si no lo tienes, está enterrado ahí fuera; si lo tienes, está ocupado en otro frente.
NO_CREW = ('Esta obra pide {trades} y no tienes plaza libre de {each}. Trae una máquina de vuelta '
           'de otro frente, o sube el taller para tener más plazas.')
NO_SLOTS = 'Esa máquina no tiene plazas libres: las tiene todas fuera'
NOT_ON_SITE = 'Esa máquina no está en esta obra'
OPERATION_HERE = 'Ya tienes una obra abierta en esa celda'


def conquest_mode():
    """Cómo se conquista en este servidor: `operations` u `siege`."""
    return settings.GAME_CONQUEST_MODE


def is_origin(x, y):
    return (x, y) == tuple(settings.GAME_ORIGIN)


def _coords(request):
    try:
        return int(request.data.get('x')), int(request.data.get('y'))
    except (TypeError, ValueError):
        return None, None


def _active_player(user):
    """**La partida que esta cuenta está jugando.** El embudo por el que pasa todo.

    Con tres ranuras por cuenta (ver `models.Player`), «el jugador» dejó de ser una fila y pasó a ser
    una elección. Se resuelve **aquí y en un solo sitio**, y por eso las cincuenta vistas que hacen
    `_player_for_update(request.user)` no han tenido que cambiar ni una línea: la pregunta que hacen
    —dame mi colonia— sigue teniendo una respuesta.

    Y es tolerante a propósito. Si no hay ninguna marcada —una cuenta vieja, una partida borrada— se
    coge la de la ranura más baja y se marca; si no hay ninguna, se crea la 1. Un servidor que
    contesta 400 «elige una partida» a cada petición es un servidor en el que un dato raro se
    convierte en una pantalla vacía.
    """
    player = (Player.objects.filter(user=user, active=True).order_by('slot').first()
              or Player.objects.filter(user=user).order_by('slot').first())
    if player is None:
        return Player.objects.create(user=user, slot=1, active=True)
    if not player.active:
        Player.objects.filter(pk=player.pk).update(active=True)
        player.active = True
    return player


def _player_for_update(user):
    """Lock the player row: every action reads and writes balances, so two requests
    landing at once must not both spend or collect the same resources."""
    player = _active_player(user)
    return Player.objects.select_for_update().get(pk=player.pk)


def _tick(player):
    """Advance the colony to now - finish works, fill storage - and persist.

    Las obras se cierran **antes** de leer las parcelas activas, y ese orden importa: un banco que
    terminó hace media hora tiene que estar en la lista para que se cuente lo que ha producido, y
    para que la respuesta no enseñe una obra que ya no existe.
    """
    now = timezone.now()
    player.finish_works(now)
    # **Las obras de conquista, antes de leer las parcelas.** Una obra que ha terminado captura su
    # celda, y si esa celda escondía un edificio lo levanta con nivel 1: leyendo las parcelas
    # después, ese edificio ya cuenta en el caudal de esta misma respuesta. Es el mismo orden y por
    # el mismo motivo que las obras de construcción de la línea de arriba.
    _advance_operations(player, now)
    parcels = player.active_parcels()
    # Y si hay una Fragua en pie y todavía no hay autómata, sale de ella. Va aquí y no en el momento
    # de construir porque una obra termina **en un tick**, no en una petición: el jugador pulsa
    # «construir» y se va, y quien encuentra el taller acabado es la siguiente sincronización.
    _raise_robot(player, parcels)
    soldiers = player.soldiers(parcels)
    touched = player.advance(now, parcels)
    for parcel in touched:
        parcel.save(update_fields=['stored'])
    player.save()
    return now, parcels, soldiers


def _raise_robot(player, parcels):
    """Saca al autómata de La Fragua, si hay taller y no hay autómata.

    Convergente como el aterrizaje (`bootstrap_colony`): se llama en cada tick y tiene que acabar
    siempre en el mismo sitio —un autómata, en el taller— en vez de sacar otro cada vez.

    Si la Fragua se muda, el autómata se queda con ella: la celda se reengancha aquí, que es más
    simple que acordarse de tocarlo en `relocate_building` y no puede desincronizarse.
    """
    forge = next((parcel for parcel in parcels
                  if parcel.blueprint_id and parcel.blueprint.key == support.FORGE
                  and parcel.level >= 1), None)
    if forge is None:
        return None
    robot = getattr(player, 'robot', None)
    if robot is None:
        return Robot.objects.create(player=player, parcel=forge)
    if robot.parcel_id != forge.pk:
        robot.parcel = forge
        robot.save(update_fields=['parcel'])
    return robot


def _advance_operations(player, now):
    """Contar el trabajo de todas las obras abiertas, y cerrar las que hayan terminado.

    Cuelga del tick y no de un extremo propio, y eso es la mitad del diseño: una obra avanza
    **con el reloj**, no cuando el jugador mira. Así que cualquier petición la pone al día — igual
    que la producción de la colonia — y cerrar la pestaña a mitad de obra no pierde nada ni regala
    nada. `Operation.advance` es idempotente respecto a cada cuánto se llame, que es lo que hace
    esto seguro de colgar aquí.

    Devuelve las celdas tomadas, para que quien quiera pueda contarlas en su respuesta.
    """
    taken = []
    for operation in player.operations.filter(
            outcome=Operation.ACTIVE).select_related('parcel'):
        finished = operation.advance(now)
        if not finished:
            operation.save(update_fields=['progress', 'lost', 'setbacks', 'advanced_at'])
            # Y las máquinas que ya han hecho su fase se van a casa solas. Va aquí y no dentro de
            # `advance` porque `advance` solo cuenta: esto mueve la brigada, y quien mueve cosas es
            # el tick. Ver `Operation.release_done`.
            _recycle(player, operation, operation.release_done(), now)
            continue
        # Las máquinas vuelven a casa antes de cobrar: si la celda que se toma es la de un chasis
        # enterrado, `_take_cell` crea un `Soldier` nuevo ahí, y dejar plazas ocupadas por una obra
        # cerrada haría que el parque contara como fuera de casa a máquinas que ya han vuelto.
        #
        # Y si era de un barrido, **se quedan en el área**: ver `_recycle`.
        leaving = [unit.soldier for unit in operation.units.select_related(
            'soldier__parcel__blueprint__soldier_type')]
        operation.units.all().delete()
        _recycle(player, operation, leaving, now)
        # **¿Toca la ciudad?** Si no, la obra se queda hecha y esperando.
        #
        # Es la regla que hace posible un barrido: el área se trabaja entera y a la vez, así que una
        # celda del interior puede acabar antes que la que la une a la muralla — y una celda suelta
        # no se puede anexionar, porque la colonia es un recinto. Se queda con el trabajo hecho y sin
        # nadie dentro (las máquinas ya se han ido arriba), y `_settle_waiting` la cierra en cuanto
        # una vecina le abre camino.
        if not player.touches_colony(operation.parcel.x, operation.parcel.y):
            operation.waiting = True
            operation.save(update_fields=['progress', 'lost', 'setbacks', 'advanced_at', 'waiting'])
            continue
        operation.outcome = Operation.WON
        operation.finished_at = now
        # Y deja de esperar, si esperaba: la vuelta anterior pudo dejarla hecha sin por dónde entrar,
        # y ahora entra. Sin esto la obra se cerraba con la bandera puesta y `_settle_waiting` la
        # volvía a mirar para siempre.
        operation.waiting = False
        operation.save()
        _take_cell(operation.parcel, player, now)
        operation.parcel.save()
        taken.append(operation.parcel)

    # Y las que estaban esperando: una celda del interior de un barrido puede acabar antes que la que
    # la conecta con la ciudad. En cascada, porque anexionar una conecta a la siguiente.
    taken.extend(_settle_waiting(player, now))
    return taken


def _recycle(player, operation, freed, now):
    """Las máquinas que se liberan de una celda **se quedan en su barrido**, si hacen falta.

    > «Las unidades que se vayan liberando de celdas ya construidas se asignarán automáticamente a
    > otras que las necesiten de la misma área, si es que las necesitan (y si no, pues ya quedan
    > liberadas del todo).»

    Dos formas de liberarse: la celda termina, o la fase de esa máquina termina y aquí ya no hace
    nada (`Operation.release_done`). En las dos, si otra celda del mismo área pide su oficio y le
    queda trabajo, se va allí sin pasar por casa.

    Y si nadie la necesita, no se hace nada: queda libre de verdad y el jugador la manda donde quiera.
    Que es la otra mitad de la frase, y la que evita que un barrido secuestre la brigada hasta el
    final.

    Fuera de un barrido no hace nada: una obra suelta no tiene con quién compartir.
    """
    if not freed or operation.batch is None:
        return 0
    others = list(player.operations.filter(outcome=Operation.ACTIVE, batch=operation.batch)
                  .exclude(pk=operation.pk).select_related('parcel'))
    if not others:
        return 0
    # De dentro hacia fuera, como todo reparto de un barrido: las celdas de la muralla desbloquean
    # a las de detrás. Y las que esperan no cuentan: su trabajo ya está hecho.
    others.sort(key=lambda other: (other.parcel.ring, other.parcel.x, other.parcel.y))
    moved = 0
    for soldier in freed:
        kind = soldier.soldier_type
        if kind is None:
            continue
        for other in others:
            if other.waiting:
                continue
            if kind.role not in set(other.roles_left()):
                continue
            OperationUnit.objects.create(operation=other, soldier=soldier, joined_at=now)
            moved += 1
            break
    return moved


def _settle_waiting(player, now):
    """Anexionar las obras **acabadas y en espera** que ya toquen la colonia, en cascada.

    Una celda del interior de un barrido puede terminar su trabajo antes que la vecina que la une a
    la muralla, y la colonia es un solo recinto: no se puede anexionar un trozo suelto. Así que la
    obra se queda hecha, esperando, y esto la cierra en cuanto tiene por dónde entrar.

    En bucle porque cada anexión abre camino a la siguiente: con un área en fila, la primera vuelta
    coge la que toca la ciudad y la última coge la punta. Termina siempre — cada vuelta cierra al
    menos una o para.
    """
    taken = []
    moved = True
    while moved:
        moved = False
        for operation in player.operations.filter(
                outcome=Operation.ACTIVE, waiting=True).select_related('parcel'):
            if not player.touches_colony(operation.parcel.x, operation.parcel.y):
                continue
            operation.outcome = Operation.WON
            operation.finished_at = now
            operation.waiting = False
            operation.save()
            _take_cell(operation.parcel, player, now)
            operation.parcel.save()
            taken.append(operation.parcel)
            moved = True
    return taken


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
    for parcel in player.parcels.select_related('blueprint').all():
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
        # Las obras de conquista, que están **fuera** de la colonia: son las celdas que se están
        # tomando ahora mismo, y en un mapa de «cómo voy» son la mitad de la respuesta.
        'fronts': [[operation.parcel.x, operation.parcel.y]
                   for operation in player.operations.filter(outcome=Operation.ACTIVE)
                   .select_related('parcel')],
        'radius': settings.GAME_WORLD_RADIUS,
        'owned': len(cells),
        'total': (2 * settings.GAME_WORLD_RADIUS + 1) ** 2,
    })


@api_view(['GET'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def get_brigade(request):
    """**El cuello de botella de la brigada**: qué oficio se come tu obra y qué lo arregla.

    > «Para que el usuario tenga idea de cómo está de balanceado y tal su partida… ¿se te ocurre
    > alguna manera de que pueda ver qué es lo más sensato invertir?»

    ### Por qué ésta y no una tabla de amortización

    La versión obvia —ordenar las compras por lo que tardan en pagarse— se midió antes de escribir
    nada, y sale **aburrida**: en la colonia que preguntó, levantar otro banco se amortiza en 0,97 h y
    todas las subidas de banco en 1,67 h. Siempre gana «otro banco». Eso ya se sabe, está escrito en
    la sección 13 de `docs/edificios-y-obra.md`, y no es una decisión.

    La decisión de verdad aparece al **partir la obra de tu frontera por oficios**, porque cada fase
    la trabaja su oficio y nadie más (ver `operations.machine_yield`, que devuelve cero fuera de su
    fase). En esa misma colonia: la Remachadora iba por serie 6 con el Trípode en 14, y se comía el
    19 % de cada obra profunda. Nada en la pantalla lo decía.

    ### Qué se manda

    Una fila por oficio de la celda de referencia, con lo que aporta y **lo que costaría mejorarlo**:

    * `share` y `hours` — cuánto de la obra es suyo. Es el orden en el que hay que mirar.
    * `garage` — lo que cuesta la siguiente cochera de ese taller y los segundos que ahorra.
    * `level_up` — lo mismo para el siguiente nivel del taller.
    * `per_coin` — segundos ahorrados por cada mil monedas, que es lo único que permite comparar dos
      compras de precio distinto. De aquí sale el titular del panel.

    Y la referencia es **el anillo siguiente al que has alcanzado**, con la celda de defensa mediana
    de ese anillo: la obra que vas a hacer, no una hipotética. Con la celda más blanda el panel
    aconsejaría sobre un caso que no vuelve a repetirse.
    """
    player = _active_player(request.user)
    if player is None:
        return Response({'error': NO_GAME}, status=400)
    now, active, soldiers = _tick(player)

    ring = _reference_ring(player, active)
    cell = _median_cell(ring)
    return Response(brigade.report(player, soldiers, cell, ring))


def _reference_ring(player, parcels):
    """El anillo de la obra que viene: el siguiente al más lejano que ya es tuyo.

    Con tope en el borde del sector, y suelo en 1 para una colonia recién aterrizada.
    """
    reached = max(
        (terrain.cell_ring(parcel.x, parcel.y) for parcel in parcels if parcel.owner_id),
        default=0,
    )
    return max(1, min(int(settings.GAME_WORLD_RADIUS), reached + 1))


def _median_cell(ring):
    """La celda de defensa **mediana** de un anillo, que es la que representa al anillo.

    No la más blanda: aconsejar sobre la celda con más suerte del anillo es aconsejar sobre algo que
    pasa una vez. Ver `terrain.cell_variation`, que es lo que hace que dos celdas del mismo anillo no
    cuesten lo mismo. La cuenta vive en `brigade` porque el informe la usa cincuenta veces para medir
    el alcance, y dos medianas distintas darían dos consejos distintos.
    """
    return brigade.median_cell(ring)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def get_stock(request):
    """**Cuántos edificios tengo de cada clase, y cuántos hay.**

    > «Hazme un botón de debug que me muestre una lista de las edificaciones y me muestre las que ya
    > tengo / las totales. Y que se muestren todos los edificios del mapa, incluso aunque no haya
    > construido nada (puedo tener un 0/1). De esta manera también sabré cuántas grúas, torres vigías,
    > etc. hay en el juego.»

    Lo interesante es el denominador, porque hay **tres clases de tope** y son tres cosas distintas:

    * **Los enterrados** (grúa, vigía, recolector) tienen un total de verdad: los reparte el mapa, y
      `GAME_CACHE_BANDS` dice cuántos hay. Tres grúas, tres vigías, un recolector. Ése es el 0/3 que
      esta lista existe para poder leer.
    * **Los únicos** (La Fragua, los talleres) son 0/1 por definición.
    * **El resto** no tiene tope: se construyen los que quepan y el denominador es el terreno. Ahí el
      total viaja nulo y la lista dice la cifra sola.

    Y sale **todo el catálogo**, aunque no tengas ninguno: la pregunta que contesta esta pantalla es
    «¿qué me falta?», y lo que falta es justo lo que no está en tu colonia.
    """
    player = _player_for_update(request.user)
    _tick(player)

    mine = Counter(
        parcel.blueprint.key for parcel in player.parcels.select_related('blueprint')
        if parcel.blueprint_id and parcel.level >= 1
    )
    building = Counter(
        parcel.blueprint.key for parcel in player.parcels.select_related('blueprint')
        if parcel.blueprint_id and parcel.level < 1
    )
    # Cuántos reparte el mapa de cada cosa enterrada, de las bandas: es el total de verdad.
    buried = Counter()
    for band in settings.GAME_CACHE_BANDS:
        buried[band[2]] += band[3] if len(band) > 3 else 1
    # Y cuántos de ésos siguen ahí fuera, para esta partida: las celdas que todavía no son tuyas.
    left = Counter()
    for (x, y), key in terrain.cache_map(player.map_seed).items():
        if not player.parcels.filter(x=x, y=y).exists():
            left[key] += 1

    rows = []
    for blueprint in BuildingBlueprint.objects.order_by('order', 'id'):
        total = buried.get(blueprint.key)
        if total is None and blueprint.unique:
            total = 1
        rows.append({
            'key': blueprint.key,
            'name': blueprint.name,
            'kind': blueprint.kind,
            'mine': mine.get(blueprint.key, 0),
            'building': building.get(blueprint.key, 0),
            'total': total,
            'buried': terrain.buried_keys().__contains__(blueprint.key),
            # Los que quedan por desenterrar en **este** mapa: es lo que dice si merece la pena
            # seguir empujando en una dirección.
            'left': left.get(blueprint.key, 0),
            'siege_only': blueprint.key in support.SIEGE_ONLY,
        })
    return Response({'buildings': rows})


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def list_games(request):
    """Las ranuras de partida de esta cuenta: las jugadas y las vacías.

    Siempre las `GAME_SLOTS`, en orden, aunque no exista ninguna. La pantalla de selección tiene que
    poder enseñar tres huecos: una lista que solo trae lo que hay no permite decir «aquí no hay nada
    todavía», que es la mitad de lo que esa pantalla cuenta.
    """
    games = {player.slot: player for player in Player.objects.filter(user=request.user)}
    return Response({
        'slots': [
            serialize_game(slot, games.get(slot))
            for slot in range(1, settings.GAME_SLOTS + 1)
        ],
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def select_game(request):
    """Entrar en una ranura: la marca como la que se juega, y la **aterriza** si estaba vacía.

    Aterrizar aquí y no al registrarse es lo que hace que una ranura vacía sea de verdad vacía: no
    hay una colonia esperando en la ranura 3 desde el día que se creó la cuenta, hay tres huecos y
    una decisión. Reutiliza `bootstrap_colony`, que es el mismo aterrizaje del registro y del
    reinicio — si el aterrizaje cambia algún día, cambia en los tres a la vez.

    `active` se apaga en las demás en la misma transacción, porque «cuál estoy jugando» es una y solo
    una: dos marcadas es un estado en el que `_active_player` tendría que elegir sin criterio.
    """
    try:
        slot = int(request.data.get('slot'))
    except (TypeError, ValueError):
        return Response({'error': 'Falta la ranura'}, status=400)
    if not 1 <= slot <= settings.GAME_SLOTS:
        return Response({'error': NO_SUCH_SLOT}, status=400)

    player, made = Player.objects.get_or_create(user=request.user, slot=slot)
    if made or needs_bootstrap(player):
        bootstrap_colony(player)
    Player.objects.filter(user=request.user).exclude(pk=player.pk).update(active=False)
    Player.objects.filter(pk=player.pk).update(active=True)
    player.refresh_from_db()

    _tick(player)
    return Response({
        'game': serialize_game(slot, player),
        'player': serialize_player(player),
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def delete_game(request):
    """Borrar la colonia de una ranura y dejar el hueco libre.

    Es lo que hace que tres ranuras sean tres ranuras y no tres partidas para siempre. Borra la fila
    de la partida; con ella caen sus autómatas, sus obras y sus asedios, y **el mapa se cura**: las
    celdas que eran suyas pierden dueño y sus edificios se arrasan por el disparador
    `raze_abandoned_colony`, que existía justo para esto.

    Sin confirmación en el servidor, como el reinicio: la confirmación es del cliente y es de dos
    pasos. Pero por eso mismo es POST y nunca GET — nada que borre una partida puede viajar en un
    enlace.
    """
    try:
        slot = int(request.data.get('slot'))
    except (TypeError, ValueError):
        return Response({'error': 'Falta la ranura'}, status=400)
    player = Player.objects.filter(user=request.user, slot=slot).first()
    if player is None:
        return Response({'error': NO_SUCH_GAME}, status=404)

    Siege.objects.filter(player=player).delete()
    Operation.objects.filter(player=player).delete()
    player.delete()

    games = {other.slot: other for other in Player.objects.filter(user=request.user)}
    return Response({
        'slots': [
            serialize_game(number, games.get(number))
            for number in range(1, settings.GAME_SLOTS + 1)
        ],
    })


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
    radius = min(int(request.query_params.get('radius', 15)), settings.GAME_WORLD_RADIUS)

    # Recortada al sector. La ventana que pide el cliente puede asomar por fuera del mundo — pasa
    # siempre que se pasea por el borde — y devolver filas de ahí sería devolver celdas que no
    # existen. No pueden existir hoy, pero la consulta es lo que impide que existan mañana.
    edge = settings.GAME_WORLD_RADIUS
    parcels = Parcel.objects.filter(
        # **Del mundo de esta partida.** Con tres ranuras por cuenta, la coordenada ya no identifica
        # una celda: identifica una celda *en un planeta*. Ver `models.Parcel`.
        game=player,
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
        # Lo que hay enterrado por el mapa: los seis chasis, las tres grúas, las tres vigías y el
        # recolector. Cada cosa está en un sitio distinto para cada colonia — son piezas de tu
        # propio convoy, ver `terrain.cache_map` — así que el cliente necesita las bandas *y* la
        # semilla para calcular las mismas celdas que el servidor. Las bandas viajan porque son la
        # curva de progresión: qué hay a qué distancia es información que el jugador tiene que
        # poder leer del mapa.
        # **El sector, y su tamaño.** El cliente lo necesita para dos cosas distintas: para no
        # dibujar mundo donde no hay mundo, y para poder decir «has conquistado 312 de 10.200»,
        # que es la frase que convierte una partida sin final en una campaña.
        'world': {
            'radius': settings.GAME_WORLD_RADIUS,
            'cells': terrain.world_cells(),
        },
        # **Cómo se conquista en este servidor.** El cliente tiene dos paneles para una celda libre
        # —el informe del asedio y el de la obra— y esto decide cuál sale. Viaja con los números de
        # la obra porque el panel los usa para decir cuánto va a tardar antes de abrirla.
        'conquest': {
            'mode': settings.GAME_CONQUEST_MODE,
            # **Las guarniciones y lo que pide cada una**, en el mismo orden que la tupla del
            # servidor — y el orden importa: el cliente elige la de una celda con el mismo hash y el
            # mismo índice, así que una lista reordenada marcaría el mapa con las llaves de otras
            # celdas.
            #
            # Viaja porque el mapa tiene que poder **marcar las celdas cerradas** sin preguntar una
            # por una: una zona que pide una máquina que no tienes se ve de un vistazo o no existe.
            # Es la misma clase de dato que las bandas de los hallazgos, y por eso va aquí y no
            # duplicado en el cliente.
            # **La escalera de fases**: desde qué anillo aparece cada una y qué oficio pide. Con
            # esto el mapa puede marcar las celdas cerradas sin preguntar una por una — una zona que
            # pide una máquina que no tienes se ve de un vistazo o no existe.
            # Con su **peso**, que es lo que el cliente necesita para repartir el trabajo de una
            # celda entre sus fases sin preguntar: de ahí sale el mapa de calor, que estima lo que
            # tardaría la brigada de ahora en cada celda visible. Ver `game/heat.js`.
            'phases': [
                {'key': phase['key'], 'name': phase['name'], 'role': phase['role'],
                 'ring': phase['ring'], 'weight': str(phase['weight'])}
                for phase in works_engine.PHASES
            ],
            # Y las guarniciones, con **la fase que fuerza cada rasgo**: son la variedad dentro de un
            # anillo, y el cliente las sortea con el mismo hash que el servidor. El orden importa: el
            # sorteo es por índice.
            'rosters': [
                {'key': roster['key'], 'name': roster['name'],
                 'min_ring': roster['min_ring'],
                 'forces': works_engine.roster_forces(roster)}
                for roster in siege_engine.ROSTERS
            ],
            'work': str(settings.GAME_OPERATION_WORK),
            'fronts': settings.GAME_OPERATION_FRONTS,
            'yield_step': str(settings.GAME_OPERATION_YIELD_STEP),
            'verb_factor': str(settings.GAME_OPERATION_VERB_FACTOR),
            'setback': str(settings.GAME_OPERATION_SETBACK),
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
        # ── la arena ──
        #
        # Lo que el cliente necesita para **marcar en el mapa** las celdas que se pelean: la
        # probabilidad de cofre (la misma aritmética que `terrain.has_chest`, calculada en el
        # cliente celda por celda y por fotograma) y los tramos, para poder decir lo difícil que es
        # una sin abrirla. Viaja aquí y no en el jugador porque es geografía, no estado.
        'arena': {
            'chest_odds': settings.GAME_CHEST_ODDS,
            'tier_ring': arena_engine.TIER_RING,
            'tier_cap': arena_engine.TIER_CAP,
            'parts': list(arena_engine.PARTS),
            'part_names': arena_engine.PART_NAMES,
            'part_max': arena_engine.PART_MAX,
            'sprint_at': arena_engine.SPRINT_AT,
        },
        'caches': {
            'bands': [
                {'from': band[0], 'to': band[1], 'key': band[2],
                 'count': band[3] if len(band) > 3 else 1}
                for band in settings.GAME_CACHE_BANDS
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
            # **Lo que cuesta cada rasgo.** Viaja porque la ayuda lo explica con cifras — «le hace
            # el 35 %», «se come el 40 % de cada bala» — y una cifra copiada en el navegador es una
            # cifra que se queda vieja el día que se toque el balance. Aquí sale del mismo sitio
            # que la aplica: ver `siege.VEIL_SHARE`, `PLATE_RESIST` y `BROOD_SHARE`.
            'traits': {
                'veil_share': str(siege_engine.VEIL_SHARE),
                'plate_resist': str(siege_engine.PLATE_RESIST),
                'brood_count': siege_engine.BROOD_COUNT,
                'brood_share': str(siege_engine.BROOD_SHARE),
            },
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
    """El menú de construcción: lo que se compra, y nada de lo que se encuentra.

    Fuera van dos cosas. Los **talleres**, porque cada chasis está en una máquina perdida por el
    mapa y tomar esa celda es lo que levanta su taller — ver `_finish_siege`. Y ahora también los
    edificios **enterrados**: la grúa, la vigía y el recolector están repartidos por ahí fuera, y
    ofrecerlos aquí sería vender lo que además se regala.

    La grúa es la que explica por qué el cambio importa. Era el edificio que se compraba para
    aflojar el reloj de la obra, o sea: se compraba el ritmo del juego. Ahora una cuadrilla más
    cuesta un asedio en una celda concreta, que es la moneda con la que se paga todo lo demás.
    """
    player = _active_player(request.user)
    buildable = (BuildingBlueprint.objects
                 .exclude(kind=BuildingKind.SOLDIER)
                 .exclude(key__in=terrain.buried_keys()))
    # Y los del asedio no se ofrecen mientras se conquiste con obras: ahí no hacen **nada**. Ver
    # `support.SIEGE_ONLY`, que es donde está la auditoría.
    if conquest_mode() != 'siege':
        buildable = buildable.exclude(key__in=support.SIEGE_ONLY)
    # La colonia, para que cada ficha diga **lo que va a tardar de verdad**: en la apertura las
    # obras llevan prisa, y una ficha que prometa el reloj de una partida en marcha miente justo
    # cuando el jugador está aprendiendo. Ver `operations.opening_build`.
    colony = player.active_parcels() if player else None
    owned = player.parcels.count() if player else 0
    cards = [serialize_blueprint(b, player, colony, owned) for b in buildable]
    # **Y solo lo que ya sabe construir.** Las fábricas de la escalera salían con un candado y la
    # chapa «sin descubrir», con la idea de que el catálogo contara el juego que queda por jugar. Y
    # el sitio para eso no era éste: el mapa ya dibuja las máquinas enterradas y el parque lleva el
    # manifiesto del convoy —lo que falta, a cuántas celdas y en qué dirección—, así que el catálogo
    # se queda con su trabajo, que es contestar «¿qué puedo levantar ahora?». Media lista con
    # candado es media lista que hay que saltarse cada vez.
    return Response([card for card in cards if not card.get('locked')])


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def list_ladders(request):
    """**La escalera de cada edificación**: qué cuesta cada nivel y qué da a cambio.

    Todas, sin filtrar por lo que esta colonia puede comprar o ya sabe: es la tabla que el panel de
    la parcela dibuja abajo, y lo que se mira ahí es un edificio que **ya está en el mapa**. Los
    talleres, la grúa, la vigía y el recolector no se venden en el catálogo —se encuentran— y son
    justo los que tienen la escalera que interesa leer.

    Es dato de referencia: no depende del jugador ni de la partida, así que se pide una vez al
    arrancar y no vuelve a hacer falta.
    """
    return Response({
        blueprint.key: blueprint_levels(blueprint)
        for blueprint in BuildingBlueprint.objects.all()
    })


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
    return Parcel.objects.select_related('blueprint', 'owner__user').get(
        game=player, x=x, y=y, owner=player)


def _cell(player, x, y):
    """La celda (x, y) **del mundo de esta partida**, creándola si todavía no existía.

    El suelo libre no tiene fila hasta que alguien lo mira: el mapa sale de las coordenadas, así que
    una celda intacta no tiene nada que guardar. Este es el único sitio donde nace una, y lleva la
    partida puesta desde el primer momento — una celda sin mundo sería una celda que no está en
    ningún mapa. Ver `models.Parcel`.
    """
    return Parcel.objects.get_or_create(game=player, x=x, y=y)[0]


def _touching_workshops(parcel, parcels):
    """Los talleres terminados que tocan esta casilla, diagonales incluidas.

    Los candidatos a los que una cochera puede pertenecer. Adyacencia y no radio, como todo lo que
    mide `support`: lo que se busca es que haya que pensar la manzana.
    """
    return [
        other for other in parcels
        if other.blueprint_id and other.blueprint.kind == BuildingKind.SOLDIER
        and other.level >= 1 and other.pk != parcel.pk
        and max(abs(other.x - parcel.x), abs(other.y - parcel.y)) == 1
    ]


def _footprint(player, parcel, side):
    """Las **otras** celdas que ocuparía un edificio de `side`×`side` plantado en esta esquina.

    Devuelve las filas, ya cargadas, o levanta `ValueError` con el motivo. Crecen hacia la derecha y
    hacia abajo desde la casilla que se pulsa: una convención, y la misma que dibuja el cliente al
    arrastrar la ficha.

    Lo que exige de cada una es lo mismo que de un destino de mudanza —tuya, vacía, sin obra y sin
    ser el Núcleo— más una condición nueva: **que no sea ya el patio de otro edificio**. Una celda
    cubierta parece vacía en la base de datos y no lo está.
    """
    wanted = [(parcel.x + dx, parcel.y + dy)
              for dx in range(side) for dy in range(side)
              if not (dx == 0 and dy == 0)]
    trouble = NO_ROOM_FOR_FOOTPRINT.format(side=side)
    query = Q()
    for cx, cy in wanted:
        query |= Q(x=cx, y=cy)
    rows = {(cell.x, cell.y): cell
            for cell in player.parcels.filter(query).select_related('blueprint')}
    ground = []
    for cell in wanted:
        row = rows.get(cell)
        if row is None or is_origin(*cell) or row.level >= 1 or row.working or row.covered:
            raise ValueError(trouble)
        ground.append(row)
    return ground


def _garage_host(parcel, choice, parcels):
    """A qué taller se adhiere una cochera puesta en esta casilla, o `ValueError` con el motivo.

    Con `choice` —unas coordenadas— manda el jugador, y lo único que se comprueba es que ese taller
    esté de verdad ahí al lado. Sin él se elige **el que menos cocheras tenga**, que es la respuesta
    útil por defecto: quien pone una cochera en la esquina entre dos talleres normalmente la quiere
    para el que va corto. Desempata la coordenada, que es lo único estable.

    Y se puede cambiar después desde su ficha (`attach_garage`), así que ninguna elección de aquí
    deja a nadie atrapado — que es lo que permite no interrumpir la construcción con una pregunta.
    """
    hosts = _touching_workshops(parcel, parcels)
    if not hosts:
        raise ValueError(GARAGE_NEEDS_HOST)
    if choice:
        try:
            cx, cy = int(choice.get('x')), int(choice.get('y'))
        except (AttributeError, TypeError, ValueError):
            raise ValueError('Faltan coordenadas del taller')
        picked = next((host for host in hosts if (host.x, host.y) == (cx, cy)), None)
        if picked is None:
            raise ValueError(GARAGE_NOT_TOUCHING)
        return picked
    taken = Counter(
        Parcel.objects
        .filter(attached_to__in=hosts, blueprint__key=support.GARAGE, level__gte=1)
        .values_list('attached_to_id', flat=True)
    )
    return min(hosts, key=lambda host: (taken[host.pk], host.x, host.y))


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
        loot = _take_cell(parcel, player, now)
    else:
        remaining = parcel.current_defence(now) * (1 - siege.damage_dealt())
        parcel.record_assault(remaining, now)
    parcel.save()
    return loot


def _softest_frontier_cell(player):
    """La celda más blanda pegada a la colonia, sin hallazgos. El criterio del tour.

    El mismo que `tutorial.suggestedCell` en el cliente, y por eso vale para simularlo: lo que el
    atajo toma es lo que el jugador habría tomado. Los hallazgos se saltan porque tomarlos regala
    una máquina, y un atajo que además desentierra un chasis ya no imita nada.
    """
    best = None
    for parcel in player.parcels.all():
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                x, y = parcel.x + dx, parcel.y + dy
                if (dx == 0 and dy == 0) or (x, y) == tuple(settings.GAME_ORIGIN):
                    continue
                if Parcel.objects.filter(game=player, x=x, y=y, owner__isnull=False).exists():
                    continue
                if terrain.is_guarded(x, y, player.map_seed):
                    continue
                hardness = Parcel(x=x, y=y).max_defence()
                if best is None or hardness < best[0]:
                    best = (hardness, (x, y))
    return best[1] if best else None


def _take_cell(parcel, player, now):
    """La celda pasa a ser tuya, con todo lo que eso paga. Devuelve las monedas.

    **Compartido por los dos modelos de conquista**, y por eso está aquí suelto y no dentro de
    `_finish_siege`: ganar una celda paga botín, experiencia y lo que estuviera enterrado en ella, y
    esas tres reglas —sobre todo la tercera, que decide si un chasis se aprende o si el edificio se
    levanta ahí mismo— no pueden tener dos versiones. Una obra terminada y un asedio ganado tienen
    que dar exactamente lo mismo, o el modo de conquista dejaría de ser una forma de jugar y pasaría
    a ser una forma de cobrar.
    """
    # Se lee antes de `capture`, que borra la defensa de la celda — y el botín se mide contra ella.
    loot = parcel.loot()
    parcel.capture(player, now)
    player.earn(Resource.MONEY.value, loot)
    # Y experiencia, por punto de defensa: empujar hacia la frontera dura sube de nivel más
    # rápido que repetir una celda blanda, igual que paga más botín. Es la fuente principal,
    # porque tomar terreno es de lo que va el juego.
    player.award_xp(parcel.max_defence() * settings.GAME_XP_PER_DEFENCE)
    # Lo que hubiera enterrado en la celda. Es el premio que hace que empujar en una dirección
    # concreta signifique algo: el mapa dice dónde cayó cada cosa y tomar esa celda es conseguirla.
    #
    # Y **se levanta aquí, en la celda que acabas de tomar**, no se desbloquea en el menú. Es la
    # diferencia entre encontrar algo y comprarlo: lo que hay ahí es la máquina, así que lo que
    # aparece es su taller, montado a su alrededor. Si estorba donde está, se muda como cualquier
    # otro edificio.
    #
    # Dos premios distintos por el mismo camino. Un **chasis** pasa por `learn`, porque la colonia
    # aprende a montarlo y de eso hay uno solo; un **edificio** no, porque hay tres grúas y tres
    # vigías repartidas y aprender no viene al caso — lo que se gana es el edificio que está ahí
    # plantado, y se ganan tantos como celdas se tomen.
    found = terrain.cache_key(parcel.x, parcel.y, player.map_seed)
    blueprint = (BuildingBlueprint.objects.filter(key=found).first()
                 if found else None)
    if blueprint is not None:
        if blueprint.kind == BuildingKind.SOLDIER:
            if player.learn(found):
                parcel.blueprint = blueprint
                parcel.level = 1
                Soldier.objects.create(parcel=parcel)
        else:
            parcel.blueprint = blueprint
            parcel.level = 1
    player.save()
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

    parcel = Parcel.objects.filter(game=player, x=x, y=y).first() or Parcel(game=player, x=x, y=y)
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
    """Land a foothold on a cell and freeze the arena you will be fighting on.

    **La puerta del tower defence.** Cerrada salvo que este servidor conquiste con asedios; ver
    `GAME_CONQUEST_MODE`. Todo lo que hay detrás sigue entero — el tablero, las oleadas, las castas,
    los refuerzos en caliente — y volver a abrirla es cambiar una variable de entorno.
    """
    if conquest_mode() != 'siege':
        return Response({'error': WRONG_MODE_SIEGE}, status=409)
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

    _cell(player, x, y)
    # Bloqueada mientras se lee. Ya no es contra otra colonia — este juego es de un jugador — sino
    # contra dos pestañas del mismo: la defensa vive en la celda, y dos asedios que arrancaran a la
    # vez pelearían cada uno contra una copia intacta de ella.
    parcel = Parcel.objects.select_for_update().get(game=player, x=x, y=y)
    if parcel.owner_id is not None:
        return Response({'error': ALREADY_TAKEN}, status=400)

    # **Si la celda esconde algo, la defiende un jefe.** El tablero y la guarnición cambian; la
    # defensa no. Ver `terrain.is_guarded`.
    guarded = terrain.is_guarded(x, y, player.map_seed)
    board = siege_engine.build_board(x, y, guarded)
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
            parcel.ring, board['entries'], x, y, guarded),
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


def _operation_at(player, x, y):
    return player.operations.filter(
        outcome=Operation.ACTIVE, parcel__x=x, parcel__y=y).select_related('parcel').first()


def _operation_payload(player, operation, parcels=None):
    """La respuesta de cualquier acción sobre una obra.

    Siempre el jugador entero, porque las obras viajan dentro de él: así una sola sincronización
    en el cliente pone al día los frentes, el parque y las plazas libres de cada taller, que son
    tres cosas que cambian juntas cada vez que una máquina se mueve.
    """
    return {
        'player': serialize_player(player, parcels),
        'operation': serialize_operation(operation) if operation else None,
    }


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def start_operation(request):
    """Abrir una obra de conquista en una celda de la frontera.

    Lo que se congela al abrir es **la defensa**, ablandada por lo que la artillería llevara
    haciendo: de ahí sale el trabajo total, y de ahí en adelante la obra no vuelve a mirar la celda.
    Es la misma regla que congela el tablero de un asedio, y aquí tiene un efecto que se nota: la
    celda no se regenera mientras la obra está abierta.

    ### Abrir una obra es **mandar la cuadrilla**

    Y no plantar una bandera. Al abrir se manda **una máquina de cada oficio que la celda pide**, y
    si no se puede poner una de cada, la obra no se abre.

    Antes se abría vacía y el jugador la iba llenando a mano, y eso producía el peor estado del
    modelo: obras abiertas que no avanzaban. Ocupaban frente, salían en el mapa con su corro de
    andamios, y no eran nada — una lista de deberes. Lo que se decide al abrir una obra es *dónde*,
    no *con qué*: con qué se decide después, moviendo máquinas entre frentes, que es donde está la
    jugada.

    Lo que se puede repartir a mano sigue igual: mandar la segunda plaza de un chasis, traerse una
    de vuelta, llenar con «máx». Esto solo garantiza que ninguna obra nace muerta.
    """
    if conquest_mode() != 'operations':
        return Response({'error': WRONG_MODE_WORKS}, status=409)
    x, y, error = _target_coords(request)
    if error:
        return Response({'error': error}, status=400)

    player = _player_for_update(request.user)
    now, active, soldiers = _tick(player)

    operation, trouble = _open_operation(player, x, y, now, active, soldiers)
    if trouble:
        return Response({'error': trouble}, status=400)
    return Response(_operation_payload(player, operation, active), status=201)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def start_operations(request):
    """Abrir obras en **varias celdas a la vez**, tantas como dé la brigada.

    > «Si selecciono más de una celda con ctrl, el programa debe calcular, con las unidades
    > disponibles, hasta cuántas celdas puedo iniciar la obra. La idea es que voy a dejar el juego un
    > rato y dejo conquistando el máximo de celdas posible.»

    Y eso es lo que hace: recorre las celdas **en el orden en el que llegan** —el orden en el que el
    jugador las marcó, que es su prioridad— y abre las que caben. Las que no, se devuelven con su
    motivo en vez de romper la petición: parar en la primera que falla convertiría un «abre todo lo
    que puedas» en un «abre hasta que algo salga mal», que no es lo que se pidió y encima esconde la
    razón.

    Es una sola transacción, así que dos peticiones simultáneas no pueden repartirse la misma plaza
    dos veces. Y cada celda pasa por `_open_operation`, que es exactamente el mismo camino que abrir
    una a mano: mismas comprobaciones, misma cuadrilla, mismo contrato. Un atajo con reglas propias
    sería un segundo juego.
    """
    if conquest_mode() != 'operations':
        return Response({'error': WRONG_MODE_WORKS}, status=409)
    asked = request.data.get('cells')
    if not isinstance(asked, list) or not asked:
        return Response({'error': 'Falta la lista de celdas'}, status=400)
    if len(asked) > MANY_CAP:
        return Response({'error': TOO_MANY_CELLS.format(n=MANY_CAP)}, status=400)

    player = _player_for_update(request.user)
    now, active, soldiers = _tick(player)

    opened, refused = [], []
    for cell in asked:
        try:
            x, y = int(cell.get('x')), int(cell.get('y'))
        except (AttributeError, TypeError, ValueError):
            continue
        if not terrain.in_world(x, y) or is_origin(x, y):
            refused.append({'x': x, 'y': y, 'error': OUT_OF_WORLD})
            continue
        # **Las máquinas se releen en cada vuelta.** Abrir una obra ocupa plazas, así que la lista de
        # la vuelta anterior ya no dice la verdad: sin esto, la segunda celda contaría como libres
        # las máquinas que acaba de mandar la primera y el servidor abriría obras sin cuadrilla.
        soldiers = player.soldiers(active)
        operation, trouble = _open_operation(player, x, y, now, active, soldiers)
        if trouble:
            refused.append({'x': x, 'y': y, 'error': trouble})
            continue
        opened.append(serialize_operation(operation))

    return Response({
        'player': serialize_player(player),
        'opened': opened,
        'refused': refused,
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def sweep_operations(request):
    """**El barrido**: una obra masiva que el juego dibuja solo desde la celda que se pulse.

    > «Que si clico con Alt me haga una introspección que comience por la celda que cliques y se
    > extienda por celdas adyacentes (yendo a la siguiente que pide menos recursos) hasta acabarse.»

    Cinco reglas, y las cinco están aquí o en `operations.sweep_cells`:

    1. **Crece de una en una, cogiendo la más barata**, hasta que las máquinas no lleguen para la
       siguiente. Eso es `sweep_cells`; el coste de una celda es su trabajo, que sale de su defensa.
    2. **Sin diagonales.** Un área con vecinas tocándose por la esquina tiene un perímetro que no se
       puede cercar, y el cerco es lo que hace que doce celdas se lean como una obra.
    3. **Una celda vale si llega a la muralla por dentro del área.** La primera toca la ciudad y las
       demás tocan al área, así que el conjunto es un solo trozo pegado a la colonia — que es la misma
       regla de siempre («la colonia es un recinto») aplicada al área en vez de a cada celda.
    4. **Las máquinas que sobran se reparten**, con preferencia por las celdas más cercanas a la
       muralla. Abrir manda una de cada oficio a cada celda; lo que queda después se reparte, y se
       reparte hacia dentro porque las de dentro son las que desbloquean a las de fuera.
    5. **Y una celda acabada que no toque la ciudad espera.** Eso no es de aquí: lo hace el tick, ver
       `_advance_operations`.

    Cuenta como **un frente** (ver `_open_fronts`), o sea que un barrido no gasta el tope de obras: lo
    gasta la brigada, que es la moneda de verdad.
    """
    if conquest_mode() != 'operations':
        return Response({'error': WRONG_MODE_WORKS}, status=409)
    x, y, error = _target_coords(request)
    if error:
        return Response({'error': error}, status=400)

    player = _player_for_update(request.user)
    now, active, soldiers = _tick(player)
    if not soldiers:
        return Response({'error': NO_SOLDIERS}, status=400)
    if _open_fronts(player) >= settings.GAME_OPERATION_FRONTS:
        return Response({'error': TOO_MANY_FRONTS.format(n=_open_fronts(player))}, status=400)

    seed = player.map_seed
    owned = {(parcel.x, parcel.y) for parcel in player.parcels.all()}
    busy = {(operation.parcel.x, operation.parcel.y)
            for operation in player.operations.filter(outcome=Operation.ACTIVE)
            .select_related('parcel')}
    # Las plazas libres por oficio: es lo que decide hasta dónde llega el barrido.
    free = {}
    for soldier in soldiers:
        role = soldier.soldier_type.role if soldier.soldier_type else None
        if role is None:
            continue
        free[role] = free.get(role, 0) + max(0, soldier.slots - soldier.busy_count)

    def cost_of(cell):
        return float(terrain.cell_defence(cell[0], cell[1]))

    def roles_of(cell):
        return works_engine.roles_needed(
            cell[0], cell[1], terrain.is_guarded(cell[0], cell[1], seed))

    def open_ground(cell):
        """Lo que el barrido puede coger, además de no ser tuyo.

        Las arenas se pelean a mano (`arena.py`) y el Núcleo no se conquista; una celda con obra
        abierta ya está trabajándose, y fuera del sector no hay mapa.
        """
        return (cell not in busy
                and not is_origin(*cell)
                and terrain.in_world(*cell)
                and not terrain.arena_cell(cell[0], cell[1], seed))

    # **Lo vetado va como función y no restándolo después.** Filtrar las arenas al final dejaba el
    # área con agujeros y con trozos sueltos al otro lado; así el crecimiento las rodea.
    area = works_engine.sweep_cells(
        (x, y), dict(free), owned, cost_of, roles_of, takeable=open_ground,
    )
    if not area:
        return Response({'error': NO_SWEEP}, status=400)

    # **El ensayo.** Con `dry` no se crea nada: se devuelve el área y lo que costaría, que es lo que
    # el diálogo enseña antes de decidir. Es la misma función y el mismo área — un ensayo que
    # calculara distinto sería un ensayo de otro barrido.
    if request.data.get('dry'):
        plan = _sweep_plan(player, area, soldiers, active, now)
        return Response({
            'dry': True,
            'cells': [[cell[0], cell[1]] for cell in area],
            'plan': plan,
        })

    batch = uuid.uuid4()
    reach = set()
    opened = []
    for cell in area:
        soldiers = player.soldiers(active)
        operation, trouble = _open_operation(
            player, cell[0], cell[1], now, active, soldiers, batch=batch, reach=reach)
        if trouble:
            # Una celda que se cae no rompe el barrido: el área ya estaba calculada y lo que puede
            # fallar aquí es una carrera con otra petición. Se sigue con las demás.
            continue
        reach.add(cell)
        opened.append(operation)

    if not opened:
        return Response({'error': NO_SWEEP}, status=400)

    spread = _spread_spares(player, opened, active, now)
    around = player.active_parcels()
    return Response({
        'player': serialize_player(player, around),
        'batch': str(batch),
        'cells': [[operation.parcel.x, operation.parcel.y] for operation in opened],
        'spread': spread,
    })


def _sweep_plan(player, area, soldiers, active, now):
    """**Lo que un barrido va a hacer, antes de hacerlo**: celdas, trabajo, brigada y reloj.

    Es lo que llena el diálogo de «vas a barrer esto» (ver `sweep_operations` con `dry`), y por eso
    tiene que predecir **exactamente** lo que hará la creación: primero una máquina de cada oficio a
    cada celda —lo mismo que `_open_operation`— y después las que sobran repartidas de dentro hacia
    fuera, lo mismo que `_spread_spares`. Si las dos cuentas se separaran, el diálogo mentiría.

    El reloj de cada celda sale de `Operation.eta` sobre una obra **sin guardar**: se monta el objeto
    con su defensa, su prisa y sus contratiempos, se le pasa la brigada que le tocaría y se le
    pregunta. Así la estimación usa la misma aritmética que usará la obra de verdad en vez de una
    fórmula parecida escrita al lado.

    El reloj del área es **el de la celda que más tarde**, no la suma ni la media: el barrido acaba
    cuando acaba la última.
    """
    seed = player.map_seed
    ring_of = {}
    plan = {}
    for cell in area:
        guarded = terrain.is_guarded(cell[0], cell[1], seed)
        plan[cell] = {
            'roles': works_engine.roles_needed(cell[0], cell[1], guarded),
            'guarded': guarded,
            'crew': [],
        }
        ring_of[cell] = terrain.cell_ring(cell[0], cell[1])

    machines = [soldier for soldier in soldiers if soldier.soldier_type is not None]
    spare = {soldier.pk: soldier.slots - soldier.busy_count for soldier in machines}

    def take(role):
        """Coger una plaza libre de ese oficio, o nada."""
        for soldier in machines:
            if soldier.soldier_type.role == role and spare.get(soldier.pk, 0) > 0:
                spare[soldier.pk] -= 1
                return soldier
        return None

    # Lo mínimo: una de cada oficio a cada celda, en el orden del área.
    for cell in area:
        for role in plan[cell]['roles']:
            machine = take(role)
            if machine is not None:
                plan[cell]['crew'].append(machine)

    # Y las que sobran, a vueltas y de dentro hacia fuera: las celdas de la muralla son las que
    # desbloquean a las de detrás.
    order = sorted(area, key=lambda cell: (ring_of[cell], cell))
    moved = True
    while moved:
        moved = False
        for cell in order:
            for role in plan[cell]['roles']:
                machine = take(role)
                if machine is not None:
                    plan[cell]['crew'].append(machine)
                    moved = True

    cells = []
    worst = 0
    total_work = Decimal('0')
    haste = works_engine.haste(active, player.parcels.count())
    for cell in area:
        parcel = Parcel.objects.filter(game=player, x=cell[0], y=cell[1]).first()
        defence = (parcel.current_defence(now) if parcel
                   else terrain.cell_defence(cell[0], cell[1]))
        draft = Operation(
            player=player, parcel=parcel or Parcel(game=player, x=cell[0], y=cell[1]),
            defence=support.softened(defence, active, cell[0], cell[1], now),
            setbacks=works_engine.setbacks(cell[0], cell[1], plan[cell]['guarded']),
            haste=haste, progress=Decimal('0'), advanced_at=now, started_at=now,
        )
        roles = [(machine.soldier_type.role, machine.level) for machine in plan[cell]['crew']]
        eta = draft.eta(roles)
        total_work += draft.total()
        if eta is None:
            worst = None
        elif worst is not None:
            worst = max(worst, eta)
        cells.append({
            'x': cell[0],
            'y': cell[1],
            'work': str(draft.total()),
            'needs': plan[cell]['roles'],
            'crew': len(plan[cell]['crew']),
            'eta': eta,
        })
    return {
        'cells': cells,
        'work': str(total_work),
        'eta': worst,
        'machines': sum(len(entry['crew']) for entry in plan.values()),
    }


def _spread_spares(player, operations_opened, active, now):
    """Repartir las plazas que sobran entre las celdas del barrido, **de dentro hacia fuera**.

    Abrir una obra manda una máquina de cada oficio que la celda pide, así que al acabar de abrir el
    barrido queda un resto: los oficios que no eran el cuello de botella. Ese resto se reparte a
    vueltas —una máquina por celda y otra vuelta— empezando por las celdas más cercanas a la muralla,
    porque son las que desbloquean a las de detrás: una celda del interior que acaba antes que su
    vecina se queda esperando (ver `Operation.waiting`), y eso es tiempo de máquina parada.

    Devuelve cuántas plazas se repartieron, que es lo que la respuesta enseña.
    """
    machines = [
        soldier for soldier in player.soldiers(active)
        if soldier.soldier_type is not None
    ]
    spare = {soldier.pk: soldier.slots - soldier.busy_count for soldier in machines}
    # De dentro hacia fuera: el anillo es la distancia al Núcleo, y la colonia crece desde él.
    order = sorted(operations_opened, key=lambda op: (op.parcel.ring, op.parcel.x, op.parcel.y))
    needs = {
        operation.pk: set(works_engine.roles_needed(
            operation.parcel.x, operation.parcel.y,
            terrain.is_guarded(operation.parcel.x, operation.parcel.y, player.map_seed)))
        for operation in order
    }
    given = 0
    moved = True
    while moved:
        moved = False
        for operation in order:
            for soldier in machines:
                if spare.get(soldier.pk, 0) <= 0:
                    continue
                if soldier.soldier_type.role not in needs[operation.pk]:
                    continue
                OperationUnit.objects.create(
                    operation=operation, soldier=soldier, joined_at=now)
                spare[soldier.pk] -= 1
                given += 1
                moved = True
    return given


def _open_fronts(player):
    """Cuántos frentes tiene abiertos: **un barrido cuenta como uno**.

    Es lo que hace que una obra masiva de doce celdas quepa en el tope: doce filas, un frente. El
    tope existe para que la pantalla no sea una lista de barras, y un barrido no es una lista — es un
    área con un cerco alrededor.
    """
    open_ones = player.operations.filter(outcome=Operation.ACTIVE)
    loose = open_ones.filter(batch__isnull=True).count()
    batches = open_ones.exclude(batch__isnull=True).values('batch').distinct().count()
    return loose + batches


def _touches_any(x, y, cells):
    """Si (x, y) toca alguna de esas celdas **por un lado**. Sin diagonales: ver `sweep_cells`."""
    return any(cell in cells for cell in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)))


def _open_operation(player, x, y, now, active, soldiers, batch=None, reach=None):
    """Abrir una obra en (x, y). Devuelve `(obra, None)` o `(None, motivo)`.

    El cuerpo de `start_operation`, sacado aparte para que **abrir una y abrir muchas sean el mismo
    código**. Devuelve el motivo como texto en vez de una respuesta HTTP porque quien abre muchas no
    puede contestar 400 a la primera que falle: necesita el motivo para ponerlo en la lista y seguir.
    """
    if not soldiers:
        return None, NO_SOLDIERS
    open_fronts = _open_fronts(player)
    if batch is None and open_fronts >= settings.GAME_OPERATION_FRONTS:
        return None, TOO_MANY_FRONTS.format(n=open_fronts)
    # **La vecindad, o el área del barrido.** Una obra suelta tiene que tocar la ciudad; una celda de
    # un barrido puede estar dentro del área y llegar a la muralla a través de las otras. Ver
    # `sweep_operations`, que es quien pasa `reach`.
    if not player.touches_colony(x, y) and not (reach and _touches_any(x, y, reach)):
        return None, NOT_ADJACENT
    # **Una arena no se trabaja: se pelea.** Las celdas que esconden algo —un hallazgo del convoy o
    # un cofre— son las del otro juego, el que se juega con las manos, y dejar que una brigada las
    # tomara sola convertiría lo único que hay que jugar en algo que se puede esperar. Ver
    # `terrain.arena_cell` y `open_arena`.
    if terrain.arena_cell(x, y, player.map_seed):
        return None, IS_ARENA

    _cell(player, x, y)
    # Bloqueada mientras se lee, igual que en el asedio: el trabajo hecho vive en la celda, así que
    # dos obras que arrancaran a la vez en la misma celda partirían las dos de ella intacta.
    parcel = Parcel.objects.select_for_update().get(game=player, x=x, y=y)
    if parcel.owner_id is not None:
        return None, ALREADY_TAKEN
    if _operation_at(player, x, y) is not None:
        return None, OPERATION_HERE

    # La cuadrilla, antes de crear nada: si no hay una de cada oficio, no hay obra. Se cuentan las
    # plazas a mano y no con `busy_count` porque las que se van reservando en este bucle todavía no
    # existen en la base de datos — y dos oficios que salieran del mismo taller se contarían dos
    # veces la misma plaza.
    crew, missing = [], []
    spare = {soldier.pk: soldier.slots - soldier.busy_count for soldier in soldiers}
    for role in works_engine.roles_needed(x, y, terrain.is_guarded(x, y, player.map_seed)):
        machine = next(
            (s for s in soldiers
             if s.soldier_type and s.soldier_type.role == role and spare.get(s.pk, 0) > 0),
            None,
        )
        if machine is None:
            missing.append(role)
            continue
        spare[machine.pk] -= 1
        crew.append(machine)
    if missing:
        trades = ', '.join(works_engine.trade_name(role) for role in missing)
        return None, NO_CREW.format(trades=trades, each=trades)

    operation = Operation.objects.create(
        player=player,
        parcel=parcel,
        batch=batch,
        # Ablandada por la batería, si hay una machacando la celda. Es el único sitio donde el
        # bombardeo decide algo en este modelo, y decide lo mismo que decidía en el asedio: menos
        # que batir. El botín no baja, que se mide contra la defensa completa.
        defence=support.softened(parcel.current_defence(now), active, x, y, now),
        # Los contratiempos de la celda, con sus fases. **Con `guarded`**, que es lo que decide
        # cuántas fases tiene: una celda con hallazgo la defiende La Guardia, que no trae rasgos, y
        # sin pasarlo el plan de contratiempos hablaba de fases que esta obra no tiene.
        setbacks=works_engine.setbacks(
            x, y, terrain.is_guarded(x, y, player.map_seed)),
        # La prisa de la apertura, congelada aquí con la defensa: las primeras obras de una colonia
        # van mucho más rápido, y el descuento se apaga cuando la cadena está montada. Es lo que
        # hace que la primera conquista de una partida se pueda ver terminar. Ver
        # `GAME_OPERATION_HASTE`.
        haste=works_engine.haste(active, player.parcels.count()),
        advanced_at=now,
        started_at=now,
    )
    OperationUnit.objects.bulk_create([
        OperationUnit(operation=operation, soldier=machine, joined_at=now) for machine in crew
    ])
    operation.refresh_from_db()
    return operation, None


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def assign_machine(request):
    """Poner una máquina en una obra, o traerla de vuelta.

    **El trabajo hecho hasta ahora ya está contado** cuando esto se ejecuta, porque el tick de la
    petición avanza las obras antes de tocar nada. Así que mover una máquina no regala ni quita
    trabajo pasado: cambia el ritmo a partir de este segundo, que es exactamente lo que el jugador
    espera de una brigada.

    Traerla de vuelta es gratis y no tiene ventana: una máquina no es un compromiso, es una
    asignación. Lo que cuesta es el tiempo que ha estado en el sitio equivocado.

    Con `all` se mandan **todas las plazas libres de ese chasis** de una vez. Es lo mismo que pulsar
    el + varias veces, y existe porque eso es lo que se hace siempre: la jugada normal es «este
    taller, entero, aquí». En una sola petición además no hay estado intermedio — con tres clics
    seguidos el panel se redibuja tres veces y los botones se mueven bajo el cursor.

    Y con `min` se hace lo contrario: **se deja una sola y vuelven las demás**. Es la jugada de
    recoger sin parar la obra — con una máquina la fase sigue avanzando, así que la celda **se va a
    completar igual**, solo más despacio, y las plazas que se liberan abren otro frente. Con el `−`
    a pulsaciones se llega al mismo sitio contando de uno en uno y con el riesgo de pasarse: quitar
    la última para la obra en seco.
    """
    if conquest_mode() != 'operations':
        return Response({'error': WRONG_MODE_WORKS}, status=409)
    x, y, error = _target_coords(request)
    if error:
        return Response({'error': error}, status=400)

    player = _player_for_update(request.user)
    now, active, soldiers = _tick(player)
    operation = _operation_at(player, x, y)
    if operation is None:
        return Response({'error': NO_OPERATION}, status=400)

    try:
        wanted = int(request.data.get('soldier'))
    except (TypeError, ValueError):
        return Response({'error': 'Falta la máquina'}, status=400)
    soldier = next((s for s in soldiers if s.pk == wanted), None)
    if soldier is None:
        return Response({'error': 'Esa máquina no es tuya'}, status=400)

    if request.data.get('min'):
        # Deja la primera que llegó y devuelve el resto. La primera y no una cualquiera para que el
        # orden sea estable: pulsar «mín» dos veces seguidas tiene que dar lo mismo.
        units = list(operation.units.filter(soldier=soldier).order_by('id'))
        if len(units) <= 1:
            return Response({'error': NOT_ON_SITE if not units else ONLY_ONE_LEFT}, status=400)
        for unit in units[1:]:
            unit.delete()
    elif request.data.get('remove'):
        unit = operation.units.filter(soldier=soldier).order_by('-id').first()
        if unit is None:
            return Response({'error': NOT_ON_SITE}, status=400)
        unit.delete()
    else:
        free = soldier.slots - soldier.busy_count
        if free <= 0:
            return Response({'error': NO_SLOTS}, status=400)
        wanted = free if request.data.get('all') else 1
        OperationUnit.objects.bulk_create([
            OperationUnit(operation=operation, soldier=soldier, joined_at=now)
            for _ in range(wanted)
        ])

    # Se relee para que el payload cuente las plazas de ahora y no las de antes de tocarlas.
    operation.refresh_from_db()
    return Response(_operation_payload(player, operation, active))


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def crew_sweep(request):
    """**Repartir todas las plazas libres por el área**, de dentro hacia fuera.

    > «Cuando cliques a una zona en construcción con Alt apretado, automáticamente le asigne de forma
    > equitativa todas las unidades disponibles a las celdas.»

    Es «ir con todo» pero para un barrido: el mismo gesto que llena una obra suelta, aplicado al área
    entera. Reparte a vueltas —una máquina por celda y otra vuelta— empezando por las celdas más
    cercanas a la muralla, porque son las que desbloquean a las de detrás.

    Sirve igual si se pulsa una obra suelta: entonces el «área» es esa obra y el reparto es llenarla.
    Así el gesto no tiene dos significados según dónde caiga el clic.
    """
    if conquest_mode() != 'operations':
        return Response({'error': WRONG_MODE_WORKS}, status=409)
    x, y = _coords(request)
    player = _player_for_update(request.user)
    now, active, _ = _tick(player)

    here = _operation_at(player, x, y)
    if here is None:
        return Response({'error': NO_WORK}, status=400)
    group = (list(player.operations.filter(outcome=Operation.ACTIVE, batch=here.batch)
                  .select_related('parcel'))
             if here.batch else [here])

    given = _spread_spares(player, group, active, now)
    if given == 0:
        return Response({'error': NO_SLOTS}, status=400)
    return Response({
        'player': serialize_player(player),
        'spread': given,
        'operations': [serialize_operation(operation) for operation in group],
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def crew_operation(request):
    """**Ir con todo**: llenar esta obra con cada plaza libre que le sirva.

    Abrir una obra manda una máquina de cada oficio que pide —lo justo para que no nazca muerta— y
    esto es la otra decisión, la de después: *toda* la brigada aquí. Una celda de tres fases con dos
    Trípodes, una Nevera y una Oruga libres se llena en un clic en vez de en seis.

    ### Qué manda, exactamente

    Todas las plazas libres de **los oficios que la obra todavía necesita** (`roles_left`). Ni las de
    un oficio cuya fase ya pasó —volverían a casa en el siguiente tick, y mientras rinden cero— ni
    las de un chasis que esta celda no pide, que es lo mismo. «Todo» quiere decir todo lo que sirve.

    ### Por qué es un botón y no una opción al abrir

    Se pensó como «abrir» y «abrir con todo». Y son dos preguntas de momentos distintos: al abrir lo
    que se decide es **dónde**, y con qué se decide mirando el plan de fases que solo existe cuando
    la obra está abierta. Un segundo botón en el informe habría hecho la decisión antes de tener
    delante la información. Aquí, con la brigada ya en pantalla, «todo» es una respuesta y no una
    apuesta.
    """
    if conquest_mode() != 'operations':
        return Response({'error': WRONG_MODE_WORKS}, status=409)
    x, y, error = _target_coords(request)
    if error:
        return Response({'error': error}, status=400)

    player = _player_for_update(request.user)
    now, active, soldiers = _tick(player)
    operation = _operation_at(player, x, y)
    if operation is None:
        return Response({'error': NO_OPERATION}, status=400)

    spare = {soldier.pk: soldier.slots - soldier.busy_count for soldier in soldiers}
    units = []
    for role in operation.roles_left():
        for soldier in soldiers:
            kind = soldier.soldier_type
            if kind is None or kind.role != role:
                continue
            while spare.get(soldier.pk, 0) > 0:
                spare[soldier.pk] -= 1
                units.append(OperationUnit(operation=operation, soldier=soldier, joined_at=now))
    if not units:
        return Response({'error': NO_SLOTS}, status=400)
    OperationUnit.objects.bulk_create(units)

    operation.refresh_from_db()
    return Response(_operation_payload(player, operation, active))


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def abandon_operation(request):
    """Cerrar una obra a medias. **El trabajo hecho se queda en la celda.**

    Y se queda como defensa derribada, que es la misma moneda con la que un asedio perdido deja su
    marca: desde ahí la celda se regenera al ritmo de `GAME_DEFENCE_RECOVERY`, así que volver pronto
    es encontrarse la mitad del trabajo hecho y volver tarde es empezar de cero. Eso es lo que hace
    que abandonar sea una decisión y no un castigo.
    """
    if conquest_mode() != 'operations':
        return Response({'error': WRONG_MODE_WORKS}, status=409)
    x, y, error = _target_coords(request)
    if error:
        return Response({'error': error}, status=400)

    player = _player_for_update(request.user)
    now, active, _ = _tick(player)
    operation = _operation_at(player, x, y)
    if operation is None:
        return Response({'error': NO_OPERATION}, status=400)

    total = operation.total()
    share = (operation.progress / total) if total > 0 else Decimal('0')
    parcel = operation.parcel
    parcel.record_assault(max(Decimal('0'), operation.defence * (1 - share)), now)
    parcel.save(update_fields=['defence', 'defence_at'])

    operation.outcome = Operation.ABANDONED
    operation.finished_at = now
    operation.save(update_fields=['outcome', 'finished_at'])
    operation.units.all().delete()

    return Response({
        'player': serialize_player(player, active),
        'parcel': serialize_parcel(parcel, player, now, active),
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
    if parcel.covered:
        return Response({'error': COVERED_GROUND}, status=400)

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
    # Y lo mismo, por el mismo motivo, para lo que está enterrado: grúa, vigía y recolector. La
    # comprobación va aquí y no solo en el menú porque una petición no viene solo del menú.
    if blueprint.key in terrain.buried_keys():
        return Response({'error': BURIED}, status=400)
    # Y lo que la colonia todavía no sabe construir. Hasta ahora esto no hacía falta: lo único
    # bloqueado eran los talleres, y los talleres no pasan por aquí. Con la escalera de los
    # componentes sí hace falta, porque **la fábrica de un tramo llega con su chasis** — y una
    # puerta que solo cierra el menú no es una puerta. Ver `Player.knows`.
    if not player.knows(blueprint):
        return Response({'error': NOT_LEARNED}, status=400)
    # Y lo que solo sirve en el asedio, mientras se conquiste con obras: cobrarle a alguien 3.000
    # monedas por un edificio que no está conectado a nada es lo peor que puede hacer una tienda.
    if conquest_mode() != 'siege' and blueprint.key in support.SIEGE_ONLY:
        return Response({'error': WRONG_MODE_SIEGE_ONLY}, status=400)

    # Y la cochera, que **no se pone sola**: es parte del taller al que se pega, así que hay que
    # elegirle uno y tiene que estar ahí al lado. Se comprueba antes de cobrar, porque una cochera
    # sin taller no haría absolutamente nada y cobrarla sería vender humo — que es lo que pasaba
    # cuando la regla era la adyacencia: se podía plantar una en medio del campo.
    host = None
    if blueprint.key == support.GARAGE:
        try:
            host = _garage_host(parcel, request.data.get('attach'), active)
        except ValueError as bad:
            return Response({'error': str(bad)}, status=400)

    # Y la **huella**: un edificio de 2×2 pide su cuadrado, y se comprueba antes de cobrar. La
    # esquina que se pulsa es la de arriba a la izquierda y crece hacia la derecha y hacia abajo —
    # una sola convención, para que lo que se ve al soltar la ficha sea lo que se construye.
    side = int(blueprint.footprint or 1)
    ground = []
    if side > 1:
        try:
            ground = _footprint(player, parcel, side)
        except ValueError as bad:
            return Response({'error': str(bad)}, status=400)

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
    # El dueño se apunta ya, con la obra empezada y el edificio todavía a nivel 0. No da plazas
    # hasta que termine —eso lo filtra `support.garage_bonus`— pero la pertenencia se decide al
    # comprar, no al terminar: así el mapa dibuja la rampa desde el primer segundo y lo que se ve
    # mientras la cuadrilla trabaja es lo que se ha comprado.
    parcel.attached_to = host
    # **Empieza la obra.** El edificio no existe todavía: nivel 0 hasta que la cuadrilla termine,
    # así que no produce nada. Lo que sí hace desde este minuto es consumir — ver
    # `Parcel.pending_upkeep` — porque si no, dos obras aprobadas por separado dejarían la colonia
    # en déficit al terminar juntas.
    # En la apertura la obra es **instantánea** —ver `operations.opening_build`— así que entra por la
    # misma puerta que el interruptor de depuración: nivel 1 y no hay cuadrilla ocupada. Se decide
    # aquí y no en el plano porque el plano no sabe de qué colonia se trata.
    seconds = works_engine.opening_build(
        blueprint.build_time(0), active, player.parcels.count())
    if instant or seconds <= 0:
        parcel.level = 1
    else:
        parcel.start_work(1, now, seconds=seconds)
    parcel.save()
    # Las celdas del patio se sellan aquí, apuntando al edificio: desde este momento están ocupadas
    # aunque la obra no haya terminado, porque lo que está ocupado es **el suelo**. Ver
    # `Parcel.covered`.
    for cell in ground:
        cell.attached_to = parcel
        cell.save(update_fields=['attached_to'])
    # La experiencia se cobra al empezar, con el dinero. Lo que se paga es la decisión, y esperar
    # a que termine la obra para darla solo movería el mismo número más tarde.
    player.award_xp(settings.GAME_XP_BUILD)
    player.save()

    around = player.active_parcels()
    parcel_data = serialize_parcel(parcel, player, colony=around)

    answer = {'player': serialize_player(player), 'parcel': parcel_data}
    # Y si lo que se ha comprado es una cochera, el taller del que pasa a ser parte: su lista de
    # anexos es lo que el mapa levanta cuando lo mudas, así que tiene que llegar ya con ella.
    if host is not None:
        answer['parcels'] = [serialize_parcel(host, player, colony=around)]
    return Response(answer)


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
    target = Parcel.objects.filter(game=player, x=tx, y=ty).first()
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
    # Y si era una cochera, deja de pertenecer a su taller: lo que se cancela no existe.
    if parcel.level < 1:
        parcel.blueprint = None
        parcel.attached_to = None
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
    Y es **gratis**, a propósito: reordenar la ciudad es la clase de cosa que un jugador quiere
    poder hacer sin pagar una multa, y aquí hay motivos para querer hacerlo — la forma del recinto
    decide las sendas y las etapas de terraformación, y hay tres reglas que dependen de quién esté al
    lado de quién (el almacén dobla el silo, la depuradora baja el consumo y la cochera da plaza).
    Cobrar por colocar bien la manzana sería cobrar por jugar.

    ### Qué no se puede mudar, y qué sí

    Un taller cuyo autómata está **plantado en un tablero de asedio** no se muda: la máquina está
    literalmente de pie en una casilla de otra pantalla, y el edificio del que salió no puede
    desaparecer debajo.

    Una máquina **trabajando en una obra**, en cambio, no lo impide, y esto era un fallo que costaba
    entender: el taller del Zumbador con su única plaza en una obra no se podía mudar, y el mapa no
    daba ninguna pista de por qué — la pulsación larga simplemente no levantaba nada. La regla venía
    del asedio («no está en casa para recoger») y en el modelo de obras no dice nada: una obra no es
    un tablero, la máquina está en una celda del mapa y **nada de la obra depende de dónde esté su
    taller** — la brigada guarda la máquina, no sus coordenadas. Así que se muda, la obra sigue, y la
    máquina volverá a un taller que está en otro sitio.

    ### Un taller se muda con sus cocheras

    Una cochera es parte del taller (ver `models.Parcel.attached_to`), así que mudar el taller mueve
    **el conjunto entero con su forma**: el mismo desplazamiento para cada cochera. Un taller rodeado
    es una pieza de 3×3 que se mueve de una vez, y por eso la mudanza es más exigente que antes — no
    basta una casilla libre, hacen falta todas las del bloque. Si una no cabe, no se mueve nada:
    dejar el taller en un sitio y sus cocheras en otro rompería lo único que las hace parte de él.

    Las casillas que el propio bloque deja atrás **cuentan como libres**, que es lo que permite
    correr el conjunto una casilla o girarlo alrededor de sí mismo. Y una cochera sola sí se puede
    mudar, pero solo a otra casilla que siga tocando su taller.

    Se hace en dos pasadas —vaciar todas las celdas y después escribir los destinos— porque origen y
    destino se solapan: escribiendo a la vez que se vacía, un anexo que aterriza donde estaba otro se
    borraría a sí mismo.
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
    # `deployed_count` y no `at_front`: lo que impide mudar es tener una máquina **en un tablero**,
    # no tenerla trabajando. Ver el bloque de arriba — con `at_front`, un taller de una plaza metida
    # en una obra era inamovible y sin explicación.
    if soldier is not None and soldier.deployed_count > 0:
        return Response(
            {'error': 'Ese autómata está plantado en un asedio: no puede mudarse'}, status=400)

    # Una cochera no se separa de su taller: el bloque es un edificio, y media mudanza lo partiría.
    # `host` viaja con ella, porque la primera pasada la va a desenganchar de todo.
    host = source.attached_to if source.blueprint.key == support.GARAGE else None
    if host is not None and max(abs(host.x - tx), abs(host.y - ty)) != 1:
        return Response({'error': GARAGE_LEAVES_HOST}, status=400)

    # Todas las filas en juego, **una sola por coordenada**: origen, destino y anexos se solapan, y
    # dos objetos Python para la misma celda harían que la segunda escritura pisara la primera. De
    # ahí el `setdefault` al montar el bloque: si un anexo *es* la casilla de destino —correr el
    # conjunto una casilla— el que manda es el objeto que ya está en la tabla.
    rows = {(sx, sy): source, (tx, ty): target}
    block = [
        rows.setdefault((annexe.x, annexe.y), annexe)
        for annexe in source.annexes.select_related('blueprint')
    ]
    if any(annexe.working for annexe in block):
        return Response({'error': ANNEXE_WORKING}, status=400)

    dx, dy = tx - sx, ty - sy
    # Las celdas que el bloque deja atrás: para lo que viene después están libres.
    leaving = {(sx, sy)} | {(annexe.x, annexe.y) for annexe in block}
    # Y **aquí** la comprobación del destino, no antes de saber qué se mueve.
    #
    # Esto era un fallo de verdad: mudar el taller del Zumbador una casilla a la izquierda contestaba
    # «la parcela de destino ya está construida», porque a la izquierda estaba **su propia cochera**.
    # El mapa lo daba por bueno —la casilla la deja el propio bloque— y el servidor lo rechazaba con
    # una frase que hablaba de otra cosa. Correr el conjunto o girarlo alrededor de sí mismo es la
    # mudanza más natural que hay con un bloque de 3×3, y era justo la que no se podía hacer.
    if target.level >= 1 and (tx, ty) not in leaving:
        return Response({'error': 'La parcela de destino ya está construida'}, status=400)
    wanted = [(annexe.x + dx, annexe.y + dy) for annexe in block]
    missing = [cell for cell in wanted if cell not in rows]
    if missing:
        query = Q()
        for cx, cy in missing:
            query |= Q(x=cx, y=cy)
        for parcel in player.parcels.filter(query).select_related('blueprint'):
            rows.setdefault((parcel.x, parcel.y), parcel)

    trouble = NO_ROOM_FOR_BLOCK.format(
        count='cochera' if len(block) == 1 else f'{len(block)} cocheras')
    for cell in wanted:
        landing = rows.get(cell)
        if landing is None or is_origin(*cell):
            return Response({'error': trouble}, status=400)
        if landing.working:
            return Response({'error': trouble}, status=400)
        if landing.level >= 1 and cell not in leaving:
            return Response({'error': trouble}, status=400)

    # Primera pasada: se apunta lo que hay y se vacían todas las celdas del bloque. A mano y no con
    # raze(), que borra el soldado y desengancha los anexos: aquí las dos cosas se mudan.
    moves = [(source, target)] + [(annexe, rows[(annexe.x + dx, annexe.y + dy)])
                                  for annexe in block]
    carried = [
        (landing, mover.blueprint, mover.level, mover.stored)
        for mover, landing in moves
    ]
    for mover, _ in moves:
        mover.blueprint = None
        mover.level = 0
        mover.stored = Decimal('0')
        mover.attached_to = None
        mover.save()

    # Segunda pasada: los destinos, ya con todo el bloque descargado.
    for landing, blueprint, level, stored in carried:
        landing.blueprint = blueprint
        landing.level = level
        landing.stored = stored
    # Y las cocheras vuelven a colgar del taller **en su casilla nueva**. Una cochera que se muda
    # sola vuelve a colgar del taller de siempre, que no se ha movido.
    for landing, _, _, _ in carried[1:]:
        landing.attached_to = target
    target.attached_to = host
    for landing, _, _, _ in carried:
        landing.save()
    if soldier is not None:
        soldier.parcel = target
        soldier.save(update_fields=['parcel'])

    around = player.active_parcels()
    # Todas las celdas en juego, no solo las dos del edificio: el cliente tiene que repintar también
    # las que dejaron las cocheras.
    parcels = [serialize_parcel(row, player, colony=around) for row in rows.values()]
    return Response({'player': serialize_player(player), 'parcels': parcels})


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def attach_garage(request):
    """Cambiar de taller una cochera ya puesta.

    Es la salida a la única pregunta que la construcción no hace: una cochera en la esquina entre dos
    talleres se adhiere por defecto al que va corto de plazas (ver `_garage_host`), y si no era ése,
    esto lo arregla con un clic desde su ficha en vez de con un diálogo antes de comprar.

    Gratis y sin obra, como la mudanza: lo que se cambia es de quién es, no dónde está. Y el taller
    nuevo tiene que **tocarla**, porque lo que hace de la cochera parte del edificio es la casilla.
    """
    x, y = _coords(request)
    player = _player_for_update(request.user)
    _tick(player)
    choice = request.data.get('to') or {}
    try:
        hx, hy = int(choice.get('x')), int(choice.get('y'))
    except (TypeError, ValueError):
        return Response({'error': 'Faltan coordenadas del taller'}, status=400)

    try:
        garage = _get_owned_parcel(player, x, y)
        host = _get_owned_parcel(player, hx, hy)
    except Parcel.DoesNotExist:
        return Response({'error': 'No tienes esa parcela'}, status=404)

    if garage.blueprint_id is None or garage.blueprint.key != support.GARAGE:
        return Response({'error': NOT_A_GARAGE}, status=400)
    if host.blueprint_id is None or host.blueprint.kind != BuildingKind.SOLDIER or host.level < 1:
        return Response({'error': NOT_A_WORKSHOP}, status=400)
    if max(abs(host.x - garage.x), abs(host.y - garage.y)) != 1:
        return Response({'error': GARAGE_NOT_TOUCHING}, status=400)

    before = garage.attached_to
    garage.attached_to = host
    garage.save(update_fields=['attached_to'])

    around = player.active_parcels()
    # El taller de antes también cambia: pierde la plaza y pierde el anexo, así que viaja en la
    # respuesta. Sin él, el mapa seguiría creyendo que esa cochera es parte suya hasta el siguiente
    # refresco — y levantar el taller se llevaría una cochera que ya no es de nadie.
    touched = [garage, host] + ([before] if before is not None and before.pk != host.pk else [])
    parcels = [serialize_parcel(parcel, player, colony=around) for parcel in touched]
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
    # El ascenso que pide el tour es **instantáneo** mientras la colonia esté en la apertura, por la
    # misma razón que lo son las construcciones: ver `operations.opening_upgrade`. Entra por la
    # misma puerta que el interruptor de depuración — nivel arriba y no hay cuadrilla ocupada.
    seconds = works_engine.opening_upgrade(
        blueprint.build_time(parcel.level), player.parcels.count(),
        blueprint.kind == BuildingKind.SOLDIER, parcel.level)
    if instant or seconds <= 0:
        parcel.level += 1
    else:
        parcel.start_work(parcel.level + 1, now, seconds=seconds)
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
    """Recolectar todos los bancos de una vez, más la subvención. **Solo con un recolector.**

    Solo los bancos tienen algo que recolectar: es lo único que se acumula. Los demás edificios
    producen un caudal que se consume en el momento, así que no hay nada dentro que sacar.

    Este extremo existía y no tenía puerta: el botón de «Recolectar todo» se quitó del HUD porque
    con él dónde estuvieran los bancos daba exactamente igual. Vuelve detrás de un edificio, que es
    la diferencia entre una comodidad de serie y una que se gana — ver `support.HARVESTER`.
    """
    player = _player_for_update(request.user)
    _, parcels, _ = _tick(player)

    if not support.harvests(parcels):
        return Response({'error': NO_HARVESTER}, status=400)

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


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def skip_clock(request):
    """Que pase un minuto **ahora**. Herramienta de depuración.

    ### Cómo se hace pasar el tiempo en un juego que no tiene bucle

    Aquí no hay proceso de fondo: todo lo que avanza —la subvención, los silos de los bancos, las
    obras, las brigadas, la defensa que se cura— se calcula al leer, comparando el reloj de ahora
    con una marca guardada. Ver `Player.advance` y `Operation.advance`.

    Así que la única forma honesta de adelantar un minuto es **mover las marcas un minuto hacia
    atrás** y dejar que la petición siguiente cuente. Es exactamente lo que hace `rewind` en las
    pruebas, y por eso vale: no simula nada aparte ni escribe un estado que el juego no produzca —
    hace que el propio juego calcule un minuto de más, con sus mismas fórmulas.

    Se mueven **todas** las marcas de una vez. Adelantar solo unas sería peor que no adelantar:
    dejaría la colonia en un instante que su reloj no puede explicar —un banco que ha producido un
    minuto más que la obra de al lado— y eso es justo la clase de estado que este juego promete que
    no existe.

    `seconds` viaja en el cuerpo por si hace falta un salto más largo; por defecto son sesenta.

    ### Por qué está detrás de `GAME_DEBUG_TOOLS`

    Porque regala producción y termina obras. Como el interruptor de obra instantánea y el atajo del
    tutorial: el cliente pide, el servidor concede — y en producción esta ruta contesta 403.
    """
    if not settings.GAME_DEBUG_TOOLS:
        return Response({'error': NO_DEBUG}, status=403)

    try:
        seconds = int(request.data.get('seconds') or 60)
    except (TypeError, ValueError):
        seconds = 60
    # Un tope por si alguien manda un año: adelantar el reloj hace trabajo por cada tramo de obra,
    # y un salto absurdo sería una petición que no vuelve.
    seconds = max(1, min(seconds, 24 * 3600))
    jump = timedelta(seconds=seconds)

    player = _player_for_update(request.user)

    # El reloj de la colonia: la subvención y los silos.
    player.last_tick_at = player.last_tick_at - jump
    player.save(update_fields=['last_tick_at'])

    # Las obras de construcción y el bombardeo de las baterías, celda a celda. `conquered_at` no se
    # toca: es historia, no un reloj que cuente nada.
    for parcel in player.parcels.all():
        fields = []
        if parcel.ready_at is not None:
            parcel.ready_at = parcel.ready_at - jump
            fields.append('ready_at')
        if parcel.aimed_at is not None:
            parcel.aimed_at = parcel.aimed_at - jump
            fields.append('aimed_at')
        if fields:
            parcel.save(update_fields=fields)

    # La defensa del suelo libre que se está curando de un asalto. Se mueve la marca del daño, así
    # que la celda se cura un minuto más — es lo mismo que le pasaría esperando.
    for parcel in Parcel.objects.filter(game=player, owner__isnull=True,
                                        defence_at__isnull=False):
        Parcel.objects.filter(pk=parcel.pk).update(defence_at=parcel.defence_at - jump)

    # Las brigadas, que son las que el jugador está mirando cuando pulsa esto.
    for operation in Operation.objects.filter(player=player, outcome=Operation.ACTIVE):
        Operation.objects.filter(pk=operation.pk).update(advanced_at=operation.advanced_at - jump)

    # Y la oleada del asedio, si el modo viejo está encendido y hay una grabación a medias.
    for siege in Siege.objects.filter(player=player, outcome=Siege.ACTIVE, wave_at__isnull=False):
        Siege.objects.filter(pk=siege.pk).update(wave_at=siege.wave_at - jump)

    # Con las marcas movidas, **el juego cuenta el minuto él solo**: esto es una petición como otra
    # cualquiera, y `_tick` es lo que pone todo al día.
    _tick(player)

    return Response({'player': serialize_player(player), 'seconds': seconds})


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def skip_tutorial(request):
    """Dejar la colonia **como la deja el tutorial**, de golpe. Herramienta de depuración.

    ### Qué hace

    Lo mismo que el tour, en una petición: toma las cuatro celdas más blandas de la frontera,
    levanta la cadena en ellas —placa, pozo, huerto, banco—, cobra lo que el banco tenga y sube el
    taller del Trípode a serie 2. Y lo hace **por las mismas puertas que el jugador**: el botín se
    paga con `_take_cell`, los edificios se cobran de la cartera y el ascenso también. Al terminar,
    la partida está en un estado que se podría haber jugado a mano.

    Y por eso mismo hay una excepción anotada: si la cartera no llega, se levanta igual **sin
    cobrar** y la respuesta lo dice en `debt`. Un atajo de depuración que se queda a medias porque
    faltan doscientas monedas no sirve para lo que se hizo, que es llegar al final del tour veinte
    veces seguidas para mirar el paso once.

    ### Por qué está detrás de `GAME_DEBUG_TOOLS`

    Porque regala cuatro celdas y un ascenso. La bandera solo la enciende `settings/development.py`,
    así que en producción esta ruta contesta 403 y no hay forma de llamarla — la misma regla que el
    interruptor de obra instantánea, y por la misma razón: el cliente pide, el servidor concede.
    """
    if not settings.GAME_DEBUG_TOOLS:
        return Response({'error': NO_DEBUG}, status=403)

    player = _player_for_update(request.user)
    now, active, _ = _tick(player)

    # Las obras abiertas se cierran: el tour acaba sin frentes, y dejar uno a medias con la cadena
    # ya en pie es un estado que el juego normal no produce.
    Operation.objects.filter(player=player).delete()

    # Y las obras de construcción a medias se dan por terminadas, que es lo que significa «al
    # momento»: si el jugador pulsó el atajo con el banco a medio levantar, el banco está en pie.
    for parcel in player.parcels.exclude(ready_at__isnull=True):
        parcel.finish_work()
        parcel.save(update_fields=['level', 'pending_level', 'ready_at'])

    debt = Decimal('0')

    def pay(cost):
        """Cobrar si se puede, y apuntarlo si no. Devuelve si ha pagado."""
        nonlocal debt
        if player.can_afford(cost):
            player.spend(cost)
            return True
        debt += cost.get(Resource.MONEY.value, Decimal('0'))
        return False

    for key in works_engine.CHAIN:
        blueprint = BuildingBlueprint.objects.filter(key=key).first()
        if blueprint is None or _already_has(player, blueprint):
            continue
        # Un sitio donde ponerlo: una parcela vacía si ya la hay, y si no, la celda más blanda de
        # la frontera — el mismo criterio que el tour, hallazgos aparte para no quemar una máquina
        # enterrada en un atajo.
        parcel = player.parcels.filter(level__lt=1, blueprint__isnull=True).first()
        if parcel is None:
            cell = _softest_frontier_cell(player)
            if cell is None:
                break
            parcel = _cell(player, cell[0], cell[1])
            _take_cell(parcel, player, now)
        pay(blueprint.cost_at(0))
        parcel.blueprint = blueprint
        parcel.level = 1
        parcel.pending_level = 0
        parcel.ready_at = None
        parcel.save()

    # El banco cobrado y el taller subido, que son los dos últimos pasos del tour.
    for parcel in player.parcels.filter(level__gte=1):
        if parcel.blueprint and parcel.blueprint.produces == Resource.MONEY:
            parcel.collect(player)
            parcel.save(update_fields=['stored'])

    post = player.parcels.filter(
        blueprint__kind=BuildingKind.SOLDIER, level__gte=1).order_by('level').first()
    if post is not None and post.level < post.blueprint.max_level and post.level < 2:
        pay(post.blueprint.cost_at(post.level))
        post.level += 1
        post.pending_level = 0
        post.ready_at = None
        post.save()

    player.save()

    return Response({
        'player': serialize_player(player),
        'debt': str(debt),
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def upgrade_part(request):
    """Subir una pieza del autómata: cabeza, coraza, manos o piernas.

    Instantáneo y solo con monedas, y las dos cosas son decisiones. **Instantáneo** porque las piezas
    son la parte del juego que se compra para ir a pelear ya: un temporizador aquí sería un peaje
    entre la caja y la arena, y el reloj del juego ya vive en las obras. **Solo monedas** porque en
    este juego los componentes son caudal y no hay nada almacenado que gastar (ver `Player.wallet`) —
    y porque el dinero necesitaba exactamente esto: un sitio donde caer que se sienta.
    """
    player = _player_for_update(request.user)
    _tick(player)
    robot = getattr(player, 'robot', None)
    if robot is None:
        return Response({'error': NO_ROBOT}, status=400)

    part = request.data.get('part')
    if part not in arena_engine.PARTS:
        return Response({'error': NO_SUCH_PART}, status=400)
    level = getattr(robot, part)
    if level >= arena_engine.PART_MAX:
        return Response({'error': PART_AT_TOP}, status=400)

    cost = {Resource.MONEY.value: Decimal(arena_engine.part_cost(part, level))}
    if not player.can_afford(cost):
        return Response({'error': INSUFFICIENT_RESOURCES}, status=400)

    player.spend(cost)
    setattr(robot, part, level + 1)
    robot.save(update_fields=[part])
    player.save()
    return Response({'player': serialize_player(player), 'robot': serialize_robot(robot)})


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def rename_robot(request):
    """Ponerle nombre. Es lo que lo convierte en alguien y cuesta cero, que es lo correcto."""
    player = _player_for_update(request.user)
    robot = getattr(player, 'robot', None)
    if robot is None:
        return Response({'error': NO_ROBOT}, status=400)
    name = (request.data.get('name') or '').strip()[:24]
    if not name:
        return Response({'error': BAD_NAME}, status=400)
    robot.name = name
    robot.save(update_fields=['name'])
    return Response({'robot': serialize_robot(robot)})


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def open_arena(request):
    """Lo que hay dentro de una arena: las oleadas, el autómata y lo que se lleva quien gane.

    No cambia nada —se puede abrir, mirar y no entrar— porque lo que decide es el jugador: la pelea
    se juega en el cliente (ver el bloque de `arena.py`) y el servidor manda **el guion**. Que sea
    determinista es lo que permite perder, mejorar una pieza y volver a la misma pelea.
    """
    x, y, error = _target_coords(request)
    if error:
        return Response({'error': error}, status=400)

    player = _player_for_update(request.user)
    now, active, _ = _tick(player)
    robot = getattr(player, 'robot', None)
    if robot is None:
        return Response({'error': NO_ROBOT}, status=400)
    if not terrain.arena_cell(x, y, player.map_seed):
        return Response({'error': NO_ARENA}, status=400)
    if not player.touches_colony(x, y):
        return Response({'error': NOT_ADJACENT}, status=400)

    parcel = _cell(player, x, y)
    if parcel.owner_id is not None:
        return Response({'error': ALREADY_TAKEN}, status=400)

    spec = arena_engine.spec(x, y, player.map_seed)
    return Response({
        'arena': {
            **spec,
            'x': x,
            'y': y,
            # Qué esconde, para que la pantalla pueda decir a por qué vas. Un hallazgo se nombra; un
            # cofre no tiene nombre, es un cofre.
            'find': terrain.cache_key(x, y, player.map_seed),
            'prize': {key: str(value) for key, value in arena_engine.prize(parcel, spec).items()},
            'loot': str(parcel.loot()),
        },
        'robot': serialize_robot(robot),
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def settle_arena(request):
    """Cerrar una arena: si se ganó, la celda es tuya y el cofre se abre.

    El servidor no ha visto la pelea —no puede, ver `arena.py`— así que lo que hace aquí es lo que
    **sí** le corresponde: comprobar que esa celda era una arena y que estaba libre, y aplicar
    exactamente el premio que `open_arena` había puesto en juego. Un cliente que mienta con el
    resultado se hace trampas a sí mismo; lo que no puede es cobrar un premio que la celda no tenía.

    Perder no cuesta nada más que el rato: se puede volver. Es a propósito mientras la curva esté sin
    calibrar — el castigo natural de esta parte del juego es que la celda sigue ahí sin tomar.
    """
    x, y, error = _target_coords(request)
    if error:
        return Response({'error': error}, status=400)
    won = bool(request.data.get('won'))

    player = _player_for_update(request.user)
    now, active, _ = _tick(player)
    robot = getattr(player, 'robot', None)
    if robot is None:
        return Response({'error': NO_ROBOT}, status=400)
    if not terrain.arena_cell(x, y, player.map_seed):
        return Response({'error': NO_ARENA}, status=400)

    parcel = Parcel.objects.select_for_update().get(
        pk=_cell(player, x, y).pk)
    if parcel.owner_id is not None:
        return Response({'error': ALREADY_TAKEN}, status=400)

    if not won:
        return Response({
            'player': serialize_player(player),
            'robot': serialize_robot(robot),
            'won': False,
        })

    spec = arena_engine.spec(x, y, player.map_seed)
    prize = arena_engine.prize(parcel, spec)
    # La celda, por el camino compartido: botín, experiencia del jugador y lo que estuviera enterrado
    # en ella. Ganar una celda tiene que pagar lo mismo se gane como se gane — ver `_take_cell`.
    loot = _take_cell(parcel, player, now)
    parcel.save()
    # Y encima el cofre, que es lo que se lleva uno **por haber peleado**.
    player.earn(Resource.MONEY.value, prize['coins'])
    climbed = robot.award(prize['xp'])
    robot.save(update_fields=['xp'])
    player.save()

    around = player.active_parcels()
    return Response({
        'player': serialize_player(player),
        'robot': serialize_robot(robot),
        'parcel': serialize_parcel(parcel, player, colony=around),
        'won': True,
        'loot': str(loot),
        'prize': {key: str(value) for key, value in prize.items()},
        'levelled': climbed,
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def reset_game(request):
    """Empezar de nuevo: la colonia se borra y se vuelve a aterrizar.

    ### Qué se borra y qué no

    Se borra **la partida**, no la cuenta. El usuario, su contraseña y sus tokens siguen valiendo:
    lo que desaparece es todo lo que la partida ha producido —las celdas conquistadas con sus
    edificios y sus obras, los autómatas, los asedios, las obras de conquista y el historial de
    experiencia— y el jugador
    vuelve a salir con lo mismo que sale una cuenta recién registrada. Reutiliza `bootstrap_colony`
    a propósito: si el aterrizaje cambia algún día, el reinicio cambia con él sin que nadie se
    acuerde de tocar dos sitios.

    ### El mundo también se cura

    Las celdas que no son de nadie guardan una cosa: el daño de un asedio que no llegó a tomarlas,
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

    # Los asedios y las obras primero. Los dos apuntan a la celda que atacan, que **no** es del
    # jugador, así que borrar sus parcelas no se los llevaría por delante — y una partida nueva con
    # un asalto o una brigada de la anterior en marcha es justo el estado imposible que hay que
    # evitar. Se borran los dos sea cual sea el modo: el interruptor puede haber cambiado entre
    # partidas, y lo que aquí se limpia es lo que haya.
    Siege.objects.filter(player=player).delete()
    Operation.objects.filter(player=player).delete()
    # Y ahora las celdas de este mundo entero, no solo las conquistadas: con ellas caen los
    # edificios, las obras y los autómatas que viven dentro de su celda (`Soldier.parcel`, en
    # cascada), **y el daño del suelo libre**, que antes había que curar a mano porque las celdas
    # libres eran de todos. Ahora son de esta partida y se van con ella: empezar de nuevo es
    # empezar con el planeta intacto, que es lo que «volver a empezar» tiene que significar.
    player.cells.all().delete()

    # Los valores de salida se leen del modelo, no se copian aquí: son la definición de «cuenta
    # nueva», y dos sitios que dicen con cuánto dinero se empieza acaban discrepando.
    fields = Player._meta
    player.money = fields.get_field('money').default
    player.stipend = fields.get_field('stipend').default
    player.unlocked = []
    player.xp = 0
    player.last_tick_at = timezone.now()
    player.save()

    bootstrap_colony(player)

    return Response({'player': serialize_player(player)})


"""Aquí vivía el mercado de comida.

Vendía existencias de comida a un precio deliberadamente malo, y era la única forma de convertir
producción en monedas antes de tener un banco. Se ha ido con las existencias: la comida ya no se
acumula, así que no hay nada que vender — lo que hay es un caudal, y un caudal se sostiene o no se
sostiene.
"""
