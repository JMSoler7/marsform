"""La economía de la colonia: caudal, margen, estipendio, munición, cargas y silos.

**Dos clases de recurso, y solo una se guarda** (ver `models.Resource`). El dinero son existencias:
se acumula en el silo de un banco y se cobra a mano (con un recolector en pie, pasa solo a la
cartera: ver `support.harvests`). Los demás son caudal: se producen y se
consumen a la vez, y lo único que importa es si la producción cubre el consumo.

### Qué tienen que tener los objetos

* **La colonia:** `money`, `stipend` y `last_tick_at`.
* **La parcela:** `x`, `y`, `level`, `stored`, `blueprint_id` y `blueprint`; una batería, además,
  `target_x`, `target_y` y `aimed_at`.
* **El plano:** `key`, `produces`, `rate_at(nivel)`, `capacity_at(nivel)` y `upkeep_at(nivel)`.

Las parcelas que se pasan son las **terminadas**: una obra no produce ni consume, y lo que vaya a
consumir llega aparte, en `pending`.

`verdes` son las celdas en las que el edificio rinde más (ver `terraformacion.py`).

`rinde` es lo que da en este turno cada plano que no rinde entero, `{key: fracción}`: de noche, las
placas (ver `planeta.Ciclo`). Sin él, es de día.
"""

from decimal import ROUND_DOWN, Decimal

from .. import support
from . import terraformacion

ZERO = Decimal('0')
CENTS = Decimal('0.01')

# Las claves de `models.Resource`, que el motor no puede importar. Una prueba vigila que coincidan.
MONEY = 'money'
ENERGY = 'energy'
PARTS = 'parts'
FLOWS = (ENERGY, PARTS, 'coolant', 'blast', 'optics', 'fluid', 'rivets')

# Los intervalos más cortos que esto se dejan acumular para el siguiente tick: redondeando cada uno
# por separado, machacar la API cambiaría las cuentas.
MIN_TICK_SECONDS = Decimal('0.25')


# ── el caudal ────────────────────────────────────────────────────────────────

def total_upkeep(parcels, pending=()):
    """Per-second upkeep of a set of built parcels, keyed by resource.

    Dos cosas que no son la suma a secas:

    * **La depuradora.** Baja el consumo de sus vecinas, así que el consumo de una parcela
      depende de lo que tenga al lado y no solo de lo que sea. Es el único multiplicador que la
      economía de caudal admite, y es lo que hace que la forma de la ciudad importe.
    * **Las obras.** Lo que va a consumir un edificio a medio construir se cobra desde el primer
      minuto: ver `Parcel.pending_upkeep`. Llega en `pending` y no se recorre aquí porque una obra
      no está en la lista de parcelas activas.
    """
    totals = {}
    for parcel in parcels:
        relief = support.upkeep_factor(parcel, parcels)
        for resource, amount in parcel.blueprint.upkeep_at(parcel.level).items():
            totals[resource] = totals.get(resource, ZERO) + amount * relief
    for extra in pending:
        for resource, amount in extra.items():
            totals[resource] = totals.get(resource, ZERO) + Decimal(amount)
    return {resource: amount for resource, amount in totals.items() if amount > 0}


def total_production(parcels, verdes=frozenset(), rinde=None):
    """Per-second output of a set of built parcels, keyed by resource.

    Not every building is a producer - a soldier's post houses one soldier instead - so
    anything without an output is skipped rather than counted as producing nothing.
    """
    totals = {}
    for parcel in parcels:
        resource = parcel.blueprint.produces
        if not resource:
            continue
        amount = (
            parcel.blueprint.rate_at(parcel.level) * terraformacion.rendimiento(parcel, verdes))
        if rinde:
            amount *= rinde.get(parcel.blueprint.key, 1)
        totals[resource] = totals.get(resource, ZERO) + amount
    return totals


def throughput(parcels, *, pending=(), origin_power, origin_parts, verdes=frozenset(),
               rinde=None):
    """Lo que la colonia produce y lo que consume, por recurso y por segundo.

    **Electricidad y componentes no son monedas, son capacidad.** No se acumulan y no se gastan:
    producción y consumo son dos sumas, y lo único que importa es si la primera cubre la segunda.
    Como levantar o subir un edificio exige no empeorar el margen (ver `can_support`), el déficit no
    puede salir de lo que el jugador construye. Sí de lo que **encuentra**: un hallazgo enterrado se
    planta sin pasar por esa puerta. Por eso el margen es un número con signo y no un invariante.

    `pending` es lo que van a consumir las obras cuando terminen, cobrado ya: es lo que impide que
    dos obras aprobadas por separado dejen la colonia en déficit al terminar juntas.
    """
    production = total_production(parcels, verdes, rinde)
    # **El reactor del módulo de aterrizaje.** Sin él, una colonia recién aterrizada estaría en
    # déficit desde el primer segundo — el taller con el que llega consume energía y no hay nada
    # que la produzca — y no podría construir nada. Es el suelo del que sale todo lo demás.
    production[ENERGY] = production.get(ENERGY, ZERO) + origin_power
    # Y el pañol de piezas, por la misma razón: se aterriza con un Trípode montado y el Trípode
    # come piezas. Ver `GAME_ORIGIN_PARTS`.
    production[PARTS] = production.get(PARTS, ZERO) + origin_parts
    return {'production': production, 'consumption': total_upkeep(parcels, pending=pending)}


def headroom(parcels, *, pending=(), origin_power, origin_parts, extra=None,
             verdes=frozenset(), rinde=None):
    """Margen por recurso: lo que se produce menos lo que se consume.

    `extra` es un consumo que todavía no existe — el del edificio que se quiere levantar — y se
    resta como si ya estuviera, que es la pregunta que el jugador está haciendo al pulsar.
    """
    rates = throughput(
        parcels, pending=pending, origin_power=origin_power, origin_parts=origin_parts,
        verdes=verdes, rinde=rinde)
    production = rates['production']
    consumption = dict(rates['consumption'])
    for resource, amount in (extra or {}).items():
        consumption[resource] = consumption.get(resource, ZERO) + Decimal(amount)
    return {
        resource: production.get(resource, ZERO) - consumption.get(resource, ZERO)
        for resource in FLOWS
    }


def can_support(before, upkeep, credit=None):
    """Si una colonia con el margen `before` puede sostener este consumo, y qué falta si no.

    Devuelve `(puede, faltas)`, con `faltas` en unidades por segundo. `before` es lo que da
    `headroom`. `credit` es la producción que el propio edificio va a aportar: un pozo consume luz
    y produce agua, así que al preguntar si cabe hay que contar lo que trae además de lo que se
    lleva.

    Es **la** regla nueva del juego, y sustituye a que las cosas se apaguen solas: en vez de dejar
    construir y castigar después con una lámpara ámbar, no se deja construir. La misma información
    — «no te da» — llega antes y sin castigo.

    ### Por qué la pregunta es relativa y no absoluta

    Esto miraba si el margen quedaba en negativo, a secas, y esa versión daba por hecho que el
    margen **nunca** parte de negativo: si cada edificio pasó por aquí antes de existir, la colonia
    no puede estar en déficit. Pero hay edificios que no pasan por aquí — los que se encuentran
    enterrados por el mapa, que `views._settle_replay` planta en la celda que acabas de tomar sin
    preguntar, porque un hallazgo es un premio y un premio no se rechaza. Un recolector
    desenterrado se lleva 50 de energía a la hora y nadie le pidió permiso.

    Con la regla absoluta, esa colonia quedaba **encallada**: en déficit de energía, y con la puerta
    cerrada precisamente para la placa solar que lo arreglaría. Y peor, cerrada por recursos que no
    vienen a cuento — una placa no toca la comida, pero si la comida estaba en rojo el mensaje
    decía que faltaba comida y no dejaba construir.

    Así que lo que se compara es **antes contra después**, recurso a recurso: solo estorba lo que
    deja un recurso en negativo *y* peor de como estaba. Lo que no empeora — o lo que mejora,
    aunque no llegue a sacarlo del rojo — pasa. La regla sigue diciendo lo mismo cuando se parte de
    cero (que era el único caso que había), y además deja salir del agujero al que cayó en él.
    """
    after = dict(before)
    for resource, amount in (upkeep or {}).items():
        if resource != MONEY:
            after[resource] = after.get(resource, ZERO) - Decimal(amount)
    for resource, amount in (credit or {}).items():
        if resource != MONEY:
            after[resource] = after.get(resource, ZERO) + Decimal(amount)
    missing = {
        resource: -amount for resource, amount in after.items()
        if amount < 0 and amount < before.get(resource, ZERO)
    }
    return not missing, missing


# ── el reloj ─────────────────────────────────────────────────────────────────

def firing(parcel):
    """Si esta batería está disparando a algo ahora mismo."""
    return (parcel.aimed_at is not None
            and parcel.target_x is not None and parcel.target_y is not None)


def cease(parcel):
    """Alto el fuego. Se pierde el ablandamiento acumulado, que es todo el coste de mover."""
    parcel.target_x, parcel.target_y, parcel.aimed_at = None, None, None


def segundos_de_fuego(parcel, now, elapsed):
    """Los segundos con gasto de munición de una batería en los `elapsed` que acaban en `now`.

    Solo gasta hasta que llega al tope (`support.BATTERY_FULL_SECONDS` desde que se apuntó).
    """
    lleva = Decimal(str((now - parcel.aimed_at).total_seconds()))
    lleno = Decimal(support.BATTERY_FULL_SECONDS)
    return max(ZERO, min(lleva, lleno) - max(ZERO, lleva - elapsed))


def silo_capacity(parcel, parcels=()):
    """Lo que le cabe en el silo, contando el almacén que tenga al lado.

    Solo los bancos tienen silo: en todo lo demás `base_capacity` es cero y esto devuelve cero sin
    necesidad de saber de qué edificio se trata.
    """
    if parcel.blueprint_id is None or parcel.level < 1:
        return ZERO
    return parcel.blueprint.capacity_at(parcel.level) * support.capacity_factor(parcel, parcels)


def banco_lleno(parcel, parcels=()):
    """Si es un banco terminado y ya no le cabe más. `stored` se guarda truncado a céntimos."""
    if parcel.blueprint_id is None or parcel.level < 1 or parcel.blueprint.produces != MONEY:
        return False
    return parcel.stored >= silo_capacity(parcel, parcels).quantize(CENTS, rounding=ROUND_DOWN)


def elapsed_seconds(colony, now):
    """Segundos desde el último tick, o cero si todavía no toca contarlos."""
    elapsed = Decimal(str(max(0.0, (now - colony.last_tick_at).total_seconds())))
    return elapsed if elapsed >= MIN_TICK_SECONDS else ZERO


def advance(colony, parcels, now, *, stipend_rate, stipend_cap, verdes=frozenset(),
            trabajado=None, nucleo_solo=None):
    """Poner la colonia al día: los bancos llenan su silo y la subvención acumula.

    Con un recolector entre las `parcels` no hay silo: lo que hubiera guardado y lo producido van a
    `colony.money`, sin tope. `nucleo_solo` dice si la subvención hace lo mismo; sin él, lo deciden
    estas parcelas (quien tenga varios planetas lo mira en todos, que la subvención es de la
    partida).

    El consumo y la producción de caudal se cancelan en el momento, así que no hay nada que cobrar:
    lo único que se acumula es dinero (y las cargas de un silo de demolición).

    `trabajado` son los segundos que cada parcela, `(x, y)`, ha tenido energía (ver
    `tramos.segundos_en_marcha`): los bancos y los silos de cargas no cuentan el resto. Sin él, o si
    una parcela no está, ha trabajado todo el intervalo.

    Cambia la colonia y las parcelas en memoria. Devuelve `(tocadas, calladas)`: las parcelas cuyo
    `stored` ha cambiado y las baterías que han dejado de disparar por falta de dinero. Una batería
    que ya ha llegado al tope no gasta ni calla.
    """
    elapsed = elapsed_seconds(colony, now)
    if not elapsed:
        # El reloj se deja donde está: el intervalo no se pierde, solo se aplaza.
        return [], []
    colony.last_tick_at = now

    cobra_solo = support.harvests(parcels)
    if nucleo_solo is None:
        nucleo_solo = cobra_solo
    if nucleo_solo:
        colony.money += (colony.stipend + stipend_rate * elapsed).quantize(
            CENTS, rounding=ROUND_DOWN)
        colony.stipend = ZERO
    else:
        colony.stipend = min(
            stipend_cap,
            colony.stipend + stipend_rate * elapsed,
        ).quantize(CENTS, rounding=ROUND_DOWN)

    touched = []
    silenced = []
    trabajado = trabajado or {}

    # ── las cargas de demolición ──────────────────────────────────────
    #
    # El silo fabrica una cada `MAGAZINE_HOURS` y guarda unas pocas. Se acumula en `stored`,
    # igual que las monedas de un banco, porque es lo mismo: una tasa que llena un depósito con
    # tope. Es el único sitio del juego donde algo que no es dinero se guarda, y se puede
    # porque una carga no es un recurso — es un objeto, y se gasta de uno en uno.
    for parcel in parcels:
        if parcel.blueprint.key != support.MAGAZINE:
            continue
        made = trabajado.get((parcel.x, parcel.y), elapsed) / (support.MAGAZINE_HOURS * Decimal('3600'))
        stock = min(Decimal(support.MAGAZINE_STOCK), parcel.stored + made)
        if stock != parcel.stored:
            parcel.stored = stock.quantize(CENTS, rounding=ROUND_DOWN)
            touched.append(parcel)

    for parcel in parcels:
        if parcel.blueprint.produces != MONEY:
            continue
        made = (parcel.blueprint.rate_at(parcel.level)
                * trabajado.get((parcel.x, parcel.y), elapsed)
                * terraformacion.rendimiento(parcel, verdes))
        if cobra_solo:
            colony.money += (parcel.stored + made).quantize(CENTS, rounding=ROUND_DOWN)
            filled = ZERO
        else:
            filled = min(silo_capacity(parcel, parcels), parcel.stored + made).quantize(
                CENTS, rounding=ROUND_DOWN)
        if filled != parcel.stored:
            parcel.stored = filled
            touched.append(parcel)

    # ── la munición de las baterías ───────────────────────────────────
    #
    # Cuesta monedas **mientras ablandan**, hasta llegar al tope, y ése es el freno de la
    # artillería: sin un coste variable, la jugada óptima sería bombardear todas las celdas de la
    # frontera. Con él hay que decidir cuál merece el gasto.
    #
    # Y si no se puede pagar, **callan**. Es el estado de fallo correcto: se ve en el mapa —el
    # objetivo deja de ablandarse— y se arregla con dinero, que es lo que faltaba. Dejarlas
    # disparando a crédito sería regalar el efecto.
    shooting = []
    seconds = ZERO
    for parcel in parcels:
        if parcel.blueprint.key == support.BATTERY and firing(parcel):
            gastando = segundos_de_fuego(parcel, now, elapsed)
            if gastando > ZERO:
                shooting.append(parcel)
                seconds += gastando
    if shooting:
        bill = (support.BATTERY_AMMO_PER_HOUR * seconds
                / Decimal('3600')).quantize(CENTS, rounding=ROUND_DOWN)
        if bill > colony.money:
            colony.money = ZERO
            for parcel in shooting:
                cease(parcel)
                silenced.append(parcel)
        elif bill > ZERO:
            colony.money -= bill
    return touched, silenced
