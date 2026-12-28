"""Los edificios que no producen: qué hacen, y cuánto.

Ocho edificios que no encajan en «un edificio produce un recurso». Cinco ayudan a conquistar y
tres existen porque ahora hay tiempo de obra. Ninguno sube de nivel, así que su estrategia está en
**cuántos pones y dónde**, no en una curva.

Y ahora eso los distingue: los productores **sí** subieron de nivel, para que el botín tuviera dónde
caer. Estos se quedaron en uno, y no por simetría — cada número de aquí abajo tiene su invariante
escrito al lado, y subirlos rompería justo eso: el techo de la batería es un anillo exacto, el
la cochera se midió contra el borde del sector y
la cuadrilla única es el reloj del juego.

### Por qué están todos aquí y no repartidos

Cada uno entra en el motor por un solo sitio, como la batería en la defensa de la celda. Si cada
efecto viviera junto a su punto de entrada, la respuesta a «qué hace este edificio» estaría en seis archivos y nadie podría leer el
conjunto. Aquí se lee de arriba abajo, y los puntos de entrada solo llaman.

### Las cuatro reglas que cumplen todos

1. **Una ayuda no toma una celda: la hace más fácil.** No trabaja por ti y no captura.
2. **Lo que toca al enemigo es proporción; lo que toca tu bolsillo es suma.** La defensa de una
   celda es exponencial en el anillo, así que una ayuda absoluta contra el mapa lo es todo en el
   anillo 2 y nada en el 50.
3. **Efecto global, edificio único. Efecto local, repetible pero no apilable.** Sin niveles que
   limiten, la estrategia óptima de cualquier efecto acumulable sería poner quince.
4. **Todos consumen caudal.** Es lo que los convierte en una decisión: el margen que se comen es
   margen que no tienen los bancos, y menos bancos son talleres más lentos.
"""

from decimal import Decimal

from django.conf import settings

from .motor import poblacion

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
# El huerto al aire libre: solo daba raciones.
ORCHARD = 'huerto_exterior'
CONQUEST = (BATTERY, ARSENAL, BUNKER, WATCHTOWER, MAGAZINE, GARAGE)

# **Los retirados.** Siguen en el catálogo (quitarlos es una migración de datos, y puede haber
# colonias con alguno en pie), pero no se ofrecen ni se pueden construir. Búnker, arsenal y silo de
# cargas solo hacían algo en el tower defence, que ya no existe. El Silo de banco
# (`STORE`) y el recolector (`HARVESTER`) se quedaron sin función cuando las monedas de los bancos
# pasaron a ir solas a la cartera (#451): los que estén en pie se quedan. El huerto al aire libre
# (`ORCHARD`) solo daba comida, que ya no frena a los colonos (#465): los que estén en pie se quedan.
# La batería de sitio (`BATTERY`) solo ablandaba la conquista por espera, y la conquista ahora se
# juega (#530): las que estén en pie se quedan sin efecto.
RETIRED = (BATTERY, BUNKER, ARSENAL, MAGAZINE, STORE, HARVESTER, ORCHARD)
LOGISTICS = (CREW, STORE, PURIFIER, HARVESTER)
ALL = LOGISTICS + CONQUEST


# ── los números ──────────────────────────────────────────────────────────────

# Una grúa es una cuadrilla más. No acelera nada: **construye en paralelo**, que es lo único que
# de verdad afloja el cuello de botella cuando la cola es larga.
CREW_EACH = 1

# La depuradora baja el consumo de sus vecinos. Es el único multiplicador que la economía de caudal
# admite, y con él la forma de la ciudad importa por primera vez.
PURIFIER_RELIEF = Decimal('0.20')

# La vigía da una sonda más (ver `scout_slots`). Además, en las partidas sin niebla:
# ve siete celdas. No pelea y no baja nada: cero anillos. Lo que arregla es el único
# problema del mapa que hoy no tiene solución dentro del juego — hay **una** máquina por chasis y
# encontrarla es mirar debajo de cada piedra, que es la gracia la primera vez y un peaje la
# segunda. No quita la búsqueda: la convierte en una inversión.
WATCHTOWER_SIGHT = 7

# ── el silo de cargas ────────────────────────────────────────────────────────
#
# Retirado (ver `RETIRED`): los que queden en pie siguen llenándose, pero nada gasta las cargas.
MAGAZINE_HOURS = Decimal('4')
MAGAZINE_STOCK = 3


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

def is_support(blueprint):
    """Si este plano es uno de los ocho."""
    return blueprint is not None and blueprint.key in ALL


def _standing(parcels, key):
    """Las parcelas de esta clase que están **terminadas**. Una obra no hace nada todavía."""
    return [
        parcel for parcel in parcels
        if parcel.blueprint_id and parcel.blueprint.key == key and parcel.level >= 1
    ]


def crews(parcels, colonos):
    """Cuántas obras puede llevar la colonia a la vez: las de base, las de las grúas y las de los
    `colonos` llegados."""
    return (settings.GAME_CREWS + CREW_EACH * len(_standing(parcels, CREW))
            + poblacion.cuadrillas(colonos))


def scout_slots(parcels):
    """Cuántas sondas puede tener fuera la colonia a la vez: las de base y una por cada torre de
    vigía terminada. `parcels` son las del planeta que se mira."""
    return settings.GAME_SCOUT_SLOTS + len(_standing(parcels, WATCHTOWER))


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
        # es donde acaba toda colonia madura.
        other.level for other in _standing(parcels, GARAGE)
        if other.attached_to_id == parcel.pk
    )


def watchtowers(parcels):
    """Las vigías en pie, como pares (x, y). El cliente las usa para abrir la niebla."""
    return [(parcel.x, parcel.y) for parcel in _standing(parcels, WATCHTOWER)]
