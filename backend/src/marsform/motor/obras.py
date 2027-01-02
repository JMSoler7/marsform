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


def material_de_subir(nivel, *, reglas):
    """El material que cuesta pasar un módulo de `nivel` a `nivel + 1` (#937): sube por igual."""
    return reglas['modulo']['subir']['material'] * nivel


def coste_de_subir(modulo, nivel, *, reglas):
    """`{'money': monedas, material: toneladas}` de pasar este módulo de `nivel` a `nivel + 1`."""
    return {'money': precio_de_subir(nivel, reglas=reglas),
            reglas['modulo']['de'][modulo]: material_de_subir(nivel, reglas=reglas)}


def invertido(modulo, nivel, *, reglas):
    """Lo que se lleva gastado en un módulo de este nivel: construirlo y las subidas."""
    coste = coste_de_modulo(modulo, reglas=reglas)
    for n in range(1, nivel):
        for recurso, cantidad in coste_de_subir(modulo, n, reglas=reglas).items():
            coste[recurso] += cantidad
    return coste


def devuelve(precio):
    """Lo que vuelve al demoler: la mitad."""
    return precio // 2


def precio_de_extractor(hay, *, reglas):
    """Las monedas que cuesta el siguiente extractor con `hay` ya construidos (#968): cada uno, más
    que el anterior, para que llenar el mapa no compense. A decenas."""
    regla = reglas['extractor']
    return round(regla['monedas'] * regla['crece'] ** hay / 10) * 10


def extraido(extractores, *, reglas):
    """Lo que dan los extractores por una batalla ganada: `{material: cantidad}`. `extractores` es
    lo que saca cada uno."""
    da = reglas['extractor']['da']
    return {material: cuantos * da for material, cuantos in Counter(extractores).items()}


def esta_infestada(anillo, azar, *, reglas):
    """Si la celda es más dura y paga más que las de su anillo (#942). Cerca del Núcleo no hay."""
    regla = reglas['conquista']['infestada']
    return anillo >= regla['desde_anillo'] and azar % regla['una_de'] == 0


def anillo_de_reto(anillo, infestada, *, reglas):
    """El anillo con cuya dureza se pelea: una infestada, como si estuviera más lejos."""
    return anillo + (reglas['conquista']['infestada']['anillos'] if infestada else 0)


def material_de(azar, *, especial, infestada=False, reglas):
    """Lo que da de material una celda al ganarla: `(material, cantidad)`. Cambia de una celda a
    otra; la guardada, el doble, y la infestada, más."""
    regla = reglas['conquista']
    cantidad = regla['material'] * regla['varia'][(azar // 31) % len(regla['varia'])]
    if infestada:
        cantidad *= regla['infestada']['paga']
    return CLASES[(azar // 7) % len(CLASES)], round(cantidad * (2 if especial else 1))


def coste_de_modulo(modulo, *, reglas):
    """`{'money': monedas, material: toneladas}`."""
    regla = reglas['modulo']
    return {'money': regla['monedas'], regla['de'][modulo]: regla['material']}
