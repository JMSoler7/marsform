import hashlib
import math
from decimal import ROUND_DOWN, Decimal

from django.conf import settings
from django.db.models import Q
from django.utils import timezone

from . import catalogo
from . import nidos
from . import support
from . import terrain
from .models import (
    CENTS, RATE, BuildingBlueprint, BuildingKind, ConquistaJugada, Cuenta, Parcel, Planeta, Player, Resource,
    Soldier)
from .motor import modulos, muralla, niebla, obras, oruga, pilones, planeta, reservas, toma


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

    El detalle económico — tasa, consumo, ascenso — solo viaja si la parcela es tuya. Antes eso era
    porque los demás jugadores no necesitaban esos números para ver el mapa; ahora, con el
    multijugador fuera, lo que distingue es **tuya o libre**: una celda libre no tiene nada de eso que
    contar.

    `colony` son las parcelas activas de quien pregunta, y hacen falta por lo que depende de lo
    que la colonia tenga puesto: **el consumo**, que una depuradora pegada baja. Se pasan en vez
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

    # El suelo libre lleva su defensa, que es la medida de lo que paga.
    if parcel.owner_id is None and not parcel.is_origin:
        data['defence'] = str(parcel.max_defence())
        data['ring'] = parcel.ring

        # Los tramos de una conquista perdida, para verlos en el mapa (§18). Una celda intacta no
        # los lleva, aunque sus alturas de partida no sean cero.
        if parcel.muralla and requesting_player is not None:
            seed = requesting_player.map_seed
            if not intacta(parcel, seed):
                data['muralla'] = alturas_de_celda(parcel, seed)

    # Lo que guardaba una celda ganada sin taller (#878), para su ficha.
    if is_owner and not (parcel.blueprint_id or parcel.covered or parcel.is_origin):
        data['premio'] = serialize_premio(parcel, requesting_player)
        data['extractor'] = parcel.extractor or None
        data['modulo'] = _modulo_construido(parcel)

    if is_owner and parcel.blueprint_id and parcel.level >= 1:
        blueprint = parcel.blueprint
        # El autómata viaja con su taller, porque en el mapa son la misma cosa.
        soldier = (
            getattr(parcel, 'soldier', None)
            if blueprint.kind == BuildingKind.SOLDIER else None
        )
        if blueprint.kind == BuildingKind.SOLDIER:
            data['soldier'] = serialize_soldier(soldier) if soldier else None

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
    leyera la escalera de ahí se quedaría sin tabla en los seis talleres, la grúa y la vigía
    — o sea, en la mitad del juego.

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
    }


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
        # Sus módulos montados, con lo que da cada uno, y todos los que le sirven a su chasis.
        'modulos': [
            {'key': one['key'], 'nombre': modulos.nombre(soldier.soldier_type.key, one['key'], reglas=catalogo.MURALLA),
             'nivel': (soldier.modulos or {}).get(one['key'], 0),
             'efecto': (modulos.efecto(soldier.soldier_type.key, one['key'], soldier.modulos[one['key']],
                                       reglas=catalogo.MURALLA)
                        if (soldier.modulos or {}).get(one['key']) else ''),
             # Lo que daría un nivel más.
             'siguiente': modulos.efecto(soldier.soldier_type.key, one['key'],
                                         (soldier.modulos or {}).get(one['key'], 0) + 1,
                                         reglas=catalogo.MURALLA)}
            for one in modulos.sirven(soldier.soldier_type.key, reglas=catalogo.MURALLA)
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
    """El planeta que se mira: qué cuerpo es, su cielo y la historia revelada.

    `tormenta` es `None` si no hay ninguna. `turno` es `None` en los cuerpos sin noche; si no, dice si
    es `de_noche` y cuándo cambia. `historia` son los fragmentos de los hitos alcanzados: los demás no
    salen del servidor.
    """
    now = timezone.now()
    storm = planeta.tormenta_en(world.semilla, now, world.cuerpo)
    cycle = world.ciclo()
    change = cycle and cycle.cambio(now)
    return {
        # El cliente vuelve a pedir `/config/` cuando cambia.
        'cuerpo': world.cuerpo,
        'historia': serialize_story(hitos_alcanzados(world.partida)),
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


def serialize_story(hitos):
    """El fragmento de historia de cada uno de estos hitos (`key` y `name`)."""
    return [
        {'key': hito['key'], 'name': hito['name'], **catalogo.HISTORIA[hito['key']]}
        for hito in hitos
    ]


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

    level, into, needed = player.level_progress()
    world = Planeta.de(player)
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
        # El nivel y dónde va dentro de él, para el galón y la barra de la barra superior. El
        # nivel se deriva de la experiencia, así que aquí no hay dos cifras que puedan discrepar.
        'level': level,
        'xp': player.xp,
        'xp_into': into,
        # Cero significa «al tope»: la barra se pinta llena y no hay que inventar un infinito.
        'xp_next': needed,
        'money': str(player.money),
        # Los materiales del planeta que se mira, sin techo (`docs/diseno.md` §23).
        'reservas': [
            {'key': clase, 'cantidad': str(getattr(world, clase).quantize(Decimal('1'), rounding=ROUND_DOWN))}
            for clase in reservas.CLASES],
        'parcels_owned': player.terreno().count(),
        # The whole army, one entry per soldier. There is no head count to send separately:
        # a soldier is a building, so the roster and the map are the same list.
        'soldiers': _con_subidas(
            _numerados([serialize_soldier(soldier) for soldier in soldiers]), player),
        # Los módulos ganados sin montar: esperan máquina o a que se elija en cuál van.
        'modulos_guardados': [serialize_modulo(one) for one in player.modulos_guardados or []],
        'planos': [
            {'chasis': one['chasis'], 'key': one['modulo'],
             'nombre': nombre_de_plano(one['chasis'], one['modulo'])}
            for one in player.planos or []],
        'tirador': serialize_tirador(player),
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
    }


def serialize_fog(player):
    """La niebla de esta partida, o `None` si no tiene.

    `conocidas` son todas las celdas que no están en la niebla. `pistas`, lo que se intuye de las
    celdas en la niebla pegadas a ellas: `brillo` si hay nido o gigante.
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
        if brillo:
            hints.append({'x': x, 'y': y, 'brillo': True})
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
    """El taller que hay en la celda, para su miniatura, o `None`. Un taller es una máquina: da
    otra aunque ya se tenga una de su chasis (#831)."""
    key = terrain.cache_key(parcel.x, parcel.y, player.map_seed)
    blueprint = (BuildingBlueprint.objects.select_related('soldier_type').filter(key=key).first()
                 if key else None)
    if blueprint is None:
        return None
    chasis = blueprint.kind == BuildingKind.SOLDIER
    return {
        'key': key,
        # De un chasis, el nombre de la máquina.
        'name': blueprint.soldier_type.name if chasis else blueprint.name,
        'role': blueprint.soldier_type.role if chasis else None,
    }


def _numerados(maquinas):
    """A cada máquina, su número entre las de su chasis, por orden de llegada: «Trípode 2»."""
    cuenta = {}
    for one in sorted(maquinas, key=lambda m: m['id']):
        chasis = one['type']['key']
        cuenta[chasis] = cuenta.get(chasis, 0) + 1
        one['numero'] = cuenta[chasis]
    return maquinas


def _con_subidas(maquinas, player):
    """A cada módulo construido, la celda donde está (`x`, `y`) y lo que cuesta subirlo (`subir`,
    `None` en el tope): con eso se sube también desde «Máquinas»."""
    celdas = {
        (celda.modulo_soldier_id, celda.modulo): celda
        for celda in player.celdas().filter(owner=player).exclude(modulo='')}
    for maquina in maquinas:
        for one in maquina['modulos']:
            celda = celdas.get((maquina['id'], one['key']))
            if celda is None or not one['nivel']:
                continue
            one['x'], one['y'] = celda.x, celda.y
            one['subir'] = (obras.precio_de_subir(one['nivel'], reglas=catalogo.OBRAS)
                            if one['nivel'] < catalogo.OBRAS['modulo']['tope'] else None)
    return maquinas


def catalogo_de_modulos():
    """Los módulos que hay, por chasis, con lo que da cada uno a nivel 1: lo que enseña
    «Construir», tenga o no su plano."""
    return {
        chasis: [
            {'key': one['key'], 'nombre': modulos.nombre(chasis, one['key'], reglas=catalogo.MURALLA),
             'efecto': modulos.efecto(chasis, one['key'], 1, reglas=catalogo.MURALLA)}
            for one in modulos.sirven(chasis, reglas=catalogo.MURALLA)]
        for chasis in (kind['key'] for kind in catalogo.MURALLA['automatas'])}


def _premio_que_se_ve(parcel, player):
    """Lo que la ficha dice antes de ganar la celda: `taller`, `plano` o `material`."""
    if terrain.cache_key(parcel.x, parcel.y, player.map_seed):
        return 'taller'
    return 'plano' if plano_de_celda(parcel, player) else 'material'


def plano_de_celda(parcel, player):
    """El plano que daría ganar ahora esta celda, `{'chasis', 'modulo'}`, o `None`."""
    propios = Soldier.objects.filter(
        parcel__owner=player, parcel__level__gte=1).values_list('parcel__blueprint__key', flat=True)
    chasis = modulos.al_alcance(
        parcel.ring, set(propios), bandas=settings.GAME_CACHE_BANDS,
        inicial=settings.GAME_STARTING_CHASSIS, reglas=catalogo.MURALLA)
    return modulos.plano(
        parcel.ring, azar_de_premio(parcel.x, parcel.y, player.map_seed), player.planos or [],
        chasis=chasis, reglas=catalogo.MURALLA)


def _modulo_construido(parcel):
    """El módulo de una celda: de quién es, su nivel, lo que cuesta subirlo (`None` en el tope) y
    lo que devuelve demolerlo."""
    if not parcel.modulo:
        return None
    soldier = parcel.modulo_soldier
    nivel = (soldier.modulos or {}).get(parcel.modulo, 1) if soldier else 1
    vuelve = obras.invertido(parcel.modulo, nivel, reglas=catalogo.OBRAS)
    return {
        'key': parcel.modulo, 'soldier': parcel.modulo_soldier_id, 'nivel': nivel,
        'subir': (obras.precio_de_subir(nivel, reglas=catalogo.OBRAS)
                  if nivel < catalogo.OBRAS['modulo']['tope'] else None),
        'devuelve': {key: obras.devuelve(valor) for key, valor in vuelve.items()},
    }


def serialize_modulo(premio):
    """Un módulo ganado: de qué chasis es, cómo se llama y por cuántos niveles vale."""
    return {
        **premio,
        'nombre': modulos.nombre(premio['chasis'], premio['modulo'], reglas=catalogo.MURALLA),
    }


def material_de_celda(parcel, player, plano):
    """El material que da la celda al ganarla: `(material, cantidad)`. Con el primer plano, el que
    cuesta levantarlo (el tutorial lo construye al momento)."""
    if plano and not player.planos:
        coste = obras.coste_de_modulo(plano['modulo'], reglas=catalogo.OBRAS)
        coste.pop('money')
        (material, cantidad), = coste.items()
        return material, cantidad
    return obras.material_de(
        azar_de_premio(parcel.x, parcel.y, player.map_seed), especial=parcel.is_boss,
        reglas=catalogo.OBRAS)


def _material_que_se_ve(parcel, player):
    """Lo que la ficha dice del material: `{clase, cantidad}`, o `None` si es un taller."""
    if terrain.cache_key(parcel.x, parcel.y, player.map_seed):
        return None
    material, cantidad = material_de_celda(parcel, player, plano_de_celda(parcel, player))
    return {'clase': material, 'cantidad': cantidad}


def azar_de_premio(x, y, seed):
    """El número del que sale el módulo de una celda: el mismo siempre en la misma partida."""
    return terrain.cell_hash(x * 7 + seed, y * 13 + seed * 3)


def nombre_de_plano(chasis, key):
    """«Blindaje · Trípode»."""
    return f'{modulos.nombre(chasis, key, reglas=catalogo.MURALLA)} · {catalogo.NOMBRES_DE_CHASIS[chasis]}'


def serialize_premio(parcel, player):
    """Lo que dio la celda al ganarla: material y, a veces, un plano. `None` si no dio nada apuntado.

    Las ganadas antes de la §23 dieron un módulo: la máquina donde quedó (`soldier`, nulo si sigue
    guardado) y `celda`, que es con lo que se encuentra entre los `modulos_guardados`.
    """
    premio = parcel.premio
    if not premio:
        return None
    if 'modulo' in premio:
        return {**serialize_modulo(premio), 'celda': parcel.pk}
    plano = premio['plano']
    return {**premio, 'nombre': nombre_de_plano(premio['chasis'], plano) if plano else None}


def serialize_tirador(player):
    """Las barras del tirador: nivel, lo que da, lo que daría la siguiente y su precio."""
    niveles = player.tirador or {}
    return {
        'arma': muralla.tirador(niveles, reglas=catalogo.MURALLA),
        'barras': [
            {'key': one['key'], 'nombre': one['nombre'], 'nivel': niveles.get(one['key'], 0),
             'efecto': modulos.efecto_de_barra(one, niveles.get(one['key'], 0)),
             'siguiente': modulos.efecto_de_barra(one, niveles.get(one['key'], 0) + 1),
             'tope': modulos.sube(one, niveles.get(one['key'], 0)) >= one.get('max', float('inf')),
             'precio': modulos.precio(one['key'], niveles.get(one['key'], 0), reglas=catalogo.MURALLA)}
            for one in modulos.barras(reglas=catalogo.MURALLA)
        ],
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
        stats = muralla.estadisticas(kind.key, soldier.modulos, reglas=catalogo.MURALLA)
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
    dentro = toma.con_nucleo(propias, settings.GAME_ORIGIN)
    frontera = {(x + dx, y + dy) for x, y in dentro for dx in (-1, 0, 1) for dy in (-1, 0, 1)}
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
        # El modo, como en los pilones y la oruga: se guarda con la partida.
        'tipo': pilones.MURALLA,
        **muralla.dificultad(anillo, **celda, reglas=catalogo.MURALLA),
        'nivel': pilones.nivel_de(anillo, reglas=catalogo.PILONES)['key'],
        'plaga': None if azar is None else muralla.plaga_de(anillo, azar, reglas=catalogo.MURALLA),
    }


def azar_de_celda(x, y, seed):
    """El número propio de una celda del que salen su tipo y la forma de su mapa."""
    mezcla = terrain.cell_hash(x * 31 + seed % 8191, y * 57 + 409)
    return terrain.cell_hash(mezcla % 65536, (mezcla // 65536) % 65536)


def forma_de_celda(x, y, seed):
    """El número de una celda que elige cómo tiene el muro al empezar (`motor.muralla.alturas_de`).
    Va aparte de `azar_de_celda` para que la forma no dependa de la plaga ni del tipo de conquista.
    """
    return int.from_bytes(hashlib.sha256(f'forma:{x}:{y}:{seed}'.encode()).digest()[:4], 'big')


def alturas_de_celda(parcel, seed):
    """Las alturas de las que parte una conquista de esta celda."""
    return muralla.alturas_de(
        parcel.muralla, forma_de_celda(parcel.x, parcel.y, seed), reglas=catalogo.MURALLA)


def intacta(parcel, seed):
    """Si el muro de la celda está como al principio: sin nada guardado, o guardado igual."""
    inicial = muralla.alturas_de(
        None, forma_de_celda(parcel.x, parcel.y, seed), reglas=catalogo.MURALLA)
    return alturas_de_celda(parcel, seed) == inicial


def tipo_de_celda(parcel, player, a_pie=None):
    """`motor.pilones.MURALLA`, `NIDO` u `ORUGA`. Una celda con el muro a medias sigue siendo muralla."""
    if a_pie is None:
        a_pie = hay_conquistas_a_pie(player)
    seed = player.map_seed
    if not a_pie or not intacta(parcel, seed):
        return pilones.MURALLA
    return pilones.tipo_de(
        parcel.x, parcel.y, seed, azar_de_celda(parcel.x, parcel.y, seed), reglas=catalogo.PILONES)


def serialize_briefing(parcel, player, pedida=None):
    """Lo que se ve antes de jugar la conquista de una celda: qué hay dentro y qué paga. Las cifras
    son las de la escuadra `pedida` (chasis), o las de la propuesta si no vale o no se pide.
    """
    guarded = terrain.is_guarded(parcel.x, parcel.y, player.map_seed)
    alturas = alturas_de_celda(parcel, player.map_seed)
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
        # Lo que se gana además de las monedas: un taller, que se ve, o un módulo, que no se dice
        # cuál es hasta ganarla (#831).
        'premio': _premio_que_se_ve(parcel, player),
        'material': _material_que_se_ve(parcel, player),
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
