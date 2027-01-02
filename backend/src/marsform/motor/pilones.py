"""La conquista a pie: encerrar un nido con pilones de luz (`docs/diseno.md` §21). Qué celdas son de
este tipo, cómo de dura es la partida y qué se le cree al cliente al terminar.

Las cifras llegan en `reglas`, el contenido de `catalogo/pilones.json`.
"""
import math
from typing import NamedTuple

# Los tipos de conquista de una celda. A pie, el nido y la oruga (`motor.oruga`).
MURALLA = 'muralla'
NIDO = 'nido'
ORUGA = 'oruga'
A_PIE = (NIDO, ORUGA)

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

    Va por turnos de cuatro, para que dos vecinas procuren no repetir: un turno es oruga, otro
    nido, otro muralla y, del último, `mas_nidos` de cada cien son nido y el resto muralla. Así una
    de cada cuatro es oruga, y hay algo más de nidos que de murallas.
    """
    turno = (x + 2 * y + semilla) % 4
    if turno == 0:
        return ORUGA
    if turno == 2:
        return NIDO
    if turno == 1:
        return MURALLA
    return NIDO if azar % 100 < reglas['mas_nidos'] else MURALLA


def nivel_de(anillo, *, reglas):
    return [one for one in reglas['niveles'] if one['desde_anillo'] <= anillo][-1]


def cifras_de(anillo, campos, *, reglas):
    """Las cifras de la partida en este anillo. Las de un nivel son las de su anillo `pleno`; entre
    dos plenos se va de unas a otras por igual en cada anillo, para que ninguno sea un escalón.
    """
    niveles = reglas['niveles']
    antes = [one for one in niveles if one['pleno'] <= anillo][-1:] or niveles[:1]
    despues = [one for one in niveles if one['pleno'] > anillo][:1] or niveles[-1:]
    (uno,), (otro,) = antes, despues
    tramo = otro['pleno'] - uno['pleno']
    parte = max(0, anillo - uno['pleno']) / tramo if tramo > 0 else 0
    return {campo: round(uno[campo] + (otro[campo] - uno[campo]) * parte, 3) for campo in campos}


def factor_de_lejos(anillo, *, reglas):
    """Por cuánto se multiplican los bichos y su mordisco lejos del Núcleo, donde las cifras
    del nivel ya no suben: un `paso` por anillo desde `desde_anillo`, hasta `tope`. Vale para las dos conquistas a pie.
    """
    lejos = reglas['lejos']
    return 1 + min(lejos['tope'], lejos['paso'] * max(0, anillo - lejos['desde_anillo'] + 1))


def dificultad(anillo, *, azar, cuadrilla, reglas):
    """Los parámetros de la partida, que se congelan al empezar. Con menos brigada que la de
    referencia vienen menos bichos y muerden menos; lejos, más (`factor_de_lejos`). `cuadrilla` son
    las `estadisticas` de los autómatas que cuentan (`muralla.brigada_de`); `azar`, el número de la celda, del que sale la forma del mapa.
    """
    nivel = nivel_de(anillo, reglas=reglas)
    cifras = cifras_de(
        anillo, ('ritmo', 'vida', 'dano', 'cosa', 'paciencia'), reglas=reglas)
    forma = azar % len(reglas['formas'])
    pilones = reglas['formas'][forma]
    brigada = reglas['brigada']
    fuerza = min(1, sum(one['fuerza'] for one in cuadrilla) / brigada['fuerza']) if cuadrilla else 1
    factor = brigada['minimo'] + (1 - brigada['minimo']) * fuerza
    lejos = factor_de_lejos(anillo, reglas=reglas)
    return {
        'tipo': NIDO,
        'anillo': anillo,
        'nivel': nivel['key'],
        'forma': forma,
        'pilones': pilones,
        'ritmo': round(cifras['ritmo'] * factor * lejos, 2),
        'vida': cifras['vida'],
        'dano': round(cifras['dano'] * factor * lejos, 3),
        'cosa': cifras['cosa'],
        'paciencia': cifras['paciencia'],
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
    return revisar_a_pie(
        ganada=ganada, hechos=pilones, total=dificultad['pilones'], motivo=PILONES,
        duracion=duracion, caidos=caidos, automatas=automatas, transcurrido=transcurrido,
        dificultad=dificultad, reglas=reglas)


def revisar_a_pie(*, ganada, hechos, total, motivo, duracion, caidos, automatas, transcurrido,
                  dificultad, reglas):
    """Lo común de las conquistas a pie: `hechos` de `total` (pilones o tramos), la duración y los
    caídos.
    """
    if type(hechos) is not int or not 0 <= hechos <= total or (ganada and hechos != total):
        return Rechazo(motivo)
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
