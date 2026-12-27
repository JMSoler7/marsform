"""Qué puede hacer la colonia **ahora mismo** (`docs/diseno.md` §9: «al volver siempre hay algo que
decidir»).

No hay reglas propias: cada opción se pregunta a la misma función que valida la orden
(`construccion`, `apertura`, `niebla`), y solo sale si la orden se aceptaría en este momento.

### Qué tienen que tener los objetos

* **La colonia:** ver `Colonia`.
* **La parcela:** lo que piden `construccion.py` y `talleres.py`, y además `stored`.
* **El plano:** lo que pide `construccion.py`, y además `footprint` y `sube_techo`.
* **La máquina:** lo que pide `apertura.py`.
"""

from dataclasses import dataclass, field
from decimal import Decimal
from typing import NamedTuple

from .. import support, terrain
from . import apertura, construccion, economia, niebla, planeta, talleres

COBRAR = 'cobrar'
CONSTRUIR = 'construir'
SUBIR = 'subir'
CONQUISTAR = 'conquistar'
RECONOCER = 'reconocer'
ALMACEN = 'almacen'

# Con un sobrante de este caudal de tantas veces lo que da un productor de nivel 1, no se recomienda
# ni levantar ni subir otro. Solo cambia lo que se señala: la orden se sigue aceptando.
SOBRA_DESDE = 5

# La serie del taller de partida que da la tercera plaza (ver `catalogo/chasis.json`). Mientras no
# llegue a ella, su ascenso se señala antes que otro más barato.
TRIPODE = 'raso'
SERIE_TERCERA_PLAZA = 3

VECINAS = tuple((dx, dy) for dx in (-1, 0, 1) for dy in (-1, 0, 1) if dx or dy)


@dataclass
class Colonia:
    """Lo que hay que saber de una colonia para decir qué puede hacer."""

    # Todas sus celdas, con edificio o sin él; las terminadas y las que tienen obra.
    parcelas: list
    activas: list
    obras: list
    maquinas: list
    # Cuántos frentes de conquista tiene abiertos.
    frentes: int
    colonos: int
    monedas: Decimal
    margen: dict
    existencias: dict
    semilla: int
    # El estado del planeta.
    estado: object = None
    # El cuerpo del planeta, que dice hasta dónde llega el sector.
    cuerpo: str = planeta.MARTE
    # Las celdas con una obra de conquista abierta.
    en_obra: set = field(default_factory=set)
    # Las reconocidas (`None` si la partida no tiene niebla) y a las que va ya un explorador.
    reconocidas: set = None
    explorando: set = field(default_factory=set)
    # Los nombres de las reservas que están en el techo.
    llenas: list = field(default_factory=list)
    # Si la subvención del Núcleo está en su tope y ya no crece.
    subvencion_llena: bool = False

    def celdas(self):
        return {(p.x, p.y) for p in self.parcelas}


class Opcion(NamedTuple):
    """Algo que se puede hacer, y dónde."""

    tipo: str
    # La celda a la que ir. `None` al cobrar, que no lleva a ninguna, y en los almacenes llenos, que
    # llevan al catálogo.
    x: int = None
    y: int = None
    # La `key` del plano del que se habla.
    plano: str = None
    # Cuántas hay de esta clase: silos llenos, planos que construir, edificios que subir, celdas o
    # almacenes.
    cuantas: int = 1
    # Los nombres de las reservas llenas.
    reservas: tuple = ()


def _huecos(parcela, plano, colonia, origen):
    """Si, además de `construccion.puede_levantar`, el plano tiene sitio en esta parcela."""
    if plano.key == support.GARAGE and isinstance(
            talleres.anfitrion_de_cochera(parcela, colonia.activas), talleres.Rechazo):
        return False
    lado = int(plano.footprint or 1)
    return lado <= 1 or construccion.huella(parcela, lado, colonia.parcelas, origen) is not None


def _sobra(colonia, plano):
    """Si el plano da un caudal (luz o componentes) del que ya sobra de largo."""
    if plano.produces not in economia.FLOWS:
        return False
    return colonia.margen.get(plano.produces, 0) >= SOBRA_DESDE * plano.rate_at(1)


def cobrar(colonia):
    """Los silos llenos (bancos y subvención del Núcleo), o `None`. No señala celda: se cobran todos
    a la vez. Con un recolector en pie no hay nada que cobrar.
    """
    if support.harvests(colonia.activas):
        return None
    llenos = sum(economia.banco_lleno(p, colonia.activas) for p in colonia.activas)
    llenos += colonia.subvencion_llena
    return Opcion(COBRAR, cuantas=llenos) if llenos else None


def _faltan_para_el_hito(colonia):
    """Los parámetros que el próximo hito pide, aún no alcanzados, y que nada de la colonia sube, ni
    en pie ni en obra. El próximo hito es el primero del cuerpo sin conseguir.
    """
    estado = colonia.estado
    if estado is None:
        return set()
    conseguidos = planeta.cruzados(estado)
    siguiente = next(
        (u for u in planeta.reglas(estado)['umbrales'] if u not in conseguidos), None)
    if siguiente is None:
        return set()
    suben = set()
    for parcela in colonia.parcelas:
        if parcela.blueprint:
            suben.update(parcela.blueprint.aporte_planeta or ())
    return {
        key for key, minimo in siguiente['minimos'].items()
        if getattr(estado, key) < minimo and key not in suben}


def construir(colonia, planos, *, sabe, yacimiento_en, ajustes):
    """Lo que se puede levantar ya en algún solar, o `None`.

    Señala antes un plano del que no haya ninguno y, entre iguales, el más barato. Por delante de
    todo va el terraformador que sube lo que pide el próximo hito (`docs/diseno.md` §3), mientras
    la colonia no tenga, ni en pie ni en obra, nada que lo suba. No cuenta los productores de lo
    que ya sobra.
    """
    solares = sorted(
        (p for p in colonia.parcelas if p.level < 1 and not construccion.en_marcha(p)),
        key=lambda p: (terrain.cell_ring(p.x, p.y), p.x, p.y))
    tiene = {p.blueprint.key for p in colonia.parcelas if p.blueprint}
    faltan = _faltan_para_el_hito(colonia)
    posibles = []
    for plano in planos:
        if _sobra(colonia, plano):
            continue
        precio = construccion.precio_de_levantar(
            plano, monedas=colonia.monedas, margen=colonia.margen, existencias=colonia.existencias)
        if isinstance(precio, construccion.Rechazo):
            continue
        for parcela in solares:
            rechazo = construccion.puede_levantar(
                parcela, plano, activas=colonia.activas, obras=colonia.obras, sabe=sabe(plano),
                yacimiento=yacimiento_en(parcela.x, parcela.y), estado=colonia.estado,
                colonos=colonia.colonos)
            if rechazo is None and _huecos(parcela, plano, colonia, tuple(ajustes.GAME_ORIGIN)):
                posibles.append((
                    faltan.isdisjoint(plano.aporte_planeta or ()),
                    plano.key in tiene, Decimal(precio.coste.get(economia.MONEY, 0)), plano.key,
                    plano, parcela))
                break
    if not posibles:
        return None
    *_, plano, parcela = min(posibles, key=lambda uno: uno[:4])
    return Opcion(CONSTRUIR, parcela.x, parcela.y, plano.key, len(posibles))


def _da_plaza(parcela):
    """Si subir este edificio acerca la tercera plaza del Trípode."""
    return parcela.blueprint.key == TRIPODE and parcela.level < SERIE_TERCERA_PLAZA


def subir(colonia):
    """Un ascenso que se puede pagar y sostener, o `None`. No cuenta los productores de lo que ya
    sobra.

    Señala el del taller del Trípode mientras no tenga la tercera plaza (`docs/diseno.md` §9) y, si
    no, el más barato.
    """
    posibles = []
    for parcela in colonia.activas:
        if _sobra(colonia, parcela.blueprint):
            continue
        if construccion.puede_subir(
                parcela, activas=colonia.activas, obras=colonia.obras, colonos=colonia.colonos):
            continue
        # La orden de subir recoge antes lo que el edificio tenga guardado, y con eso se paga.
        guardado = parcela.stored if parcela.blueprint.produces == economia.MONEY else 0
        precio = construccion.precio_de_subir(
            parcela, monedas=colonia.monedas + guardado, margen=colonia.margen,
            existencias=colonia.existencias)
        if isinstance(precio, construccion.Rechazo):
            continue
        posibles.append((
            not _da_plaza(parcela), Decimal(precio.coste.get(economia.MONEY, 0)), parcela.x, parcela.y,
            parcela))
    if not posibles:
        return None
    *_, parcela = min(posibles, key=lambda uno: uno[:4])
    return Opcion(
        SUBIR, parcela.x, parcela.y, parcela.blueprint.key, len(posibles))


def conquistar(colonia, *, planos, sabe, en_niebla, defensa_en, now, ajustes):
    """Las celdas en las que hoy se puede abrir una obra.

    Señala la más blanda de las que guardan un chasis que la colonia aún no tiene y, si no hay
    ninguna, la más blanda de todas.
    """
    faltan = {
        plano.key for plano in planos
        if plano.kind == talleres.TALLER_KIND and not sabe(plano)}
    tomadas = colonia.celdas()
    frontera = {(x + dx, y + dy) for x, y in tomadas for dx, dy in VECINAS} - tomadas
    posibles = []
    for x, y in frontera:
        if (x, y) == tuple(ajustes.GAME_ORIGIN) or not terrain.in_world(x, y, colonia.cuerpo):
            continue
        defensa = defensa_en(x, y)
        abierta = apertura.abrir(
            x, y, maquinas=colonia.maquinas, frentes=colonia.frentes, colonia=tomadas,
            parcelas=colonia.activas, semilla=colonia.semilla,
            mirar_celda=lambda: apertura.Celda(
                tomada=False, con_obra=(x, y) in colonia.en_obra, defensa=defensa),
            now=now, ajustes=ajustes, estado=colonia.estado, en_niebla=en_niebla(x, y))
        if isinstance(abierta, apertura.Apertura):
            posibles.append(
                (terrain.cache_key(x, y, colonia.semilla) not in faltan, defensa, x, y))
    if not posibles:
        return None
    *_, x, y = min(posibles)
    return Opcion(CONQUISTAR, x, y, cuantas=len(posibles))


def reconocer(colonia, *, now, ajustes):
    """Las celdas a las que se puede mandar un explorador. Señala la que antes vuelve."""
    if colonia.reconocidas is None:
        return None
    origen = tuple(ajustes.GAME_ORIGIN)
    # Lo que puede tocar una celda conocida: lo reconocido y lo que se ve desde el primer día.
    alcance = ajustes.GAME_NIEBLA_VECINAS
    vistas = set(colonia.reconocidas)
    for mx, my in (origen, niebla.celda_de_aterrizaje(ajustes=ajustes)):
        vistas.update(
            (mx + dx, my + dy)
            for dx in range(-alcance, alcance + 1) for dy in range(-alcance, alcance + 1))
    tomadas = colonia.celdas()
    posibles = []
    for x, y in {(x + dx, y + dy) for x, y in vistas for dx, dy in VECINAS}:
        if (x, y) == origen or not terrain.in_world(x, y, colonia.cuerpo):
            continue
        salida = niebla.reconocer(
            x, y, reconocidas=colonia.reconocidas, en_camino=colonia.explorando,
            plazas=support.scout_slots(colonia.activas), colonia=tomadas, now=now, ajustes=ajustes)
        if isinstance(salida, niebla.Salida):
            posibles.append((salida.vuelve_en, terrain.cell_ring(x, y), x, y))
    if not posibles:
        return None
    *_, x, y = min(posibles)
    return Opcion(RECONOCER, x, y, cuantas=len(posibles))


def almacen(colonia, planos):
    """Las reservas llenas, o `None`. No señala celda: el techo se sube levantando otra nave de
    acopio, así que lleva a su plano en el catálogo.
    """
    if not colonia.llenas:
        return None
    plano = next((p for p in planos if p.sube_techo), None)
    return Opcion(
        ALMACEN,
        plano=plano.key if plano else None,
        cuantas=len(colonia.llenas),
        reservas=tuple(colonia.llenas),
    )


def _una_obra(colonia, planos, levantar, ascenso):
    """Construir y subir comparten un hueco: cuál de las dos opciones sale, o `None`.

    Construir, si es el terraformador que pide el próximo hito; si no, subir, si acerca la tercera
    plaza del Trípode; y si no, construir, o subir cuando no hay qué construir.
    """
    if levantar and ascenso:
        plano = next(p for p in planos if p.key == levantar.plano)
        del_hito = not _faltan_para_el_hito(colonia).isdisjoint(plano.aporte_planeta or ())
        if not del_hito and any(
                _da_plaza(p) for p in colonia.activas if (p.x, p.y) == (ascenso.x, ascenso.y)):
            return ascenso
    return levantar or ascenso


def opciones(colonia, *, planos, sabe, yacimiento_en, en_niebla, defensa_en, now, ajustes):
    """Todo lo que se puede hacer ahora, como lista de `Opcion`. Vacía si no hay nada.

    El orden es el de la pantalla, que solo enseña las primeras: conquistar, reconocer, cobrar, una
    obra (construir o subir, nunca las dos) y el almacén.

    `planos` es el catálogo; `sabe(plano)`, si la colonia sabe construirlo; y las tres funciones de
    `(x, y)` dicen qué yacimiento hay, si está en la niebla y qué defensa tiene ahora.
    """
    posibles = (
        conquistar(
            colonia, planos=planos, sabe=sabe, en_niebla=en_niebla, defensa_en=defensa_en, now=now,
            ajustes=ajustes),
        reconocer(colonia, now=now, ajustes=ajustes),
        cobrar(colonia),
        _una_obra(
            colonia, planos,
            construir(colonia, planos, sabe=sabe, yacimiento_en=yacimiento_en, ajustes=ajustes),
            subir(colonia)),
        almacen(colonia, planos),
    )
    return [una for una in posibles if una is not None]


class Pendiente(NamedTuple):
    """Algo en marcha y lo que le queda."""

    segundos: int
    tipo: str
    x: int
    y: int


def proximo(en_marcha):
    """Lo primero que va a acabar de una lista de `Pendiente`, o `None` si no hay nada en marcha."""
    return min(en_marcha, default=None)
