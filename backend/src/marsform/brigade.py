"""**Qué oficio se come la obra, y qué compra vale la pena.**

> «Para que el usuario tenga idea de cómo está de balanceado y tal su partida… ¿se te ocurre alguna
> manera de que pueda ver qué es lo más sensato invertir?»

Este módulo contesta esa pregunta con una sola aritmética: coger la obra que el jugador va a hacer
—una celda del anillo siguiente al que ha alcanzado—, partirla por fases, y ver **cuánto tiempo se
lleva cada oficio**. Porque cada fase la trabaja su oficio y nadie más (`operations.machine_yield`
devuelve cero fuera de su fase), el reparto no es una estimación: es la obra.

### Por qué no una tabla de amortización

Se midió primero la versión obvia —ordenar las compras por lo que tardan en pagarse— y sale
**aburrida**: en la colonia que hizo la pregunta, levantar otro banco se amortiza en 0,97 h y todas
las subidas de banco en 1,67 h. Gana siempre «otro banco», eso ya está escrito en la sección 13 de
`docs/edificios-y-obra.md`, y una pantalla que repite lo que ya sabes no es una pantalla.

Lo que **no** se sabía en esa misma colonia: la Remachadora iba por serie 6 mientras el Trípode iba
por 14, y se comía el 12 % de cada obra con la serie más baja de la brigada. Eso es una decisión, y
no había forma de verla.

### Las dos unidades que hacen falta

* **Segundos ahorrados por cada mil monedas** (`per_coin`), porque dos compras de precio distinto
  sólo se pueden comparar con una regla de tres. De aquí sale el titular.
* **El ahorro en porcentaje de la obra** (`saves_share`), porque en la frontera de una colonia madura
  una obra dura cinco minutos: «ahorra 7 segundos» suena a nada y «se come el 8 % de cada obra» es lo
  mismo dicho en una unidad que no depende de dónde estés.

No se inventa ninguna cifra: el ahorro se calcula **volviendo a pedir la obra** con la compra hecha
—una plaza más, o una serie más— y restando. Es la misma función que le dice al jugador cuánto le
queda, así que el panel no puede prometer un ahorro que la obra no vaya a dar.
"""
from decimal import Decimal

from django.conf import settings

from . import bichos, operations, support, terrain
from .models import BuildingBlueprint, Parcel, Planeta
from .motor import planeta

#: La unidad de comparación: mil monedas. Con el precio en bruto, una compra de 178.200 y otra de
#: 2.200 no se pueden mirar en la misma columna.
COIN_STEP = Decimal('1000')

#: A partir de cuánto una obra deja de ser un rato y pasa a ser una tarde. Es el listón con el que se
#: mide el alcance de una brigada; una hora es el orden de magnitud de una sesión.
REACH_HOURS = 1


def median_cell(ring):
    """La celda de defensa **mediana** de un anillo, que es la que lo representa.

    No la más blanda: aconsejar sobre la celda con más suerte del anillo es aconsejar sobre algo que
    pasa una vez. Ver `terrain.cell_variation`, que es lo que hace que dos celdas del mismo anillo no
    cuesten lo mismo.
    """
    cells = [terrain.ring_cell(ring, step) for step in range(8 * ring)]
    cells.sort(key=lambda one: terrain.cell_defence(one[0], one[1]))
    return cells[len(cells) // 2]


def _roles(soldiers, extra_role=None, extra_level=0):
    """La brigada como la quiere `operations.eta`: `[(rol, serie)]`, una entrada por plaza.

    `extra_role` añade **una plaza** a ese oficio y `extra_level` sube **una serie** a todas sus
    plazas: son las dos compras que existen, y así el ahorro sale de la misma función que da el
    tiempo de verdad en vez de una fórmula paralela.
    """
    roles = []
    for soldier in soldiers:
        kind = soldier.soldier_type
        if kind is None:
            continue
        level = soldier.level + (extra_level if kind.role == extra_role else 0)
        for _ in range(soldier.slots):
            roles.append((kind.role, level))
        if kind.role == extra_role and extra_level == 0:
            roles.append((kind.role, level))
    return roles


def _total(cell, celdas, factor=1):
    """El trabajo de esa celda en una colonia de `celdas` celdas, sin la prisa de la apertura.

    `factor` es el del planeta (`planeta.factor_obras`).
    """
    x, y = cell
    defence = terrain.cell_defence(x, y)
    largo = operations.trabajo_de_horas(x, y, defence, celdas)
    return (operations.work_total(defence) if largo is None else largo) * factor


def _seconds(cell, roles, celdas, guarded=False, factor=1, con_plantas=False,
             cuerpo=planeta.MARTE):
    """Lo que tarda esa celda con esta brigada, o `None` si le falta un oficio.

    **Con las fases de la celda**, y ése es el detalle que no se puede olvidar: `operations.eta`
    recorre las seis por omisión, y como devuelve `None` en cuanto una fase no tiene quien la trabaje,
    sin pasarlas contestaba «bloqueada» para cualquier colonia que no tuviera los seis chasis — o sea
    para casi todas. Se vio en la primera captura: el panel decía «te falta un oficio» en el anillo 1
    con la máquina de aterrizaje en casa.
    """
    x, y = cell
    total = _total(cell, celdas, factor)
    phases = operations.phases_for(x, y, guarded, con_plantas, cuerpo)
    needs = operations.requirements(x, y, guarded, con_plantas, cuerpo)
    left = operations.eta(Decimal('0'), total, roles, needs, phases=phases)
    return None if left is None else int(left)


def _saving(cell, base, roles, celdas, guarded=False, factor=1, con_plantas=False,
            cuerpo=planeta.MARTE):
    """Segundos que ahorra una brigada mejorada. Cero si la obra estaba bloqueada."""
    after = _seconds(cell, roles, celdas, guarded, factor, con_plantas, cuerpo)
    if base is None or after is None:
        return 0
    return max(0, base - after)


def _per_coin(saved, cost):
    """Segundos ahorrados por cada mil monedas. `None` si no hay nada que comprar."""
    if not cost or saved <= 0:
        return None
    return (Decimal(saved) * COIN_STEP / Decimal(cost)).quantize(Decimal('0.1'))


def _buy(price, saved, base, extra=None):
    """Una compra, como la lee la pantalla: lo que cuesta, lo que ahorra y en qué unidades."""
    return {
        **(extra or {}),
        # `cost` son las monedas, que es con lo que se compara; `price`, el precio entero.
        'cost': str(price['money']),
        'price': {key: str(amount) for key, amount in price.items()},
        'saves': saved,
        'saves_share': round(saved / base, 4) if base else 0.0,
        'per_coin': str(_per_coin(saved, price['money']) or 0),
    }


def reach(roles, celdas, hours=REACH_HOURS, factor=1, con_plantas=False, cuerpo=planeta.MARTE):
    """**Hasta dónde llega esta brigada**: el primer anillo cuya obra pasa de una hora.

    Es la cifra de una línea que contesta «¿cómo voy?», y hace falta porque el reparto por oficios
    contesta otra pregunta: dice *dónde* invertir, no *cuánto* tienes. Medido en la colonia que
    preguntó: hacía el anillo 21 en cinco minutos y el 40 en 5,6 h, o sea que tenía el sector entero
    más cerca de lo que creía.

    Se recorre de dentro hacia fuera y no por bisección: son cincuenta anillos, cada prueba es una
    multiplicación, y un bucle recto no se puede desincronizar de la condición que busca.
    """
    limit = int(terrain.world_radius(cuerpo))
    for ring in range(1, limit + 1):
        seconds = _seconds(
            median_cell(ring), roles, celdas, factor=factor, con_plantas=con_plantas,
            cuerpo=cuerpo)
        if seconds is None or seconds > hours * 3600:
            # **El anillo anterior es el que llega**: éste es justo el que ya no. Con una brigada
            # incompleta el corte es «aquí te falta un chasis», que es otra frase y otra decisión.
            return {
                'ring': max(1, ring - 1),
                'seconds': _seconds(median_cell(max(1, ring - 1)), roles, celdas, factor=factor,
                                    con_plantas=con_plantas, cuerpo=cuerpo),
                'wall': ring, 'blocked': seconds is None,
            }
    return {'ring': limit,
            'seconds': _seconds(median_cell(limit), roles, celdas, factor=factor,
                                con_plantas=con_plantas, cuerpo=cuerpo),
            'wall': None, 'blocked': False}


def _next_garage(player, parcel):
    """La siguiente cochera de este taller: ampliar la más baja, o poner una nueva.

    **Poner antes que ampliar mientras quede sitio**, porque es más barato (2.200 contra 6.600). Y la
    pregunta importa porque la colonia que pidió esto tenía las ocho puestas en los seis talleres, que
    es donde acaba cualquier colonia madura: entonces la única plaza que se puede comprar es una
    ampliación.
    """
    garage = BuildingBlueprint.objects.filter(key=support.GARAGE).first()
    if garage is None:
        return None
    mine = list(Parcel.objects.filter(
        attached_to=parcel, blueprint__key=support.GARAGE, level__gte=1).order_by('level'))
    if len(mine) < 8:
        return {'kind': 'nueva', 'price': garage.cost_at(0)}
    lowest = mine[0]
    if lowest.level >= garage.max_level:
        return None
    return {
        'kind': 'ampliar',
        'price': garage.cost_at(lowest.level),
        'at': {'x': lowest.x, 'y': lowest.y},
        'level': lowest.level + 1,
    }


def report(player, soldiers, cell, ring):
    """El informe entero, listo para la pantalla. Ver `views.get_brigade`."""
    x, y = cell
    guarded = terrain.is_guarded(x, y, player.map_seed)
    celdas = player.terreno().count()
    world = Planeta.de(player)
    factor = planeta.factor_obras(world)
    con_plantas = bichos.han_respondido(world)
    total = _total(cell, celdas, factor)
    roles = _roles(soldiers)
    cuerpo = player.cuerpo_actual
    base = _seconds(cell, roles, celdas, guarded, factor, con_plantas, cuerpo)

    by_role = {
        soldier.soldier_type.role: soldier
        for soldier in soldiers if soldier.soldier_type is not None
    }

    # El trabajo de cada fase, en absoluto: los pesos se normalizan sobre las fases que la celda
    # tiene, así que esto ya viene repartido por `operations.bands`.
    phases = operations.phases_for(x, y, guarded, con_plantas, cuerpo)
    spans = {key: end - start for key, start, end in operations.bands(total, phases)}

    trades = []
    for phase in phases:
        role = phase['role']
        soldier = by_role.get(role)
        work = spans.get(phase['key'], Decimal('0'))
        rate = (
            operations.machine_yield(role, soldier.level, phase['key']) * soldier.slots
            if soldier is not None else Decimal('0')
        )
        row = {
            'role': role,
            'phase': phase['key'],
            'phase_name': phase['name'],
            'chassis': soldier.soldier_type.name if soldier is not None else None,
            'at': {'x': soldier.parcel.x, 'y': soldier.parcel.y} if soldier is not None else None,
            'level': soldier.level if soldier is not None else None,
            'max_level': soldier.parcel.blueprint.max_level if soldier is not None else None,
            'slots': soldier.slots if soldier is not None else 0,
            'rate': str(rate),
            'work': str(work),
            'seconds': int(work / rate) if rate else None,
            'share': float(work / total) if total else 0.0,
        }

        if soldier is not None:
            # **Una plaza más**: lo que cuesta y lo que ahorra, preguntado a la obra.
            garage = _next_garage(player, soldier.parcel)
            if garage is not None:
                price = garage.pop('price')
                row['garage'] = _buy(
                    price,
                    _saving(
                        cell, base, _roles(soldiers, extra_role=role), celdas, guarded, factor,
                        cuerpo=cuerpo),
                    base, garage)
            # **Una serie más**: lo mismo con el taller.
            shop = soldier.parcel
            if shop.blueprint_id and shop.level < shop.blueprint.max_level:
                row['level_up'] = _buy(
                    shop.blueprint.cost_at(shop.level),
                    _saving(
                        cell, base, _roles(soldiers, extra_role=role, extra_level=1),
                        celdas, guarded, factor, cuerpo=cuerpo),
                    base, {'level': shop.level + 1},
                )
        trades.append(row)

    # Y la línea del dinero, para que se vea que ese lado es trivial: es la verdad constante de esta
    # economía —expandirse siempre gana— y por eso no necesita una tabla.
    bank = BuildingBlueprint.objects.filter(key='banco').first()
    money = None
    if bank is not None:
        income = bank.rate_at(1) * 3600
        money = {
            'another_bank': str(bank.cost_at(0)['money']),
            'per_hour': str(income.quantize(Decimal('0.1'))),
            'payback': float(Decimal(bank.cost_at(0)['money']) / income) if income else None,
        }

    return {
        'ring': ring,
        'cell': {'x': x, 'y': y},
        'guarded': guarded,
        'seconds': base,
        # Hasta dónde llega la brigada de ahora, que es la cifra de «cómo voy».
        'reach': reach(roles, celdas, factor=factor, cuerpo=cuerpo),
        'fronts': int(settings.GAME_OPERATION_FRONTS),
        'trades': trades,
        'money': money,
        # El titular: la compra con más obra ahorrada por moneda. Sale aquí y no en la pantalla porque
        # es la conclusión del informe, no una decoración suya — y así el arnés, la prueba y el
        # jugador leen la misma frase.
        'best': _best(trades),
    }


def _best(trades):
    """La compra que más obra ahorra por moneda, de todas las que hay sobre la mesa."""
    options = []
    for row in trades:
        for key in ('garage', 'level_up'):
            buy = row.get(key)
            if buy and Decimal(buy['per_coin']) > 0:
                options.append((Decimal(buy['per_coin']), key, row))
    if not options:
        return None
    per_coin, key, row = max(options, key=lambda one: one[0])
    return {
        'what': key,
        'role': row['role'],
        'chassis': row['chassis'],
        'phase_name': row['phase_name'],
        'share': row['share'],
        'cost': row[key]['cost'],
        'price': row[key]['price'],
        'saves': row[key]['saves'],
        'saves_share': row[key]['saves_share'],
        'level': row[key].get('level'),
        'kind': row[key].get('kind'),
        'per_coin': str(per_coin),
        'at': row[key].get('at') or row['at'],
    }
