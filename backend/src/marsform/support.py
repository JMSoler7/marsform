"""Los edificios que no producen: qué hacen, y cuánto.

Ocho edificios que no encajan en «un edificio produce un recurso». Cinco ayudan a conquistar y
tres existen porque ahora hay tiempo de obra. Ninguno sube de nivel, así que su estrategia está en
**cuántos pones y dónde**, no en una curva.

Y ahora eso los distingue: los productores **sí** subieron de nivel, para que el botín tuviera dónde
caer. Estos se quedaron en uno, y no por simetría — cada número de aquí abajo tiene su invariante
escrito al lado, y subirlos rompería justo eso: el techo de la batería es un anillo exacto, el
presupuesto del arsenal no puede llenar el tablero, la cochera se midió contra el borde del sector y
la cuadrilla única es el reloj del juego. Ver `0033_escalera_de_productores`.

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
HARVESTER = 'recolector'

# Los cinco de conquista, cada uno en una palanca distinta: la fuerza del enemigo, cuánto llevas,
# cuánto aguantas, lo que sabes, y un empujón puntual.
BATTERY = 'bateria'
ARSENAL = 'arsenal'
BUNKER = 'bunker'
WATCHTOWER = 'vigia'
MAGAZINE = 'cargas'
GARAGE = 'cochera'
# **La Fragua**: el taller del autómata humanoide, y el primer edificio de 2×2 del juego. No tiene
# ninguna regla de apoyo —no dobla silos ni da plazas— así que aquí solo está su clave; lo que hace
# vive en `arena.py` y en `models.Robot`.
FORGE = 'fragua'

CONQUEST = (BATTERY, ARSENAL, BUNKER, WATCHTOWER, MAGAZINE, GARAGE)

# **Los tres que solo sirven en el asedio**, y por eso no se pueden comprar en el modo obra.
#
# Se auditó el catálogo entero buscando en el código quién lee cada número, y salieron tres compras
# nulas: el búnker mueve `siege_control`, el arsenal `siege_funds_bonus` y el silo de cargas la
# explosión de una oleada — y las tres funciones las llama **solo** el asedio. En el modo obra esos
# edificios cuestan entre 2.200 y 3.000 monedas, una celda y su caudal, y no hacen absolutamente
# nada. Eso es peor que una regla escondida: es un botón que no está conectado.
#
# No se borran, porque el tower defence vive detrás de `GAME_CONQUEST_MODE` y recuperarlo tiene que
# ser cambiar una variable de entorno y no arqueología. Lo que se hace es no ofrecerlos: el catálogo
# los esconde y la puerta de construir los rechaza mientras el modo sea `operations`.
#
# Los otros siete siguen vivos en los dos modos, y se comprobó uno a uno: la batería ablanda la celda
# también en una obra (`support.softened` en `start_operation`), la vigía levanta niebla, la grúa da
# cuadrilla, el almacén silo, la depuradora consumo, el recolector cobra y la cochera da plazas.
SIEGE_ONLY = (BUNKER, ARSENAL, MAGAZINE)
LOGISTICS = (CREW, STORE, PURIFIER, HARVESTER)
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
# dispara. El techo es **un anillo exacto**, y eso no es una casualidad de calibrado: la defensa crece
# ×1,45 por anillo, así que `1 / 1,45 = 0,69` y quitar el 31 % es retroceder la celda un anillo justo.
# Dos anillos serían el 52 % y tres el 67 %.
#
# El número estuvo en 0,20 mientras la defensa crecía a 1,25, y **lo movió una prueba**: al recalibrar
# el sector (radio 20, ×1,45) `test_a_battery_softens_its_target_by_exactly_one_ring` se puso roja, que
# es exactamente su trabajo. Lo que no cambia es el significado — un anillo, ni dos — y por eso el
# número se deriva de la curva en vez de elegirse.
#
# Un anillo y no dos, y aquí está la razón de fondo: `GAME_DEFENCE_SPREAD` es 0,3, así que dentro
# de un mismo anillo hay celdas un 30 % más caras que otras — y las celdas que de verdad quieres,
# las que tienen una máquina enterrada, están en coordenadas fijas. Puede tocarte la peor de su
# banda. Con el techo en un anillo, **la batería convierte la peor celda de un anillo en una
# normal**; con dos, movería la frontera, y la frontera es el juego.
BATTERY_CEILING = Decimal('0.31')
# Cuánto ablanda por hora. Cuatro horas para el efecto completo: es una jugada que se deja puesta y
# se vuelve, lo cual además contesta a «¿qué hago mientras la cuadrilla construye?».
BATTERY_PER_HOUR = (BATTERY_CEILING / 4).quantize(Decimal('0.0001'))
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
# **Se apilan, y el tope es la geometría.** Cada cochera del taller le da una plaza, así que el
# máximo son las ocho casillas que lo rodean — y a partir de ahí hay que crecer hacia arriba, que es
# lo que cuesta dinero. Un taller rodeado es una pieza de 3×3, y se muda como tal.
#
# **Y es de un taller, no de los que tenga al lado.** La cochera se adhiere al construirla y guarda a
# quién (`models.Parcel.attached_to`): sin eso, una puesta en la esquina entre dos talleres daba plaza
# a los dos por el precio de una, y nada lo decía. Se puede cambiar de taller desde su ficha, y en el
# mapa se ve por dónde va la rampa.
#
# Aquí decía lo contrario: una por taller y no apilable, «porque si no, la jugada óptima sería rodear
# un taller de cocheras». El problema es que **eso no se veía**. Un jugador puso seis cocheras
# alrededor de su Trípode —seis celdas y trece mil monedas— y siguió desplegando cuatro máquinas, sin
# un solo aviso en ninguna parte. Una regla que el juego no enseña no es una regla: es una trampa.
#
# Y rodear un taller de cocheras es una jugada legítima, mirada de cerca: **ocho celdas** que no son
# bancos ni fábricas, alrededor de un taller que además hay que subir para que las máquinas valgan
# algo. Es la elección de siempre —a lo ancho o a lo alto— y el tope de tres frentes ya limita lo que
# se puede hacer con tanta plaza: con tres obras abiertas, las plazas de más se quedan en casa.
#
# Lo que cuesta en dificultad, medido cuando no se apilaban: con las seis cocheras puestas (una por
# taller) un ejército de final de partida pasaba de 16 máquinas a 21 y la frontera se movía **un
# anillo**, del 52 al 53. El sector acaba en el 50, así que había margen; apilando, el margen lo pone
# el tope de frentes y no la aritmética del asedio.
GARAGE_SLOTS = 1

# ── y por qué se amplían ─────────────────────────────────────────────────────
#
# Porque el tope de una colonia madura dejó de ser una decisión y pasó a ser una pared. Medida la
# partida que lo pidió: **los seis talleres con sus ocho cocheras cada uno**, 58 plazas, y una renta
# de 201.871 monedas a la hora contra una cochera de 2.200 — cuatro segundos de renta. La geometría
# era el único freno, y un freno que no se puede empujar con nada no es una elección.
#
# Lo que compran las plazas de más es **alcance y no anchura**, y eso es lo que hace que ampliarlas
# sea sano: con esa brigada, una celda del anillo 40 tarda 5,6 h y una del 50, 39 h; doblando las
# plazas, 2,8 h y 19,5 h. El tope de frentes sigue limitando cuántas obras hay a la vez, así que las
# plazas no multiplican el número de celdas: acortan la que estás haciendo.
#
# El precio va a **×3 por nivel** (2.200 · 6.600 · 19.800 · 59.400 · 178.200) y no a la curva de los
# productores (×1,8), porque con ×1,8 el nivel 5 costaría 23.000 —siete minutos de esa renta— y esto
# tiene que ser un sumidero de verdad: llenar un taller de ocho cocheras al tope son 2,1 M, siete
# horas de renta. Y el caudal sube con el nivel (ver `output_growth` del plano), así que las plazas
# también se pagan con lo que de verdad escasea.
GARAGE_LEVELS = 5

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


# ── el recolector ────────────────────────────────────────────────────────────
#
# Cobra **todos los bancos de golpe**, pulsándolo.
#
# Y eso deshace a propósito una regla del juego. Cuando se quitó el botón de «Recolectar todo» el
# motivo era bueno y sigue siendo bueno: con un botón global, dónde estuvieran los bancos daba
# exactamente igual, y la distribución de la colonia no tenía ni una consecuencia. Cobrar es ir al
# banco, y por eso cada banco lleva su contador encima.
#
# La excepción no es un cambio de opinión: es que la comodidad **se gana**. El juego enseña la regla
# durante las primeras horas —los viajes de cámara, los bancos juntos cerca del Núcleo— y luego, en
# el anillo cinco, hay una celda con un recolector medio enterrado. Cambiar la regla por un asedio
# concreto es una recompensa; tenerla desde el minuto uno era un descuido.
#
# No tiene número que calibrar, y ésa es la razón de que pueda estar tan cerca del principio: no
# mueve la frontera, no afloja el caudal y no toca el reloj de la obra. Lo único que quita son
# clics.
def harvests(parcels):
    """Si la colonia tiene un recolector en pie."""
    return bool(_standing(parcels, HARVESTER))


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


def touching(parcels, x, y, key):
    """**Cuántos** edificios de esta clase hay pegados a (x, y), diagonales incluidas.

    La hermana de `adjacent` para lo que se suma. Existe desde que las cocheras se apilan: la
    pregunta dejó de ser «¿hay una?» y pasó a ser «¿cuántas?», y con un booleano el jugador podía
    rodear un taller de cocheras sin que la sexta hiciera nada — y sin que nada se lo dijera.
    """
    return sum(
        1 for parcel in _standing(parcels, key)
        if max(abs(parcel.x - x), abs(parcel.y - y)) == 1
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
    """Plazas que le añaden a este taller **sus** cocheras.

    Una por cochera, así que el tope son las ocho casillas de alrededor — el tope lo pone la
    geometría y no una cifra. Ver `GARAGE_SLOTS`.

    Y son las **suyas**: las que tienen esta parcela en `attached_to`, no las que tiene pegadas.
    Aquí se contaba por adyacencia, y con eso una cochera plantada en la esquina entre dos talleres
    se pagaba una vez y daba plaza a los dos — un multiplicador escondido para quien lo descubriera
    por accidente. Una cochera es parte de **un** taller; ver `models.Parcel.attached_to`.
    """
    if parcel is None or parcel.pk is None:
        return 0
    return GARAGE_SLOTS * sum(
        # **El nivel, no la unidad.** Una cochera de nivel 3 da tres plazas: la ampliación es la
        # única forma de comprar plazas cuando las ocho casillas de alrededor ya están puestas, que
        # es donde acaba toda colonia madura. Ver `0054_las_cocheras_se_amplian`.
        other.level for other in _standing(parcels, GARAGE)
        if other.attached_to_id == parcel.pk
    )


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
