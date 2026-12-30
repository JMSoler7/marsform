"""La conquista a pie: encerrar un nido con pilones de luz (`docs/diseno.md` §21). Qué celdas son de
este tipo, cómo de dura es la partida y qué se le cree al cliente al terminar.

Las cifras llegan en `reglas`, el contenido de `catalogo/pilones.json`.
"""
import math
from typing import NamedTuple

# Los dos tipos de conquista de una celda.
MURALLA = 'muralla'
NIDO = 'nido'

DURACION = 'duracion'
PILONES = 'pilones'
CAIDOS = 'caidos'


class Rechazo(NamedTuple):
    """Por qué no."""

    motivo: str


class Final(NamedTuple):
    """Un final aceptado."""

    duracion: float
    caidos: set


def tipo_de(x, y, semilla, azar, *, reglas):
    """El tipo de una celda, fijo para cada partida. `azar` es un número propio de la celda.

    Va en damero, para que dos vecinas procuren no repetir: unas son nido siempre y, de las otras,
    `mas_nidos` de cada cien también, así que hay algo más de nidos que de murallas.
    """
    if (x + y + semilla) % 2 == 0:
        return NIDO
    return NIDO if azar % 100 < reglas['mas_nidos'] else MURALLA


def nivel_de(anillo, *, reglas):
    return [one for one in reglas['niveles'] if one['desde_anillo'] <= anillo][-1]


def dificultad(anillo, *, azar, cuadrilla, reglas):
    """Los parámetros de la partida, que se congelan al empezar. Con menos brigada que la de
    referencia vienen menos bichos y muerden menos. `cuadrilla` son las `estadisticas` de los
    autómatas que entran; `azar`, el número de la celda, del que sale la forma del mapa.
    """
    nivel = nivel_de(anillo, reglas=reglas)
    forma = azar % len(reglas['formas'])
    pilones = reglas['formas'][forma]
    brigada = reglas['brigada']
    fuerza = min(1, sum(one['fuerza'] for one in cuadrilla) / brigada['fuerza']) if cuadrilla else 1
    factor = brigada['minimo'] + (1 - brigada['minimo']) * fuerza
    return {
        'tipo': NIDO,
        'anillo': anillo,
        'nivel': nivel['key'],
        'forma': forma,
        'pilones': pilones,
        'ritmo': round(nivel['ritmo'] * factor, 2),
        'vida': nivel['vida'],
        'dano': round(nivel['dano'] * factor, 3),
        'cosa': nivel['cosa'],
        'paciencia': nivel['paciencia'],
        # Encender cada uno y aguantar con todos: antes no se puede ganar.
        'duracion_minima': int(pilones * reglas['reglas']['tarda'] + reglas['reglas']['aguanta']) - 1,
        'duracion_maxima': reglas['duracion']['maxima'],
    }


def _numero(valor):
    return (isinstance(valor, (int, float)) and not isinstance(valor, bool)
            and math.isfinite(valor))


def revisar(*, ganada, pilones, duracion, caidos, automatas, transcurrido, dificultad, reglas):
    """Si lo que cuenta el cliente al terminar se puede creer. Devuelve un `Final` o un `Rechazo`.

    Mínima, como en la muralla: `pilones` son los que estaban encendidos al acabar; ganada, todos.
    """
    total = dificultad['pilones']
    if type(pilones) is not int or not 0 <= pilones <= total or (ganada and pilones != total):
        return Rechazo(PILONES)
    if (not _numero(duracion) or duracion < 0
            or duracion > min(dificultad['duracion_maxima'],
                              transcurrido + reglas['duracion']['margen'])):
        return Rechazo(DURACION)
    if ganada and min(duracion, transcurrido) < dificultad['duracion_minima']:
        return Rechazo(DURACION)
    if (not isinstance(caidos, list) or not all(type(c) is int for c in caidos)
            or len(set(caidos)) != len(caidos) or not set(caidos) <= set(automatas)):
        return Rechazo(CAIDOS)
    return Final(float(duracion), set(caidos))
