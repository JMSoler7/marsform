"""Los edificios que no producen: qué hacen, y cuánto.

Ocho edificios que no encajan en «un edificio produce un recurso». Cinco ayudan a conquistar y
tres existen porque ahora hay tiempo de obra. Ninguno sube de nivel — igual que los productores —
así que su estrategia está en **cuántos pones y dónde**, no en una curva.

### Por qué están todos aquí y no repartidos

Cada uno entra en el motor por un solo sitio: el arsenal en el presupuesto del asedio, el búnker en
el control, la batería en la defensa de la celda. Si cada efecto viviera junto a su punto de
entrada, la respuesta a «qué hace este edificio» estaría en seis archivos y nadie podría leer el
conjunto. Aquí se lee de arriba abajo, y los puntos de entrada solo llaman.

### Las cuatro reglas que cumplen todos

1. **Una ayuda no gana un asedio: lo hace ganable.** Puede bajar el muro, darte más piezas o
   perdonarte más errores. No dispara, no coloca por ti y no captura.
2. **Lo que toca al enemigo es proporción; lo que toca tu bolsillo es suma.** La defensa de una
   celda es exponencial en el anillo, así que una ayuda absoluta contra el mapa lo es todo en el
   anillo 2 y nada en el 50. Con el presupuesto del asedio es al revés: es lineal a propósito —ver
   `levels.siege_funds`— y una ayuda proporcional rompería la razón por la que lo es.
3. **Efecto global, edificio único. Efecto local, repetible pero no apilable.** Sin niveles que
   limiten, la estrategia óptima de cualquier efecto acumulable sería poner quince.
4. **Todos consumen caudal.** Es lo que los convierte en una decisión: el margen que se comen es
   margen que no tienen los bancos, y menos bancos son talleres más lentos.
"""

from decimal import Decimal

from django.conf import settings

ZERO = Decimal('0')

# ── quién es quién ───────────────────────────────────────────────────────────

# Los tres de apoyo. No ayudan a conquistar: hacen que el reloj de la obra se lleve bien.
CREW = 'grua'
STORE = 'almacen'
PURIFIER = 'depuradora'

# Los cinco de conquista, cada uno en una palanca distinta: la fuerza del enemigo, cuánto llevas,
# cuánto aguantas, lo que sabes, y un empujón puntual.
BATTERY = 'bateria'
ARSENAL = 'arsenal'
BUNKER = 'bunker'
WATCHTOWER = 'vigia'
MAGAZINE = 'cargas'
GARAGE = 'cochera'

CONQUEST = (BATTERY, ARSENAL, BUNKER, WATCHTOWER, MAGAZINE, GARAGE)
LOGISTICS = (CREW, STORE, PURIFIER)
ALL = LOGISTICS + CONQUEST


# ── los números ──────────────────────────────────────────────────────────────

# Una grúa es una cuadrilla más. No acelera nada: **construye en paralelo**, que es lo único que
# de verdad afloja el cuello de botella cuando la cola es larga.
CREW_EACH = 1

# El almacén sube la capacidad de los silos de los bancos **adyacentes**, no de todos: es lo que
# hace que colocarlo sea una decisión y no una casilla que se rellena. Existe porque el tiempo de
# obra te obliga a irte, y un banco que se llena en tres horas convierte una noche en producción
# tirada.
STORE_FACTOR = Decimal('2')

# La depuradora baja el consumo de sus vecinos. Es el único multiplicador que la economía de caudal
# admite, y con él la forma de la ciudad importa por primera vez.
PURIFIER_RELIEF = Decimal('0.20')

# El arsenal, en la unidad en la que ya está escrito el presupuesto: `GAME_SIEGE_FUNDS_PER_LEVEL`.
# Dos niveles, o sea unos tres autómatas más en el tablero. Único, y pequeño, porque el peligro de
# esta palanca está documentado en `levels.siege_funds`: con presupuesto de sobra se llena el
# tablero y la colocación deja de ser una decisión.
ARSENAL_LEVELS = Decimal('2')

# El búnker: un cuarto más de terreno que perder antes de que la celda se escape. No abre anillos;
# convierte en victorias los asedios que perdías por poco, que son los que se recuerdan.
BUNKER_SHARE = Decimal('0.25')

# La vigía ve siete celdas. No pelea y no baja nada: cero anillos. Lo que arregla es el único
# problema del mapa que hoy no tiene solución dentro del juego — hay **una** máquina por chasis y
# encontrarla es mirar debajo de cada piedra, que es la gracia la primera vez y un peaje la
# segunda. No quita la búsqueda: la convierte en una inversión.
WATCHTOWER_SIGHT = 7

# ── la batería ───────────────────────────────────────────────────────────────
#
# La importante, y la que más cuidado necesita. Apunta a una celda enemiga y la ablanda mientras
# dispara. El techo es **un anillo exacto**, y eso no es una casualidad de calibrado: la defensa
# crece 1,25 por anillo, así que `1 / 1,25 = 0,8` y quitar el 20 % es retroceder la celda un anillo
# justo. Dos anillos serían el 36 % y tres el 49 %.
#
# Un anillo y no dos, y aquí está la razón de fondo: `GAME_DEFENCE_SPREAD` es 0,3, así que dentro
# de un mismo anillo hay celdas un 30 % más caras que otras — y las celdas que de verdad quieres,
# las que tienen una máquina enterrada, están en coordenadas fijas. Puede tocarte la peor de su
# banda. Con el techo en un anillo, **la batería convierte la peor celda de un anillo en una
# normal**; con dos, movería la frontera, y la frontera es el juego.
BATTERY_CEILING = Decimal('0.20')
# Cuánto ablanda por hora. Cuatro horas para el efecto completo: es una jugada que se deja puesta y
# se vuelve, lo cual además contesta a «¿qué hago mientras la cuadrilla construye?».
BATTERY_PER_HOUR = Decimal('0.05')
# Hasta dónde llega, en celdas. Dos: tiene que estar **cerca** del objetivo, así que cuando la
# frontera avanza se queda detrás de las líneas y hay que mudarla. Ése es el freno bueno — la
# batería no es poder, es poder en una dirección.
BATTERY_RANGE = 2
# La munición, en monedas por hora de fuego. El coste variable es lo que impide bombardear el mapa
# entero por costumbre y obliga a decidir qué celda merece el gasto. Y de paso es un sumidero de
# dinero, que el juego tardío necesita.
BATTERY_AMMO_PER_HOUR = Decimal('120')

# ── el silo de cargas ────────────────────────────────────────────────────────
#
# Fabrica una carga cada tantas horas y guarda unas pocas. En un asedio se gasta **una por asedio**:
# su trabajo es ser un momento, no una rotación. Una carga que se puede usar cada dos oleadas es una
# torreta más y borra la colocación.
MAGAZINE_HOURS = Decimal('4')
MAGAZINE_STOCK = 3
# Lo que revienta, como múltiplo de la vida de un miliciano de ese anillo. Escala con el anillo
# (regla 2) en vez de ser una cifra fija, que en el anillo 2 sería el fin del mundo y en el 50 nada.
MAGAZINE_BLAST = Decimal('6')
MAGAZINE_SPLASH = 1


# ── la cochera ───────────────────────────────────────────────────────────────
#
# **La cantidad se compra con terreno.** Es la mitad buena de «varios talleres del mismo chasis» sin
# su mitad rota: pegada a un taller le da una plaza más, así que un chasis recién encontrado se puede
# doblar con una celda en vez de con diez niveles.
#
# Por qué no rompe la escalera, que es lo que sí rompía tener varios talleres: una cochera **no es un
# taller**. No trae daño, ni alcance, ni cadencia — solo una copia más de lo que ya tienes, al nivel
# que ya tenía. Subir el taller sigue siendo la única forma de que las máquinas sean *mejores*, y
# sigue siendo donde va el dinero.
#
# Una por taller, y no apilable: dos cocheras pegadas al mismo taller dan una plaza, no dos. Sin eso
# la jugada óptima sería rodear un taller de cocheras, que es la regla 3 otra vez.
#
# Lo que cuesta en dificultad, medido: con las seis cocheras puestas, un ejército de final de partida
# pasa de 16 máquinas a 21 y la frontera se mueve **un anillo** — del 52 al 53. No amenaza el borde
# del sector, que está en el 50 y ya se limpiaba antes.
GARAGE_SLOTS = 1

# ── la alambrada ─────────────────────────────────────────────────────────────
#
# Lo que se compra con el dinero del asedio cuando no hay más plazas que llenar. Y ése era el
# problema medido: con el taller a nivel 1 el presupuesto daba para tres Trípodes y las plazas solo
# dejaban sacar uno, así que dos tercios del dinero no se podían gastar en nada.
#
# Es **frío estático**: se clava en una casilla del camino y ralentiza lo que la pisa. No hace daño,
# no ocupa plaza y se acaba con la oleada. Mecánicamente es una Nevera de alcance cero, así que no
# hace falta ningún concepto nuevo en el motor — un combatiente más en la lista.
#
# Barata a propósito: tiene que ser la respuesta natural a «me sobran cuarenta monedas», no una
# inversión. Y el tope es el propio presupuesto: cada alambrada es una fracción de una máquina.
WIRE_COST = Decimal('12')
# Cuánto ralentiza y cuánto le dura el frío al que la pisa. Menos que una Nevera de verdad — es
# alambre, no un circuito de refrigeración — pero en el sitio exacto por donde pasan todos.
WIRE_FACTOR = Decimal('2')
WIRE_TICKS = 3


def is_support(blueprint):
    """Si este plano es uno de los ocho."""
    return blueprint is not None and blueprint.key in ALL


def _standing(parcels, key):
    """Las parcelas de esta clase que están **terminadas**. Una obra no hace nada todavía."""
    return [
        parcel for parcel in parcels
        if parcel.blueprint_id and parcel.blueprint.key == key and parcel.level >= 1
    ]


def crews(parcels):
    """Cuántas obras puede llevar la colonia a la vez."""
    return settings.GAME_CREWS + CREW_EACH * len(_standing(parcels, CREW))


def adjacent(parcels, x, y, key):
    """Si hay un edificio de esta clase pegado a (x, y), diagonales incluidas.

    Adyacencia y no radio: un radio de tres convierte la decisión en «ponlo por ahí en medio», y lo
    que se busca es que haya que pensar la manzana.
    """
    return any(
        max(abs(parcel.x - x), abs(parcel.y - y)) == 1
        for parcel in _standing(parcels, key)
    )


def capacity_factor(parcel, parcels):
    """Por cuánto se multiplica el silo de esta parcela."""
    if adjacent(parcels, parcel.x, parcel.y, STORE):
        return STORE_FACTOR
    return Decimal('1')


def upkeep_factor(parcel, parcels):
    """Por cuánto se multiplica el consumo de esta parcela."""
    if adjacent(parcels, parcel.x, parcel.y, PURIFIER):
        return Decimal('1') - PURIFIER_RELIEF
    return Decimal('1')


def garage_bonus(parcel, parcels):
    """Plazas que le añaden a este taller las cocheras que tenga pegadas.

    No se suman: una cochera o ninguna. Y se mide desde el taller y no desde la cochera, porque lo
    que la pregunta necesita saber es «¿cuántas máquinas pone *este* taller?».
    """
    if parcel is None:
        return 0
    return GARAGE_SLOTS if adjacent(parcels, parcel.x, parcel.y, GARAGE) else 0


def siege_funds_bonus(parcels):
    """Monedas de presupuesto que aporta el arsenal. Una suma, no un porcentaje."""
    if _standing(parcels, ARSENAL):
        return settings.GAME_SIEGE_FUNDS_PER_LEVEL * ARSENAL_LEVELS
    return ZERO


def siege_control(parcels):
    """Con cuánto control empieza un asedio de esta colonia."""
    base = settings.GAME_SIEGE_CONTROL
    if _standing(parcels, BUNKER):
        return (base * (Decimal('1') + BUNKER_SHARE)).quantize(Decimal('0.01'))
    return base


def watchtowers(parcels):
    """Las vigías en pie, como pares (x, y). El cliente las usa para abrir la niebla."""
    return [(parcel.x, parcel.y) for parcel in _standing(parcels, WATCHTOWER)]


def batteries(parcels):
    """Las baterías en pie de esta colonia."""
    return _standing(parcels, BATTERY)


def suppression_on(parcels, x, y, now=None):
    """Cuánta defensa le está quitando la artillería de esta colonia a la celda (x, y).

    **No se suma.** Dos baterías sobre el mismo objetivo valen lo que la mejor de las dos: es la
    regla 3, y sin ella la jugada óptima sería rodear la celda de cañones y el techo de un anillo
    dejaría de ser un techo.
    """
    best = ZERO
    for parcel in batteries(parcels):
        if (parcel.target_x, parcel.target_y) == (x, y):
            best = max(best, parcel.suppression(now))
    return best


def softened(defence, parcels, x, y, now=None):
    """La defensa de una celda con el bombardeo aplicado."""
    return Decimal(defence) * (Decimal('1') - suppression_on(parcels, x, y, now))


def in_battery_range(battery, x, y):
    """Si (x, y) está a tiro de esta batería."""
    return max(abs(battery.x - x), abs(battery.y - y)) <= BATTERY_RANGE


def suppression(hours):
    """Cuánta defensa le ha quitado una batería a su objetivo tras `hours` horas de fuego."""
    if hours <= 0:
        return ZERO
    return min(BATTERY_CEILING, (BATTERY_PER_HOUR * Decimal(hours)))
