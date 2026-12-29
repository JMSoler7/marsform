"""Los edificios que no producen: qué hacen, y cuánto.

Ocho edificios que no encajan en «un edificio produce un recurso». Varios venían de la conquista y
otros ayudan a la colonia. Ninguno sube de nivel salvo la cochera, así que su
estrategia está en **cuántos pones y dónde**, no en una curva.

### Por qué están todos aquí y no repartidos

Cada uno entra en el motor por un solo sitio, como la cochera en los autómatas de su taller. Si cada
efecto viviera junto a su punto de entrada, la respuesta a «qué hace este edificio» estaría en seis archivos y nadie podría leer el
conjunto. Aquí se lee de arriba abajo, y los puntos de entrada solo llaman.

### Las cuatro reglas que cumplen todos

1. **Una ayuda no toma una celda.** La conquista se juega (`motor.muralla`).
2. **Lo que toca al enemigo es proporción; lo que toca tu bolsillo es suma.** La defensa de una
   celda es exponencial en el anillo, así que una ayuda absoluta contra el mapa lo es todo en el
   anillo 2 y nada en el 50.
3. **Efecto global, edificio único. Efecto local, repetible pero no apilable.** Sin niveles que
   limiten, la estrategia óptima de cualquier efecto acumulable sería poner quince.
4. **Todos consumen caudal.** Es lo que los convierte en una decisión: el margen que se comen es
   margen que no tienen los bancos, y menos bancos son talleres más lentos.
"""

from decimal import Decimal

from .motor import planeta, poblacion

# ── quién es quién ───────────────────────────────────────────────────────────

# Los de apoyo. No ayudan a conquistar.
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
# La batería de sitio (`BATTERY`) solo abarataba las obras de conquista, que se han ido con la
# conquista jugada (#488, #530): las que estén en pie se quedan sin efecto.
RETIRED = (BATTERY, BUNKER, ARSENAL, MAGAZINE, STORE, HARVESTER, ORCHARD)
LOGISTICS = (CREW, STORE, PURIFIER, HARVESTER)
ALL = LOGISTICS + CONQUEST


# ── los números ──────────────────────────────────────────────────────────────

# La grúa y los colonos reparan: acortan lo que duran las averías. Cada grúa y cada mecánico
# (ver `motor.poblacion.mecanicos`) multiplican la duración, y entre todo no baja del suelo.
# Cifras puestas a ojo.
GRUA_REPARA = Decimal('0.85')
MECANICO_REPARA = Decimal('0.9')
SUELO_DE_AVERIA = Decimal('0.4')

# La depuradora baja el consumo de sus vecinos. Es el único multiplicador que la economía de caudal
# admite, y con él la forma de la ciudad importa por primera vez.
PURIFIER_RELIEF = Decimal('0.20')

# La vigía despeja la niebla a `motor.niebla.ALCANCE_DE_VIGIA` pasos. En las partidas sin niebla,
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


# Hasta qué nivel se amplía una cochera: el `max_level` de su plano.
GARAGE_LEVELS = 5

# ── la cochera ───────────────────────────────────────────────────────────────
#
# **No da autómatas: da una mejora a todos los de su taller** (#704). El número lo da el nivel del
# taller. Cada cochera lleva una mejora (`Parcel.mejora`), que se elige y se cambia desde su ficha;
# su fuerza la da el nivel de la cochera, y cada mejora va una vez por taller. Cuáles hay, cuánto dan
# y a qué chasis sirven, en `catalogo/muralla.json`.
#
# **Y es de un taller, no de los que tenga al lado.** La cochera se adhiere al construirla y guarda a
# quién (`models.Parcel.attached_to`). Se puede cambiar de taller desde su ficha, y en el mapa se ve
# por dónde va la rampa.

def is_support(blueprint):
    """Si este plano es uno de los ocho."""
    return blueprint is not None and blueprint.key in ALL


def _standing(parcels, key):
    """Las parcelas de esta clase que están **terminadas**. Una obra no hace nada todavía."""
    return [
        parcel for parcel in parcels
        if parcel.blueprint_id and parcel.blueprint.key == key and parcel.level >= 1
    ]


def factor_averias(parcels, colonos, estado=None):
    """Por cuánto se multiplica lo que dura una avería: las grúas en pie, los mecánicos que forman
    los `colonos` llegados y los umbrales cruzados del planeta (`estado`)."""
    factor = (GRUA_REPARA ** len(_standing(parcels, CREW))
              * MECANICO_REPARA ** poblacion.mecanicos(colonos)
              * planeta.factor_averias(estado))
    return max(SUELO_DE_AVERIA, factor)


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


def mejoras(parcel, parcels):
    """Las mejoras que **sus** cocheras terminadas dan a este taller: `{key: nivel}`.

    Son las que tienen esta parcela en `attached_to`, no las que tiene pegadas.
    """
    if parcel is None or parcel.pk is None:
        return {}
    return {
        other.mejora: other.level for other in _standing(parcels, GARAGE)
        if other.attached_to_id == parcel.pk and other.mejora
    }


def watchtowers(parcels):
    """Las vigías en pie, como pares (x, y). Despejan la niebla (ver `motor.niebla`)."""
    return [(parcel.x, parcel.y) for parcel in _standing(parcels, WATCHTOWER)]
