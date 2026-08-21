from decimal import ROUND_DOWN, Decimal

from django.conf import settings
from django.db.models import Q
from django.utils import timezone

from . import siege as siege_engine
from . import support
from . import terrain
from .models import CENTS, BuildingKind, Resource


def serialize_amounts(amounts):
    """Amounts keyed by resource travel as strings so no precision is lost in JSON."""
    return {resource: str(amount) for resource, amount in amounts.items()}


# Segundos que tiene una hora. Las tasas se guardan por segundo y se enseñan por hora: por segundo
# son décimas que no dicen nada, y «14 de agua a la hora» sí.
PER_HOUR = Decimal('3600')


def serialize_rates(rates):
    """Tasas por hora, con una décima, sin el dinero.

    El dinero se queda fuera a propósito: es lo único que se acumula, así que su cifra interesante
    es cuánto hay, no a qué ritmo entra. Enseñar las dos cosas juntas invitaría a leer el caudal de
    monedas como se leen los otros — «tengo de sobra» — cuando lo que dice es lo contrario.
    """
    return {
        resource: str((Decimal(rate) * PER_HOUR).quantize(Decimal('0.1')))
        for resource, rate in rates.items()
        if resource != Resource.MONEY and Decimal(rate) != 0
    }


def serialize_parcel(parcel, requesting_player, now=None, colony=None):
    """Una parcela, como la ve el mapa.

    El detalle económico — silo, capacidad, tasa — solo viaja si la parcela es tuya. Antes eso era
    porque los demás jugadores no necesitaban esos números para ver el mapa; ahora, con el
    multijugador fuera, lo que distingue es **tuya o libre**: una celda libre no tiene silo del que
    hablar.

    `colony` son las parcelas activas de quien pregunta, y hacen falta por dos cosas que dependen
    de lo que la colonia tenga puesto: **la capacidad de un silo** — un almacén pegado la dobla — y
    **la defensa de una celda libre**, que baja si una batería la está bombardeando. Se pasan en vez
    de consultarse aquí porque esta función se llama una vez por celda del mapa, y una consulta por
    celda son cientos por petición.
    """
    is_owner = requesting_player is not None and parcel.owner_id == requesting_player.id

    data = {
        'x': parcel.x,
        'y': parcel.y,
        'owner': parcel.owner.user.username if parcel.owner_id else None,
        'blueprint': parcel.blueprint.key if parcel.blueprint_id else None,
        'blueprint_name': parcel.blueprint.name if parcel.blueprint_id else None,
        'blueprint_icon': parcel.blueprint.icon if parcel.blueprint_id else None,
        'blueprint_kind': parcel.blueprint.kind if parcel.blueprint_id else None,
        'resource': parcel.blueprint.produces if parcel.blueprint_id else None,
        'level': parcel.level,
    }

    # La obra. Los segundos van hechos y no la hora en bruto para que el cliente no tenga que
    # comparar relojes: el suyo y el del servidor no son el mismo.
    # La puntería de una batería. Va con la parcela porque es su estado, igual que el silo de un
    # banco: qué está ablandando y cuánto lleva.
    if is_owner and parcel.blueprint_id and parcel.blueprint.key == support.BATTERY:
        data['battery'] = {
            'range': support.BATTERY_RANGE,
            'ceiling': str(support.BATTERY_CEILING),
            'ammo_per_hour': str(support.BATTERY_AMMO_PER_HOUR),
            'target': ({'x': parcel.target_x, 'y': parcel.target_y}
                       if parcel.firing else None),
            'suppression': str(parcel.suppression(now or timezone.now())),
        }

    if parcel.working:
        moment = now or timezone.now()
        data['building'] = {
            'to': parcel.pending_level,
            'left': parcel.build_left(moment),
            'total': parcel.blueprint.build_time(parcel.level) if parcel.blueprint_id else 0,
            # Lo que cuesta terminarla ahora. **Lo calcula el servidor**, aunque el cliente tenga
            # todos los datos para hacerlo: si lo calculara él serían dos fórmulas que hay que
            # mantener iguales, y el día que discreparan el botón enseñaría un precio y el
            # servidor cobraría otro.
            'rush': str(parcel.rush_price(moment)),
        }

    # Free ground carries its defence, because that is its price now. Only rows that
    # exist are ever sent, and a row only exists once someone has attacked or claimed
    # the cell; the client works out the rest of the map from its coordinates.
    if parcel.owner_id is None and not parcel.is_origin:
        moment = now or timezone.now()
        # La defensa que vería quien pregunta, **con su bombardeo aplicado**. Una celda que una
        # batería está ablandando enseña el número ya bajado: es la única forma de que el jugador
        # vea que el cañón sirve para algo, y es el mismo número contra el que va a pelear.
        softening = support.suppression_on(colony or (), parcel.x, parcel.y, moment)
        raw = parcel.current_defence(moment)
        data['defence'] = str((raw * (Decimal('1') - softening)).quantize(terrain.STEP))
        data['max_defence'] = str(parcel.max_defence())
        data['ring'] = parcel.ring
        if softening > 0:
            data['softened'] = str(softening)

    if is_owner and parcel.blueprint_id and parcel.level >= 1:
        blueprint = parcel.blueprint
        # El autómata viaja con su taller, porque en el mapa son la misma cosa.
        soldier = (
            getattr(parcel, 'soldier', None)
            if blueprint.kind == BuildingKind.SOLDIER else None
        )
        if blueprint.kind == BuildingKind.SOLDIER:
            data['soldier'] = serialize_soldier(soldier) if soldier else None

        data.update({
            # `pending` y `capacity` solo significan algo en un banco: es lo único que se acumula.
            # En los demás son cero y viajan igual, para que el panel no tenga que cambiar de
            # forma según lo que haya en la parcela.
            'pending': str(parcel.stored),
            'capacity': str(parcel.silo_capacity(colony or ())),
            'rate': str(blueprint.rate_at(parcel.level)),
            'upkeep': serialize_amounts(blueprint.upkeep_at(parcel.level)),
            'next_upgrade_cost': (
                serialize_amounts(blueprint.cost_at(parcel.level))
                if parcel.level < blueprint.max_level else None
            ),
            # What the next level would be worth. An upgrade is a trade - more output for
            # more upkeep - and the cost alone does not say whether the colony can carry
            # the other half of it, so the numbers travel with the price.
            'next_level': (
                {
                    'level': parcel.level + 1,
                    'rate': str(blueprint.rate_at(parcel.level + 1)),
                    'capacity': str(blueprint.capacity_at(parcel.level + 1)),
                    'upkeep': serialize_amounts(blueprint.upkeep_at(parcel.level + 1)),
                }
                if parcel.level < blueprint.max_level else None
            ),
        })

        # An upgrade on a post is a promotion, so the "after" figures have to be the man's
        # rather than a rate and a silo he does not have.
        if soldier is not None and data['next_level']:
            growth = blueprint.growth_at(parcel.level + 1)
            data['next_level']['power'] = str(
                (soldier.soldier_type.power * growth).quantize(CENTS, ROUND_DOWN))

    return data


def serialize_blueprint(blueprint, player=None):
    """Una entrada del menú de construcción.

    Con `player`, además dice si esta colonia **puede** levantarla: los talleres nacen bloqueados
    y se desbloquean tomando el depósito donde está su chasis, y de los que ya tiene solo cabe
    uno. Sin `player` — el catálogo público — se describe la pieza y nada más.
    """
    data = {
        'key': blueprint.key,
        'name': blueprint.name,
        'icon': blueprint.icon,
        'description': blueprint.description,
        'kind': blueprint.kind,
        'produces': blueprint.produces,
        'build_cost': serialize_amounts(blueprint.cost_at(0)),
        'upkeep_lvl1': serialize_amounts(blueprint.upkeep_at(1)),
        'capacity_lvl1': str(blueprint.capacity_at(1)),
        'rate_lvl1': str(blueprint.rate_at(1)),
        'max_level': blueprint.max_level,
        'unique': blueprint.unique,
        # Lo que tarda la obra. Va en la ficha de construir porque es la mitad de la decisión: un
        # banco de una hora y un almacén de cuarenta y cinco minutos compiten por la misma
        # cuadrilla, y sin el tiempo delante esa comparación no se puede hacer.
        'build_seconds': blueprint.build_seconds,
    }
    if player is not None:
        data['locked'] = not player.knows(blueprint)
        # Una obra a medias cuenta como tenido: si no, el menú ofrecería un segundo arsenal
        # mientras el primero se construye, y el servidor lo rechazaría al pulsar.
        data['built'] = bool(
            blueprint.unique
            and player.parcels.filter(blueprint=blueprint)
            .filter(Q(level__gte=1) | Q(ready_at__isnull=False)).exists()
        )
    # What a soldier post is worth is the soldier it puts on the map, so the build card
    # advertises his numbers instead of a rate and a silo it does not have.
    if blueprint.soldier_type_id:
        data['soldier'] = serialize_soldier_type(blueprint.soldier_type)
    return data


def serialize_soldier_type(soldier_type):
    """A kind of soldier at level 1 - the catalogue entry, not a particular man."""
    return {
        'key': soldier_type.key,
        'name': soldier_type.name,
        'icon': soldier_type.icon,
        'description': soldier_type.description,
        'power': str(soldier_type.power),
        'reach': str(soldier_type.reach),
        'role': soldier_type.role,
        'cadence': soldier_type.cadence,
        'splash': str(soldier_type.splash),
        # Lo que cuesta plantarlo en un tablero. Va en la ficha de la tropa y en la de construir:
        # es parte de lo que la unidad *es*, no un detalle del asedio.
        'deploy_cost': str(soldier_type.deploy_cost),
        # La escalera de hitos, para que la ficha pueda enseñar **lo que viene**. Es la mitad de
        # la razón para subir un taller: un tramo de daño no se nota, «al nivel 5, dos autómatas»
        # sí, y sin verlo escrito el jugador no sabe que existe.
        'ladder': soldier_type.ladder(),
    }


def serialize_soldier(soldier):
    """Un soldado: quién es, dónde vive y si está en el frente.

    `x` e `y` son los de su puesto, que es también su dirección: la bandeja de tropas los usa
    para decir quién es quién y el mapa para señalar su casilla.

    Sin vida ni condición: un soldado es una torreta que se coloca y vuelve entera. Lo único
    que se puede perder en un asedio es el control del terreno.
    """
    abilities = soldier.abilities
    return {
        'id': soldier.pk,
        'x': soldier.parcel.x,
        'y': soldier.parcel.y,
        'level': soldier.level,
        'type': serialize_soldier_type(soldier.soldier_type),
        'power': str(soldier.power()),
        # **Las habilidades del nivel, no las del catálogo.** Un mortero de nivel 15 dispara con
        # otra cadencia y otro radio que uno recién montado, y la bandeja tiene que decir con
        # cuáles va a pelear el que estás eligiendo.
        'reach': str(abilities['reach']),
        'role': soldier.soldier_type.role,
        'cadence': int(abilities['cadence']),
        'splash': str(abilities['splash']),
        'targets': int(abilities['targets']),
        'deploy_cost': str(soldier.soldier_type.deploy_cost),
        # Cuántas copias suyas caben en un tablero y cuántas hay ya puestas. Con talleres únicos
        # esto es el tamaño del ejército, así que es lo primero que la ficha tiene que decir.
        'slots': soldier.slots,
        'out': soldier.deployed_count,
        'deployed': soldier.deployed,
    }


def serialize_player(player, parcels=None, soldiers=None):
    """Las monedas, el caudal de la colonia y el parque de máquinas.

    Producción y consumo cuentan **todo lo construido**, porque todo funciona siempre: exigir
    margen al construir es lo que garantiza que ninguna colonia pueda estar en déficit. Antes había
    que distinguir «lo que la colonia hace de verdad ahora mismo» de «su capacidad nominal», porque
    los edificios se apagaban solos al quedarse sin suministro; ahora son la misma cifra.
    """
    if parcels is None:
        parcels = player.active_parcels()
    if soldiers is None:
        soldiers = player.soldiers(parcels)

    rates = player.throughput(parcels)
    owned = player.parcels.count()
    works = player.works()

    # Lo que hay sin recolectar, que ahora solo puede ser dinero: es lo único que se acumula.
    pending = Decimal('0')
    for parcel in parcels:
        if parcel.blueprint.produces == Resource.MONEY:
            pending += parcel.stored

    level, into, needed = player.level_progress()

    return {
        # Los chasis que esta colonia ya sabe montar. El mapa lo usa para **dejar de dibujar**
        # los depósitos de lo que ya conoce: un depósito es una señal que dice hacia dónde merece
        # la pena empujar, y una vez aprendido el chasis ya no dice nada. Sin esto, el mapa se
        # llenaría de indicaciones a sitios donde no hay nada que ganar.
        'unlocked': list(player.unlocked or []),
        # La semilla con la que el mapa coloca lo que es de esta colonia: hoy, dónde cayó cada
        # máquina perdida. Viaja con el jugador y no con la configuración porque es suya.
        'map_seed': player.map_seed,
        'username': player.user.username,
        # El nivel y dónde va dentro de él, para el galón y la barra de la barra superior. El
        # nivel se deriva de la experiencia, así que aquí no hay dos cifras que puedan discrepar.
        'level': level,
        'xp': player.xp,
        'xp_into': into,
        # Cero significa «al tope»: la barra se pinta llena y no hay que inventar un infinito.
        'xp_next': needed,
        # Con cuánto empezaría un asedio ahora mismo. Es la recompensa visible de subir de nivel,
        # así que se enseña fuera del asedio y no solo dentro.
        'siege_funds': str(player.siege_funds()),
        # **Lo único que se guarda son monedas.** Energía, agua y comida ya no son existencias:
        # son capacidad, y lo que se dice de ellas es un caudal. Ver `Player.throughput`.
        'money': str(player.money),
        'stipend': str(player.stipend),
        # Producción y consumo **por hora**, que es la unidad en la que el jugador piensa: por
        # segundo son décimas que no dicen nada. La resta también viaja hecha, porque es la cifra
        # que decide si se puede construir y no tiene por qué calcularla el cliente.
        'production': serialize_rates(rates['production']),
        'consumption': serialize_rates(rates['consumption']),
        'headroom': serialize_rates(player.headroom(parcels)),
        # Monedas sin recolectar, sumando los silos de los bancos.
        'pending': str(pending.quantize(Decimal('0.01'))),
        # **Las cuadrillas.** Cuántas obras puede llevar a la vez y cuántas lleva. Es una cifra de
        # estado de la partida, del orden de las monedas: decide lo que se puede empezar ahora.
        'crews': support.crews(parcels),
        # Cargas de demolición fabricadas y sin gastar. Van con el jugador y no con la parcela
        # porque se gastan en el asedio, que es otra pantalla: lo que el mando necesita saber es
        # cuántas hay, no de qué silo salen.
        'charges': int(sum(
            (parcel.stored for parcel in parcels
             if parcel.blueprint.key == support.MAGAZINE), Decimal('0'))),
        'crews_busy': len(works),
        'buildings': len(parcels),
        'parcels_owned': owned,
        # The whole army, one entry per soldier. There is no head count to send separately:
        # a soldier is a building, so the roster and the map are the same list.
        'soldiers': [serialize_soldier(soldier) for soldier in soldiers],
    }


def serialize_unit(unit):
    """A soldier standing on the battle board, as the canvas draws it.

    `soldier` is which man this is, so the tray can grey out the one already placed and the
    board can hand him back to the right post.
    """
    return {
        'id': unit.pk,
        'soldier': unit.soldier_id,
        # En número y no en texto: el cliente multiplica estas dos por el tamaño de casilla para
        # dibujar, y un Decimal serializado como cadena le llegaría como «8.500» — que en
        # JavaScript multiplica bien y **suma mal**, que es la clase de fallo que aparece un mes
        # después en una posición desplazada.
        'x': float(unit.x),
        'y': float(unit.y),
        'level': unit.soldier.level,
        'type': unit.soldier_type.key,
        'role': unit.soldier_type.role,
        'icon': unit.soldier_type.icon,
        'power': str(unit.soldier.power()),
        'reach': str(unit.soldier_type.reach),
        # Desde qué tick de la oleada en curso está en el tablero. El canvas no lo dibuja antes:
        # un refuerzo que entró en el tick 40 no puede aparecer disparando desde el 0.
        'since': unit.since,
    }


def serialize_siege(siege):
    """A siege as the battle screen needs it: the arena, the board state, what is next.

    The frames of a wave are *not* in here - those come back from /sieges/wave/ once, to be
    played out. This is the standing state, safe to re-fetch on a page load.
    """
    if siege is None:
        return None

    units = list(siege.units.select_related('soldier__parcel__blueprint__soldier_type'))
    upcoming = siege.next_wave()

    return {
        'id': siege.pk,
        'x': siege.parcel.x,
        'y': siege.parcel.y,
        'ring': siege.parcel.ring,
        'board': siege.board,
        'wave': siege.wave,
        'total_waves': siege.total_waves,
        'control': str(siege.control),
        # El dinero de este asedio: lo que queda para plantar. Muere con el asedio.
        'budget': str(siege.budget),
        'hold_at': str(settings.GAME_SIEGE_HOLD),
        'holding': siege.held,
        'outcome': siege.outcome,
        # El tope del terreno: con un búnker son 125 y no 100, así que la barra de la arena tiene
        # que escalar con esto y no con la constante de la configuración.
        'ceiling': str(siege.ceiling),
        # Si la carga de este asedio está gastada. Una por asedio, así que es un sí o un no.
        'charge_used': siege.charges_used >= 1,
        # Las alambradas puestas para la oleada que viene, y lo que cuesta cada una. El precio
        # viaja con el asedio y no cableado en el cliente: es el mismo dato que se va a cobrar.
        'wires': [list(wire) for wire in siege.wires],
        'wire_cost': str(support.WIRE_COST),
        'active': siege.active,
        'force': siege_engine.force_summary(siege.waves),
        'next_wave': [
            {
                'id': enemy['id'],
                'caste': enemy.get('caste', 'milicia'),
                'health': enemy['health'],
                'entry': enemy['entry'],
                'delay': enemy['delay'],
            }
            for enemy in (upcoming or [])
        ],
        'units': [serialize_unit(unit) for unit in units],
    }


def serialize_briefing(parcel, player, soldiers=None, now=None, active_siege=None,
                       colony=None):
    """What the player sees before committing: the arena, and what is coming across it.

    No projected outcome, on purpose. A tower defence cannot honestly promise a result
    before the placement exists - what it can do is show the ground and the force, which is
    what a plan is made from.
    """
    if soldiers is None:
        soldiers = player.soldiers()

    moment = now or timezone.now()
    board = siege_engine.build_board(parcel.x, parcel.y)
    # **Ablandada, si hay un cañón encima.** El informe tiene que decir la verdad de la pelea que se
    # va a jugar, y la que se va a jugar es contra esta cifra: `start_siege` planifica la oleada con
    # el mismo número. Un informe que enseñara la defensa a pelo mentiría justo cuando el jugador
    # está decidiendo si el bombardeo ya ha durado bastante.
    if colony is None:
        colony = player.active_parcels()
    softening = support.suppression_on(colony, parcel.x, parcel.y, moment)
    defence = support.softened(parcel.current_defence(moment), colony, parcel.x, parcel.y, moment)
    waves = siege_engine.plan_waves(
        defence, parcel.ring, board['entries'], parcel.x, parcel.y)

    return {
        'x': parcel.x,
        'y': parcel.y,
        'ring': parcel.ring,
        'defence': str(defence),
        'max_defence': str(parcel.max_defence()),
        # Cuánto de esa rebaja es cosa de la artillería. El panel lo dice aparte porque es lo único
        # de la cifra que el jugador controla.
        'softened': str(softening),
        # What the cell pays out if it falls. Shown before committing, because that is what
        # makes "which cell next" a decision rather than a formality: harder ground is
        # worth more, and it is the same number whether you take it in one siege or three.
        'loot': str(parcel.loot()),
        # Si es un nido de jefe, y qué suelta de más. El premio está sin decidir y el gancho
        # devuelve None: ver terrain.boss_reward. Viaja ya para que el panel no tenga que
        # cambiar de forma el día que exista.
        'boss': parcel.is_boss,
        'boss_reward': terrain.boss_reward(parcel.x, parcel.y),
        'board': board,
        'force': siege_engine.force_summary(waves),
        'total_waves': len(waves),
        # **Cuántas máquinas se pueden plantar, no cuántos talleres hay.** Con talleres únicos son
        # dos cifras distintas: seis talleres de nivel 1 dan seis máquinas y dos de nivel 15 dan
        # seis también, y lo que decide un asedio es lo segundo.
        'soldiers': sum(soldier.slots for soldier in soldiers),
        # Daño por tick de todo lo que cabe en un tablero. Lo que de verdad decide un asedio es
        # dónde se ponen, pero esta es la única cifra que dice si el ejército ha crecido - y con
        # la escalera de hitos crece de dos formas a la vez: cada máquina pega más y caben más.
        'power': str(sum((soldier.power() * soldier.slots for soldier in soldiers), Decimal('0'))
                     .quantize(Decimal('0.1'))),
        'hold_at': str(settings.GAME_SIEGE_HOLD),
        # Whether this cell touches the city's wall. Only the frontier can be attacked, so
        # the panel has to be able to say why the button is not there.
        'adjacent': player.touches_colony(parcel.x, parcel.y),
        # A player can only be besieging one cell at a time, so the panel needs to know
        # whether this one is blocked before offering the button.
        'siege_elsewhere': (
            None if active_siege is None
            else {'x': active_siege.parcel.x, 'y': active_siege.parcel.y}
        ),
    }
