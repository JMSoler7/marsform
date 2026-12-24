"""La niebla: qué celdas se conocen y cuáles no (`docs/diseno.md` §13).

Una celda está **en la niebla**, **reconocida** o **conquistada**, y solo se conquista una
reconocida. Lo conquistado cuenta siempre como reconocido.

Al empezar se ven la muralla (el Núcleo y la celda del aterrizaje) y sus vecinas, hasta
`GAME_NIEBLA_VECINAS` pasos, con las diagonales contando como uno. Lo demás no se descubre solo al
crecer la colonia, y lo reconocido no vuelve a la niebla.

Desde la consola una celda se reconoce mandando un **explorador**: ocupa una plaza de un taller
mientras está fuera y tarda más cuanto más lejos está la celda de la muralla.
"""

from datetime import datetime, timedelta
from typing import NamedTuple

# Los motivos para no mandar un explorador, en el orden en el que se miran.
YA_CONOCIDA = 'ya_conocida'
YA_EN_CAMINO = 'ya_en_camino'
LEJOS = 'lejos'
SIN_MAQUINAS = 'sin_maquinas'
SIN_PLAZA = 'sin_plaza'


class Salida(NamedTuple):
    """Un explorador que se puede mandar."""

    maquina: object
    vuelve_en: datetime


class Rechazo(NamedTuple):
    """Por qué no sale."""

    motivo: str


def celda_de_aterrizaje(*, ajustes):
    """Dónde aterriza toda colonia: justo debajo del Núcleo."""
    x, y = ajustes.GAME_ORIGIN
    return x, y + 1


def visible_al_empezar(x, y, *, ajustes):
    """Si (x, y) se ve desde el primer día."""
    muralla = (ajustes.GAME_ORIGIN, celda_de_aterrizaje(ajustes=ajustes))
    return any(
        max(abs(x - mx), abs(y - my)) <= ajustes.GAME_NIEBLA_VECINAS for mx, my in muralla)


def en_la_niebla(x, y, *, reconocidas, ajustes):
    """Si de (x, y) solo se sabe que existe.

    `reconocidas` son las celdas `(x, y)` que se han reconocido o conquistado.
    """
    return (x, y) not in reconocidas and not visible_al_empezar(x, y, ajustes=ajustes)


def se_puede_reconocer(x, y, *, reconocidas, ajustes):
    """Si (x, y) está en la niebla y es vecina de una celda que no lo está."""
    if not en_la_niebla(x, y, reconocidas=reconocidas, ajustes=ajustes):
        return False
    return any(
        not en_la_niebla(x + dx, y + dy, reconocidas=reconocidas, ajustes=ajustes)
        for dx in (-1, 0, 1)
        for dy in (-1, 0, 1)
        if dx or dy
    )


def segundos_de_reconocimiento(x, y, *, colonia, ajustes):
    """Lo que tarda un explorador en ir a (x, y) y volver.

    Un paso por cada celda de distancia a la muralla (el Núcleo y lo que la colonia tiene, con las
    diagonales contando como una), entre el mínimo y el máximo.
    """
    distancia = min(
        max(abs(x - mx), abs(y - my)) for mx, my in (*colonia, ajustes.GAME_ORIGIN))
    return max(ajustes.GAME_SCOUT_MIN_SECONDS, min(
        ajustes.GAME_SCOUT_MAX_SECONDS, distancia * ajustes.GAME_SCOUT_SECONDS_PER_CELL))


def reconocer(x, y, *, reconocidas, en_camino, colonia, maquinas, now, ajustes):
    """Mandar un explorador a (x, y). Devuelve una `Salida` o un `Rechazo`.

    `en_camino` son las celdas a las que ya va uno. Va en la máquina con más plazas libres, que es
    la que menos estorba a las obras. No gasta la plaza: eso es de quien llama.
    """
    if not en_la_niebla(x, y, reconocidas=reconocidas, ajustes=ajustes):
        return Rechazo(YA_CONOCIDA)
    if (x, y) in en_camino:
        return Rechazo(YA_EN_CAMINO)
    if not se_puede_reconocer(x, y, reconocidas=reconocidas, ajustes=ajustes):
        return Rechazo(LEJOS)
    if not maquinas:
        return Rechazo(SIN_MAQUINAS)
    maquina = max(maquinas, key=lambda m: m.slots - m.busy_count)
    if maquina.slots <= maquina.busy_count:
        return Rechazo(SIN_PLAZA)
    segundos = segundos_de_reconocimiento(x, y, colonia=colonia, ajustes=ajustes)
    return Salida(maquina, now + timedelta(seconds=segundos))
