"""La conquista jugada, «La muralla avanza» (`docs/diseno.md` §18): dificultad, estadísticas de los
autómatas y qué se le cree al cliente al terminar.

Las cifras llegan en `reglas`, el contenido de `catalogo/muralla.json`.
"""

import math
from typing import NamedTuple

# A partir de esta altura un tramo está cerrado, como en el prototipo.
CERRADO = 0.99

# ── los motivos para no dar por bueno un final ───────────────────────────────

ALTURAS = 'alturas'
DURACION = 'duracion'
SIN_CERRAR = 'sin_cerrar'
CERRADA = 'cerrada'
CAIDOS = 'caidos'


class Rechazo(NamedTuple):
    """Por qué no."""

    motivo: str


class Final(NamedTuple):
    """Un final aceptado, con las alturas ya redondeadas."""

    alturas: list
    duracion: float
    caidos: set


def alturas_de(guardadas, *, reglas):
    """Las alturas con las que empieza una partida: las guardadas o las de una celda intacta."""
    iniciales = reglas['alturas_iniciales']
    if len(guardadas or []) == len(iniciales):
        return list(guardadas)
    return list(iniciales)


def _crece(curva, anillo):
    return min(curva['max'], curva['base'] + curva['por_anillo'] * (anillo - 1))


def dificultad(anillo, *, nido, guardia, alturas, reglas):
    """Los parámetros de la partida de una celda. Crecen con el anillo, y un nido de jefe o La
    Guardia los suben por encima. Se congelan al empezar.
    """
    curvas = reglas['dificultad']
    valores = {
        clave: _crece(curvas[clave], anillo)
        for clave in ('ritmo', 'tope', 'vida_bichos', 'velocidad_bichos')}
    escalon = curvas['gigantes']
    gigantes = 0
    if anillo >= escalon['desde_anillo']:
        gigantes = min(
            escalon['max'], 1 + (anillo - escalon['desde_anillo']) // escalon['cada_anillos'])
    for hay, clave in ((nido, 'nido'), (guardia, 'guardia')):
        if not hay:
            continue
        extra = curvas[clave]
        valores['ritmo'] *= extra['ritmo']
        valores['vida_bichos'] *= extra['vida_bichos']
        valores['tope'] += extra['tope']
        gigantes += extra['gigantes']

    duracion = reglas['duracion']
    # Cuanto menos muro falte, antes se puede cerrar.
    falta = sum(1 - altura for altura in alturas) / len(alturas)
    minima = (duracion['minima_base'] + duracion['minima_por_anillo'] * (anillo - 1)) * falta
    return {
        'anillo': anillo,
        'nido': nido,
        'guardia': guardia,
        'ritmo': round(valores['ritmo'], 2),
        'tope': int(valores['tope']),
        'gigantes': gigantes,
        'vida_bichos': round(valores['vida_bichos'], 2),
        'velocidad_bichos': round(valores['velocidad_bichos'], 2),
        'duracion_minima': int(minima),
        'duracion_maxima': duracion['maxima'],
    }


def estadisticas(chasis, nivel, crecimiento, *, reglas):
    """Lo que vale dentro de la partida un autómata de este chasis y nivel, o `None` si el catálogo
    no lo tiene. `crecimiento` es el `power_growth` del chasis, con el que sube su daño.
    """
    base = next((one for one in reglas['automatas'] if one['key'] == chasis), None)
    if base is None:
        return None
    pasos = max(0, nivel - 1)
    suben = reglas['por_nivel']
    dano = float(crecimiento) ** pasos
    return {
        'vida': round(base['vida'] * suben['vida'] ** pasos),
        'dano': round(base['dano'] * dano, 1),
        'disparo': round(base['disparo'] * dano, 1),
        'recarga': round(
            base['recarga'] * max(reglas['recarga_minima'], suben['recarga'] ** pasos), 2),
        'velocidad': round(base['velocidad'] * suben['velocidad'] ** pasos, 2),
        'construir': round(base['construir'] * suben['construir'] ** pasos, 4),
        'habilidad': base['habilidad'],
    }


def _numero(valor):
    return (isinstance(valor, (int, float)) and not isinstance(valor, bool)
            and math.isfinite(valor))


def revisar(*, ganada, alturas, duracion, caidos, automatas, transcurrido, dificultad, reglas):
    """Si lo que cuenta el cliente al terminar se puede creer. Devuelve un `Final` o un `Rechazo`.

    Es una validación mínima: la partida corre en el navegador. `automatas` son los que entraron,
    `transcurrido` los segundos de reloj desde que empezó y `dificultad` la congelada entonces.
    """
    if (not isinstance(alturas, list) or len(alturas) != len(reglas['alturas_iniciales'])
            or not all(_numero(a) and 0 <= a <= 1 for a in alturas)):
        return Rechazo(ALTURAS)
    cerrados = [a >= CERRADO for a in alturas]
    if ganada and not all(cerrados):
        return Rechazo(SIN_CERRAR)
    if not ganada and all(cerrados):
        return Rechazo(CERRADA)

    if not _numero(duracion) or duracion < 0:
        return Rechazo(DURACION)
    if duracion > min(dificultad['duracion_maxima'],
                      transcurrido + reglas['duracion']['margen']):
        return Rechazo(DURACION)
    # Solo ganar pide un mínimo: rendirse se puede en el primer segundo.
    if ganada and min(duracion, transcurrido) < dificultad['duracion_minima']:
        return Rechazo(DURACION)

    if (not isinstance(caidos, list) or not all(type(c) is int for c in caidos)
            or len(set(caidos)) != len(caidos) or not set(caidos) <= set(automatas)):
        return Rechazo(CAIDOS)

    return Final(
        [1 if a >= CERRADO else round(float(a), 3) for a in alturas], float(duracion), set(caidos))
