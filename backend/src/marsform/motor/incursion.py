"""La incursión al nido de una zona (issue #696): nivel, pista, túneles y qué se le cree al cliente
al terminar. Las zonas y qué nidos están a tiro, en `motor.zonas`.

Las cifras llegan en `reglas`, el contenido de `catalogo/incursion.json`.
"""

import math
from typing import NamedTuple

from .reservas import CLASES

# Cuántas máquinas te siguen como mucho: tú vas a pie.
ESCOLTA = 3

# ── las pistas de lo que hay en una zona ─────────────────────────────────────

GIGANTE = 'gigante'
HIELO = 'hielo'
DEPOSITO = 'deposito'

# ── los motivos para no dar por bueno un final ───────────────────────────────

TUNELES = 'tuneles'
DURACION = 'duracion'
CAIDOS = 'caidos'


class Rechazo(NamedTuple):
    motivo: str


class Final(NamedTuple):
    """Un final aceptado, con los túneles ya ordenados."""

    sellados: list
    duracion: float
    caidos: set


def nivel(anillo):
    """El nivel del nido: crece con el anillo. Los primeros nidos, en el anillo 2, son de nivel 1."""
    return max(1, anillo - 1)


def tuneles(nivel_del_nido, *, reglas):
    """Cuántos túneles tiene un nido de este nivel."""
    curva = reglas['tuneles']
    return min(curva['max'], curva['base'] + (nivel_del_nido - 1) // curva['cada_niveles'])


def premio(nivel_del_nido, azar, *, reglas):
    """Lo que paga despejar un nido de este nivel (#940): `(monedas, material, cantidad)`."""
    regla = reglas['premio']
    sube = nivel_del_nido - 1
    return (regla['monedas'] + regla['monedas_por_nivel'] * sube, CLASES[azar % len(CLASES)],
            regla['material'] + regla['material_por_nivel'] * sube)


def pista(*, yacimientos, gigante):
    """La pista que se tiene de una zona, o `None`: lo más gordo que haya. `yacimientos` son las
    clases que hay bajo sus celdas."""
    if gigante:
        return GIGANTE
    if 'hielo' in yacimientos:
        return HIELO
    return DEPOSITO if set(yacimientos) - {None} else None


def revisar(*, ganada, sellados, antes, tuneles, duracion, caidos, automatas, transcurrido, reglas):
    """Si lo que cuenta el cliente al terminar se puede creer. Devuelve un `Final` o un `Rechazo`.

    Como `muralla.revisar`, es una validación mínima. `antes` son los túneles que ya estaban
    sellados, que no se pueden perder; `tuneles`, cuántos tiene el nido. Sellarlos es cosa del
    jugador: se gana y se pierde con cualquier número.
    """
    if (not isinstance(sellados, list) or not all(type(t) is int for t in sellados)
            or len(set(sellados)) != len(sellados)
            or not set(antes) <= set(sellados) <= set(range(tuneles))):
        return Rechazo(TUNELES)
    limites = reglas['duracion']
    if (type(duracion) not in (int, float) or not math.isfinite(duracion) or duracion < 0
            or duracion > min(limites['maxima'], transcurrido + limites['margen'])):
        return Rechazo(DURACION)
    # Solo ganar pide un mínimo: retirarse se puede en el primer segundo.
    if ganada and min(duracion, transcurrido) < limites['minima']:
        return Rechazo(DURACION)

    if (not isinstance(caidos, list) or not all(type(c) is int for c in caidos)
            or len(set(caidos)) != len(caidos) or not set(caidos) <= set(automatas)):
        return Rechazo(CAIDOS)

    return Final(sorted(sellados), float(duracion), set(caidos))
