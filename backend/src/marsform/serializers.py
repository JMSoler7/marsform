from decimal import ROUND_DOWN, Decimal

from django.conf import settings
from django.db.models import Q
from django.utils import timezone

from . import arena
from . import bichos
from . import operations
from . import siege as siege_engine
from . import support
from . import terrain
from .models import CENTS, RATE, BuildingKind, Operation, Resource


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
        # **La huella**, para que el mapa dibuje un edificio de 2×2 una vez y centrado en su
        # cuadrado, y no cuatro veces. Ver `models.BuildingBlueprint.footprint`.
        'footprint': parcel.blueprint.footprint if parcel.blueprint_id else 1,
        'resource': parcel.blueprint.produces if parcel.blueprint_id else None,
        'level': parcel.level,
        # Y si esta celda es **patio** de un edificio grande: ocupada, y sin nada que dibujar ni
        # ofrecer. Ver `models.Parcel.covered`.
        'covered': parcel.covered,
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

    # ── de qué edificio forma parte, y qué cuelga de él ──
    #
    # Las dos caras de `Parcel.attached_to`, y las dos hacen falta en la pantalla: la cochera dice de
    # quién es (su ficha, y la rampa que el mapa dibuja hasta el taller) y el taller dice qué se
    # lleva consigo (el fantasma del bloque al mudarlo, que es 3×3 cuando está rodeado).
    #
    # Va con la obra incluida —`level` 0— porque la pertenencia se decide al comprar: mientras la
    # cuadrilla trabaja, la rampa ya enseña a qué taller se está pegando esa cochera.
    #
    # Y se resuelven **desde `colony`**, que quien pregunta por el mapa ya trae cargada: esta función
    # se llama una vez por celda, así que un `parcel.annexes.all()` aquí serían cientos de consultas
    # por petición. Sin colonia —una respuesta de una sola parcela— se pregunta, que son dos.
    #
    # La pertenencia va **sin pedir plano**, que es lo que faltaba: el patio de La Fragua es un anexo
    # sin plano propio (ver `Parcel.covered`), así que con la pregunta al revés —«¿tienes plano?»— las
    # tres casillas del patio llegaban a la pantalla sabiendo que estaban cubiertas pero no *por
    # quién*. Y de eso vive lo que se ve al pulsarlas: pulsar el patio es pulsar el edificio, y lo
    # elegido se ilumina entero. Los anexos, en cambio, sí piden plano: los cuelga el edificio.
    if is_owner and parcel.attached_to_id:
        host = next(
            (other for other in (colony or ()) if other.pk == parcel.attached_to_id),
            None if colony is not None else parcel.attached_to,
        )
        if host is not None:
            data['attached_to'] = {
                'x': host.x, 'y': host.y,
                'name': host.blueprint.name if host.blueprint_id else None,
            }
    if is_owner and parcel.blueprint_id:
        annexes = (
            [other for other in colony if other.attached_to_id == parcel.pk]
            if colony is not None else list(parcel.annexes.all())
        )
        if annexes:
            data['annexes'] = [{'x': annexe.x, 'y': annexe.y} for annexe in annexes]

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


def blueprint_levels(blueprint):
    """**La escalera entera de un edificio**: qué cuesta cada nivel y qué da a cambio.

    > «Cuando selecciono un edificio (que se muestra la vista parcela y para subir de nivel y eso),
    > quiero que abajo se pinte una tabla con nivel, coste y producción.»

    Se calcula **aquí** y no en la pantalla aunque la pantalla ya tiene las curvas a mano
    (`output_growth`, `level_growth`): la tabla y el botón de subir tienen que decir el mismo
    precio, y la única forma de garantizarlo es que salgan de la misma función. Una tabla que
    promete 12.400 y un botón que cobra 13.100 es peor que no tener tabla.

    El coste de la fila es **lo que cuesta llegar a ese nivel**, así que la primera fila es el
    precio de levantarlo (`cost_at(0)`). Es la lectura que sirve para decidir: un jugador de nivel
    4 mira la fila 8 y ve lo que le van a pedir por esa fila, no lo que le pedirán después.

    ### Y por qué tiene su propia puerta

    No va en la celda: `serialize_parcel` se llama cientos de veces por petición y esto son hasta
    veinte filas por edificio. Y no va en el catálogo de construir, que era donde parecía que iba,
    porque **el catálogo esconde justo los edificios con la escalera más larga**: los talleres no se
    compran, se encuentran (ver `list_blueprints`), y son los que llegan al nivel 20. Un panel que
    leyera la escalera de ahí se quedaría sin tabla en los seis talleres, la grúa, la vigía y el
    recolector — o sea, en la mitad del juego.

    Así que es **dato de referencia**: no depende del jugador ni de la partida, se pide una vez y
    sirve para cualquier parcela. Ver `views.list_ladders`.
    """
    rows = []
    for level in range(1, blueprint.max_level + 1):
        row = {
            'level': level,
            'cost': serialize_amounts(blueprint.cost_at(level - 1)),
            # Redondeadas al paso de las tasas: `rate_at` en el nivel 10 devuelve un decimal de
            # veintisiete cifras —es una potencia— y ni la pantalla ni el JSON necesitan ninguna.
            'rate': str(blueprint.rate_at(level).quantize(RATE, ROUND_DOWN)),
            'capacity': str(blueprint.capacity_at(level).quantize(CENTS, ROUND_DOWN)),
            'upkeep': serialize_amounts(blueprint.upkeep_at(level)),
        }
        # En un taller lo que el nivel compra es **el autómata**, no un caudal: la columna de la
        # derecha tiene que ser su daño o la tabla de un taller sale con tres ceros.
        if blueprint.soldier_type_id:
            row['power'] = str(
                (blueprint.soldier_type.power * blueprint.growth_at(level))
                .quantize(CENTS, ROUND_DOWN))
        rows.append(row)
    return rows


def serialize_blueprint(blueprint, player=None, colony=None, owned=0):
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
        # **Cuántas casillas de lado ocupa.** La ficha del catálogo lo necesita para dos cosas: para
        # decirlo antes de comprar, y para que el mapa marque **el cuadrado entero** en verde o en
        # rojo mientras se arrastra — con una sola casilla marcada, un edificio de 2×2 se suelta a
        # ciegas y el servidor contesta que no cabe.
        'footprint': blueprint.footprint,
        'unique': blueprint.unique,
        # Lo que tarda la obra. Va en la ficha de construir porque es la mitad de la decisión: un
        # banco de una hora y un almacén de cuarenta y cinco minutos compiten por la misma
        # cuadrilla, y sin el tiempo delante esa comparación no se puede hacer.
        # **Lo que va a tardar de verdad**, con la prisa de la apertura puesta si la colonia
        # todavía no se sostiene: la ficha del catálogo dice «1 m» y la obra dura diez segundos, y
        # una ficha que promete otra cosa que el reloj es la peor clase de mentira — la que el
        # jugador descubre justo cuando estaba aprendiendo. Ver `operations.opening_build`.
        'build_seconds': (
            operations.opening_build(blueprint.build_seconds, colony, owned)
            if colony is not None else blueprint.build_seconds
        ),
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
        # Cuántas copias suyas caben fuera y cuántas hay ya fuera. Con talleres únicos esto es el
        # tamaño del ejército, así que es lo primero que la ficha tiene que decir.
        #
        # `out` cuenta **las dos formas de estar fuera de casa**: plantada en un tablero de asedio o
        # trabajando en una obra de conquista. Los dos modelos gastan la misma cosa —las plazas del
        # taller— y la ficha tiene que decir si queda alguna, no de qué modo se gastó la anterior.
        'slots': soldier.slots,
        # Y **cuántas de esas plazas son de cochera**, porque el jugador tiene que poder auditarlo:
        # una cochera solo cuenta si está pegada al taller, y sin esta cifra la regla es invisible —
        # se pueden poner seis y seguir creyendo que dan una. Ver `support.garage_bonus`.
        'garage': soldier.extra_slots,
        'out': soldier.busy_count,
        'deployed': soldier.deployed,
    }


def serialize_robot(robot):
    """**El autómata**, como lo leen el taller y la arena.

    Con las cifras ya calculadas (`arena.stats`) y con lo que cuesta cada pieza: las dos pantallas
    tienen que hablar del mismo autómata hasta el decimal, porque una compara lo que compras con lo
    que rinde y la otra lo mueve con las teclas. Calcularlo dos veces —en Python y en JavaScript— es
    la forma más segura de que un día no coincidan.
    """
    if robot is None:
        return None
    return {
        'name': robot.name,
        'level': robot.level,
        'xp': robot.xp,
        'xp_next': arena.XP_PER_LEVEL,
        'xp_into': robot.xp % arena.XP_PER_LEVEL,
        'parts': robot.parts,
        'part_max': arena.PART_MAX,
        'part_names': arena.PART_NAMES,
        'costs': robot.next_costs(),
        'stats': robot.stats(),
        'at': ({'x': robot.parcel.x, 'y': robot.parcel.y} if robot.parcel_id else None),
    }


def serialize_game(slot, player, parcels=None):
    """Una **ranura de partida**, como la lee la pantalla de selección.

    Lo justo para elegir sin abrir nada: si hay colonia, cuánta hay, y cuándo se jugó. Nada de
    caudales ni de parque — eso es del HUD, y aquí lo que se decide es *en cuál entro*.

    Una ranura vacía viaja igual, con `started` en falso: la pantalla tiene que poder enseñar tres
    huecos y no dos partidas y un espacio en blanco.
    """
    if player is None:
        return {'slot': slot, 'started': False, 'active': False}
    cells = player.parcels.count() if parcels is None else len(parcels)
    return {
        'slot': slot,
        'started': True,
        'active': player.active,
        'level': player.level,
        'money': str(player.money),
        'cells': cells,
        # Los chasis que ha encontrado: es la mejor medida de «por dónde iba» en una frase, porque
        # la escalera de los componentes cuelga de ellos.
        'chassis': len(player.unlocked or []),
        'played_at': player.last_tick_at.isoformat(),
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
        # **El autómata**, si ya ha salido de La Fragua. Viaja con el jugador y no en su propia
        # petición porque es del mismo orden que el parque: lo que el HUD y el mapa necesitan saber
        # de él —que existe, cómo se llama, qué nivel tiene— cambia cada vez que pelea o compra una
        # pieza, o sea justo cuando el jugador se resincroniza.
        'robot': serialize_robot(getattr(player, 'robot', None)),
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
        # **Los frentes abiertos.** Viajan con el jugador y no en un extremo propio, y es la
        # decisión de plomería que más plumbing ahorra: cada acción del juego ya devuelve el
        # jugador y el cliente ya lo sincroniza, así que las obras se refrescan solas sin un
        # segundo cargador, un segundo intervalo y un segundo estado que pueden discrepar.
        'operations': [
            serialize_operation(operation)
            for operation in player.operations.filter(
                outcome=Operation.ACTIVE).select_related('parcel')
        ],
        'fronts': settings.GAME_OPERATION_FRONTS,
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


def serialize_operation(operation, now=None):
    """Una obra de conquista, como la lee el panel.

    Manda **cifras y no frases**: el progreso, la fase, lo que la fase pide y lo que la brigada
    rinde. El cliente extrapola el progreso entre sincronizaciones con `rate` — igual que hace con
    el silo de un banco — así que la barra se mueve sin preguntar y el servidor sigue siendo la
    autoridad de lo que de verdad lleva hecho.
    """
    now = now or timezone.now()
    roles = operation.machines()
    total = operation.total()
    blocked = operation.blocked_by(roles)
    pending = operation.pending_setback()
    phase = operation.phase
    return {
        'id': operation.pk,
        'x': operation.parcel.x,
        'y': operation.parcel.y,
        'defence': str(operation.defence),
        'progress': str(operation.progress),
        'total': str(total),
        'lost': str(operation.lost),
        'phase': phase,
        # **El barrido del que forma parte**, si es una obra masiva, y si está acabada esperando a
        # poder anexionarse. Con las dos, el mapa puede dibujar el área con un solo cerco y el panel
        # puede contar «celda 3 de 9». Ver `views.sweep_operations` y `models.Operation.batch`.
        'batch': str(operation.batch) if operation.batch else None,
        'waiting': operation.waiting,
        # Los cuatro tramos con su nombre y su trozo del total, para que la barra pueda dibujar las
        # fases en vez de un porcentaje. Van enteros y no solo la actual: lo que hay que poder leer
        # de un vistazo es **cuánto queda de obra**, no cuánto queda de fase.
        'phases': [
            {'key': key, 'name': operations.phase_spec(key)['name'],
             'role': operations.phase_spec(key)['role'],
             'note': operations.phase_spec(key)['note'],
             'from': str(start), 'to': str(end),
             'needs': operation.needs().get(key, [])}
            for key, start, end in operations.bands(total, operation.phase_list())
        ],
        # Lo que rinde ahora mismo, por segundo, y cero si está bloqueada. Es lo que el cliente
        # multiplica por el tiempo para mover la barra sola.
        'rate': str(operation.rate(roles)),
        # Los roles que le faltan a la fase de ahora, como lista: la limpieza puede pedir dos.
        'blocked': blocked,
        'eta': operation.eta(roles),
        'machines': [
            {'unit': unit.pk, 'soldier': unit.soldier_id,
             'role': unit.soldier.soldier_type.role if unit.soldier.soldier_type else None,
             'level': unit.soldier.level,
             'x': unit.soldier.parcel.x, 'y': unit.soldier.parcel.y,
             'yield': str(operations.machine_yield(
                 unit.soldier.soldier_type.role, unit.soldier.level, phase))
             if unit.soldier.soldier_type else '0'}
            for unit in operation.units.all()
        ],
        # **Los cuatro contratiempos con su estado**, no solo el que viene.
        #
        # El panel los dibuja como una marca en la fase donde caen, así que necesita los cuatro:
        # cuál ya pasó, cuál se pagó y cuál está por llegar. Enseñar solo el siguiente obligaba a
        # contarlo en prosa —«a lo que es propensa esta celda», cuatro párrafos— y esa era
        # exactamente la parte del panel que no se leía.
        'setbacks': [
            {
                'phase': setback['phase'],
                'key': setback['key'],
                'name': operations.setback_named(setback['key'])['name'],
                'note': operations.setback_named(setback['key'])['note'],
                'needs': setback['needs'],
                'at': setback['at'],
                'done': setback['done'],
                'paid': setback['paid'],
                'covered': setback['needs'] in {role for role, _ in roles},
            }
            for setback in operation.setbacks
        ],
        # Y el que viene, aparte y resuelto: es la única cosa de la obra que pide una decisión
        # ahora mismo, así que el panel lo saca como aviso y no como marca.
        'setback': (
            {
                'key': pending['key'],
                'name': operations.setback_named(pending['key'])['name'],
                'note': operations.setback_named(pending['key'])['note'],
                'needs': pending['needs'],
                'covered': pending['needs'] in {role for role, _ in roles},
            }
            if pending else None
        ),
        'loot': str(operation.parcel.loot()),
        'started_at': operation.started_at.isoformat(),
        'synced_at': now.isoformat(),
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
    # El informe tiene que enseñar **la pelea que se va a jugar**, así que pregunta lo mismo que
    # `start_siege`: si la celda esconde algo, el tablero es La Bóveda y la guarnición, la Guardia.
    # Un informe que dibujara La Serpiente y luego pusiera al jugador en la Bóveda sería la peor
    # clase de sorpresa — la que invalida el plan que acababa de hacer.
    guarded = terrain.is_guarded(parcel.x, parcel.y, player.map_seed)
    board = siege_engine.build_board(parcel.x, parcel.y, guarded)
    # **Ablandada, si hay un cañón encima.** El informe tiene que decir la verdad de la pelea que se
    # va a jugar, y la que se va a jugar es contra esta cifra: `start_siege` planifica la oleada con
    # el mismo número. Un informe que enseñara la defensa a pelo mentiría justo cuando el jugador
    # está decidiendo si el bombardeo ya ha durado bastante.
    if colony is None:
        colony = player.active_parcels()
    softening = support.suppression_on(colony, parcel.x, parcel.y, moment)
    defence = support.softened(parcel.current_defence(moment), colony, parcel.x, parcel.y, moment)
    waves = siege_engine.plan_waves(
        defence, parcel.ring, board['entries'], parcel.x, parcel.y, guarded)
    roster = bichos.pick_roster(parcel.x, parcel.y, parcel.ring, guarded)
    # El trabajo que va a costar y las fases que tiene esta celda: las dos cifras del informe del
    # modo obra, y las dos dependen de la colonia (la prisa) y del anillo (las fases).
    work = (operations.work_total(defence)
            / operations.haste(colony, player.parcels.count())).quantize(CENTS)
    phases = operations.phases_for(parcel.x, parcel.y, guarded)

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
        # Si la defiende un jefe, para que el informe pueda decirlo antes de entrar. Es la
        # información que más cambia la decisión: la misma cifra de dificultad se paga muy distinto
        # en La Bóveda contra una reina.
        'guarded': guarded,
        'boss_reward': terrain.boss_reward(parcel.x, parcel.y),
        'board': board,
        # **Contra quién se pelea, con su nombre y su aviso.**
        #
        # Esto faltaba, y era el agujero que hacía injustas las cerraduras: desde que hay
        # guarniciones que piden una herramienta concreta —el Velo pide un Zumbador o algo que no
        # apunte, La Coraza pide estallidos— el informe tiene que decirlo *antes* de entrar. Un
        # rasgo que se descubre a mitad de la primera oleada no es una decisión, es una emboscada.
        #
        # El texto lo escribe el servidor y no el cliente a propósito: la nota vive al lado de la
        # bolsa de castas que describe, en `bichos.ROSTERS`, así que cambiar una guarnición cambia
        # su aviso en el mismo sitio. Un diccionario de avisos en el navegador es un segundo sitio
        # donde la verdad puede quedarse vieja.
        'roster': {
            'key': roster['key'],
            'name': roster['name'],
            'note': roster['note'],
            # Los rasgos que trae de verdad esta pelea, en el orden en el que aparecen. Sale de las
            # oleadas y no de la guarnición porque una bolsa mixta puede traer castas con rasgo y
            # sin él, y lo que el aviso tiene que nombrar es lo que va a salir.
            'traits': list(dict.fromkeys(
                trait for wave in waves for enemy in wave for trait in enemy.get('traits', ())
            )),
        },
        'force': siege_engine.force_summary(waves),
        'total_waves': len(waves),
        # **Lo que cuesta como obra**, para el otro modelo de conquista. Va en el mismo informe y no
        # en uno propio a propósito: es la misma celda, y las dos lecturas —contra quién se pelea y
        # cuánto trabajo cuesta— salen de los mismos rasgos. Ver `operations.py`.
        #
        # Viaja también en modo asedio, y no molesta: son cuatro líneas de JSON y evita que el
        # cliente tenga dos formas distintas de pedir el informe de una celda según el modo.
        'work': {
            # **Con la prisa de la apertura ya puesta**, que es la misma que se le congelará a la
            # obra al abrirla. Sin dividirla aquí, el informe prometía cinco minutos para una celda
            # que iba a durar uno — y lo prometía justo en la pantalla del tutorial, que es donde
            # una cifra que no se cumple hace más daño. Ver `GAME_OPERATION_HASTE`.
            'total': str(work),
            # Qué fase pide qué rol en **esta** celda. Es la cerradura, y el panel la enseña antes
            # de abrir la obra: un requisito que se descubre a mitad de la fase es una emboscada.
            'needs': operations.requirements(parcel.x, parcel.y, guarded),
            # **Las fases de esta celda**, que ya no son siempre cuatro: son las que su anillo ha
            # abierto. Con su parte del trabajo ya normalizada, que es lo que el panel dibuja como
            # ancho de barra.
            'phases': [
                {'key': key, 'name': operations.phase_spec(key)['name'],
                 'role': operations.phase_spec(key)['role'],
                 'note': operations.phase_spec(key)['note'],
                 'share': str((end - start) / (work or 1))}
                for key, start, end in operations.bands(work, phases)
            ],
            # Y los contratiempos que es propensa a dar, con su frase. Deterministas por celda, así
            # que decirlos de antemano no regala nada: lo que hace es que traer la máquina correcta
            # sea una jugada en vez de una casualidad.
            'setbacks': [
                {'phase': setback['phase'], 'key': setback['key'],
                 'name': operations.setback_named(setback['key'])['name'],
                 'note': operations.setback_named(setback['key'])['note'],
                 'needs': setback['needs']}
                for setback in operations.setbacks(parcel.x, parcel.y, guarded)
            ],
        },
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
