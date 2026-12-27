import math
import uuid
from collections import Counter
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

from . import bichos
from . import operations as works_engine
from . import support
from . import terrain
from . import visor
from .bootstrap import bootstrap_colony, needs_bootstrap
from .catalogo import MURALLA
from .models import (
    Averia, BuildingBlueprint, BuildingKind, ConquistaAutomata, ConquistaJugada, Cuenta, Expedicion,
    Exploracion, Operation, OperationUnit, Parcel, Planeta, Player, Resource, Soldier, SoldierType,
    Visita,
)
from .motor import (apertura, construccion, expedicion, muralla, niebla, obra, obras_de_planeta, parte,
    planeta, poblacion, reparto, reservas, talleres, toma, terraformacion)
from . import brigade
from .serializers import (
    blueprint_levels, serialize_blueprint, serialize_briefing, serialize_fog, serialize_game,
    serialize_operation,
    serialize_parcel, serialize_player, serialize_reserves, serialize_soldier_type,
    serialize_story,
)

INSUFFICIENT_RESOURCES = 'Recursos insuficientes'
NO_SOLDIERS = 'No tienes autómatas con los que atacar'
ALREADY_TAKEN = 'Esta parcela ya está conquistada'
OUT_OF_WORLD = 'Ahí no hay nada: esa celda está fuera del sector'
NO_BUILD_CREW = ('Todas tus cuadrillas están ocupadas. Espera a que acaben, o levanta una grúa para '
                 'tener otra.')
ALREADY_WORKING = 'Aquí ya hay una obra en marcha'
ONLY_ONE = 'La colonia solo puede tener uno de estos'
NO_DEPOSIT = 'Aquí no hay yacimiento: la perforadora solo se pone encima de uno'
BURIED = 'Esto no se construye: está enterrado por el mapa, y se consigue tomando su celda'
# Lo que se contesta a quien pide una fábrica cuyo chasis todavía no ha desenterrado. Nombra la
# causa y el remedio, porque las dos están en el mapa.
NOT_LEARNED = ('Todavía no sabes construir esto: hace falta la máquina que lo consume, y está '
               'enterrada ahí fuera.')
NO_WORK = 'Aquí no hay ninguna obra'
# Lo que contesta una ruta de depuración cuando el servidor no las concede. Ver `_instant`.
NO_DEBUG = 'Las herramientas de depuración están apagadas en este servidor'
# Lo que se contesta a quien pide «deja una sola» cuando ya hay una sola. No es un error de verdad
# —el estado que pedía ya es el que hay— pero contestarlo evita que el panel se redibuje por nada.
ONLY_ONE_LEFT = 'Ya solo hay una de ésas en esta obra'
# Lo que se contesta a quien pide un edificio retirado. Ver `support.RETIRED`.
RETIRED_BUILDING = 'Este edificio está retirado.'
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
COVERED_GROUND = 'Esa casilla es el patio de un edificio grande'
NO_ROOM_FOR_FOOTPRINT = ('Este edificio ocupa {side}×{side} casillas y no caben: hacen falta las de '
                         'la derecha y las de abajo, libres y tuyas.')
# ── abrir muchas obras de una vez ────────────────────────────────────────────
#
# Un tope al tamaño de la petición. No es por rendimiento —cada celda es una consulta corta— es
# porque una lista sin tope es una puerta abierta: la marca la hace el jugador con el ratón y
# cincuenta es más de lo que cabe en la pantalla del mapa a cualquier zoom.
MANY_CAP = 50
TOO_MANY_CELLS = 'Demasiadas celdas de una vez: el tope son {n}'
NO_SWEEP = ('No hay por dónde barrer desde ahí: hace falta una celda libre pegada a tu colonia y '
            'una máquina libre de lo que pida.')
ARCHIVED_GAME = 'Esa partida está archivada: ya no se puede jugar'
ONLY_GAME = 'Es tu única partida: para volver a empezar, usa «Empezar de nuevo»'
NO_SUCH_GAME = 'En esa ranura no hay ninguna partida'
NOT_ADJACENT = (
    'Esa celda no toca tu ciudad. La muralla encierra un solo recinto, así que solo puedes '
    'conquistar terreno pegado a lo que ya tienes (las diagonales cuentan).'
)
NO_OPERATION = 'Aquí no hay ninguna obra de conquista'
HELP_NOT_ON_SITE = 'Este autómata no está en esa obra'
ALREADY_HELPED = 'En esta obra ya has ayudado: solo se puede una vez'
HELP_BLOCKED = 'La obra está parada: trae la máquina que falta antes de ayudar'
TOO_MANY_FRONTS = ('Ya tienes {n} obras abiertas, que son todas las que la brigada puede atender. '
                   'Termina una o abandónala.')
# Lo que se contesta a quien intenta abrir una obra sin poder poner **una máquina de cada oficio
# que la celda pide**. Nombra los chasis que faltan, porque el remedio es distinto según cuál sea:
# si no lo tienes, está enterrado ahí fuera; si lo tienes, está ocupado en otro frente.
NO_TRADE_CREW = ('Esta obra pide {trades} y no tienes ninguna máquina libre de {each}. Trae una '
                 'de otra obra, o amplía su taller.')
NO_SLOTS = 'No queda ninguna libre: están todas trabajando'
NOT_ON_SITE = 'Esa máquina no está en esta obra'
OPERATION_HERE = 'Ya tienes una obra abierta en esa celda'
IN_FOG = 'Esa celda está en la niebla: hay que reconocerla antes de poder conquistarla.'
SCOUT_REFUSED = {
    niebla.YA_CONOCIDA: 'Esa celda ya está reconocida',
    niebla.YA_EN_CAMINO: 'Ya va un explorador hacia esa celda',
    niebla.LEJOS: 'El explorador solo llega a las celdas que tocan una ya reconocida',
    niebla.SIN_PLAZA: 'No queda ninguna sonda libre: espera a que vuelva una',
}
# A pie va una máquina concreta, que tiene que ser de la colonia.
SCOUT_FOOT_REFUSED = {
    **SCOUT_REFUSED,
    niebla.SIN_MAQUINAS: 'No tienes ese autómata',
}


GAME_HERE = 'Ya hay una partida abierta en esa celda'
NO_FREE_AUTOMATA = 'No tienes ningún autómata libre: están trabajando, jugando o averiados'
NO_GAME = 'Esa partida ya no está abierta'
GAME_REFUSED = {
    muralla.ALTURAS: 'Faltan las alturas de los tramos, de 0 a 1',
    muralla.DURACION: 'La duración no cuadra con la partida',
    muralla.SIN_CERRAR: 'La partida no está ganada: queda muro por cerrar',
    muralla.CERRADA: 'Con el muro cerrado, la partida está ganada',
    muralla.CAIDOS: 'Los autómatas caídos no son de esta partida',
}


EXPEDITION_REFUSED = {
    expedicion.YA_ALCANZADO: 'Esa expedición ya ha llegado',
    expedicion.YA_EN_CAMINO: 'Ya hay una expedición en camino',
    expedicion.SIN_PUERTO: 'Hace falta un puerto terminado en Marte',
    expedicion.SIN_DINERO: INSUFFICIENT_RESOURCES,
}


PLANET_WORK_REFUSED = {
    obras_de_planeta.OTRO_CUERPO: 'Las obras de planeta solo se hacen en Marte',
    obras_de_planeta.SIN_MONEDAS: 'No te llegan las monedas',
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
    landing at once must not both spend or collect the same resources."""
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

    Las obras se cierran **antes** de leer las parcelas activas, y ese orden importa: un banco que
    terminó hace media hora tiene que estar en la lista para que se cuente lo que ha producido, y
    para que la respuesta no enseñe una obra que ya no existe.
    """
    now = timezone.now()
    _expire_games(player, now)
    # **Antes de cambiar nada**: las celdas que ya eran verdes en el último tick. Lo que se vuelva
    # verde ahora (una obra, una conquista, un umbral) no rinde más por el tiempo anterior.
    verdes = player.verdes_por_cuerpo()
    _finish_explorations(player, now)
    # Antes de poner al día los planetas, para que el recién alcanzado cuente desde que se llegó.
    _land_expeditions(player, now)
    # **El planeta, antes de cerrar las obras**: necesita saber cuándo vence cada una para contar su
    # aporte solo desde entonces, y `finish_works` borra esa hora.
    _advance_planets(player, now, verdes)
    # Los colonos, igual: antes de cerrar las obras.
    _advance_population(player, now)
    for cuerpo in player.cuerpos():
        with player.en(cuerpo):
            player.finish_works(now)
            # **Las obras de conquista, antes de leer las parcelas.** Una obra que ha terminado
            # captura su celda, y si esa celda escondía un edificio lo levanta con nivel 1: leyendo
            # las parcelas después, ese edificio ya cuenta en el caudal de esta misma respuesta. Es
            # el mismo orden y por el mismo motivo que las obras de construcción de la línea de
            # arriba.
            _advance_operations(player, now)
            # Después de las conquistas, para que las celdas recién tomadas entren en la cuenta.
            _mature_soil(player, now)
    parcels = player.active_parcels()
    soldiers = player.soldiers(parcels)
    touched = player.advance(now, parcels, verdes)
    for parcel in touched:
        parcel.save(update_fields=['stored'])
    player.save()
    return now, parcels, soldiers


def _expire_games(player, now):
    """Cerrar las conquistas jugadas que se quedaron abiertas y borrar las averías ya pasadas."""
    limit = MURALLA['duracion']['maxima'] + MURALLA['duracion']['margen']
    player.conquistas.filter(
        resultado=ConquistaJugada.ABIERTA, iniciada_en__lt=now - timedelta(seconds=limit),
    ).update(resultado=ConquistaJugada.CADUCADA, terminada_en=now)
    Averia.objects.filter(soldier__parcel__owner=player, hasta__lte=now).delete()


def _advance_planets(player, now, verdes):
    """Poner al día todos los planetas de la partida. `verdes` va por cuerpo."""
    for cuerpo in player.cuerpos():
        with player.en(cuerpo):
            _advance_planet(player, now, verdes.get(cuerpo, frozenset()))


def _finish_explorations(player, now):
    """Dar por reconocidas las celdas cuyo explorador ya ha vuelto."""
    for trip in player.exploraciones.filter(
            returned_at__isnull=True, ready_at__lte=now).select_related('parcel'):
        Parcel.objects.filter(pk=trip.parcel_id).update(reconocida=True)
        trip.returned_at = trip.ready_at
        trip.save(update_fields=['returned_at'])


def _land_expeditions(player, now):
    """Crear el planeta de las expediciones que ya han llegado, con su reloj en la hora de llegada."""
    for trip in player.expediciones.filter(llego_en__isnull=True, llega_en__lte=now):
        Planeta.objects.get_or_create(
            partida=player, cuerpo=trip.destino,
            defaults={**planeta.iniciales(trip.destino), 'avanzado_en': trip.llega_en})
        trip.llego_en = trip.llega_en
        trip.save(update_fields=['llego_en'])


def _advance_population(player, now):
    """Dar la gente de los umbrales cruzados y llenar las plazas de los módulos terminados. No
    guarda: lo hace quien llama.

    Los colonos son de la partida: cuentan los umbrales y las viviendas de todos sus planetas.
    """
    parcels = []
    for cuerpo in player.cuerpos():
        with player.en(cuerpo):
            parcels += Planeta.parcelas_de(player)
            new = poblacion.de_umbrales(
                planeta.cruzados(Planeta.de(player)), player.gente_de_umbrales)
        player.gente_de_umbrales = {**player.gente_de_umbrales, **new}
        player.colonos += sum(new.values())
    player.colonos = poblacion.avanzar(
        player.colonos, player.last_tick_at, now, altas=poblacion.altas(parcels),
        de_umbral=sum(player.gente_de_umbrales.values())).colonos


def _advance_planet(player, now, verdes):
    """Poner al día el planeta y las reservas de la partida y guardarlos."""
    world = Planeta.de(player)
    parcels = Planeta.parcelas_de(player)
    # Las reservas primero: comparten el reloj, y `planeta.avanzar` lo mueve.
    reservas.avanzar(
        world, parcels, world.avanzado_en, now, semilla=player.map_seed,
        origin_power=settings.GAME_ORIGIN_POWER, origin_parts=settings.GAME_ORIGIN_PARTS,
        verdes=verdes, cuerpo=world.cuerpo, ciclo=world.ciclo())
    contributions = planeta.aportes(
        parcels, world.avanzado_en, now,
        origin_power=settings.GAME_ORIGIN_POWER, origin_parts=settings.GAME_ORIGIN_PARTS,
        verdes=verdes, ciclo=world.ciclo())
    planeta.avanzar(world, contributions, now, semilla=world.semilla)
    world.save()


def _mature_soil(player, now):
    """El suelo del planeta que se mira madura solo. Ver `terraformacion.madurar`."""
    world = Planeta.de(player)
    changed, world.suelo_desde = terraformacion.madurar(
        player.niveles(), player.madurado(), world.suelo_desde, now,
        planeta.tope_de_etapa(world))
    for (x, y), steps in changed.items():
        player.terreno().filter(x=x, y=y).update(madurado=steps)
    world.save(update_fields=['suelo_desde'])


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
    for operation in player.obras_de_conquista().filter(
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
    final. Adónde va cada una lo decide `motor.toma.reciclar`.

    Fuera de un barrido no hace nada: una obra suelta no tiene con quién compartir.
    """
    if not freed or operation.batch is None:
        return 0
    others = list(player.operations.filter(outcome=Operation.ACTIVE, batch=operation.batch)
                  .exclude(pk=operation.pk).select_related('parcel'))
    if not others:
        return 0
    roles = [soldier.soldier_type.role if soldier.soldier_type else None for soldier in freed]
    fronts = [
        toma.Frente(
            other.parcel.x, other.parcel.y, other.parcel.ring, other.waiting,
            () if other.waiting else tuple(other.roles_left()))
        for other in others
    ]
    moves = toma.reciclar(roles, fronts)
    for machine, front in moves:
        OperationUnit.objects.create(
            operation=others[front], soldier=freed[machine], joined_at=now)
    return len(moves)


def _settle_waiting(player, now):
    """Anexionar las obras **acabadas y en espera** que ya toquen la colonia, en cascada.

    Una celda del interior de un barrido puede terminar su trabajo antes que la vecina que la une a
    la muralla, y la colonia es un solo recinto: no se puede anexionar un trozo suelto. Así que la
    obra se queda hecha, esperando, y esto la cierra en cuanto tiene por dónde entrar.

    Cuáles entran y en qué orden lo decide `motor.toma.anexionables`; aquí se cierran.
    """
    waiting = list(player.obras_de_conquista().filter(
        outcome=Operation.ACTIVE, waiting=True).select_related('parcel'))
    if not waiting:
        return []
    cells = [(one.parcel.x, one.parcel.y) for one in waiting]
    taken = []
    for index in toma.anexionables(cells, player.cells_held()):
        operation = waiting[index]
        operation.outcome = Operation.WON
        operation.finished_at = now
        operation.waiting = False
        operation.save()
        _take_cell(operation.parcel, player, now)
        operation.parcel.save()
        taken.append(operation.parcel)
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
        # Lo de antes se cuenta con las obras aún en pie: al darlas por hechas se pierde su hora.
        _advance_planets(player, timezone.now(), player.verdes_por_cuerpo())
        for cuerpo in player.cuerpos():
            with player.en(cuerpo):
                for parcel in player.works():
                    parcel.finish_work()
                    parcel.save(update_fields=['level', 'pending_level', 'ready_at'])
    _, parcels, soldiers = _tick(player)
    return Response(serialize_player(player, parcels, soldiers))


def _foto(player, parcels):
    """La colonia tal como está, para compararla en la próxima visita. Ver `motor.parte`."""
    world = Planeta.de(player)
    return parte.foto(
        celdas=player.cells_held(),
        edificios=[(p.x, p.y, p.blueprint.key, p.level) for p in parcels],
        reservas=player.reserves(),
        planeta={key: getattr(world, key) for key in planeta.PARAMETROS},
    )


def _guardar_foto(player, parcels, now):
    Visita.objects.update_or_create(
        partida=player, defaults={'foto': _foto(player, parcels), 'tomada_en': now})


@api_view(['GET'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def get_report(request):
    """**El parte de la colonia**: qué ha cambiado desde la última visita, o nulo.

    La «última visita» es la última señal de que el jugador estaba delante: el cliente la renueva
    mientras se juega (`close_report`). `vueltas` son los exploradores que se le cuentan al volver,
    y solo van si ha pasado fuera al menos `GAME_PARTE_SEGUNDOS`.

    No renueva la foto: eso pasa al cerrarlo (`close_report`). Solo la toma si todavía no hay
    ninguna, así que una partida nueva no enseña un parte.
    """
    player = _player_for_update(request.user)
    now, active, _ = _tick(player)
    visit = Visita.objects.filter(partida=player).first()
    if visit is None:
        if not needs_bootstrap(player):
            _guardar_foto(player, active, now)
        return Response({'parte': None, 'vueltas': []})

    seconds = int((now - visit.tomada_en).total_seconds())
    vueltas = []
    if seconds >= settings.GAME_PARTE_SEGUNDOS and player.con_niebla:
        vueltas = serialize_fog(player, now)['vueltas']
    report = parte.parte(
        visit.foto, _foto(player, active), segundos=seconds,
        minimo_segundos=settings.GAME_PARTE_SEGUNDOS, cuerpo=Planeta.de(player).cuerpo,
        enterrados=terrain.buried_keys())
    if report is None:
        return Response({'parte': None, 'vueltas': vueltas})

    names = dict(BuildingBlueprint.objects.values_list('key', 'name'))
    for work in report['obras']:
        work['nombre'] = names[work['plano']]
    report['reservas'] = [
        {'key': clase['key'], 'name': clase['name'], 'unidad': reservas.CATALOGO['unidad'],
         'subida': str(report['reservas'][clase['key']])}
        for clase in terrain.YACIMIENTOS['clases'] if clase['key'] in report['reservas']
    ]
    rules = planeta.reglas(Planeta.de(player))
    report['planeta'] = [
        {'key': one['key'], 'name': one['name'], 'unidad': one['unidad'],
         'subida': str(report['planeta'][one['key']])}
        for one in rules['parametros'] if one['key'] in report['planeta']
    ]
    crossed = report.pop('umbrales')
    report['historia'] = serialize_story(
        [umbral for umbral in rules['umbrales'] if umbral['key'] in crossed])
    report['segundos'] = seconds
    report['llenos'] = [
        one['name'] for one in serialize_reserves(Planeta.de(player)) if one['llena']]
    report['cuadrillas_libres'] = max(0, player.crews(active) - len(player.works()))
    return Response({'parte': report, 'vueltas': vueltas})


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def close_report(request):
    """El jugador está delante, o ha cerrado el parte: la foto pasa a ser la de ahora."""
    player = _player_for_update(request.user)
    now, active, _ = _tick(player)
    if not needs_bootstrap(player):
        _guardar_foto(player, active, now)
    return Response({})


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
        # Las obras de conquista, que están **fuera** de la colonia: son las celdas que se están
        # tomando ahora mismo, y en un mapa de «cómo voy» son la mitad de la respuesta.
        'fronts': [[operation.parcel.x, operation.parcel.y]
                   for operation in player.obras_de_conquista().filter(outcome=Operation.ACTIVE)
                   .select_related('parcel')],
        'radius': terrain.world_radius(player.cuerpo_actual),
        'owned': len(cells),
        'total': terrain.world_cells(player.cuerpo_actual),
    })


@api_view(['GET'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def get_planet(request):
    """**La partida como la pinta el visor 3D.** Ver `visor.leer` y `docs/planeta-api.md`.

    No admite ninguna acción. Pone la colonia al día, como las demás lecturas, para que el 3D no
    enseñe obras que ya han terminado.
    """
    player = _player_for_update(request.user)
    _, parcels, soldiers = _tick(player)
    return Response(visor.leer(player, parcels, soldiers))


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
    return max(1, min(int(terrain.world_radius(player.cuerpo_actual)), reached + 1))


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

    * **Los enterrados** (grúa, vigía) tienen un total de verdad: los reparte el mapa, y
      `GAME_CACHE_BANDS` dice cuántos hay. Cuatro grúas y tres vigías. Ése es el 0/4 que
      esta lista existe para poder leer.
    * **Los únicos** (los talleres) son 0/1 por definición.
    * **El resto** no tiene tope: se construyen los que quepan y el denominador es el terreno. Ahí el
      total viaja nulo y la lista dice la cifra sola.

    Y sale **todo el catálogo**, aunque no tengas ninguno: la pregunta que contesta esta pantalla es
    «¿qué me falta?», y lo que falta es justo lo que no está en tu colonia.
    """
    player = _player_for_update(request.user)
    _tick(player)

    mine = Counter(
        parcel.blueprint.key for parcel in player.terreno().select_related('blueprint')
        if parcel.blueprint_id and parcel.level >= 1
    )
    building = Counter(
        parcel.blueprint.key for parcel in player.terreno().select_related('blueprint')
        if parcel.blueprint_id and parcel.level < 1
    )
    # Cuántos reparte el mapa de cada cosa enterrada, de las bandas: es el total de verdad.
    buried = Counter()
    for band in settings.GAME_CACHE_BANDS:
        buried[band[2]] += band[3] if len(band) > 3 else 1
    # Y cuántos de ésos siguen ahí fuera, para esta partida: las celdas que todavía no son tuyas.
    left = Counter()
    for (x, y), key in terrain.cache_map(player.map_seed).items():
        if (terrain.in_world(x, y, player.cuerpo_actual)
                and not player.terreno().filter(x=x, y=y).exists()):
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
            'retired': blueprint.key in support.RETIRED,
        })
    return Response({'buildings': rows})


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

    Operation.objects.filter(player=player).delete()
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
    verdes = player.verdes()
    return Response([
        {'x': p.x, 'y': p.y, 'estado': 'niebla'} if hidden(p.x, p.y)
        else serialize_parcel(p, player, now, colony=active, verdes=verdes)
        for p in parcels
    ])


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_config(request):
    origin_x, origin_y = settings.GAME_ORIGIN
    # Las guarniciones, el tamaño del sector y el reparto de yacimientos son los del cuerpo que se
    # mira.
    cuerpo = _active_player(request.user).cuerpo_actual
    garrisons = bichos.CUERPOS[cuerpo]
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
        'world': {
            'radius': terrain.world_radius(cuerpo),
            'cells': terrain.world_cells(cuerpo),
        },
        # **Los números de la obra**: el panel los usa para decir cuánto va a tardar antes de
        # abrirla.
        'conquest': {
            # Cuántas crías lleva una nodriza, para que la ayuda lo diga con la cifra que se aplica.
            'brood_count': bichos.BROOD_COUNT,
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
            # Qué guarnición se cambia por cuál cuando los bichos responden al planeta: el cliente
            # repite el cambio después del sorteo. Ver `bichos.pick_roster`.
            'response': garrisons.respuesta,
            'rosters': [
                {'key': roster['key'], 'name': roster['name'],
                 'min_ring': roster['min_ring'],
                 'forces': works_engine.roster_forces(roster)}
                for roster in garrisons.guarniciones
            ],
            'work': str(settings.GAME_OPERATION_WORK),
            # Pasadas `cells` celdas la duración crece con el anillo. Ver `operations.trabajo_de_horas`.
            'long': {
                'cells': settings.GAME_OPERATION_SHORT_CELLS,
                'min_seconds': settings.GAME_OPERATION_MIN_SECONDS,
                'max_seconds': settings.GAME_OPERATION_MAX_SECONDS,
                'ring_growth': str(settings.GAME_OPERATION_RING_GROWTH),
            },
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
        # Cada cuántas celdas hay un cofre: el mapa los marca calculando en el cliente la misma
        # aritmética que `terrain.has_chest`. Viaja aquí y no en el jugador porque es geografía.
        'chests': {
            'odds': settings.GAME_CHEST_ODDS,
        },
        # Las clases de yacimiento, sus frecuencias y la zona garantizada: el cliente calcula con
        # esto lo mismo que `terrain.yacimiento`.
        'yacimientos': terrain.yacimientos_de(cuerpo),
        'caches': {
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
        'resources': [{'key': r.value, 'label': r.label} for r in Resource],
        'origin': {'x': origin_x, 'y': origin_y, 'name': settings.GAME_ORIGIN_NAME},
        # Lo que tarda el explorador, para decirlo antes de mandarlo. Ver `motor.niebla`.
        'scout': {
            'ring_growth': str(settings.GAME_SCOUT_RING_GROWTH),
            'min_seconds': settings.GAME_SCOUT_MIN_SECONDS,
            'max_seconds': settings.GAME_SCOUT_MAX_SECONDS,
        },
        'market': {
            'stipend_rate': str(settings.GAME_STIPEND_RATE),
        },
    })


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def list_blueprints(request):
    """El menú de construcción: lo que se compra, y nada de lo que se encuentra.

    Fuera van dos cosas. Los **talleres**, porque cada chasis está en una máquina perdida por el
    mapa y tomar esa celda es lo que levanta su taller — ver `_take_cell`. Y ahora también los
    edificios **enterrados**: la grúa y la vigía están repartidas por ahí fuera, y
    ofrecerlos aquí sería vender lo que además se regala.

    La grúa es la que explica por qué el cambio importa. Era el edificio que se compraba para
    aflojar el reloj de la obra, o sea: se compraba el ritmo del juego. Ahora una cuadrilla más
    cuesta una obra en una celda concreta, que es la moneda con la que se paga todo lo demás.
    """
    player = _active_player(request.user)
    buildable = (BuildingBlueprint.objects
                 .exclude(kind=BuildingKind.SOLDIER)
                 .exclude(key__in=terrain.buried_keys()))
    # Ni los retirados. Ver `support.RETIRED`.
    buildable = buildable.exclude(key__in=support.RETIRED)
    # La colonia, para que cada ficha diga **lo que va a tardar de verdad**: en la apertura las
    # obras llevan prisa, y una ficha que prometa el reloj de una partida en marcha miente justo
    # cuando el jugador está aprendiendo. Ver `operations.opening_build`.
    colony = player.active_parcels() if player else None
    owned = player.terreno().count() if player else 0
    # Y el planeta, que puede acortar las obras.
    factor = planeta.factor_obras(Planeta.de(player)) if player else 1
    cards = [serialize_blueprint(b, player, colony, owned, factor) for b in buildable]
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
    """Si la colonia ya tiene uno de estos. Ver `construccion.tiene_ya`."""
    return construccion.tiene_ya(
        player.terreno().filter(blueprint=blueprint).select_related('blueprint'), blueprint)


def _no_reserves(missing):
    """El aviso de qué reserva falta y cuánta, redondeada hacia arriba."""
    names = {clase['key']: clase['name'].lower() for clase in terrain.YACIMIENTOS['clases']}
    unit = reservas.CATALOGO['unidad']
    return 'Te faltan ' + ' y '.join(
        f'{math.ceil(amount)} {unit} de {names[key]}' for key, amount in missing.items())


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


def _construction_refused(rejected):
    """La respuesta a un `construccion.Rechazo`."""
    if rejected.motivo == construccion.SIN_CAUDAL:
        message = _no_capacity(rejected.faltas)
    elif rejected.motivo == construccion.SIN_UMBRAL:
        nombre = planeta.todos_los_umbrales()[rejected.umbral]['name']
        message = f'Necesita {nombre.lower()}'
    elif rejected.motivo == construccion.SIN_RESERVAS:
        message = _no_reserves(rejected.faltas)
    else:
        message = {
            construccion.YA_CONSTRUIDA: 'Esta parcela ya tiene una construcción',
            construccion.OBRA_EN_MARCHA: ALREADY_WORKING,
            construccion.SUELO_CUBIERTO: COVERED_GROUND,
            construccion.PLANO_DESCONOCIDO: 'Tipo de construcción desconocido',
            construccion.YA_HAY_UNO: ONLY_ONE,
            construccion.YA_HAY_PUERTO: 'Este planeta ya tiene un puerto: solo cabe uno',
            construccion.SIN_CUADRILLA: NO_BUILD_CREW,
            construccion.ES_UN_TALLER: 'Los talleres no se construyen: se encuentran por el mapa',
            construccion.ENTERRADO: BURIED,
            construccion.SIN_APRENDER: NOT_LEARNED,
            construccion.RETIRADO: RETIRED_BUILDING,
            construccion.SIN_CONSTRUCCION: 'Esta parcela no tiene construcción',
            construccion.NIVEL_MAXIMO: 'Nivel máximo alcanzado',
            construccion.SIN_DINERO: INSUFFICIENT_RESOURCES,
            construccion.SIN_OBRA: NO_WORK,
            construccion.SIN_YACIMIENTO: NO_DEPOSIT,
        }[rejected.motivo]
    return Response({'error': message}, status=400)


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


def _footprint(player, parcel, side):
    """Las **otras** celdas que ocuparía un edificio de `side`×`side` plantado en esta esquina.

    Devuelve las filas, ya cargadas, o levanta `ValueError` con el motivo. Crecen hacia la derecha y
    hacia abajo desde la casilla que se pulsa: una convención, y la misma que dibuja el cliente al
    arrastrar la ficha.

    Qué se le exige a cada una está en `motor.construccion.huella`.
    """
    around = player.terreno().filter(
        x__range=(parcel.x, parcel.x + side - 1), y__range=(parcel.y, parcel.y + side - 1),
    ).select_related('blueprint')
    ground = construccion.huella(parcel, side, around, tuple(settings.GAME_ORIGIN))
    if ground is None:
        raise ValueError(NO_ROOM_FOR_FOOTPRINT.format(side=side))
    return ground


def _garage_host(parcel, choice, parcels):
    """A qué taller se adhiere una cochera puesta en esta casilla, o `ValueError` con el motivo.

    La elección está en `motor.talleres.anfitrion_de_cochera`; aquí se leen las coordenadas de la
    petición y se escribe la frase de error. Unas coordenadas mal escritas solo se protestan si
    hay algún taller al lado: sin ninguno, lo que falta es el taller.
    """
    picked = None
    if choice and talleres.talleres_al_lado(parcel, parcels):
        try:
            picked = int(choice.get('x')), int(choice.get('y'))
        except (AttributeError, TypeError, ValueError):
            raise ValueError('Faltan coordenadas del taller')
    host = talleres.anfitrion_de_cochera(parcel, parcels, picked)
    if isinstance(host, talleres.Rechazo):
        raise ValueError({
            talleres.SIN_TALLER: GARAGE_NEEDS_HOST,
            talleres.NO_TOCA: GARAGE_NOT_TOUCHING,
        }[host.motivo])
    return host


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


def _softest_frontier_cell(player):
    """La celda más blanda pegada a la colonia, sin hallazgos. El criterio del tour.

    El mismo que `tutorial.suggestedCell` en el cliente, y por eso vale para simularlo: lo que el
    atajo toma es lo que el jugador habría tomado. Los hallazgos se saltan porque tomarlos regala
    una máquina, y un atajo que además desentierra un chasis ya no imita nada.
    """
    best = None
    hidden = player.niebla()
    for parcel in player.terreno():
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                x, y = parcel.x + dx, parcel.y + dy
                if (dx == 0 and dy == 0) or (x, y) == tuple(settings.GAME_ORIGIN):
                    continue
                if player.celdas().filter(x=x, y=y, owner__isnull=False).exists():
                    continue
                if hidden(x, y) or terrain.is_guarded(x, y, player.map_seed):
                    continue
                hardness = Parcel(x=x, y=y).max_defence()
                if best is None or hardness < best[0]:
                    best = (hardness, (x, y))
    return best[1] if best else None


def _take_cell(parcel, player, now):
    """La celda pasa a ser tuya, con todo lo que eso paga. Devuelve las monedas.

    **Compartido por las obras y el atajo de depuración**: ganar una celda paga botín, experiencia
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
    )
    parcel.capture(player, now)
    player.earn(Resource.MONEY.value, prize.botin)
    player.earn(Resource.MONEY.value, prize.cofre)
    player.award_xp(prize.experiencia)
    if prize.levanta:
        parcel.blueprint = blueprint
        parcel.level = 1
        if prize.aprende:
            player.learn(prize.aprende)
            Soldier.objects.create(parcel=parcel)
    player.save()
    return prize.botin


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

    return Response(serialize_briefing(parcel, player, now))


def _operation_at(player, x, y):
    return player.obras_de_conquista().filter(
        outcome=Operation.ACTIVE, parcel__x=x, parcel__y=y).select_related('parcel').first()


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def scout_parcel(request):
    """Mandar un explorador a reconocer una celda en la niebla. Ver `motor.niebla.reconocer`.

    Se resuelve solo al volver: el primer `_tick` después de la hora la da por reconocida.
    """
    x, y, error = _target_coords(request)
    if error:
        return Response({'error': error}, status=400)

    player = _player_for_update(request.user)
    now, active, _ = _tick(player)
    if not player.con_niebla:
        return Response({'error': SCOUT_REFUSED[niebla.YA_CONOCIDA]}, status=400)

    result = niebla.reconocer(
        x, y,
        reconocidas=player.reconocidas(),
        en_camino=set(player.viajes().filter(returned_at__isnull=True)
                      .values_list('parcel__x', 'parcel__y')),
        plazas=support.scout_slots(active),
        colonia=player.cells_held(),
        now=now,
        ajustes=settings,
    )
    if isinstance(result, niebla.Rechazo):
        return Response({'error': SCOUT_REFUSED[result.motivo]}, status=400)

    Exploracion.objects.create(
        player=player, parcel=_cell(player, x, y),
        started_at=now, ready_at=result.vuelve_en)
    return Response({'player': serialize_player(player, active)}, status=201)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def scout_on_foot(request):
    """Reconocer a pie con el autómata conectado desde el 3D. Ver `motor.niebla.reconocer_a_pie`.

    Es una `Exploracion` como la de la consola, más corta, y se resuelve igual.
    """
    x, y, error = _target_coords(request)
    if error:
        return Response({'error': error}, status=400)
    try:
        automata = int(request.data.get('automata'))
    except (TypeError, ValueError):
        return Response({'error': 'Falta el autómata'}, status=400)

    player = _player_for_update(request.user)
    now, active, soldiers = _tick(player)
    if not player.con_niebla:
        return Response({'error': SCOUT_FOOT_REFUSED[niebla.YA_CONOCIDA]}, status=400)

    result = niebla.reconocer_a_pie(
        x, y,
        reconocidas=player.reconocidas(),
        en_camino=set(player.viajes().filter(returned_at__isnull=True)
                      .values_list('parcel__x', 'parcel__y')),
        plazas=support.scout_slots(active),
        maquina=next((s for s in soldiers if s.pk == automata), None),
        now=now,
        ajustes=settings,
    )
    if isinstance(result, niebla.Rechazo):
        return Response({'error': SCOUT_FOOT_REFUSED[result.motivo]}, status=400)

    Exploracion.objects.create(
        player=player, parcel=_cell(player, x, y),
        started_at=now, ready_at=result.vuelve_en)
    return Response({'segundos': settings.GAME_SCOUT_FOOT_SECONDS}, status=201)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def help_on_foot(request):
    """Ayudar en una obra con el autómata conectado desde el 3D. Ver `motor.obra.ayudar`."""
    x, y, error = _target_coords(request)
    if error:
        return Response({'error': error}, status=400)
    try:
        automata = int(request.data.get('automata'))
    except (TypeError, ValueError):
        return Response({'error': 'Falta el autómata'}, status=400)

    player = _player_for_update(request.user)
    _tick(player)
    operation = _operation_at(player, x, y)
    if operation is None:
        return Response({'error': NO_OPERATION}, status=400)
    if not operation.units.filter(soldier_id=automata).exists():
        return Response({'error': HELP_NOT_ON_SITE}, status=400)
    if player.obras_de_conquista().filter(parcel=operation.parcel, ayudada=True).exists():
        return Response({'error': ALREADY_HELPED}, status=400)

    share = obra.ayudar(operation, operation.machines(), ajustes=settings)
    if not share:
        # Sin gastar la ayuda: con la llave que falta, todavía servirá.
        return Response({'error': HELP_BLOCKED}, status=400)
    operation.ayudada = True
    operation.save(update_fields=['progress', 'setbacks', 'ayudada'])
    return Response({'quitado': round(share * 100)})


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def scouts_seen(request):
    """Dar por vistas las vueltas de explorador que se le han contado al jugador."""
    ids = request.data.get('ids')
    if not isinstance(ids, list) or not all(isinstance(i, int) for i in ids):
        return Response({'error': 'Faltan las exploraciones'}, status=400)
    player = _player_for_update(request.user)
    _, active, _ = _tick(player)
    player.exploraciones.filter(pk__in=ids, returned_at__isnull=False).update(seen=True)
    return Response({'player': serialize_player(player, active)})


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def send_expedition(request):
    """Mandar la expedición desde el Puerto. La carga se cobra al salir. Ver `motor.expedicion`."""
    player = _player_for_update(request.user)
    now, _, _ = _tick(player)

    # El Puerto y las reservas son los de Marte, se mire el planeta que se mire.
    with player.en(planeta.MARTE):
        departure = expedicion.mandar(
            hay_puerto=player.terreno().filter(blueprint__key='puerto', level__gte=1).exists(),
            en_camino=player.expediciones.filter(
                destino=expedicion.DESTINO, llego_en__isnull=True).exists(),
            alcanzado=Planeta.objects.filter(
                partida=player, cuerpo=expedicion.DESTINO).exists(),
            monedas=player.money, existencias=player.reserves(), now=now)
        if isinstance(departure, expedicion.Rechazo):
            message = (_no_reserves(departure.faltas)
                       if departure.motivo == expedicion.SIN_RESERVAS
                       else EXPEDITION_REFUSED[departure.motivo])
            return Response({'error': message}, status=400)
        player.spend(departure.coste)

    Expedicion.objects.create(
        partida=player, destino=expedicion.DESTINO, salio_en=now, llega_en=departure.llega_en)
    player.save()
    return Response({'player': serialize_player(player)})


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


# ── la conquista jugada ───────────────────────────────────────────────────


def _game_at(player, x, y):
    return player.conquistas.filter(
        resultado=ConquistaJugada.ABIERTA, parcel__x=x, parcel__y=y,
        parcel__planeta__cuerpo=player.cuerpo_actual).first()


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def start_game(request):
    """Empezar a jugar la conquista de una celda (`docs/diseno.md` §18).

    Entran **todos los autómatas libres**, que quedan ocupados hasta que se termine. Devuelve la
    semilla, la dificultad, las alturas de las que se parte y los autómatas.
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
    if _operation_at(player, x, y) is not None:
        return Response({'error': OPERATION_HERE}, status=400)
    running = _game_at(player, x, y)
    if running is not None:
        return Response({'error': GAME_HERE, 'partida': running.pk}, status=400)

    crew = []
    for soldier in soldiers:
        kind = soldier.soldier_type
        if kind is None:
            continue
        stats = muralla.estadisticas(kind.key, soldier.level, kind.power_growth, reglas=MURALLA)
        if stats is None:
            continue
        crew += [(soldier, stats)] * max(0, soldier.slots - soldier.busy_count)
    if not crew:
        return Response({'error': NO_FREE_AUTOMATA}, status=400)

    heights = muralla.alturas_de(parcel.muralla, reglas=MURALLA)
    seed = player.map_seed
    game = ConquistaJugada.objects.create(
        player=player, parcel=parcel, iniciada_en=now,
        semilla=terrain.cell_hash(x + seed, y + seed * 7),
        dificultad=muralla.dificultad(
            parcel.ring, nido=parcel.is_boss, guardia=terrain.is_guarded(x, y, seed),
            alturas=heights, reglas=MURALLA))
    automata = []
    for soldier, stats in crew:
        unit = ConquistaAutomata.objects.create(conquista=game, soldier=soldier)
        automata.append({
            'id': unit.pk, 'soldier': soldier.pk, 'chasis': soldier.soldier_type.key,
            'nombre': soldier.soldier_type.name, 'nivel': soldier.level, **stats})

    return Response({
        'partida': game.pk, 'x': x, 'y': y, 'semilla': game.semilla,
        'dificultad': game.dificultad, 'alturas': heights, 'automatas': automata,
        'player': serialize_player(player, active),
    }, status=201)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def finish_game(request):
    """Terminar una conquista jugada. Pide `partida`, `ganada`, `alturas`, `duracion` y `caidos`
    (los `id` de autómata que dio `start_game`).

    Ganada, la celda es tuya, igual que al acabar una obra. Perdida, se queda con sus tramos y los
    caídos se averían un rato. Rendirse es perder.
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
    result = muralla.revisar(
        ganada=won, alturas=request.data.get('alturas'), duracion=request.data.get('duracion'),
        caidos=request.data.get('caidos', []), automatas=units,
        transcurrido=(now - game.iniciada_en).total_seconds(), dificultad=game.dificultad,
        reglas=MURALLA)
    if isinstance(result, muralla.Rechazo):
        return Response({'error': GAME_REFUSED[result.motivo]}, status=400)

    game.resultado = ConquistaJugada.GANADA if won else ConquistaJugada.PERDIDA
    game.terminada_en = now
    game.duracion = result.duracion
    game.save(update_fields=['resultado', 'terminada_en', 'duracion'])

    parcel = game.parcel
    loot = Decimal('0')
    with player.en(parcel.planeta.cuerpo):
        if won:
            loot = _take_cell(parcel, player, now)
            parcel.save()
            # La celda nueva puede dar paso a obras de un barrido que esperaban.
            _settle_waiting(player, now)
        else:
            parcel.muralla = result.alturas
            parcel.save(update_fields=['muralla'])
            until = now + timedelta(seconds=MURALLA['averia_segundos'])
            for pk in result.caidos:
                units[pk].caido = True
                units[pk].save(update_fields=['caido'])
                Averia.objects.create(soldier_id=units[pk].soldier_id, hasta=until)

    active = player.active_parcels()
    return Response({
        'ganada': won,
        'botin': str(loot),
        'parcel': serialize_parcel(parcel, player, now, active),
        'player': serialize_player(player, active),
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def start_operation(request):
    """Abrir una obra de conquista en una celda de la frontera.

    Lo que se congela al abrir es **la defensa**, ablandada por lo que la artillería llevara
    haciendo: de ahí sale el trabajo total, y de ahí en adelante la obra no vuelve a mirar la celda.
    El plan no se mueve bajo el jugador, y eso tiene un efecto que se nota: la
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
        if not terrain.in_world(x, y, player.cuerpo_actual) or is_origin(x, y):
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
    x, y, error = _target_coords(request)
    if error:
        return Response({'error': error}, status=400)

    player = _player_for_update(request.user)
    now, active, soldiers = _tick(player)
    if not soldiers:
        return Response({'error': NO_SOLDIERS}, status=400)
    if _open_fronts(player) >= settings.GAME_OPERATION_FRONTS:
        return Response({'error': TOO_MANY_FRONTS.format(n=_open_fronts(player))}, status=400)

    hidden = player.niebla()
    if hidden(x, y):
        return Response({'error': IN_FOG}, status=400)

    seed = player.map_seed
    owned = {(parcel.x, parcel.y) for parcel in player.terreno()}
    busy = {(operation.parcel.x, operation.parcel.y)
            for operation in player.obras_de_conquista().filter(outcome=Operation.ACTIVE)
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

    con_plantas = bichos.han_respondido(Planeta.de(player))

    def roles_of(cell):
        return works_engine.roles_needed(
            cell[0], cell[1], terrain.is_guarded(cell[0], cell[1], seed), con_plantas,
            player.cuerpo_actual)

    def open_ground(cell):
        """Lo que el barrido puede coger, además de no ser tuyo.

        El Núcleo no se conquista, una celda con obra abierta ya está trabajándose, y fuera del
        sector no hay mapa.
        """
        return (cell not in busy
                and not is_origin(*cell)
                and terrain.in_world(*cell, player.cuerpo_actual)
                and not hidden(*cell))

    # **Lo vetado va como función y no restándolo después.** Filtrar al final dejaba el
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
    tiene que predecir **exactamente** lo que hará la creación. La brigada la pone
    `motor.reparto.plan_de_barrido`, con las mismas funciones que usa la creación.

    El reloj de cada celda sale de `Operation.eta` sobre una obra **sin guardar**: se monta el objeto
    con su defensa, su prisa y sus contratiempos, se le pasa la brigada que le tocaría y se le
    pregunta. Así la estimación usa la misma aritmética que usará la obra de verdad en vez de una
    fórmula parecida escrita al lado.

    El reloj del área es **el de la celda que más tarde**, no la suma ni la media: el barrido acaba
    cuando acaba la última.
    """
    sites = _sites(player, area)
    crews = reparto.plan_de_barrido(sites, soldiers)

    cells = []
    worst = 0
    total_work = Decimal('0')
    haste = works_engine.haste(active, player.terreno().count())
    world = Planeta.de(player)
    factor = planeta.factor_obras(world)
    con_plantas = bichos.han_respondido(world)
    for cell, site, crew in zip(area, sites, crews):
        parcel = player.celdas().filter(x=cell[0], y=cell[1]).first()
        defence = (parcel.current_defence(now) if parcel
                   else terrain.cell_defence(cell[0], cell[1]))
        defence = support.softened(defence, active, cell[0], cell[1], now)
        draft = Operation(
            player=player, parcel=parcel or Parcel(planeta=world, x=cell[0], y=cell[1]),
            defence=defence,
            trabajo=obra.trabajo_al_abrir(
                cell[0], cell[1], defence, player.terreno().count(), prisa=haste, factor=factor,
                ajustes=settings),
            setbacks=works_engine.setbacks(
                cell[0], cell[1], terrain.is_guarded(cell[0], cell[1], player.map_seed),
                con_plantas=con_plantas, cuerpo=world.cuerpo),
            con_plantas=con_plantas,
            haste=haste, progress=Decimal('0'), advanced_at=now, started_at=now,
        )
        roles = [(machine.soldier_type.role, machine.level) for machine in crew]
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
            'needs': site.oficios,
            'crew': len(crew),
            'eta': eta,
        })
    return {
        'cells': cells,
        'work': str(total_work),
        'eta': worst,
        'machines': sum(len(crew) for crew in crews),
    }


def _sites(player, cells):
    """Las celdas como las quiere `motor.reparto`: con los oficios que pide cada una.

    La que ya tiene obra abierta pide los de la guarnición con la que se abrió.
    """
    abiertas = {
        (operation.parcel.x, operation.parcel.y): operation.con_plantas
        for operation in player.obras_de_conquista().filter(outcome=Operation.ACTIVE)
        .select_related('parcel')}
    con_plantas = bichos.han_respondido(Planeta.de(player))
    return [
        reparto.Tajo(x, y, works_engine.roles_needed(
            x, y, terrain.is_guarded(x, y, player.map_seed),
            abiertas.get((x, y), con_plantas), player.cuerpo_actual))
        for x, y in cells
    ]


def _spread_spares(player, operations_opened, active, now):
    """Repartir las plazas que sobran entre las celdas del barrido.

    Abrir una obra manda una máquina de cada oficio que la celda pide, así que al acabar de abrir el
    barrido queda un resto: los oficios que no eran el cuello de botella. Cómo se reparte lo decide
    `motor.reparto.repartir_sobrantes`; aquí se crean las plazas.

    Devuelve cuántas se repartieron, que es lo que la respuesta enseña.
    """
    sites = _sites(player, [(op.parcel.x, op.parcel.y) for op in operations_opened])
    given = reparto.repartir_sobrantes(sites, player.soldiers(active))
    for index, soldier in given:
        OperationUnit.objects.create(
            operation=operations_opened[index], soldier=soldier, joined_at=now)
    return len(given)


def _open_fronts(player):
    """Cuántos frentes tiene abiertos. Ver `motor.reparto.frentes`.

    Un barrido cuenta como uno, que es lo que hace que una obra masiva de doce celdas quepa en el
    tope: el tope existe para que la pantalla no sea una lista de barras, y un barrido no es una
    lista — es un área con un cerco alrededor.
    """
    return reparto.frentes(
        player.obras_de_conquista().filter(outcome=Operation.ACTIVE)
        .values_list('batch', flat=True))


def _open_operation(player, x, y, now, active, soldiers, batch=None, reach=None):
    """Abrir una obra en (x, y). Devuelve `(obra, None)` o `(None, motivo)`.

    El cuerpo de `start_operation`, sacado aparte para que **abrir una y abrir muchas sean el mismo
    código**. Devuelve el motivo como texto en vez de una respuesta HTTP porque quien abre muchas no
    puede contestar 400 a la primera que falle: necesita el motivo para ponerlo en la lista y seguir.
    """
    if _game_at(player, x, y) is not None:
        return None, GAME_HERE
    open_fronts = _open_fronts(player)
    parcel = None

    def look_at_cell():
        nonlocal parcel
        _cell(player, x, y)
        # Bloqueada mientras se lee: el trabajo hecho vive en la celda, así que
        # dos obras que arrancaran a la vez en la misma celda partirían las dos de ella intacta.
        parcel = Parcel.objects.select_for_update().get(planeta=Planeta.de(player), x=x, y=y)
        return apertura.Celda(
            tomada=parcel.owner_id is not None,
            con_obra=_operation_at(player, x, y) is not None,
            defensa=parcel.current_defence(now),
        )

    # Si se puede, con qué cuadrilla y qué se congela lo decide `motor.apertura.abrir`.
    result = apertura.abrir(
        x, y,
        maquinas=soldiers,
        frentes=open_fronts,
        colonia=player.cells_held(),
        parcelas=active,
        semilla=player.map_seed,
        mirar_celda=look_at_cell,
        now=now,
        ajustes=settings,
        barrido=batch is not None,
        area=reach,
        estado=Planeta.de(player),
        en_niebla=player.niebla()(x, y),
    )
    if isinstance(result, apertura.Rechazo):
        if result.motivo == apertura.SIN_CUADRILLA:
            trades = ', '.join(works_engine.trade_name(role) for role in result.faltan)
            return None, NO_TRADE_CREW.format(trades=trades, each=trades)
        return None, {
            apertura.SIN_MAQUINAS: NO_SOLDIERS,
            apertura.DEMASIADOS_FRENTES: TOO_MANY_FRONTS.format(n=open_fronts),
            apertura.EN_LA_NIEBLA: IN_FOG,
            apertura.NO_ADYACENTE: NOT_ADJACENT,
            apertura.CELDA_TOMADA: ALREADY_TAKEN,
            apertura.OBRA_ABIERTA: OPERATION_HERE,
        }[result.motivo]

    operation = Operation.objects.create(
        player=player,
        parcel=parcel,
        batch=batch,
        defence=result.obra.defence,
        setbacks=result.obra.setbacks,
        haste=result.obra.haste,
        trabajo=result.obra.trabajo,
        advanced_at=result.obra.advanced_at,
        con_plantas=result.obra.con_plantas,
        started_at=now,
    )
    OperationUnit.objects.bulk_create([
        OperationUnit(operation=operation, soldier=machine, joined_at=now)
        for machine in result.cuadrilla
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

    Con `from` (`{x, y}`), la máquina **se trae de esa otra obra**: sale de una y entra en la otra en
    la misma petición, así que nunca se queda a medio camino.
    """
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

    origin = request.data.get('from')
    if origin:
        try:
            source = _operation_at(player, int(origin['x']), int(origin['y']))
        except (KeyError, TypeError, ValueError):
            return Response({'error': NO_OPERATION}, status=400)
        if source is None or source.pk == operation.pk:
            return Response({'error': NO_OPERATION}, status=400)
        unit = source.units.filter(soldier=soldier).order_by('id').last()
        if unit is None:
            return Response({'error': NOT_ON_SITE}, status=400)
        unit.delete()
        OperationUnit.objects.create(operation=operation, soldier=soldier, joined_at=now)
        operation.refresh_from_db()
        return Response(_operation_payload(player, operation, active))

    units = list(operation.units.filter(soldier=soldier).order_by('id'))
    change = reparto.mandar(
        len(units), soldier.slots - soldier.busy_count,
        todas=bool(request.data.get('all')),
        quitar=bool(request.data.get('remove')),
        minimo=bool(request.data.get('min')),
    )
    if isinstance(change, reparto.Rechazo):
        return Response({'error': {
            reparto.NO_ESTA: NOT_ON_SITE,
            reparto.YA_SOLO_UNA: ONLY_ONE_LEFT,
            reparto.SIN_PLAZAS: NO_SLOTS,
        }[change.motivo]}, status=400)
    # Se quitan las últimas que llegaron, así que pulsar «mín» dos veces da lo mismo.
    for unit in units[len(units) - change.quitar:]:
        unit.delete()
    OperationUnit.objects.bulk_create([
        OperationUnit(operation=operation, soldier=soldier, joined_at=now)
        for _ in range(change.poner)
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
    x, y = _coords(request)
    player = _player_for_update(request.user)
    now, active, _ = _tick(player)

    here = _operation_at(player, x, y)
    if here is None:
        return Response({'error': NO_WORK}, status=400)
    group = (list(player.obras_de_conquista().filter(outcome=Operation.ACTIVE, batch=here.batch)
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

    ### Y al abrir

    La ficha de la celda libre ofrece «Abrir con N máquinas», que es abrir y después llamar aquí:
    la regla de abrir sigue siendo una de cada oficio.
    """
    x, y, error = _target_coords(request)
    if error:
        return Response({'error': error}, status=400)

    player = _player_for_update(request.user)
    now, active, soldiers = _tick(player)
    operation = _operation_at(player, x, y)
    if operation is None:
        return Response({'error': NO_OPERATION}, status=400)

    units = [
        OperationUnit(operation=operation, soldier=soldier, joined_at=now)
        for soldier in reparto.con_todo(operation.roles_left(), soldiers)
    ]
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

    Y se queda como defensa derribada: desde ahí la celda se regenera al ritmo de `GAME_DEFENCE_RECOVERY`, así que volver pronto
    es encontrarse la mitad del trabajo hecho y volver tarde es empezar de cero. Eso es lo que hace
    que abandonar sea una decisión y no un castigo.
    """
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

    blueprint = BuildingBlueprint.objects.filter(key=blueprint_key).first()
    instant = _instant(request)
    # Las reglas están en `motor.construccion`: aquí se carga, se cobra y se guarda.
    rejected = construccion.puede_levantar(
        parcel, blueprint,
        activas=active,
        obras=player.works(),
        sabe=blueprint is not None and player.knows(blueprint),
        instantanea=instant,
        yacimiento=terrain.yacimiento(x, y, player.map_seed, player.cuerpo_actual),
        estado=Planeta.de(player),
        colonos=player.colonos,
    )
    if rejected:
        return _construction_refused(rejected)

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

    price = construccion.precio_de_levantar(
        blueprint, monedas=player.money, margen=player.headroom(de_dia=True), existencias=player.reserves(),
        ya_hay=player.modulos_de_vivienda())
    if isinstance(price, construccion.Rechazo):
        return _construction_refused(price)

    player.spend(price.coste)
    # **Empieza la obra.** El edificio no existe todavía: nivel 0 hasta que la cuadrilla termine,
    # así que no produce nada. Lo que sí hace desde este minuto es consumir — ver
    # `Parcel.pending_upkeep`.
    construccion.levantar(
        parcel, blueprint, anfitrion=host, activas=active, celdas=player.terreno().count(), now=now,
        instantanea=instant, ajustes=settings, estado=Planeta.de(player), pagado=price.coste)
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
    # Una obra instantánea ya trae a su gente.
    _advance_population(player, now)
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

    if not terrain.in_world(tx, ty, player.cuerpo_actual):
        return Response({'error': OUT_OF_WORLD}, status=400)
    if not support.in_battery_range(battery, tx, ty):
        return Response(
            {'error': f'Fuera de alcance: la batería llega a {support.BATTERY_RANGE} casillas'},
            status=400)
    if is_origin(tx, ty):
        return Response({'error': 'Al Núcleo no se le puede apuntar'}, status=400)
    target = player.celdas().filter(x=tx, y=ty).first()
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

    **Devuelve entero lo pagado, monedas y reservas**, y no es generosidad: no hay nada que ganar
    empezando una obra y cancelándola, así que cobrar por ello sería cobrar por un error de clic. Lo
    que sí se pierde es el tiempo que llevaba, que es el coste de verdad.

    Cancelar una obra de nivel deja el edificio como estaba, funcionando al nivel que tenía.
    """
    x, y = _coords(request)
    player = _player_for_update(request.user)
    _tick(player)
    try:
        parcel = _get_owned_parcel(player, x, y)
    except Parcel.DoesNotExist:
        return Response({'error': 'No tienes esa parcela'}, status=404)

    # Sin contar este, que todavía está en la cuenta.
    refund = construccion.cancelar(parcel, ya_hay=max(0, player.modulos_de_vivienda() - 1))
    if isinstance(refund, construccion.Rechazo):
        return _construction_refused(refund)
    for resource, amount in refund.recursos.items():
        player.earn(resource, amount)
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

    paid = construccion.acelerar(parcel, monedas=player.money, now=now, ajustes=settings)
    if isinstance(paid, construccion.Rechazo):
        return _construction_refused(paid)

    player.spend(paid.coste)
    parcel.save()
    _advance_population(player, now)
    player.save()

    parcel_data = serialize_parcel(parcel, player, colony=player.active_parcels())
    return Response({
        'player': serialize_player(player),
        'parcel': parcel_data,
        'paid': str(paid.coste[Resource.MONEY.value]),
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

    ### Una obra no impide mudarse

    Una máquina **trabajando en una obra** no impide mudar su taller: **nada de la obra depende de
    dónde esté** — la brigada guarda la máquina, no sus coordenadas. Así que se muda, la obra sigue,
    y la máquina volverá a un taller que está en otro sitio.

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

    # Una perforadora solo se muda a otro yacimiento, y allí saca de la clase que haya.
    if not construccion.cabe_en(source.blueprint, terrain.yacimiento(tx, ty, player.map_seed, player.cuerpo_actual)):
        return Response({'error': NO_DEPOSIT}, status=400)

    # Solo se muda el autómata de un **taller**. Una fila de autómata colgando de una parcela que
    # ya no lo es está huérfana, y llevársela con el huerto sería mudar una máquina a un
    # invernadero.
    soldier = (
        Soldier.objects.filter(parcel=source).first()
        if source.blueprint.kind == BuildingKind.SOLDIER else None
    )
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
        for parcel in player.terreno().filter(query).select_related('blueprint'):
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
    verdes = player.verdes()
    parcels = [
        serialize_parcel(row, player, colony=around, verdes=verdes) for row in rows.values()]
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
    verdes = player.verdes()
    parcels = [
        serialize_parcel(parcel, player, colony=around, verdes=verdes) for parcel in touched]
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

    instant = _instant(request)
    rejected = construccion.puede_subir(
        parcel, activas=active, obras=player.works(), instantanea=instant,
        colonos=player.colonos)
    if rejected:
        return _construction_refused(rejected)

    price = construccion.precio_de_subir(
        parcel, monedas=player.money, margen=player.headroom(de_dia=True), existencias=player.reserves())
    if isinstance(price, construccion.Rechazo):
        return _construction_refused(price)

    player.spend(price.coste)
    construccion.subir(
        parcel, celdas=player.terreno().count(), now=now, instantanea=instant, ajustes=settings,
        estado=Planeta.de(player))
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
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def buy_planet_work(request):
    """Pagar una obra de planeta: el parámetro sube al momento. Ver `motor.obras_de_planeta`."""
    parametro = request.data.get('parametro')
    if parametro not in planeta.PARAMETROS:
        return Response({'error': 'Esa obra no existe'}, status=400)

    player = _player_for_update(request.user)
    # Primero al día: lo que ha pasado hasta ahora se cuenta sin la subida.
    now, _, _ = _tick(player)
    world = Planeta.de(player)
    purchase = obras_de_planeta.comprar(world, parametro, player.money)
    if isinstance(purchase, obras_de_planeta.Rechazo):
        return Response({'error': PLANET_WORK_REFUSED[purchase.motivo]}, status=400)

    obras_de_planeta.aplicar(world, purchase)
    world.save(update_fields=[parametro, 'obras'])
    player.money -= purchase.precio
    # La subida puede cruzar un umbral, que trae gente.
    _advance_population(player, now)
    player.save(update_fields=['money', 'colonos', 'gente_de_umbrales'])
    return Response({'player': serialize_player(player)})


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def skip_clock(request):
    """Que pase un minuto **ahora**. Herramienta de depuración.

    ### Cómo se hace pasar el tiempo en un juego que no tiene bucle

    Aquí no hay proceso de fondo: todo lo que avanza —la subvención, las monedas de los bancos, las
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

    # El reloj de la colonia: la subvención y los bancos.
    player.last_tick_at = player.last_tick_at - jump
    player.save(update_fields=['last_tick_at'])

    # El de cada planeta.
    for cuerpo in player.cuerpos():
        with player.en(cuerpo):
            world = Planeta.de(player)
        world.avanzado_en = world.avanzado_en - jump
        world.save(update_fields=['avanzado_en'])

    # La foto de la última visita, para que el parte vea pasar el mismo tiempo.
    for visit in Visita.objects.filter(partida=player):
        Visita.objects.filter(pk=visit.pk).update(tomada_en=visit.tomada_en - jump)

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
    for parcel in Parcel.objects.filter(planeta__partida=player, owner__isnull=True,
                                        defence_at__isnull=False):
        Parcel.objects.filter(pk=parcel.pk).update(defence_at=parcel.defence_at - jump)

    # Los exploradores que están fuera.
    for trip in player.exploraciones.filter(returned_at__isnull=True):
        Exploracion.objects.filter(pk=trip.pk).update(
            started_at=trip.started_at - jump, ready_at=trip.ready_at - jump)

    # La expedición en camino.
    for trip in player.expediciones.filter(llego_en__isnull=True):
        Expedicion.objects.filter(pk=trip.pk).update(
            salio_en=trip.salio_en - jump, llega_en=trip.llega_en - jump)

    # Las partidas abiertas y las averías.
    for game in player.conquistas.filter(resultado=ConquistaJugada.ABIERTA):
        ConquistaJugada.objects.filter(pk=game.pk).update(iniciada_en=game.iniciada_en - jump)
    for broken in Averia.objects.filter(soldier__parcel__owner=player):
        Averia.objects.filter(pk=broken.pk).update(hasta=broken.hasta - jump)

    # Las brigadas, que son las que el jugador está mirando cuando pulsa esto.
    for operation in Operation.objects.filter(player=player, outcome=Operation.ACTIVE):
        Operation.objects.filter(pk=operation.pk).update(advanced_at=operation.advanced_at - jump)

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
    player.obras_de_conquista().delete()

    # Y las obras de construcción a medias se dan por terminadas, que es lo que significa «al
    # momento»: si el jugador pulsó el atajo con el banco a medio levantar, el banco está en pie.
    for parcel in player.terreno().exclude(ready_at__isnull=True):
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
        parcel = player.terreno().filter(level__lt=1, blueprint__isnull=True).first()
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

    # El taller subido, que es el último paso del tour.

    post = player.terreno().filter(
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
    edificios y sus obras, los autómatas, las obras de conquista y el historial de
    experiencia— y el jugador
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

    # Las obras primero. Apuntan a la celda que atacan, que **no** es del jugador, así que borrar
    # sus parcelas no se las llevaría por delante — y una partida nueva con una brigada de la
    # anterior en marcha es justo el estado imposible que hay que evitar.
    Operation.objects.filter(player=player).delete()
    # Y ahora las celdas de este mundo entero, no solo las conquistadas: con ellas caen los
    # edificios, las obras y los autómatas que viven dentro de su celda (`Soldier.parcel`, en
    # cascada), **y el daño del suelo libre**, que antes había que curar a mano porque las celdas
    # libres eran de todos. Ahora son de esta partida y se van con ella: empezar de nuevo es
    # empezar con el planeta intacto, que es lo que «volver a empezar» tiene que significar.
    Parcel.objects.filter(planeta__partida=player).delete()
    # Los planetas vuelven a sus valores de salida: se borran y el primero se crea de nuevo al
    # leerlo.
    Planeta.objects.filter(partida=player).delete()
    Expedicion.objects.filter(partida=player).delete()
    player.mirando = planeta.MARTE
    # Y la foto de la última visita: una partida recién empezada no tiene parte que dar.
    Visita.objects.filter(partida=player).delete()

    # Los valores de salida se leen del modelo, no se copian aquí: son la definición de «cuenta
    # nueva», y dos sitios que dicen con cuánto dinero se empieza acaban discrepando.
    fields = Player._meta
    player.money = fields.get_field('money').default
    player.stipend = fields.get_field('stipend').default
    player.unlocked = []
    player.xp = 0
    player.colonos = 0
    player.gente_de_umbrales = {}
    player.last_tick_at = timezone.now()
    player.save()

    bootstrap_colony(player)
    # Quien empezó el tutorial ya lo ha visto: en la partida nueva no vuelve solo.
    Cuenta.objects.filter(user=request.user, tutorial=Cuenta.TUTORIAL_SI).update(
        tutorial=Cuenta.TUTORIAL_NO)

    return Response({'player': serialize_player(player)})


"""Aquí vivía el mercado de comida.

Vendía existencias de comida a un precio deliberadamente malo, y era la única forma de convertir
producción en monedas antes de tener un banco. Se ha ido con las existencias: la comida ya no se
acumula, así que no hay nada que vender — lo que hay es un caudal, y un caudal se sostiene o no se
sostiene.
"""
