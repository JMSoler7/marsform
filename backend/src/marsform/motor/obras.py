"""Lo que se construye en una celda tuya (`docs/diseno.md` §23).

Las cifras llegan en `reglas`, el contenido de `catalogo/obras.json`.
"""

from collections import Counter


def se_puede_construir(*, tuya, origen, con_edificio, extractor):
    """Si en esta celda cabe algo: tuya, vacía, y ni el Núcleo ni un taller."""
    return tuya and not (origen or con_edificio or extractor)


def devuelve(precio):
    """Lo que vuelve al demoler: la mitad."""
    return precio // 2


def extraido(extractores, *, reglas):
    """Lo que dan los extractores por una batalla ganada: `{material: cantidad}`. `extractores` es
    lo que saca cada uno."""
    da = reglas['extractor']['da']
    return {material: cuantos * da for material, cuantos in Counter(extractores).items()}
