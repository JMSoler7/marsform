"""Las obras de construcción: levantar, subir, cancelar y acelerar.

(La conquista se juega: ver `muralla.py`.)

Aquí están las decisiones; cargar, cobrar, guardar y escribir las frases de error es cosa de las
vistas. Las cifras de configuración llegan en `ajustes`, un objeto con las `GAME_*`, y la hora en
`now`.

### Qué tienen que tener los objetos

* **La parcela:** `x`, `y`, `level`, `pending_level`, `ready_at`, `obra_segundos`, `obra_coste`,
  `blueprint`, `blueprint_id`, `attached_to` y
  `attached_to_id`.
* **El plano:** lo que pide `planos.py`, y además `key`, `kind`, `produces`, `unique`, `max_level`
  y los métodos `rate_at`, `upkeep_at` y `cost_at`.

`activas` son las parcelas **terminadas** de la colonia, `obras`, las que tienen una obra en marcha, y
`colonos`, los que han llegado a los módulos (ponen cuadrillas, ver `support.crews`).

Levantar y subir se preguntan en dos pasos, porque entre medias la vista hace cosas suyas (elegir el
taller de una cochera, buscar el hueco de un edificio grande, cobrar el silo): primero
`puede_levantar` o `puede_subir`, y después `precio_de_levantar` o `precio_de_subir`.
"""

from datetime import timedelta
from decimal import ROUND_UP, Decimal
from typing import NamedTuple

from .. import support, terrain
from . import economia, planeta, planos, poblacion
from .reservas import CLASES

ZERO = Decimal('0')
WHOLE = Decimal('1')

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
SIN_CUADRILLA = 'sin_cuadrilla'
ES_UN_TALLER = 'es_un_taller'
ENTERRADO = 'enterrado'
SIN_APRENDER = 'sin_aprender'
RETIRADO = 'retirado'
SIN_CONSTRUCCION = 'sin_construccion'
NIVEL_MAXIMO = 'nivel_maximo'
SIN_DINERO = 'sin_dinero'
SIN_RESERVAS = 'sin_reservas'
SIN_CAUDAL = 'sin_caudal'
SIN_OBRA = 'sin_obra'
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


def aprendiendo(parcels, owned, ajustes):
    """Si la colonia está todavía en el tutorial: le falta un eslabón de la cadena (`CHAIN`) y
    tiene como mucho `GAME_APERTURA_CELDAS` celdas."""
    standing = {
        parcel.blueprint.key for parcel in parcels
        if parcel.blueprint_id and parcel.level >= 1
    }
    return bool(set(CHAIN) - standing) and owned <= ajustes.GAME_APERTURA_CELDAS


def opening_build(seconds, parcels, owned, ajustes):
    """Lo que tarda una obra de construcción: cero mientras la colonia está aprendiendo, para que el
    tutorial no sea mirar barras."""
    return 0 if aprendiendo(parcels, owned, ajustes) else int(seconds)


def opening_upgrade(seconds, owned, post, level, ajustes):
    """Cero para el primer ascenso de un taller en la apertura, que es el último paso del tutorial
    y llega con la cadena ya montada."""
    if post and int(level) == 1 and owned <= ajustes.GAME_APERTURA_CELDAS:
        return 0
    return int(seconds)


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


def duracion_total(parcela, *, ajustes):
    """Lo que dura entera la obra en marcha.

    Es lo que se apuntó al empezarla: las celdas de la colonia cambian mientras tanto, así que no
    se puede volver a calcular. Las obras empezadas antes de apuntarlo tenían los tiempos cortos.
    """
    return parcela.obra_segundos or planos.build_time(
        parcela.blueprint, parcela.level, crecimiento=ajustes.GAME_BUILD_GROWTH)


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


def precio_de_acelerar(parcela, now, *, ajustes):
    """Lo que cuesta terminar la obra ahora mismo, en monedas.

    Lo que queda de obra, en proporción del coste en monedas de lo que se está construyendo, por
    `GAME_RUSH_FACTOR`. **Mal precio a propósito**: es una salida de emergencia y un sumidero de
    dinero, no una costumbre. Y escala solo, porque se mide contra el coste del propio edificio.
    """
    quedan = segundos_restantes(parcela, now)
    if not quedan or parcela.blueprint_id is None:
        return ZERO
    total = max(1, duracion_total(parcela, ajustes=ajustes))
    monedas = Decimal(parcela.blueprint.cost_at(parcela.level).get(economia.MONEY, ZERO))
    parte = Decimal(quedan) / Decimal(total)
    return (monedas * parte * ajustes.GAME_RUSH_FACTOR).quantize(WHOLE, rounding=ROUND_UP)


# ── levantar y subir ─────────────────────────────────────────────────────────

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


def sin_cuadrilla(activas, obras, colonos):
    """Si todas las cuadrillas están ocupadas."""
    return len(obras) >= support.crews(activas, colonos)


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


def puede_levantar(parcela, plano, *, activas, obras, sabe, instantanea=False, yacimiento=None,
                   estado=None, colonos=0):
    """Si en esta parcela se puede levantar este plano, sin mirar todavía el precio.

    `plano` es `None` si se ha pedido uno que no existe, y `sabe` dice si la colonia sabe
    construirlo (ver `Player.knows`). `instantanea` es la obra de depuración, que no usa cuadrilla.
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
    if not instantanea and sin_cuadrilla(activas, obras, colonos):
        return Rechazo(SIN_CUADRILLA)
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


def puede_subir(parcela, *, activas, obras, instantanea=False, colonos=0):
    """Si este edificio puede subir de nivel, sin mirar todavía el precio."""
    if parcela.level < 1 or parcela.blueprint_id is None:
        return Rechazo(SIN_CONSTRUCCION)
    if parcela.level >= parcela.blueprint.max_level:
        return Rechazo(NIVEL_MAXIMO)
    if en_marcha(parcela):
        return Rechazo(OBRA_EN_MARCHA)
    if not instantanea and sin_cuadrilla(activas, obras, colonos):
        return Rechazo(SIN_CUADRILLA)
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


def levantar(parcela, plano, *, anfitrion=None, activas, celdas, now, instantanea=False, ajustes,
             estado=None, pagado=None):
    """Empezar a levantar `plano` en la parcela. Ya preguntado y cobrado.

    `anfitrion` es el taller del que pasa a ser parte una cochera, y `celdas`, cuántas tiene la
    colonia. El edificio no existe hasta que la obra termina (nivel 0), salvo en la apertura, donde
    es instantánea: ver `opening_build`. `estado` es el del planeta, que puede acortar la
    obra (ver `planeta.factor_obras`). `pagado` es lo que se ha cobrado, que se apunta para
    devolver eso mismo si se cancela.
    """
    parcela.blueprint = plano
    parcela.obra_coste = (
        None if pagado is None else {clave: str(cuanto) for clave, cuanto in pagado.items()})
    # La pertenencia se decide al comprar, no al terminar.
    parcela.attached_to = anfitrion
    segundos = opening_build(
        planos.tiempo_de_obra(
            plano, 0, anillo=terrain.cell_ring(parcela.x, parcela.y), celdas=celdas,
            ajustes=ajustes),
        activas, celdas, ajustes)
    segundos = planeta.segundos_de_obra(segundos, planeta.factor_obras(estado))
    if instantanea or segundos <= 0:
        parcela.level = 1
    else:
        empezar(parcela, 1, now, segundos)


def subir(parcela, *, celdas, now, instantanea=False, ajustes, estado=None):
    """Empezar a subir un nivel. Ya preguntado y cobrado.

    El edificio **sigue funcionando mientras sube**: el nivel no se toca hasta que la obra acaba.
    El primer ascenso de un taller en la apertura es instantáneo: ver `opening_upgrade`.
    """
    plano = parcela.blueprint
    segundos = opening_upgrade(
        planos.tiempo_de_obra(
            plano, parcela.level, anillo=terrain.cell_ring(parcela.x, parcela.y), celdas=celdas,
            ajustes=ajustes),
        celdas, plano.kind == TALLER_KIND, parcela.level, ajustes)
    segundos = planeta.segundos_de_obra(segundos, planeta.factor_obras(estado))
    if instantanea or segundos <= 0:
        parcela.level += 1
    else:
        empezar(parcela, parcela.level + 1, now, segundos)


# ── parar y acelerar ─────────────────────────────────────────────────────────

class Devolucion(NamedTuple):
    """Lo que hay que devolver al cancelar."""

    recursos: dict


def cancelar(parcela, *, ya_hay=0):
    """Parar la obra. Devuelve una `Devolucion` con lo pagado entero, o un `Rechazo`.

    No hay nada que ganar empezando una obra y cancelándola, así que cobrar por ello sería cobrar
    por un error de clic. Lo que sí se pierde es el tiempo que llevaba.

    Al levantar se devuelve lo que se apuntó al empezar: el precio del módulo de vivienda cambia con
    los que se levanten o se cancelen después. Las obras empezadas antes de apuntarlo se calculan
    con `ya_hay`, los **otros** módulos del planeta (ver `coste_de_levantar`).
    """
    if not en_marcha(parcela):
        return Rechazo(SIN_OBRA)
    if parcela.level >= 1:
        recursos = parcela.blueprint.cost_at(parcela.level)
    elif parcela.obra_coste is not None:
        recursos = {clave: Decimal(cuanto) for clave, cuanto in parcela.obra_coste.items()}
    else:
        recursos = coste_de_levantar(parcela.blueprint, ya_hay)
    parcela.ready_at = None
    parcela.pending_level = 0
    # Si lo que se cancela es un edificio que todavía no existía, la parcela vuelve a estar vacía.
    # Y si era una cochera, deja de pertenecer a su taller.
    if parcela.level < 1:
        parcela.blueprint = None
        parcela.attached_to = None
        parcela.mejora = ''
    return Devolucion(recursos)


def acelerar(parcela, *, monedas, now, ajustes):
    """Terminar la obra ya, si hay con qué pagarlo. Devuelve un `Precio` o un `Rechazo`."""
    if not en_marcha(parcela):
        return Rechazo(SIN_OBRA)
    precio = precio_de_acelerar(parcela, now, ajustes=ajustes)
    if monedas < precio:
        return Rechazo(SIN_DINERO)
    terminar(parcela)
    return Precio({economia.MONEY: precio})
