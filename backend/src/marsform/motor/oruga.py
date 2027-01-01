"""La conquista a pie: traer la oruga hasta la muralla y aguantar el asedio (`docs/diseno.md` §21).
Cómo de dura es la partida y qué se le cree al cliente al terminar. Qué celdas son de este tipo lo
dice `motor.pilones.tipo_de`.

Las cifras llegan en `reglas`, el contenido de `catalogo/oruga.json`.
"""
from .pilones import ORUGA, cifras_de, factor_de_lejos, nivel_de, revisar_a_pie

TRAMOS = 'tramos'


def dificultad(anillo, *, azar=0, cuadrilla, reglas):
    """Los parámetros de la partida, que se congelan al empezar. Como en el nido, con menos brigada
    que la de referencia vienen menos bichos y muerden menos; lejos, más. `azar` es el número de la celda,
    del que sale su recorrido.
    """
    nivel = nivel_de(anillo, reglas=reglas)
    cifras = cifras_de(anillo, ('ritmo', 'vida', 'dano', 'cosa'), reglas=reglas)
    brigada = reglas['brigada']
    fuerza = min(1, sum(one['fuerza'] for one in cuadrilla) / brigada['fuerza']) if cuadrilla else 1
    factor = brigada['minimo'] + (1 - brigada['minimo']) * fuerza
    lejos = factor_de_lejos(anillo, reglas=reglas)
    return {
        'tipo': ORUGA,
        'anillo': anillo,
        'nivel': nivel['key'],
        'recorrido': azar % len(reglas['recorridos']),
        'tramos': reglas['reglas']['tramos'],
        'gigante': nivel['gigante'],
        'ritmo': round(cifras['ritmo'] * factor * lejos, 2),
        'vida': cifras['vida'],
        'dano': round(cifras['dano'] * factor * lejos, 3),
        'cosa': cifras['cosa'],
        # La travesía y lo que tarda en salir la horda del asedio: antes no se puede ganar.
        'duracion_minima': reglas['duracion']['travesia'] + reglas['duracion']['asedio'] - 1,
        'duracion_maxima': reglas['duracion']['maxima'],
    }


def revisar(*, ganada, tramos, duracion, caidos, automatas, transcurrido, dificultad, reglas):
    """Si lo que cuenta el cliente al terminar se puede creer. Devuelve un `pilones.Final` o un
    `pilones.Rechazo`. `tramos` son los que estaban levantados al acabar; ganada, todos.
    """
    return revisar_a_pie(
        ganada=ganada, hechos=tramos, total=dificultad['tramos'], motivo=TRAMOS,
        duracion=duracion, caidos=caidos, automatas=automatas, transcurrido=transcurrido,
        dificultad=dificultad, reglas=reglas)
