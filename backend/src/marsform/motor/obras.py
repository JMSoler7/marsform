"""Lo que se construye en una celda tuya (`docs/diseno.md` §23).

Las cifras llegan en `reglas`, el contenido de `catalogo/obras.json`.
"""

from collections import Counter

from .reservas import CLASES


def se_puede_construir(*, tuya, origen, con_edificio, ocupada):
    """Si en esta celda cabe algo: tuya, vacía, y ni el Núcleo ni un taller."""
    return tuya and not (origen or con_edificio or ocupada)


def devuelve(precio):
    """Lo que vuelve al demoler: la mitad."""
    return precio // 2


def extraido(extractores, *, reglas):
    """Lo que dan los extractores por una batalla ganada: `{material: cantidad}`. `extractores` es
    lo que saca cada uno."""
    da = reglas['extractor']['da']
    return {material: cuantos * da for material, cuantos in Counter(extractores).items()}


def material_de(azar, *, especial, reglas):
    """Lo que da de material una celda al ganarla: `(material, cantidad)`. La guardada, el doble."""
    return CLASES[(azar // 7) % len(CLASES)], reglas['conquista']['material'] * (2 if especial else 1)


def coste_de_modulo(modulo, *, reglas):
    """`{'money': monedas, material: toneladas}`."""
    regla = reglas['modulo']
    return {'money': regla['monedas'], regla['de'][modulo]: regla['material']}
