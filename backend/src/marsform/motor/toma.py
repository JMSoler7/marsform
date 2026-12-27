"""La toma de una celda y lo que pasa al cerrar una obra.

Aquí están las **decisiones**: qué paga una celda, qué se hace con lo enterrado, qué obras acabadas
se pueden anexionar y adónde va cada máquina liberada. Cargar, mover y guardar es cosa de las vistas
y de los modelos. Las cifras llegan en `ajustes`, un objeto con las `GAME_*`, y lo que hay en la
celda (cofre, hallazgo), como argumentos.
"""

from decimal import ROUND_DOWN, Decimal
from typing import NamedTuple

ZERO = Decimal('0')
WHOLE = Decimal('1')

# ── lo que paga una celda ────────────────────────────────────────────────────


def botin(defensa, *, jefe, ajustes):
    """Las monedas que paga tomar una celda con esta defensa **completa**.

    Se mide contra la defensa entera y no contra lo que dejara en pie un intento anterior: se paga
    el terreno ganado y no el número de intentos que costó.
    """
    pago = min(defensa * ajustes.GAME_CONQUEST_LOOT, ajustes.GAME_CONQUEST_LOOT_CAP)
    if jefe:
        pago *= ajustes.GAME_BOSS_LOOT
    return pago.quantize(WHOLE, rounding=ROUND_DOWN)


def cofre(botin_de_la_celda, *, anillo, hay_cofre, ajustes):
    """Las monedas del cofre enterrado, además del botín. Cero si no hay cofre.

    Crece con el tramo —un escalón cada `GAME_CHEST_TIER_RING` anillos, con tope— encima de lo que
    ya crece el botín de la celda: un cofre lejano tiene que merecer el viaje.
    """
    if not hay_cofre:
        return ZERO
    tramo = min(ajustes.GAME_CHEST_TIER_CAP, 1 + anillo // ajustes.GAME_CHEST_TIER_RING)
    return (botin_de_la_celda * ajustes.GAME_CHEST_LOOT * tramo).quantize(WHOLE)


class Enterrado(NamedTuple):
    """Lo que hay enterrado en una celda: un chasis o un edificio."""

    clave: str
    es_chasis: bool


class Toma(NamedTuple):
    """Lo que trae tomar una celda."""

    botin: Decimal
    cofre: Decimal
    experiencia: Decimal
    # Si lo enterrado se planta en la celda, a nivel 1.
    levanta: bool
    # La clave del chasis que la colonia aprende con esta toma, que trae su máquina; o `None`.
    aprende: str = None


def tomar(defensa, *, anillo, jefe, hay_cofre, enterrado, conocidos, ajustes):
    """Qué paga la celda y qué pasa con lo que tenía enterrado.

    `defensa` es la completa de la celda, `enterrado` un `Enterrado` o `None`, y `conocidos` las
    claves de los chasis que la colonia ya sabe montar.

    Lo enterrado **se levanta en la celda que acabas de tomar**, no se desbloquea en el menú, y son
    dos premios distintos por el mismo camino. Un **chasis** se aprende una sola vez: si ya se
    conocía, no aparece nada. Un **edificio** no se aprende, porque hay varios repartidos: lo que
    se gana es el que está ahí, y se ganan tantos como celdas se tomen.
    """
    paga = botin(defensa, jefe=jefe, ajustes=ajustes)
    aprende = None
    levanta = False
    if enterrado is not None:
        if not enterrado.es_chasis:
            levanta = True
        elif enterrado.clave not in (conocidos or ()):
            levanta = True
            aprende = enterrado.clave
    return Toma(
        botin=paga,
        cofre=cofre(paga, anillo=anillo, hay_cofre=hay_cofre, ajustes=ajustes),
        # Por punto de defensa: empujar hacia la frontera dura sube de nivel más rápido.
        experiencia=defensa * ajustes.GAME_XP_PER_DEFENCE,
        levanta=levanta,
        aprende=aprende,
    )


# ── el recinto ───────────────────────────────────────────────────────────────


def toca_colonia(x, y, colonia):
    """Si (x, y) es vecina de alguna celda de la colonia, diagonales incluidas.

    `colonia` es un conjunto de `(x, y)`. La colonia es un solo recinto amurallado, así que solo se
    crece por la frontera. Una colonia sin nada está exenta: sin tierra no hay frontera, y sin
    frontera no quedaría ninguna jugada.
    """
    if not colonia:
        return True
    return any(
        (x + dx, y + dy) in colonia
        for dx in (-1, 0, 1)
        for dy in (-1, 0, 1)
        if dx or dy
    )


def anexionables(esperando, colonia):
    """Qué obras acabadas se pueden anexionar ya, **en cascada** y en el orden en que entran.

    `esperando` es la lista de celdas `(x, y)` de las obras en espera y `colonia`, el conjunto de
    celdas que ya se tienen. Devuelve posiciones dentro de `esperando`.

    En bucle porque cada anexión abre camino a la siguiente: con un área en fila, la primera coge la
    que toca la ciudad y la última, la punta. Termina siempre: cada vuelta cierra al menos una o
    para.
    """
    colonia = set(colonia)
    pendientes = list(enumerate(esperando))
    entran = []
    movido = True
    while movido:
        movido = False
        for pendiente in list(pendientes):
            indice, (x, y) = pendiente
            if not toca_colonia(x, y, colonia):
                continue
            colonia.add((x, y))
            pendientes.remove(pendiente)
            entran.append(indice)
            movido = True
    return entran


# ── las máquinas que se liberan en un barrido ────────────────────────────────


class Frente(NamedTuple):
    """Otra obra del mismo barrido, vista como destino de una máquina."""

    x: int
    y: int
    anillo: int
    esperando: bool
    # Los oficios que todavía necesita. Ver `obra.roles_left`.
    oficios: tuple


def reciclar(liberadas, frentes):
    """A qué obra del mismo barrido va cada máquina liberada.

    `liberadas` son los oficios de las máquinas (`None` si una se ha quedado sin taller) y
    `frentes`, las demás obras abiertas del barrido. Devuelve `[(máquina, frente)]` como
    posiciones dentro de las dos listas; la que no sale, queda libre.

    De dentro hacia fuera, como todo reparto de un barrido: las celdas de la muralla desbloquean a
    las de detrás. Y las que esperan no cuentan: su trabajo ya está hecho.
    """
    orden = sorted(
        range(len(frentes)),
        key=lambda i: (frentes[i].anillo, frentes[i].x, frentes[i].y))
    destinos = []
    for maquina, oficio in enumerate(liberadas):
        if oficio is None:
            continue
        for indice in orden:
            frente = frentes[indice]
            if frente.esperando or oficio not in frente.oficios:
                continue
            destinos.append((maquina, indice))
            break
    return destinos
