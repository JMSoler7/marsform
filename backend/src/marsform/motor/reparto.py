"""El reparto de la brigada entre obras: cuántas máquinas van a cada sitio.

Aquí están las **decisiones**; cargar, crear y borrar las filas y escribir las frases de error es
cosa de las vistas. Abrir una obra, con su cuadrilla, está en `apertura.py`.

Una **máquina** es un taller, como en `apertura.py`: necesita `pk`, `soldier_type.role` (o
`soldier_type` a `None`), `slots` y `busy_count`. Una **plaza** es cada copia que puede salir de él.
"""

from typing import NamedTuple

from .. import terrain
from . import apertura

# ── los motivos para no mover una máquina ────────────────────────────────────

NO_ESTA = 'no_esta'
YA_SOLO_UNA = 'ya_solo_una'
SIN_PLAZAS = 'sin_plazas'


class Cambio(NamedTuple):
    """Las plazas de una máquina que hay que poner en una obra, o quitar de ella."""

    poner: int = 0
    # Las que se quitan son siempre **las últimas que llegaron**.
    quitar: int = 0


class Rechazo(NamedTuple):
    motivo: str


class Tajo(NamedTuple):
    """Una obra a la que repartir plazas: dónde está y qué oficios pide."""

    x: int
    y: int
    oficios: list


def mandar(puestas, libres, *, todas=False, quitar=False, minimo=False):
    """Poner una máquina en una obra, o traerla. Devuelve un `Cambio` o un `Rechazo`.

    `puestas` son las plazas que esa máquina ya tiene en la obra y `libres`, las que tiene en casa.
    Sin nada más se manda una; con `todas`, todas las libres; con `quitar` vuelve una; y con
    `minimo` se deja una sola y vuelven las demás. Si llegan varias, manda `minimo` y luego `quitar`.
    """
    if minimo:
        if puestas <= 1:
            return Rechazo(YA_SOLO_UNA if puestas else NO_ESTA)
        return Cambio(quitar=puestas - 1)
    if quitar:
        if not puestas:
            return Rechazo(NO_ESTA)
        return Cambio(quitar=1)
    if libres <= 0:
        return Rechazo(SIN_PLAZAS)
    return Cambio(poner=libres if todas else 1)


def plazas_libres(maquinas):
    """Las plazas en casa de cada máquina, como `{pk: cuántas}`."""
    return {maquina.pk: maquina.slots - maquina.busy_count for maquina in maquinas}


def con_todo(oficios, maquinas):
    """**Ir con todo**: cada plaza libre de los oficios que la obra todavía necesita.

    `oficios` son esos, en orden de fase (ver `obra.roles_left`). Devuelve una máquina por plaza.
    """
    libres = plazas_libres(maquinas)
    elegidas = []
    for oficio in oficios:
        for maquina in maquinas:
            if maquina.soldier_type is None or maquina.soldier_type.role != oficio:
                continue
            while libres.get(maquina.pk, 0) > 0:
                libres[maquina.pk] -= 1
                elegidas.append(maquina)
    return elegidas


def repartir_sobrantes(tajos, maquinas, libres=None):
    """Repartir las plazas que sobran entre varias obras, **de dentro hacia fuera**.

    A vueltas: en cada una, cada obra recibe una plaza de cada máquina cuyo oficio pida, empezando
    por las más cercanas al Núcleo (el anillo, y la coordenada de desempate), porque son las que
    desbloquean a las de detrás: una celda del interior que acaba antes que su vecina se queda
    esperando (ver `Operation.waiting`), y eso es tiempo de máquina parada. Se para cuando en una
    vuelta entera no se mueve ninguna.

    `libres` es lo que devuelve `plazas_libres`, y se consume; sin él se calcula.

    Devuelve `[(posición en tajos, máquina)]`, una entrada por plaza y en el orden del reparto.
    """
    if libres is None:
        libres = plazas_libres(maquinas)
    orden = sorted(
        range(len(tajos)),
        key=lambda i: (terrain.cell_ring(tajos[i].x, tajos[i].y), tajos[i].x, tajos[i].y))
    dadas = []
    moved = True
    while moved:
        moved = False
        for i in orden:
            for maquina in maquinas:
                if maquina.soldier_type is None or libres.get(maquina.pk, 0) <= 0:
                    continue
                if maquina.soldier_type.role not in tajos[i].oficios:
                    continue
                libres[maquina.pk] -= 1
                dadas.append((i, maquina))
                moved = True
    return dadas


def plan_de_barrido(tajos, maquinas):
    """La brigada que tocará a cada celda de un barrido: **lo que hará la creación**, sin crear.

    `tajos` son las celdas del área, en su orden. Primero una plaza de cada oficio a cada celda,
    con la misma `apertura.cuadrilla` que abre una obra, y después las que sobran, con el mismo
    `repartir_sobrantes` que usa la creación.

    Devuelve una lista de máquinas por cada tajo, en el mismo orden.
    """
    libres = plazas_libres(maquinas)
    plan = [apertura.cuadrilla(tajo.oficios, maquinas, libres)[0] for tajo in tajos]
    for i, maquina in repartir_sobrantes(tajos, maquinas, libres):
        plan[i].append(maquina)
    return plan


def frentes(lotes):
    """Cuántos frentes hay abiertos: **un barrido cuenta como uno**.

    `lotes` es el barrido de cada obra abierta, una entrada por obra y `None` si es suelta.
    """
    lotes = list(lotes)
    sueltas = sum(1 for lote in lotes if lote is None)
    return sueltas + len({lote for lote in lotes if lote is not None})
