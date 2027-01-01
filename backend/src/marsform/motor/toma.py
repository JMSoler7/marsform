"""La toma de una celda.

Aquí están las **decisiones**: qué paga una celda y qué se hace con lo enterrado. Cargar, mover y
guardar es cosa de las vistas y de los modelos. Las cifras llegan en `ajustes`, un objeto con las `GAME_*`, y lo que hay en la
celda (cofre, hallazgo), como argumentos.
"""

from decimal import ROUND_DOWN, Decimal
from typing import NamedTuple

ZERO = Decimal('0')
WHOLE = Decimal('1')

# ── lo que paga una celda ────────────────────────────────────────────────────


def botin(defensa, *, jefe, ajustes, factor=1):
    """Las monedas que paga tomar una celda con esta defensa **completa**.

    `factor` es lo que paga de más una celda infestada. Se mide contra la defensa entera y no contra lo que dejara en pie un intento anterior: se paga
    el terreno ganado y no el número de intentos que costó.
    """
    pago = min(defensa * ajustes.GAME_CONQUEST_LOOT, ajustes.GAME_CONQUEST_LOOT_CAP)
    if jefe:
        pago *= ajustes.GAME_BOSS_LOOT
    pago *= Decimal(str(factor))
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


def tomar(defensa, *, anillo, jefe, hay_cofre, enterrado, conocidos, ajustes, factor=1):
    """Qué paga la celda y qué pasa con lo que tenía enterrado.

    `defensa` es la completa de la celda, `enterrado` un `Enterrado` o `None`, y `conocidos` las
    claves de los chasis que la colonia ya sabe montar.

    Lo enterrado **se levanta en la celda que acabas de tomar**, no se desbloquea en el menú, y son
    dos premios distintos por el mismo camino. Un **chasis** se aprende una sola vez, pero su taller se levanta
    siempre: un taller es una máquina (#831). Un **edificio** no se aprende, porque hay varios repartidos: lo que
    se gana es el que está ahí, y se ganan tantos como celdas se tomen.
    """
    paga = botin(defensa, jefe=jefe, ajustes=ajustes, factor=factor)
    aprende = None
    levanta = False
    if enterrado is not None:
        levanta = True
        if enterrado.es_chasis and enterrado.clave not in (conocidos or ()):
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


def con_nucleo(colonia, nucleo):
    """Las celdas de la colonia más el Núcleo, si tiene una suya a un lado: entonces está dentro de la
    muralla y lo que lo toca también se puede conquistar. Como `nucleoEncerrado` en el cliente."""
    x, y = nucleo
    lados = {(x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)}
    return set(colonia) | ({(x, y)} if lados & set(colonia) else set())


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
