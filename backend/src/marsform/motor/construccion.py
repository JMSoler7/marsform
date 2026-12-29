"""Las obras de construcción: levantar y subir.

(La conquista se juega: ver `muralla.py`.)

**Se construye y se mejora al momento**, en cuanto se paga. La excepción es un plano con
`build_seconds` —hoy solo el Puerto—, que deja una obra en marcha.

Aquí están las decisiones; cargar, cobrar, guardar y escribir las frases de error es cosa de las
vistas. La hora llega en `now`.

### Qué tienen que tener los objetos

* **La parcela:** `x`, `y`, `level`, `pending_level`, `ready_at`, `obra_segundos`, `blueprint`,
  `blueprint_id`, `attached_to` y `attached_to_id`.
* **El plano:** lo que pide `planos.py`, y además `key`, `kind`, `produces`, `unique`, `max_level`,
  `build_seconds` y los métodos `rate_at`, `upkeep_at` y `cost_at`.

`activas` son las parcelas **terminadas** de la colonia y `obras`, las que tienen una obra en marcha.

Levantar y subir se preguntan en dos pasos, porque entre medias la vista hace cosas suyas (elegir el
taller de una cochera, buscar el hueco de un edificio grande, cobrar el silo): primero
`puede_levantar` o `puede_subir`, y después `precio_de_levantar` o `precio_de_subir`.
"""

from datetime import timedelta
from decimal import Decimal
from typing import NamedTuple

from .. import support, terrain
from . import economia, planeta, poblacion
from .reservas import CLASES

ZERO = Decimal('0')

# La clave de `models.BuildingKind.SOLDIER`, que el motor no puede importar. Una prueba la vigila.
TALLER_KIND = 'soldier'
# El puerto es único como otros, pero al rechazar el segundo se dice con su frase.
PUERTO = 'puerto'

# Los tres que hacen que una colonia se sostenga sola, en el orden en el que se pueden construir: la
# placa no consume nada, el banco bebe luz y la fábrica de piezas es lo que el taller necesita para
# crecer. El cliente tiene su copia para el tutorial.
CHAIN = ('solar', 'banco', 'piezas')

# ── los motivos para decir que no ────────────────────────────────────────────

YA_CONSTRUIDA = 'ya_construida'
OBRA_EN_MARCHA = 'obra_en_marcha'
SUELO_CUBIERTO = 'suelo_cubierto'
PLANO_DESCONOCIDO = 'plano_desconocido'
YA_HAY_UNO = 'ya_hay_uno'
YA_HAY_PUERTO = 'ya_hay_puerto'
ES_UN_TALLER = 'es_un_taller'
ENTERRADO = 'enterrado'
SIN_APRENDER = 'sin_aprender'
RETIRADO = 'retirado'
SIN_CONSTRUCCION = 'sin_construccion'
NIVEL_MAXIMO = 'nivel_maximo'
SIN_DINERO = 'sin_dinero'
SIN_RESERVAS = 'sin_reservas'
SIN_CAUDAL = 'sin_caudal'
SIN_YACIMIENTO = 'sin_yacimiento'
SIN_UMBRAL = 'sin_umbral'


class Rechazo(NamedTuple):
    """Por qué no."""

    motivo: str
    # Lo que falta de cada recurso: por segundo con `SIN_CAUDAL`, en cantidad con `SIN_RESERVAS`.
    faltas: dict = None
    # Con `SIN_UMBRAL`, la `key` del umbral del planeta que falta cruzar.
    umbral: str = None


class Precio(NamedTuple):
    """Lo que hay que cobrar."""

    coste: dict


# ── una obra concreta ────────────────────────────────────────────────────────

def en_marcha(parcela):
    return parcela.ready_at is not None


def segundos_restantes(parcela, now):
    """Segundos que le quedan a la obra. Cero si no hay obra o si ya venció."""
    if not en_marcha(parcela):
        return 0
    return max(0, int((parcela.ready_at - now).total_seconds()))


def empezar(parcela, nivel, now, segundos):
    """Poner una obra en marcha hacia `nivel`."""
    parcela.pending_level = nivel
    parcela.obra_segundos = int(segundos)
    parcela.ready_at = now + timedelta(seconds=int(segundos))


def terminar(parcela):
    """Dar la obra por terminada.

    El silo no se toca: al construir ya está a cero, al subir de nivel lo que había sigue siendo
    suyo, y al mudarse el edificio llega con lo que llevaba dentro.
    """
    parcela.level = max(parcela.level, parcela.pending_level)
    parcela.pending_level = 0
    parcela.ready_at = None


def duracion_total(parcela):
    """Lo que dura entera la obra en marcha: lo que se apuntó al empezarla."""
    return parcela.obra_segundos or int(parcela.blueprint.build_seconds)


def consumo_pendiente(parcela):
    """El consumo que la obra va a añadir cuando termine, y que **ya se cobra**.

    No es sabor, es corrección. Si dos obras comprueban el margen por separado y las dos pasan, al
    terminar juntas la colonia queda en déficit — el único estado que la economía de caudal
    garantiza que no existe. Cobrando desde el primer minuto, `can_support` sigue diciendo la verdad
    sin necesidad de un sistema de reservas.

    Es una diferencia, así que sirve igual para las tres obras: al construir, el nivel actual es 0 y
    su consumo también, y sale el consumo entero.
    """
    if not en_marcha(parcela) or parcela.blueprint_id is None:
        return {}
    despues = parcela.blueprint.upkeep_at(parcela.pending_level)
    antes = parcela.blueprint.upkeep_at(parcela.level)
    delta = {}
    for recurso, cantidad in despues.items():
        extra = Decimal(cantidad) - Decimal(antes.get(recurso, ZERO))
        if extra > ZERO:
            delta[recurso] = extra
    return delta


def tiene_ya(parcelas, plano):
    """Si entre estas parcelas hay uno de estos, **contando las obras a medias**.

    Contar la obra es la mitad de la regla: sin eso se lanzan dos a la vez y cuando terminan hay
    dos, que es exactamente lo que `unique` viene a impedir.
    """
    return any(
        parcela.blueprint_id is not None and parcela.blueprint.key == plano.key
        and (parcela.level >= 1 or en_marcha(parcela))
        for parcela in parcelas
    )


def cabe_en(plano, yacimiento):
    """Si el suelo vale para este plano: una perforadora pide un yacimiento debajo."""
    return not plano.extrae_por_hora or yacimiento is not None


def falta_umbral(plano, estado):
    """La `key` del umbral que este plano pide y el planeta no ha cruzado, o `None`.

    `estado` es el del planeta (ver `motor.planeta`); sin él, ningún umbral está cruzado.
    """
    if not plano.pide_umbral:
        return None
    cruzados = planeta.cruzados(estado) if estado is not None else []
    if any(umbral['key'] == plano.pide_umbral for umbral in cruzados):
        return None
    return plano.pide_umbral


def puede_levantar(parcela, plano, *, activas, obras, sabe, yacimiento=None, estado=None):
    """Si en esta parcela se puede levantar este plano, sin mirar todavía el precio.

    `plano` es `None` si se ha pedido uno que no existe, y `sabe` dice si la colonia sabe
    construirlo (ver `Player.knows`).
    `yacimiento` es la clase que hay bajo la parcela (ver `terrain.yacimiento`), o `None`.
    `estado` es el del planeta, para los planos que piden un umbral cruzado.

    Devuelve un `Rechazo`, o `None` si se puede.
    """
    if parcela.level >= 1:
        return Rechazo(YA_CONSTRUIDA)
    if en_marcha(parcela):
        return Rechazo(OBRA_EN_MARCHA)
    # El patio de un edificio grande. Ver `Parcel.covered`.
    if parcela.attached_to_id is not None and parcela.blueprint_id is None:
        return Rechazo(SUELO_CUBIERTO)
    if plano is None:
        return Rechazo(PLANO_DESCONOCIDO)
    if not cabe_en(plano, yacimiento):
        return Rechazo(SIN_YACIMIENTO)
    if umbral := falta_umbral(plano, estado):
        return Rechazo(SIN_UMBRAL, umbral=umbral)
    if plano.unique and tiene_ya([*activas, *obras], plano):
        return Rechazo(YA_HAY_PUERTO if plano.key == PUERTO else YA_HAY_UNO)
    # Un taller no se construye: se encuentra. Y lo mismo lo que está enterrado.
    if plano.kind == TALLER_KIND:
        return Rechazo(ES_UN_TALLER)
    if plano.key in terrain.buried_keys():
        return Rechazo(ENTERRADO)
    if not sabe:
        return Rechazo(SIN_APRENDER)
    if plano.key in support.RETIRED:
        return Rechazo(RETIRADO)
    return None


def huella(parcela, lado, parcelas, origen):
    """Las **otras** celdas que ocuparía un edificio de `lado`×`lado` con la esquina en `parcela`, o
    `None` si no cabe.

    `parcelas` son las de la colonia, y `origen`, la celda del Núcleo. Crece hacia la derecha y
    hacia abajo. Cada celda tiene que ser de la colonia, estar vacía y sin obra, no ser el Núcleo y
    no ser ya el patio de otro edificio.
    """
    filas = {(celda.x, celda.y): celda for celda in parcelas}
    suelo = []
    for dx in range(lado):
        for dy in range(lado):
            if dx == 0 and dy == 0:
                continue
            cual = (parcela.x + dx, parcela.y + dy)
            fila = filas.get(cual)
            if (fila is None or cual == origen or fila.level >= 1 or en_marcha(fila)
                    or (fila.attached_to_id is not None and fila.blueprint_id is None)):
                return None
            suelo.append(fila)
    return suelo


def reservas_que_faltan(coste, existencias):
    """Cuánto falta de cada reserva para pagar `coste`. Vacío si alcanza."""
    faltas = {}
    for clase in CLASES:
        falta = Decimal(coste.get(clase, 0)) - Decimal((existencias or {}).get(clase, 0))
        if falta > ZERO:
            faltas[clase] = falta
    return faltas


def _precio(coste, *, monedas, existencias, margen, consumo, aporte):
    """El precio, si hay con qué pagarlo y la colonia puede sostener lo que la obra añade."""
    if monedas < Decimal(coste.get(economia.MONEY, 0)):
        return Rechazo(SIN_DINERO)
    if faltan := reservas_que_faltan(coste, existencias):
        return Rechazo(SIN_RESERVAS, faltan)
    puede, faltas = economia.can_support(margen, consumo, credit=aporte)
    if not puede:
        return Rechazo(SIN_CAUDAL, faltas)
    return Precio(coste)


def coste_de_levantar(plano, ya_hay=0):
    """Lo que cuesta levantarlo. El módulo de vivienda se encarece con cada uno que ya hay: `ya_hay`
    son los del planeta, en pie o en obra (ver `poblacion.precio_de_modulo`)."""
    coste = plano.cost_at(0)
    if plano.key == poblacion.VIVIENDA:
        return poblacion.precio_de_modulo(coste, ya_hay)
    return coste


def precio_de_levantar(plano, *, monedas, margen, existencias=None, ya_hay=0):
    """Devuelve un `Precio` o un `Rechazo`. `margen` es lo que da `economia.headroom`, y
    `existencias`, lo que hay de cada reserva.

    **Energía y componentes no se pagan: se sostienen.** Un edificio que consumiría más de lo que
    la colonia produce no se levanta. Se cuenta también lo que **aporta**: un pozo bebe luz y da
    agua, así que preguntar solo por el consumo diría que no cabe cuando sí cabe.
    """
    return _precio(
        coste_de_levantar(plano, ya_hay), monedas=monedas, existencias=existencias, margen=margen,
        consumo=plano.upkeep_at(1),
        aporte={plano.produces: plano.rate_at(1)} if plano.produces else None,
    )


def puede_subir(parcela):
    """Si este edificio puede subir de nivel, sin mirar todavía el precio."""
    if parcela.level < 1 or parcela.blueprint_id is None:
        return Rechazo(SIN_CONSTRUCCION)
    if parcela.level >= parcela.blueprint.max_level:
        return Rechazo(NIVEL_MAXIMO)
    if en_marcha(parcela):
        return Rechazo(OBRA_EN_MARCHA)
    return None


def precio_de_subir(parcela, *, monedas, margen, existencias=None):
    """Devuelve un `Precio` o un `Rechazo`.

    Lo que pasa por el caudal es la **diferencia** entre niveles, porque el consumo de ahora ya
    está contado en el margen.
    """
    plano, nivel = parcela.blueprint, parcela.level
    despues, antes = plano.upkeep_at(nivel + 1), plano.upkeep_at(nivel)
    consumo = {
        recurso: Decimal(despues.get(recurso, 0)) - Decimal(antes.get(recurso, 0))
        for recurso in set(despues) | set(antes)
    }
    aporte = (
        {plano.produces: plano.rate_at(nivel + 1) - plano.rate_at(nivel)}
        if plano.produces else None
    )
    return _precio(
        plano.cost_at(nivel), monedas=monedas, existencias=existencias, margen=margen,
        consumo=consumo, aporte=aporte)


def levantar(parcela, plano, *, anfitrion=None, now, instantanea=False):
    """Levantar `plano` en la parcela. Ya preguntado y cobrado.

    `anfitrion` es el taller del que pasa a ser parte una cochera. El edificio está en el acto,
    salvo que el plano tenga `build_seconds`: entonces no existe hasta que la obra termina (nivel 0).
    `instantanea` es la obra de depuración, que tampoco espera a ésos.
    """
    parcela.blueprint = plano
    # La pertenencia se decide al comprar, no al terminar.
    parcela.attached_to = anfitrion
    segundos = int(plano.build_seconds)
    if instantanea or segundos <= 0:
        parcela.level = 1
    else:
        empezar(parcela, 1, now, segundos)


def subir(parcela):
    """Subir un nivel, en el acto. Ya preguntado y cobrado."""
    parcela.level += 1
