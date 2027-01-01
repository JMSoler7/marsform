"""El saqueo (issue #725): qué destinos se ofrecen, a qué nivel, cuánto vale cada veta y qué se le
cree al cliente al terminar.

Las cifras llegan en `reglas`, el contenido de `catalogo/saqueo.json`.
"""

import math
import random
from typing import NamedTuple

# Quién manda (tú) y cuántos te siguen como mucho.
LIDER = 'raso'
ESCOLTA = 2

MONEDAS = 'monedas'

# ── cómo acaba ───────────────────────────────────────────────────────────────

# Te vas en la nave, cae tu Trípode, o se quedó a medias (se recargó la página).
GANAS = 'ganas'
CAES = 'caes'
RETIRADA = 'retirada'

# ── los motivos para no dar por bueno un final ───────────────────────────────

FINAL = 'final'
VETAS = 'vetas'
DURACION = 'duracion'
BOTIN = 'botin'
CAIDOS = 'caidos'


class Rechazo(NamedTuple):
    motivo: str


class Final(NamedTuple):
    """Un final aceptado, con lo que se cobra."""

    monedas: int
    material: int
    # Lo que se llevaba en la bodega y no se ha salvado.
    perdido: int
    # Lo que se suma por vaciar el campo entero.
    extra: int
    vetas: int
    pleno: bool
    duracion: float
    caidos: set


def destinos(*, semilla, cuerpo, hechos, clases, reglas):
    """Los tres destinos: uno da monedas y los otros dos, reservas. Cambian con cada saqueo hecho
    (`hechos`). Uno va por encima del nivel; en el primer saqueo, nunca el primero, que es el
    tranquilo.
    """
    azar = random.Random(f'{semilla}:{cuerpo}:{hechos}')
    recursos = [MONEDAS, *azar.sample(list(clases), 2)]
    tipos = azar.sample(sorted(reglas['tipos']), len(recursos))
    if not hechos:
        tipos = ['tranquilo', *[one for one in tipos if one != 'tranquilo']][:len(recursos)]
    arriba = azar.randrange(0 if hechos else 1, len(recursos))
    return [
        {'recurso': recurso, 'tipo': tipo, 'arriba': i == arriba,
         'semilla': azar.randrange(1, 10 ** 6)}
        for i, (recurso, tipo) in enumerate(zip(recursos, tipos))]


def nivel(anillo, *, arriba, reglas):
    """El nivel del campo, según el anillo más lejano que se ha conquistado: uno más cada `anillos`,
    hasta `max`. No mira lo mejoradas que van las máquinas: quedarse en un campo fácil a propósito
    era lo que más rentaba (#941).
    """
    base = min(reglas['nivel']['max'], 1 + max(0, anillo - 1) // reglas['nivel']['anillos'])
    return base + (reglas['arriba']['niveles'] if arriba else 0)


def valores(destino, *, nivel=1, mejora_monedas, mejora_material, reglas):
    """Lo que vale cada veta de un destino y el tope de lo que sueltan los bichos.

    `mejora_monedas` y `mejora_material` son lo que cuesta la siguiente mejora del taller: de ahí
    sale cuánto paga.
    """
    paga = reglas['tipos'][destino['tipo']]['paga']
    # Los niveles que trae ir por encima ya los cobra su propia paga.
    base = nivel - (reglas['arriba']['niveles'] if destino['arriba'] else 0)
    paga *= 1 + reglas['nivel']['paga'] * max(0, base - 1)
    if destino['arriba']:
        paga *= reglas['arriba']['paga']
    partes = reglas['vetas']
    con_material = destino['recurso'] != MONEDAS
    monedas = mejora_monedas * paga * (reglas['monedas_con_material'] if con_material else 1)
    material = 0
    if con_material:
        material = (reglas['material']['base']
                    + reglas['material']['mejoras'] * mejora_material) * paga
    return {
        'monedas': [round(monedas * parte) for parte in partes],
        'material': [round(material * parte / sum(partes)) for parte in partes],
        'bichos': round(monedas * reglas['bichos']),
    }


def tope_de_perforadoras(*, mejora_monedas, mejora_material, niveles, reglas):
    """Lo más que sacan las perforadoras desde la última partida jugada (issue #726), entre todas.

    Son unos saqueos tranquilos de tu nivel, vaciados sin la propina. Más `niveles` de perforadoras
    suben algo el tope, sin llegar nunca a `saqueos + extra`.
    """
    # Cualquier recurso que no sean monedas vale lo mismo.
    uno = valores(
        {'recurso': 'material', 'tipo': 'tranquilo', 'arriba': False},
        mejora_monedas=mejora_monedas, mejora_material=mejora_material, reglas=reglas)
    ajuste = reglas['tope_perforadoras']
    cuantos = ajuste['saqueos'] + ajuste['extra'] * niveles / (niveles + ajuste['niveles'])
    return round(sum(uno['material']) * cuantos)


def _numero(valor):
    return type(valor) in (int, float) and math.isfinite(valor)


def revisar(*, fin, picado, monedas, material, duracion, caidos, automatas, transcurrido, valores,
            reglas):
    """Si lo que cuenta el cliente al terminar se puede creer, y cuánto se cobra. Devuelve un
    `Final` o un `Rechazo`.

    Es una validación mínima: la partida corre en el navegador. `picado` es cuánto se ha picado de
    cada veta (de 0 a 1), `monedas` y `material`, lo que había en la bodega, y `valores`, lo que
    valía cada veta al empezar.
    """
    if fin not in (GANAS, CAES, RETIRADA):
        return Rechazo(FINAL)
    tarda = reglas['pica']
    if (not isinstance(picado, list) or len(picado) != len(tarda)
            or not all(_numero(p) and 0 <= p <= 1 for p in picado)):
        return Rechazo(VETAS)
    limites = reglas['duracion']
    if (not _numero(duracion) or duracion < 0
            or duracion > min(limites['maxima'], transcurrido + limites['margen'])):
        return Rechazo(DURACION)
    # Las vetas no se pican más deprisa de lo que tardan.
    if sum(p * s for p, s in zip(picado, tarda)) > duracion + limites['margen']:
        return Rechazo(DURACION)
    if fin == GANAS and min(duracion, transcurrido) < limites['minima']:
        return Rechazo(DURACION)

    # Lo picado llega a la bodega a octavos. Encima, lo que sueltan los bichos, solo en monedas.
    def picadas(valor):
        return sum(math.floor(p * 8) / 8 * v for p, v in zip(picado, valor))

    if (not _numero(monedas) or not _numero(material) or monedas < 0 or material < 0
            or monedas > picadas(valores['monedas']) + valores['bichos'] + 1
            or material > picadas(valores['material']) + 0.01):
        return Rechazo(BOTIN)
    if (not isinstance(caidos, list) or not all(type(c) is int for c in caidos)
            or len(set(caidos)) != len(caidos) or not set(caidos) <= set(automatas)):
        return Rechazo(CAIDOS)

    vacias = sum(p >= 1 for p in picado)
    pleno = fin == GANAS and vacias == len(tarda)
    factor = 1 + reglas['pleno'] if pleno else 1 if fin == GANAS else reglas['salva']
    # El pellizco: que 0,2 × 100 no se quede en 19.
    cobra = math.floor(monedas * factor + 1e-6)
    llevaba = math.floor(monedas + 1e-6)
    return Final(
        monedas=cobra, material=math.floor(material * factor + 1e-6),
        perdido=max(0, llevaba - cobra), extra=max(0, cobra - llevaba), vetas=vacias, pleno=pleno,
        duracion=float(duracion), caidos=set(caidos))
