"""Lo que se construye en una celda tuya (`docs/diseno.md` §23 y §24).

Las cifras llegan en `reglas`, el contenido de `catalogo/obras.json`.
"""

from collections import Counter

from .reservas import CLASES
from .talleres import talleres_al_lado


def se_puede_construir(*, tuya, origen, con_edificio, ocupada):
    """Si en esta celda cabe algo: tuya, vacía, y ni el Núcleo ni un taller."""
    return tuya and not (origen or con_edificio or ocupada)


def taller_de(celda, parcelas):
    """El taller al que quedaría anexionado un módulo puesto en `celda`, o `None`. Solo hay uno:
    los talleres guardan `talleres.SEPARACION` entre sí. Ver `talleres.talleres_al_lado`."""
    return next(iter(talleres_al_lado(celda, parcelas)), None)


def lejos_de_talleres(celda, talleres, *, separacion):
    """Si un taller en `celda` no comparte su 3×3 con ninguno de `talleres`. Todas son `(x, y)`."""
    x, y = celda
    return all(max(abs(x - a), abs(y - b)) >= separacion for a, b in talleres)


def precio_de_subir(nivel, *, reglas):
    """Las monedas que cuesta pasar un módulo de `nivel` a `nivel + 1`."""
    regla = reglas['modulo']['subir']
    return round(regla['monedas'] * regla['crece'] ** (nivel - 1))


def invertido(modulo, nivel, *, reglas):
    """Lo que se lleva gastado en un módulo de este nivel: construirlo y las subidas."""
    coste = coste_de_modulo(modulo, reglas=reglas)
    coste['money'] += sum(precio_de_subir(n, reglas=reglas) for n in range(1, nivel))
    return coste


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
