"""Cómo acaba una partida de «La muralla avanza», según lo que ha medido la IA sin pintar nada.

La tabla está en `catalogo/calibracion.json` y la saca `frontend/scripts/muralla-calibra.mjs` con la
IA de las pruebas (`muralla-ia.mjs`), que es sencilla: una persona juega mejor. Solo la usa el
simulador; en el juego las partidas se juegan de verdad.
"""

from bisect import bisect_right
from typing import NamedTuple

from . import catalogo


class Pronostico(NamedTuple):
    # La probabilidad de ganar, de 0 a 1.
    gana: float
    segundos_ganada: float
    segundos_perdida: float
    # La altura media que queda en el muro al perder, y cuántos autómatas caen.
    muro_perdida: float
    caidos_perdida: float


TABLA = catalogo.leer_json(catalogo.DIRECTORIO / 'calibracion.json')
_EJES = (TABLA['anillos'], TABLA['maquinas'], TABLA['niveles'])


def _vecinos(eje, valor):
    """Los puntos del eje que rodean a `valor`, con su peso. Fuera del eje, el extremo."""
    if valor <= eje[0]:
        return ((eje[0], 1.0),)
    if valor >= eje[-1]:
        return ((eje[-1], 1.0),)
    i = bisect_right(eje, valor)
    antes, despues = eje[i - 1], eje[i]
    parte = (valor - antes) / (despues - antes)
    return ((antes, 1 - parte), (despues, parte))


def pronostico(anillo, *, nido, guardia, maquinas, nivel):
    """Interpolado entre los casos medidos. `maquinas` son las plazas que entran y `nivel`, su nivel
    medio. Las columnas de las partidas perdidas (o ganadas) solo cuentan donde las hubo.
    """
    reto = 'guardia' if guardia else 'nido' if nido else ''
    sumas = [0.0] * 5
    pesos = [0.0] * 5
    anillos, plazas, niveles = (
        _vecinos(eje, valor) for eje, valor in zip(_EJES, (anillo, maquinas, nivel)))
    for a, wa in anillos:
        for m, wm in plazas:
            for n, wn in niveles:
                fila = TABLA['filas'][f'{reto}|{a}|{m}|{n}']
                peso = wa * wm * wn
                gana = fila[0]
                for i, w in enumerate((peso, peso * gana, *([peso * (1 - gana)] * 3))):
                    sumas[i] += w * fila[i]
                    pesos[i] += w
    return Pronostico(*(s / p if p else 0.0 for s, p in zip(sumas, pesos)))
