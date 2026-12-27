"""En qué etapa de terraformación está una celda (`docs/diseno.md` §3).

0 regolito crudo, 1 explanada, 2 suelo húmedo, 3 líquenes y 4 verde con agua. No se guarda: sale de
si la celda es tuya, del nivel de lo que tiene, de cuántas vecinas tuyas la rodean y de lo que ha
madurado su suelo (ver «El suelo madura solo»), sin pasar del tope que pone el planeta
(`planeta.tope_de_etapa`).

Es la única regla: el mapa web y el visor 3D pintan la etapa que les manda el servidor.

**En una celda verde el edificio rinde más**: lo que produce (caudal, monedas, lo que extrae y lo que
aporta al planeta) se multiplica por `rendimiento_en_verde` (`catalogo/etapas.json`, provisional). Lo
que consume, lo que guarda y sus techos no cambian.

Las funciones de las cuentas reciben `verdes`, las celdas `(x, y)` verdes **al empezar el intervalo
que cuentan**: no se guarda desde cuándo lo es cada una, así que una que se vuelva verde a mitad
empieza a rendir en el siguiente y nunca se bonifica tiempo anterior.

### El suelo madura solo

Cada `segundos_por_paso` (`catalogo/etapas.json`, provisional) el suelo de **una** celda propia del
planeta sube un paso, sin que nadie haga nada. **Primero donde se ve**: las celdas que todavía no
llegan al tope del planeta, las más cercanas a la muralla antes, y cada una hasta el tope. Cuando
todo lo que se ve está al día, los pasos siguen en el mismo orden hasta el verde: lo que el clima
todavía no deja ver queda guardado en la celda (`madurado`) y aparece cuando lo permite (decisión
#320).
"""

import json
from datetime import timedelta
from decimal import Decimal
from pathlib import Path

FICHERO = Path(__file__).resolve().parent.parent / 'catalogo' / 'etapas.json'
_DATOS = json.loads(FICHERO.read_text(encoding='utf-8'))
RENDIMIENTO_EN_VERDE = Decimal(_DATOS['rendimiento_en_verde'])
# Cada cuánto madura un paso el suelo de una celda del planeta.
PASO_DE_SUELO = timedelta(seconds=_DATOS['segundos_por_paso'])

ETAPA_VERDE = 4

# La etapa del Núcleo cuando queda dentro de la muralla, si el planeta llega.
ETAPA_DEL_NUCLEO = 3


def vecinas_propias(x, y, propias):
    """Cuántas de las ocho vecinas de (x, y) están en `propias`, un conjunto de `(x, y)`."""
    return sum(
        (x + dx, y + dy) in propias
        for dx in (-1, 0, 1) for dy in (-1, 0, 1) if dx or dy
    )


def etapa(x, y, nivel, propias, tope, madurado=0):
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
    resultado += madurado
    return min(ETAPA_VERDE, tope, resultado)


def etapas(niveles, tope, madurado=None):
    """La etapa de cada celda de la colonia. `niveles` es `{(x, y): nivel}` de las conquistadas y
    `madurado`, `{(x, y): pasos}` que lleva el suelo de cada una."""
    madurado = madurado or {}
    return {
        (x, y): etapa(x, y, nivel, niveles, tope, madurado.get((x, y), 0))
        for (x, y), nivel in niveles.items()}


def verdes(niveles, tope, madurado=None):
    """Las celdas de la colonia en etapa verde."""
    if tope < ETAPA_VERDE:
        return frozenset()
    return frozenset(
        celda for celda, valor in etapas(niveles, tope, madurado).items() if valor == ETAPA_VERDE)


def madurar(niveles, madurado, desde, now, tope):
    """Poner al día el suelo de un planeta desde `desde`, hasta cuándo estaba contado. `tope` es la
    etapa hasta la que deja llegar hoy el planeta: dice qué pasos se ven.

    Devuelve `(cambios, desde)`: `{(x, y): pasos}` de las celdas que han madurado y hasta cuándo
    queda contado. Sin `desde`, el reloj empieza ahora. El tiempo que sobra cuando ya no queda
    suelo por madurar se pierde: no se guarda para las celdas que se tomen después.
    """
    if desde is None:
        return {}, now
    pasos = (now - desde) // PASO_DE_SUELO
    if pasos <= 0:
        return {}, desde
    # Aquí dentro: `terrain` carga el catálogo, que acaba importando este módulo.
    from .. import terrain

    quedan = pasos
    cambios = {}
    orden = sorted(niveles, key=lambda celda: (terrain.cell_ring(*celda), celda))
    # Primero hasta donde se ve y después hasta el verde.
    for hasta in (min(tope, ETAPA_VERDE), ETAPA_VERDE):
        for x, y in orden:
            lleva = cambios.get((x, y), madurado.get((x, y), 0))
            falta = hasta - etapa(x, y, niveles[(x, y)], niveles, hasta, lleva)
            dados = min(falta, quedan)
            if dados:
                cambios[(x, y)] = lleva + dados
                quedan -= dados
            if not quedan:
                return cambios, desde + pasos * PASO_DE_SUELO
    return cambios, now


def rendimiento(parcela, verdes):
    """Por cuánto se multiplica lo que produce el edificio de esta parcela."""
    return RENDIMIENTO_EN_VERDE if (parcela.x, parcela.y) in verdes else Decimal('1')
