import math
from decimal import ROUND_DOWN, ROUND_FLOOR, Decimal
from typing import NamedTuple

from django.conf import settings
from django.db.models import Q
from django.utils import timezone

from . import catalogo
from . import nidos
from . import support
from . import terrain
from .models import (
    CENTS, RATE, BuildingBlueprint, BuildingKind, ConquistaJugada, Cuenta, Parcel, Planeta, Player, Resource)
from .motor import (
    ahora, construccion, expedicion, muralla, niebla, obras_de_planeta, oruga, pilones, planeta,
    poblacion, reservas, terraformacion, toma)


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


def serialize_parcel(parcel, requesting_player, now=None, colony=None, verdes=None):
    """Una parcela, como la ve el mapa.

    El detalle económico — tasa, consumo, ascenso — solo viaja si la parcela es tuya. Antes eso era
    porque los demás jugadores no necesitaban esos números para ver el mapa; ahora, con el
    multijugador fuera, lo que distingue es **tuya o libre**: una celda libre no tiene nada de eso que
    contar.

    `colony` son las parcelas activas de quien pregunta, y hacen falta por lo que depende de lo
    que la colonia tenga puesto: **el consumo**, que una depuradora pegada baja. Se pasan en vez
    de consultarse aquí porque esta función se llama una vez por celda del mapa, y una consulta por
    celda son cientos por petición. `verdes` (`Player.verdes`) se pasa por lo mismo.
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
        # De qué color se pinta en el mapa y en su ficha. Va en la parcela porque el menú de
        # construcción no trae los talleres ni los edificios enterrados.
        'familia': parcel.blueprint.familia if parcel.blueprint_id else None,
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
    if parcel.working:
        moment = now or timezone.now()
        data['building'] = {
            'to': parcel.pending_level,
            'left': parcel.build_left(moment),
            'total': construccion.duracion_total(parcel) if parcel.blueprint_id else 0,
        }

    # El suelo libre lleva su defensa, que es la medida de lo que paga.
    if parcel.owner_id is None and not parcel.is_origin:
        data['defence'] = str(parcel.max_defence())
        data['ring'] = parcel.ring

        # Los tramos de una conquista perdida, para verlos en el mapa (§18). Una celda intacta no
        # los lleva, aunque sus alturas de partida no sean cero.
        heights = muralla.alturas_de(parcel.muralla, reglas=catalogo.MURALLA)
        if heights != catalogo.MURALLA['alturas_iniciales']:
            data['muralla'] = heights

    # ── de qué edificio forma parte, y qué cuelga de él ──
    #
    # Las dos caras de `Parcel.attached_to`, y las dos hacen falta en la pantalla: la cochera dice de
    # quién es (su ficha, y la rampa que el mapa dibuja hasta el taller) y el taller dice qué se
    # lleva consigo (el fantasma del bloque al mudarlo, que es 3×3 cuando está rodeado).
    #
    # Va con la obra incluida —`level` 0— porque la pertenencia se decide al comprar: aunque esté
    # en obra, la rampa ya enseña a qué taller se está pegando esa cochera.
    #
    # Y se resuelven **desde `colony`**, que quien pregunta por el mapa ya trae cargada: esta función
    # se llama una vez por celda, así que un `parcel.annexes.all()` aquí serían cientos de consultas
    # por petición. Sin colonia —una respuesta de una sola parcela— se pregunta, que son dos.
    #
    # La pertenencia va **sin pedir plano**, que es lo que faltaba: el patio de un edificio grande es un anexo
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
    # La mejora de la cochera, también a medio construir: se elige desde el primer momento.
    if is_owner and parcel.blueprint_id and parcel.blueprint.key == support.GARAGE:
        data['mejora'] = parcel.mejora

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

        if verdes is None:
            verdes = requesting_player.verdes()
        rinde = terraformacion.rendimiento(parcel, verdes)
        data['produce_algo'] = bool(
            blueprint.produces or blueprint.extrae_por_hora or blueprint.aporte_planeta)

        data.update({
            'rate': str(blueprint.rate_at(parcel.level) * rinde),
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
                    'rate': str(blueprint.rate_at(parcel.level + 1) * rinde),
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
            'upkeep': serialize_amounts(blueprint.upkeep_at(level)),
        }
        # En un taller lo que el nivel compra es **el autómata**, no un caudal: la columna de la
        # derecha tiene que ser su daño o la tabla de un taller sale con tres ceros.
        if blueprint.soldier_type_id:
            chassis = blueprint.soldier_type
            row['power'] = str(
                (chassis.power * blueprint.growth_at(level)).quantize(CENTS, ROUND_DOWN))
            # Lo que la ficha y la tabla enseñan: la vida y el daño del autómata en la muralla.
            stats = muralla.estadisticas(
                chassis.key, level, chassis.power_growth, reglas=catalogo.MURALLA)
            if stats is not None:
                row['vida'] = stats['vida']
                row['dano'] = stats['dano']
        rows.append(row)
    return rows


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
        'description': (
            niebla.VIGIA_CON_NIEBLA
            if player is not None and player.con_niebla and blueprint.key == support.WATCHTOWER
            else blueprint.description),
        'kind': blueprint.kind,
        'familia': blueprint.familia,
        'produces': blueprint.produces,
        'build_cost': serialize_amounts(blueprint.cost_at(0)),
        'upkeep_lvl1': serialize_amounts(blueprint.upkeep_at(1)),
        'rate_lvl1': str(blueprint.rate_at(1)),
        'max_level': blueprint.max_level,
        # **Cuántas casillas de lado ocupa.** La ficha del catálogo lo necesita para dos cosas: para
        # decirlo antes de comprar, y para que el mapa marque **el cuadrado entero** en verde o en
        # rojo mientras se arrastra — con una sola casilla marcada, un edificio de 2×2 se suelta a
        # ciegas y el servidor contesta que no cabe.
        'footprint': blueprint.footprint,
        # La `key` del umbral del planeta que pide, o vacío. Si está cruzado lo dice `metas`.
        'pide_umbral': blueprint.pide_umbral,
        'unique': blueprint.unique,
        # Lo que tarda la obra: cero, al momento. Solo el Puerto tarda.
        'build_seconds': blueprint.build_seconds,
    }
    if player is not None:
        data['locked'] = not player.knows(blueprint)
        # Una obra a medias cuenta como tenido: si no, el menú ofrecería un segundo arsenal
        # mientras el primero se construye, y el servidor lo rechazaría al pulsar.
        data['built'] = bool(
            blueprint.unique
            and player.terreno().filter(blueprint=blueprint)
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
        # La escalera de hitos, para que la ficha pueda enseñar **lo que viene**. Es la mitad de
        # la razón para subir un taller: un tramo de daño no se nota, «al nivel 5, dos autómatas»
        # sí, y sin verlo escrito el jugador no sabe que existe.
        'ladder': soldier_type.ladder(),
    }


def _mejoras_posibles(soldier):
    return muralla.mejoras_de(soldier.soldier_type.key, reglas=catalogo.MURALLA)


def serialize_soldier(soldier):
    """Un soldado: quién es, dónde vive y si está libre, jugando o averiado.

    `x` e `y` son los de su puesto, que es también su dirección: la bandeja de tropas los usa
    para decir quién es quién y el mapa para señalar su casilla.

    Una plaza averiada en una partida no se puede usar hasta que pasa su tiempo.
    """
    abilities = soldier.abilities
    repair = soldier.next_repair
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
        # Cuántas copias suyas caben fuera y cuántas hay ya fuera. Con talleres únicos esto es el
        # tamaño del ejército, así que es lo primero que la ficha tiene que decir.
        #
        # `out` son las que no se pueden usar: jugando o averiadas.
        'slots': soldier.slots,
        # Las mejoras que le dan sus cocheras, y las que le sirven a su chasis, con lo que daría
        # cada una según el nivel de la cochera (1 a 5).
        'mejoras': [
            {'key': one['key'], 'nombre': one['nombre'], 'nivel': soldier.mejoras[one['key']],
             'efecto': muralla.efecto(one, soldier.mejoras[one['key']])}
            for one in _mejoras_posibles(soldier) if one['key'] in soldier.mejoras
        ],
        'mejoras_posibles': [
            {'key': one['key'], 'nombre': one['nombre'],
             'efectos': [muralla.efecto(one, nivel) for nivel in range(1, support.GARAGE_LEVELS + 1)]}
            for one in _mejoras_posibles(soldier)
        ],
        'out': soldier.busy_count,
        # De las de fuera, cuántas están jugando y cuántas averiadas, con lo que falta a cada una.
        'jugando': soldier.playing_count,
        'averiados': soldier.broken_count,
        # Cuándo vuelve la primera, y los segundos que faltan: el cliente cuenta con estos para no
        # depender del reloj del navegador.
        'vuelve': None if repair is None else {
            'hasta': repair.isoformat(),
            'segundos': max(0, math.ceil((repair - timezone.now()).total_seconds())),
        },
        'deployed': soldier.deployed,
    }


def serialize_game(player):
    """Una **colonia**, como la lee la pantalla de elegir.

    Lo justo para elegir sin abrir nada: cuánta hay y cuándo se jugó. Nada de caudales ni de parque —
    eso es del HUD, y aquí lo que se decide es *con cuál me quedo*.
    """
    return {
        'slot': player.slot,
        'active': player.active,
        'level': player.level,
        'money': str(player.money),
        'cells': player.parcels.count(),
        # Los chasis que ha encontrado: es la mejor medida de «por dónde iba» en una frase, porque
        # la escalera de los componentes cuelga de ellos.
        'chassis': len(player.unlocked or []),
        'played_at': player.last_tick_at.isoformat(),
    }


def serialize_planet(world):
    """Los parámetros del planeta, lo que se mueven ahora y los umbrales.

    `la_suben`, en cada parámetro, son los edificios que lo suben; los que piden un umbral aún sin
    cruzar llevan en `pide` su nombre.
    `umbrales` son los ya cruzados; `metas`, todos, con lo que piden. `tope_de_etapa` es hasta dónde
    llegan hoy las celdas; el de cada meta, hasta dónde dejará llegar.
    `por_hora` es el neto; `resta`, solo en el que ahora pierde algo, dice qué y cuánto.
    `tormenta` es `None` si no hay ninguna; con ella, `por_hora` ya sale frenado.
    `turno` es `None` en los cuerpos sin noche; si no, dice si es `de_noche` y cuándo cambia.
    `obra`, en cada parámetro y solo en Marte, es la obra de planeta que lo sube, con el precio de la
    siguiente compra.
    `historia` son los fragmentos de los umbrales cruzados y de los hitos alcanzados: los demás no
    salen del servidor.
    """
    now = timezone.now()
    per_hour, losses = planeta.balance(
        world, Planeta.parcelas_de(world.partida), now,
        origin_power=settings.GAME_ORIGIN_POWER, origin_parts=settings.GAME_ORIGIN_PARTS,
        verdes=world.partida.verdes(), semilla=world.semilla)
    storm = planeta.tormenta_en(world.semilla, now, world.cuerpo)
    cycle = world.ciclo()
    change = cycle and cycle.cambio(now)
    reached = planeta.cruzados(world)
    pending = {
        umbral['key']: umbral['name']
        for umbral in planeta.reglas(world)['umbrales'] if umbral not in reached
    }
    unlocks = {}
    sources = {key: [] for key in planeta.PARAMETROS}
    for blueprint in BuildingBlueprint.objects.order_by('order', 'key'):
        if blueprint.pide_umbral and blueprint.key not in support.RETIRED:
            unlocks.setdefault(blueprint.pide_umbral, []).append(blueprint.name)
        for key, amount in blueprint.aporte_planeta.items():
            if Decimal(amount) <= 0:
                continue
            source = {'key': blueprint.key, 'name': blueprint.name}
            if blueprint.pide_umbral in pending:
                source['pide'] = pending[blueprint.pide_umbral]
            sources[key].append(source)
    return {
        # El cliente vuelve a pedir `/config/` cuando cambia.
        'cuerpo': world.cuerpo,
        'parametros': [
            {
                'key': parametro['key'],
                'name': parametro['name'],
                'unidad': parametro['unidad'],
                # Con lo que empieza el planeta: de ahí arranca su barra en el panel.
                'inicial': str(parametro['inicial']),
                # Hacia abajo: que no se lea como alcanzado un mínimo al que todavía no se llega.
                'valor': str(getattr(world, parametro['key']).quantize(
                    Decimal('0.0001'), rounding=ROUND_FLOOR)),
                'por_hora': str(per_hour[parametro['key']].quantize(Decimal('0.0001'))),
                'la_suben': sources[parametro['key']],
                # Solo si ahora mismo le está restando: la fuga o la evaporación.
                **({'resta': {
                    'name': planeta.reglas(world)['perdidas'][parametro['key']]['name'],
                    'por_hora': str(losses[parametro['key']].quantize(Decimal('0.0001'))),
                }} if parametro['key'] in losses else {}),
                **({'obra': {
                    'name': obras_de_planeta.OBRAS[parametro['key']]['name'],
                    'precio': str(obras_de_planeta.precio(
                        parametro['key'], world.obras.get(parametro['key'], 0))),
                    'sube': str(obras_de_planeta.OBRAS[parametro['key']]['sube']),
                }} if world.cuerpo == planeta.MARTE else {}),
            }
            for parametro in planeta.reglas(world)['parametros']
        ],
        'umbrales': [
            {'key': umbral['key'], 'name': umbral['name']} for umbral in reached
        ],
        'historia': serialize_story([*reached, *hitos_alcanzados(world.partida)]),
        'tope_de_etapa': planeta.tope_de_etapa(world),
        # Solo mientras dura: cuándo acaba y los segundos que le quedan.
        'tormenta': None if storm is None else {
            'hasta': storm[1].isoformat(),
            'segundos': math.ceil((storm[1] - now).total_seconds()),
        },
        # El día y la noche: cuándo llega el próximo amanecer o anochecer.
        'turno': None if cycle is None else {
            'de_noche': cycle.es_de_noche(now),
            'hasta': change.isoformat(),
            'segundos': math.ceil((change - now).total_seconds()),
        },
        'rendimiento_en_verde': str(terraformacion.RENDIMIENTO_EN_VERDE),
        'metas': [
            {
                'key': umbral['key'],
                'name': umbral['name'],
                'conseguido': umbral in reached,
                'tope_de_etapa': umbral['tope_de_etapa'],
                'minimos': {key: str(minimo) for key, minimo in umbral['minimos'].items()},
                # Los nombres de los edificios que se pueden levantar al cruzarlo.
                'desbloquea': unlocks.get(umbral['key'], []),
                # La gente que trae al cruzarlo.
                'colonos': umbral['colonos'],
                # Lo que cambia al cruzarlo, además de desbloquear. Ver `planeta.factor_averias`.
                'efecto': {key: str(valor) for key, valor in umbral['efecto'].items()},
                # Solo en el gran hito: al cruzarlo, las personas pueden salir de la muralla.
                **({'sale_de_la_muralla': True} if umbral.get('sale_de_la_muralla') else {}),
            }
            for umbral in planeta.reglas(world)['umbrales']
        ],
    }


def hitos_alcanzados(partida):
    """Los de `catalogo.HITOS` que ya tiene la partida, contando todos sus planetas."""
    alcanzados = {
        # `colonos` son los llegados a los módulos: la tripulación del aterrizaje no cuenta.
        'primeros_colonos': partida.colonos > 0,
        # Terminado: una obra sin acabar sigue en el nivel 0.
        'puerto': partida.parcels.filter(blueprint__key='puerto', level__gte=1).exists(),
    }
    return [{'key': key, 'name': name} for key, name in catalogo.HITOS.items() if alcanzados[key]]


def serialize_story(umbrales):
    """El fragmento de historia de cada uno de estos umbrales o hitos (`key` y `name`)."""
    return [
        {'key': umbral['key'], 'name': umbral['name'], **catalogo.HISTORIA[umbral['key']]}
        # Que no falte ninguno lo comprueba la carga; esto salta los que las pruebas añaden.
        for umbral in umbrales if umbral['key'] in catalogo.HISTORIA
    ]


def serialize_expedition(player):
    """La expedición del Puerto: su carga, lo que tarda y por dónde va. Ver `motor.expedicion`.

    `alcanzado` es si el destino ya tiene su planeta; `segundos`, lo que le queda a la que está en
    camino, o `None` si no hay ninguna. `x` e `y` son la celda del Puerto en Marte, si lo hay.
    """
    reached = Planeta.objects.filter(partida=player, cuerpo=expedicion.DESTINO).exists()
    trip = player.expediciones.filter(destino=expedicion.DESTINO, llego_en__isnull=True).first()
    port = player.parcels.filter(
        planeta__cuerpo=planeta.MARTE, blueprint__key='puerto').values_list('x', 'y').first()
    return {
        'destino': expedicion.DESTINO,
        'nombre': planeta.CUERPOS[expedicion.DESTINO]['name'],
        'carga': serialize_amounts(expedicion.CARGA),
        'horas': expedicion.HORAS,
        'alcanzado': reached,
        'segundos': (
            max(0, math.ceil((trip.llega_en - timezone.now()).total_seconds()))
            if trip and not reached else None),
        'x': port[0] if port else None,
        'y': port[1] if port else None,
    }


def serialize_reserves(world):
    """Las reservas: cuánto hay de cada una, lo que cabe y lo que se extrae ahora."""
    ceiling, per_hour = reservas.situacion(
        Planeta.parcelas_de(world.partida), timezone.now(), semilla=world.partida.map_seed,
        origin_power=settings.GAME_ORIGIN_POWER, origin_parts=settings.GAME_ORIGIN_PARTS,
        verdes=world.partida.verdes(), cuerpo=world.cuerpo, ciclo=world.ciclo())
    parada = world.partida.de_perforadoras >= world.partida.topes_pasivos()[1]
    return [
        {
            'key': clase['key'],
            'name': clase['name'],
            # Las perforadoras han llegado a su tope: no entra más hasta jugar una partida.
            'parada': parada and per_hour[clase['key']] > 0,
            'unidad': reservas.CATALOGO['unidad'],
            # Hacia abajo, como los parámetros del planeta.
            'cantidad': str(getattr(world, clase['key']).quantize(
                Decimal('0.0001'), rounding=ROUND_FLOOR)),
            'techo': str(ceiling.quantize(Decimal('0.01'))),
            'por_hora': str(per_hour[clase['key']].quantize(Decimal('0.01'))),
            'llena': getattr(world, clase['key']) >= ceiling,
        }
        for clase in terrain.YACIMIENTOS['clases']
    ]


def serialize_stages(player):
    """La etapa de cada celda de la colonia y la del Núcleo, por `"x,y"`. El mapa solo las pinta."""
    tope = player.tope_de_etapa()
    levels = player.niveles()
    stages = terraformacion.etapas(levels, tope, player.madurado())
    origin = tuple(settings.GAME_ORIGIN)
    if toma.toca_colonia(*origin, levels):
        stages[origin] = min(terraformacion.ETAPA_DEL_NUCLEO, tope)
    return {f'{x},{y}': stage for (x, y), stage in stages.items()}


def serialize_population(player, parcels):
    """Cuánta gente hay, en cuántas plazas y lo que cuesta el siguiente módulo.

    `parcels` son las terminadas de toda la partida (ver `_terminadas`).
    """
    modulo = BuildingBlueprint.objects.get(key=poblacion.VIVIENDA)
    return {
        'personas': poblacion.TRIPULACION_INICIAL + player.colonos,
        'tripulacion': poblacion.TRIPULACION_INICIAL,
        'colonos': player.colonos,
        # Los que anuncia el aviso de su umbral; el de salir de la muralla no lleva cifra.
        'colonos_de_umbral': sum(
            people for key, people in player.gente_de_umbrales.items()
            if not planeta.todos_los_umbrales().get(key, {}).get('sale_de_la_muralla')),
        'plazas': poblacion.plazas(len(poblacion.altas(parcels))),
        'plazas_por_modulo': poblacion.PLAZAS_POR_MODULO,
        # Sube con cada módulo, así que no vale el del catálogo.
        'precio_modulo': serialize_amounts(
            construccion.coste_de_levantar(modulo, player.modulos_de_vivienda())),
        # Los mecánicos que forman los colonos: acortan las averías (ver `reparacion`).
        'mecanicos': poblacion.mecanicos(player.colonos),
    }


def _terminadas(player, parcels):
    """Las terminadas de todos los planetas, que son las que cuentan para la gente. `parcels` son
    las del planeta que se mira."""
    todas = list(parcels)
    for cuerpo in player.cuerpos():
        if cuerpo != player.cuerpo_actual:
            with player.en(cuerpo):
                todas += player.active_parcels()
    return todas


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
    owned = player.terreno().count()
    works = player.works()

    level, into, needed = player.level_progress()
    world = Planeta.de(player)
    everywhere = _terminadas(player, parcels)
    reserves = serialize_reserves(world)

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
        # Con varias colonias sin archivar, la web enseña la pantalla de elegir antes del juego.
        'por_elegir': Player.sin_archivar(player.user_id).count() > 1,
        # La respuesta a «¿Tutorial?», que es de la cuenta. Vacío: todavía no se ha preguntado.
        'tutorial': Cuenta.tutorial_de(player.user_id),
        'planeta': serialize_planet(world),
        'expedicion': serialize_expedition(player),
        'etapas': serialize_stages(player),
        'reservas': reserves,
        'poblacion': serialize_population(player, everywhere),
        # El nivel y dónde va dentro de él, para el galón y la barra de la barra superior. El
        # nivel se deriva de la experiencia, así que aquí no hay dos cifras que puedan discrepar.
        'level': level,
        'xp': player.xp,
        'xp_into': into,
        # Cero significa «al tope»: la barra se pinta llena y no hay que inventar un infinito.
        'xp_next': needed,
        # **Se guardan las monedas y las reservas.** Energía, agua y comida no son existencias:
        # son capacidad, y lo que se dice de ellas es un caudal. Ver `Player.throughput`.
        'money': str(player.money),
        # Lo que entra solo en la cartera, por segundo: el saldo sube sin preguntar.
        'ingreso_monedas': str(player.ingreso_monedas(timezone.now(), parcels)),
        # Lo que han metido solos desde la última partida, y su tope. Ver `Player.topes_pasivos`.
        'pasivo': {
            clave: {'lleva': str(lleva), 'tope': str(tope)}
            for clave, lleva, tope in zip(
                ('monedas', 'material'), (player.de_bancos, player.de_perforadoras),
                player.topes_pasivos())
        },
        # Producción y consumo **por hora**, que es la unidad en la que el jugador piensa: por
        # segundo son décimas que no dicen nada. La resta también viaja hecha, porque es la cifra
        # que decide si se puede construir y no tiene por qué calcularla el cliente.
        'production': serialize_rates(rates['production']),
        'consumption': serialize_rates(rates['consumption']),
        # El margen **de día**, que es con el que se construye: la web decide con él qué se puede
        # levantar. Lo que pasa en este turno está en `production` y `consumption`.
        'headroom': serialize_rates(player.headroom(parcels, de_dia=True)),
        # El tanto por ciento que se acortan las averías: grúas, colonos y umbrales.
        'reparacion': round((1 - support.factor_averias(parcels, player.colonos, world)) * 100),
        'buildings': len(parcels),
        'parcels_owned': owned,
        # The whole army, one entry per soldier. There is no head count to send separately:
        # a soldier is a building, so the roster and the map are the same list.
        'soldiers': [serialize_soldier(soldier) for soldier in soldiers],
        # Las conquistas jugadas sin terminar, para poder cerrar la que se quedó a medias.
        'conquistas': [
            {'partida': pk, 'x': x, 'y': y,
             **({'tipo': dificultad['tipo']} if dificultad.get('tipo') in pilones.A_PIE else {})}
            for pk, x, y, dificultad in player.conquistas.filter(
                resultado='', parcel__planeta__cuerpo=player.cuerpo_actual,
            ).values_list('pk', 'parcel__x', 'parcel__y', 'dificultad')
        ],
        # Y las incursiones, por lo mismo: `x` e `y` son las del nido. `sellados`, los túneles que
        # ya lo estaban, que hay que devolver al cerrarla.
        'incursiones': [
            {'incursion': pk, 'x': x, 'y': y, 'sellados': sellados}
            for pk, x, y, sellados in player.incursiones.filter(
                resultado='', zona__planeta__cuerpo=player.cuerpo_actual,
            ).values_list('pk', 'zona__x', 'zona__y', 'zona__sellados')
        ],
        # Y el saqueo, si se quedó abierto.
        'saqueos': [
            {'saqueo': pk}
            for pk in player.saqueos.filter(resultado='').values_list('pk', flat=True)
        ],
        'niebla': serialize_fog(player),
        # El interruptor de «Pruebas»: si hay celdas que se conquistan a pie.
        'conquistas_a_pie': player.conquistas_a_pie,
        # De las celdas que se pueden conquistar, las que son a pie: el mapa les pinta el marco.
        'celdas_libres': serialize_free_cells(player),
        # Lo que cambió con las cocheras (#704), hasta que se cierre el aviso. `None`: nada.
        'aviso_cocheras': player.aviso_cocheras or None,
        'ahora': serialize_now(
            player, parcels=parcels, soldiers=soldiers, works=works, world=world,
            reserves=reserves),
    }


class _Machine(NamedTuple):
    """Un taller con sus plazas ya contadas: preguntarlas cuesta dos consultas cada vez."""

    pk: int
    soldier_type: object
    slots: int
    busy_count: int


def serialize_now(player, *, parcels, soldiers, works, world, reserves):
    """Lo que se puede hacer ahora y lo próximo que acaba. Ver `motor.ahora`."""
    now = timezone.now()
    mine = list(player.terreno().select_related('blueprint__soldier_type'))
    free_ground = {
        (p.x, p.y): p for p in player.celdas().filter(owner__isnull=True)}
    colony = ahora.Colonia(
        parcelas=mine,
        activas=parcels,
        obras=works,
        maquinas=[_Machine(s.pk, s.soldier_type, s.slots, s.busy_count) for s in soldiers],
        modulos=player.modulos_de_vivienda(),
        monedas=player.money,
        margen=player.headroom(parcels, de_dia=True),
        existencias={clase: getattr(world, clase) for clase in reservas.CLASES},
        semilla=player.map_seed,
        cuerpo=player.cuerpo_actual,
        estado=world,
        en_juego=set(
            player.conquistas.filter(
                resultado='', parcel__planeta__cuerpo=player.cuerpo_actual,
            ).values_list('parcel__x', 'parcel__y')),
        llenas=[one['name'] for one in reserves if one['llena']],
    )

    cuadrilla = [stats for _, stats in escuadra_propuesta(cuadrilla_libre(soldiers), player)]

    a_pie = hay_conquistas_a_pie(player)

    def difficulty(x, y):
        cell = free_ground.get((x, y)) or Parcel(x=x, y=y)
        partida = dificultad_de_muralla(
            cell.ring, nido=cell.is_boss, guardia=terrain.is_guarded(x, y, colony.semilla),
            alturas=muralla.alturas_de(cell.muralla, reglas=catalogo.MURALLA),
            cuadrilla=cuadrilla)
        # La franja elige por las cifras de la muralla; de una a pie, además, dice que lo es.
        tipo = tipo_de_celda(cell, player, a_pie)
        if tipo in pilones.A_PIE:
            partida['tipo'] = tipo
        return partida

    hidden = player.niebla()
    blueprints = list(BuildingBlueprint.objects.all())
    names = {blueprint.key: blueprint.name for blueprint in blueprints}
    options = ahora.opciones(
        colony,
        planos=blueprints,
        sabe=player.knows,
        yacimiento_en=lambda x, y: terrain.yacimiento(
            x, y, player.map_seed, player.cuerpo_actual),
        en_niebla=hidden,
        dificultad_en=difficulty,
        nidos=nidos.fichas(player),
        now=now,
        ajustes=settings,
    )

    def left(until):
        return max(0, math.ceil((until - now).total_seconds()))

    pending = [ahora.Pendiente(left(p.ready_at), 'obra', p.x, p.y) for p in works]
    upcoming = ahora.proximo(pending)

    return {
        'opciones': [
            {**option._asdict(), 'nombre': names.get(option.plano)} for option in options],
        'proximo': upcoming._asdict() if upcoming else None,
    }


def serialize_fog(player):
    """La niebla de esta partida, o `None` si no tiene.

    `conocidas` son todas las celdas que no están en la niebla. `pistas`, lo que se intuye de las
    celdas en la niebla pegadas a ellas: `brillo` si hay nido o gigante y `veta` si hay depósito.
    Sin cifras ni tipo.
    """
    if not player.con_niebla:
        return None
    conocidas = player.conocidas()
    cuerpo = player.cuerpo_actual
    seed = player.map_seed
    hints = []
    for x, y in sorted(niebla.junto_a_lo_conocido(conocidas)):
        if not terrain.in_world(x, y, cuerpo):
            continue
        # En el primer anillo no hay ni nidos ni gigantes (ver `motor.muralla.dificultad`).
        brillo = terrain.cell_ring(x, y) > 1 and (
            terrain.is_boss(x, y) or terrain.is_guarded(x, y, seed))
        veta = terrain.yacimiento(x, y, seed, cuerpo) is not None
        if brillo or veta:
            hints.append({'x': x, 'y': y, 'brillo': brillo, 'veta': veta})
    a_tiro, lejos = nidos.sectores(player, conocidas)
    return {
        'conocidas': [
            [x, y] for x, y in sorted(conocidas, key=lambda c: (c[1], c[0]))
            if terrain.in_world(x, y, cuerpo)],
        'pistas': hints,
        # Los nidos a tiro y, sin nada más, las celdas de cada zona a la que aún no se llega.
        'nidos': a_tiro,
        'lejos': lejos,
    }


def _enterrado(parcel, player):
    """Lo que traería tomar la celda, para su miniatura, o `None`. Un chasis que ya se tiene no
    trae nada (ver `motor.toma.tomar`).
    """
    key = terrain.cache_key(parcel.x, parcel.y, player.map_seed)
    blueprint = (BuildingBlueprint.objects.select_related('soldier_type').filter(key=key).first()
                 if key else None)
    if blueprint is None:
        return None
    chasis = blueprint.kind == BuildingKind.SOLDIER
    if chasis and key in (player.unlocked or ()):
        return None
    return {
        'key': key,
        # De un chasis, el nombre de la máquina.
        'name': blueprint.soldier_type.name if chasis else blueprint.name,
        'role': blueprint.soldier_type.role if chasis else None,
    }


def escuadra_propuesta(libres, player):
    """De los `libres` (ver `cuadrilla_libre`), los que salen puestos para la siguiente partida."""
    chasis = [soldier.soldier_type.key for soldier, _ in libres]
    return [libres[i] for i in muralla.proponer(chasis, player.escuadra, reglas=catalogo.MURALLA)]


def cuadrilla_libre(soldiers, *, todos=False):
    """Los autómatas libres: `(soldado, estadísticas)`, uno por plaza. Con `todos`, los de la
    colonia entera, estén libres o no.
    """
    crew = []
    for soldier in soldiers:
        kind = soldier.soldier_type
        if kind is None:
            continue
        stats = muralla.estadisticas(
            kind.key, soldier.level, kind.power_growth, reglas=catalogo.MURALLA,
            mejoras=soldier.mejoras)
        if stats is None:
            continue
        busy = 0 if todos else soldier.busy_count
        crew += [(soldier, stats)] * max(0, soldier.slots - busy)
    return crew


# Las que pide el tutorial mientras enseña a construir: una por eslabón de `CHAIN`, en
# `frontend/src/game/tutorial.js`.
CONQUISTAS_DEL_TUTORIAL = 3


def hay_conquistas_a_pie(player):
    """Si ahora hay celdas que se conquistan a pie: con el interruptor encendido y después de haber
    ganado una conquista, que la primera es la muralla, para aprender. Con el tutorial en marcha,
    después de las que pide: hasta entonces solo enseña la muralla.
    """
    if not player.conquistas_a_pie:
        return False
    ganadas = player.conquistas.filter(resultado=ConquistaJugada.GANADA).count()
    if ganadas >= CONQUISTAS_DEL_TUTORIAL:
        return True
    return ganadas > 0 and Cuenta.tutorial_de(player.user_id) != Cuenta.TUTORIAL_SI


def serialize_free_cells(player):
    """Las celdas libres pegadas a la colonia y fuera de la niebla: `x`, `y` y el `nivel` de su
    anillo (`facil`, `normal` o `dificil`), la misma palabra que dirá su ficha. Con él el mapa
    colorea el marco de la celda apuntada sin preguntar.
    """
    a_pie = hay_conquistas_a_pie(player)
    propias = player.cells_held()
    libres = {(p.x, p.y): p for p in player.celdas().filter(owner__isnull=True)}
    frontera = {(x + dx, y + dy) for x, y in propias for dx in (-1, 0, 1) for dy in (-1, 0, 1)}
    frontera -= propias | {tuple(settings.GAME_ORIGIN)}
    hidden = player.niebla()
    celdas = []
    for x, y in sorted(frontera):
        if not terrain.in_world(x, y, player.cuerpo_actual) or hidden(x, y):
            continue
        cell = libres.get((x, y)) or Parcel(x=x, y=y)
        # La muralla va por los niveles del nido (ver `dificultad_de_muralla`).
        reglas = (catalogo.ORUGA if tipo_de_celda(cell, player, a_pie) == pilones.ORUGA
                  else catalogo.PILONES)
        nivel = pilones.nivel_de(cell.ring, reglas=reglas)['key']
        celdas.append({'x': x, 'y': y, 'nivel': nivel})
    return celdas


def dificultad_de_muralla(anillo, *, azar=None, **celda):
    """Los parámetros de `motor.muralla.dificultad` más su `nivel` (`facil`, `normal` o
    `dificil`), que va por anillo como el del nido (§21), y su `plaga`, si se da el `azar`
    de la celda (`azar_de_celda`).
    """
    return {
        **muralla.dificultad(anillo, **celda, reglas=catalogo.MURALLA),
        'nivel': pilones.nivel_de(anillo, reglas=catalogo.PILONES)['key'],
        'plaga': None if azar is None else muralla.plaga_de(anillo, azar, reglas=catalogo.MURALLA),
    }


def azar_de_celda(x, y, seed):
    """El número propio de una celda del que salen su tipo y la forma de su mapa."""
    mezcla = terrain.cell_hash(x * 31 + seed % 8191, y * 57 + 409)
    return terrain.cell_hash(mezcla % 65536, (mezcla // 65536) % 65536)


def tipo_de_celda(parcel, player, a_pie=None):
    """`motor.pilones.MURALLA`, `NIDO` u `ORUGA`. Una celda con el muro a medias sigue siendo muralla."""
    if a_pie is None:
        a_pie = hay_conquistas_a_pie(player)
    if (not a_pie or muralla.alturas_de(parcel.muralla, reglas=catalogo.MURALLA)
            != catalogo.MURALLA['alturas_iniciales']):
        return pilones.MURALLA
    seed = player.map_seed
    return pilones.tipo_de(
        parcel.x, parcel.y, seed, azar_de_celda(parcel.x, parcel.y, seed), reglas=catalogo.PILONES)


def serialize_briefing(parcel, player, pedida=None):
    """Lo que se ve antes de jugar la conquista de una celda: qué hay dentro y qué paga. Las cifras
    son las de la escuadra `pedida` (chasis), o las de la propuesta si no vale o no se pide.
    """
    guarded = terrain.is_guarded(parcel.x, parcel.y, player.map_seed)
    alturas = muralla.alturas_de(parcel.muralla, reglas=catalogo.MURALLA)
    soldiers = player.soldiers()
    # Sin nadie libre, las cifras son las de la colonia entera: la celda no cambia por las averías.
    crew = cuadrilla_libre(soldiers) or cuadrilla_libre(soldiers, todos=True)
    chasis = [soldier.soldier_type.key for soldier, _ in crew]
    elegidos = muralla.elegir(chasis, pedida, reglas=catalogo.MURALLA)
    entran = ([crew[i] for i in elegidos] if elegidos is not None
              else escuadra_propuesta(crew, player))
    cuadrilla = [stats for _, stats in entran]
    tipo = tipo_de_celda(parcel, player)
    nido = {}
    if tipo == pilones.ORUGA:
        datos = oruga.dificultad(parcel.ring, cuadrilla=cuadrilla, reglas=catalogo.ORUGA)
        nido = {'oruga': {clave: datos[clave] for clave in ('tramos', 'gigante', 'nivel')}}
    elif tipo == pilones.NIDO:
        datos = pilones.dificultad(
            parcel.ring, azar=azar_de_celda(parcel.x, parcel.y, player.map_seed),
            cuadrilla=cuadrilla, reglas=catalogo.PILONES)
        nido = {'nido': {'pilones': datos['pilones'], 'nivel': datos['nivel']}}

    return {
        'tipo': tipo,
        **nido,
        'x': parcel.x,
        'y': parcel.y,
        'ring': parcel.ring,
        # What the cell pays out if it falls. Shown before committing, because that is what
        # makes "which cell next" a decision rather than a formality: harder ground is
        # worth more.
        'loot': str(parcel.loot()),
        # Si es un nido de jefe, y qué suelta de más. El premio está sin decidir y el gancho
        # devuelve None: ver terrain.boss_reward. Viaja ya para que el panel no tenga que
        # cambiar de forma el día que exista.
        'boss': parcel.is_boss,
        # Si la celda esconde algo.
        'guarded': guarded,
        'enterrado': _enterrado(parcel, player),
        # Las monedas del cofre enterrado, que se cobran al ganarla. Cero si no lo hay.
        'chest': str(parcel.chest_value(player.map_seed)),
        'boss_reward': terrain.boss_reward(parcel.x, parcel.y),
        # Whether this cell touches the city's wall. Only the frontier can be taken, so
        # the panel has to be able to say why the button is not there.
        'adjacent': player.touches_colony(parcel.x, parcel.y),
        # Lo que habría dentro si se juega ahora: las mismas cifras que dará `conquista/empezar`.
        'partida': {
            **dificultad_de_muralla(
                parcel.ring, nido=parcel.is_boss, guardia=guarded, alturas=alturas,
                cuadrilla=cuadrilla,
                azar=azar_de_celda(parcel.x, parcel.y, player.map_seed)),
            'alturas': alturas,
        },
        # Los chasis que entrarían, uno por autómata, y cuántos caben como mucho.
        'escuadra': {
            'chasis': [soldier.soldier_type.key for soldier, _ in entran],
            'max': catalogo.MURALLA['escuadra'],
        },
    }
