"""En qué etapa de terraformación está una celda (`docs/diseno.md` §3).

0 regolito crudo, 1 explanada, 2 suelo húmedo, 3 líquenes y 4 verde con agua. No se guarda: sale de
si la celda es tuya, del nivel de lo que tiene, de cuántas vecinas tuyas la rodean y de las faenas
que lleva (ver `faena.py`), sin pasar del tope que pone el planeta (`planeta.tope_de_etapa`).

Es la única regla: el mapa web y el visor 3D pintan la etapa que les manda el servidor.

**En una celda verde el edificio rinde más**: lo que produce (caudal, monedas, lo que extrae y lo que
aporta al planeta) se multiplica por `rendimiento_en_verde` (`catalogo/etapas.json`, provisional). Lo
que consume, lo que guarda y sus techos no cambian.

Las funciones de las cuentas reciben `verdes`, las celdas `(x, y)` verdes **al empezar el intervalo
que cuentan**: no se guarda desde cuándo lo es cada una, así que una que se vuelva verde a mitad
empieza a rendir en el siguiente y nunca se bonifica tiempo anterior.
"""

import json
from decimal import Decimal
from pathlib import Path

FICHERO = Path(__file__).resolve().parent.parent / 'catalogo' / 'etapas.json'
RENDIMIENTO_EN_VERDE = Decimal(
    json.loads(FICHERO.read_text(encoding='utf-8'))['rendimiento_en_verde'])

ETAPA_VERDE = 4

# La etapa del Núcleo cuando queda dentro de la muralla, si el planeta llega.
ETAPA_DEL_NUCLEO = 3


def vecinas_propias(x, y, propias):
    """Cuántas de las ocho vecinas de (x, y) están en `propias`, un conjunto de `(x, y)`."""
    return sum(
        (x + dx, y + dy) in propias
        for dx in (-1, 0, 1) for dy in (-1, 0, 1) if dx or dy
    )


def etapa(x, y, nivel, propias, tope, faenas=0):
    """La etapa de la celda (x, y), como mucho `tope`. Una que no está en `propias` es regolito."""
    if (x, y) not in propias:
        return 0
    resultado = 1
    if nivel >= 1:
        resultado = 2
    if nivel >= 3:
        resultado = 3
    if vecinas_propias(x, y, propias) >= 5:
        resultado += 1
    resultado += faenas
    return min(ETAPA_VERDE, tope, resultado)


def etapas(niveles, tope, faenas=None):
    """La etapa de cada celda de la colonia. `niveles` es `{(x, y): nivel}` de las conquistadas y
    `faenas`, `{(x, y): cuántas}` lleva cada una."""
    faenas = faenas or {}
    return {
        (x, y): etapa(x, y, nivel, niveles, tope, faenas.get((x, y), 0))
        for (x, y), nivel in niveles.items()}


def verdes(niveles, tope, faenas=None):
    """Las celdas de la colonia en etapa verde."""
    if tope < ETAPA_VERDE:
        return frozenset()
    return frozenset(
        celda for celda, valor in etapas(niveles, tope, faenas).items() if valor == ETAPA_VERDE)


def rendimiento(parcela, verdes):
    """Por cuánto se multiplica lo que produce el edificio de esta parcela."""
    return RENDIMIENTO_EN_VERDE if (parcela.x, parcela.y) in verdes else Decimal('1')
