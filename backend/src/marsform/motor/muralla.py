"""La conquista jugada, «La muralla avanza» (`docs/diseno.md` §18): dificultad, estadísticas de los
autómatas y qué se le cree al cliente al terminar.

Las cifras llegan en `reglas`, el contenido de `catalogo/muralla.json`.
"""

import math
from typing import NamedTuple

from . import modulos as modulos_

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


def alturas_de(guardadas, forma, *, reglas):
    """Las alturas con las que empieza una partida: las guardadas o las de la celda intacta.

    `forma` es el número de la celda que elige entre las `formas_iniciales`: con el mismo, la misma.
    """
    formas = reglas['formas_iniciales']
    iniciales = formas[forma % len(formas)]
    if len(guardadas or []) == len(iniciales):
        return list(guardadas)
    return list(iniciales)


def elegir(libres, pedida, *, reglas):
    """Qué plazas libres entran con la escuadra que pide el jugador. `libres` es el chasis de cada
    plaza libre y `pedida`, el chasis de cada autómata que quiere llevar. Devuelve los índices de
    `libres`, en su orden, o `None` si pide ninguno, más de los que caben o alguno que no está libre.
    """
    if (not isinstance(pedida, list) or not 0 < len(pedida) <= reglas['escuadra']
            or not all(isinstance(chasis, str) for chasis in pedida)):
        return None
    elegidos = []
    for chasis in pedida:
        hueco = next((i for i, libre in enumerate(libres)
                      if libre == chasis and i not in elegidos), None)
        if hueco is None:
            return None
        elegidos.append(hueco)
    return sorted(elegidos)


def proponer(libres, recordada, *, reglas):
    """Las plazas libres que salen puestas (índices de `libres`, en su orden): las de la última
    escuadra elegida y, por cada una que ya no esté libre, otra. `recordada` es lo que guardó
    `recordar`, o vacío. Se completa hasta el tope, salvo que el jugador eligiera llevar menos.
    """
    recordada = recordada or {}
    quiere = recordada.get('chasis') or []
    cuantos = min(reglas['escuadra'], len(quiere) if recordada.get('corta') else len(libres))
    elegidos = []
    for chasis in quiere:
        hueco = next((i for i, libre in enumerate(libres)
                      if libre == chasis and i not in elegidos), None)
        if hueco is not None and len(elegidos) < cuantos:
            elegidos.append(hueco)
    for i in range(len(libres)):
        if i not in elegidos and len(elegidos) < cuantos:
            elegidos.append(i)
    return sorted(elegidos)


def recordar(libres, elegidos, *, reglas):
    """Lo que se guarda de una escuadra elegida a mano. `corta`: llevaba menos de los que podía."""
    return {
        'chasis': [libres[i] for i in elegidos],
        'corta': len(elegidos) < min(reglas['escuadra'], len(libres)),
    }


def _crece(curva, anillo):
    return min(curva['max'], curva['base'] + curva['por_anillo'] * (anillo - 1))


def segundos_de_averia(anillo, *, reglas, factor=1):
    """Cuánto dura la avería de un autómata caído en una celda de este anillo.

    `factor` es lo que la acortan las reparaciones.
    """
    return max(1, round(_crece(reglas['averia'], anillo) * factor))


def construir_de_referencia(anillo, *, reglas):
    """Lo que levanta entre todos la brigada de referencia en una celda de este anillo: cuanto más,
    antes se cierra. La lista del catálogo va por anillos y el último vale para los siguientes.
    """
    curva = reglas['brigada']['construir']
    return curva[min(anillo, len(curva)) - 1]


def brigada_de(libres, *, reglas):
    """Las `estadisticas` con las que se mide la dificultad: las máquinas libres más fuertes, hasta
    las que caben, **entren o no**. Quien tiene cuatro y lleva una pelea contra lo mismo que si
    llevara las cuatro: llevar menos no es un atajo (#966).
    """
    return sorted(libres, key=lambda one: -one['fuerza'])[:reglas['escuadra']]


def _compensa(cuadrilla, anillo, *, reglas):
    """Cuánto se ayuda a una brigada más floja que la de referencia: por cuánto se multiplica su
    obra y qué parte de la fuerza de referencia tiene (de 0 a 1), que es lo que se rebaja a los
    bichos. A la que llega o la supera no se le toca: subir talleres y poner cocheras se nota
    (`docs/diseno.md` §18). Sin nadie libre no hay partida, y no se ayuda.
    """
    if not cuadrilla:
        return 1, 1
    referencia = reglas['brigada']
    obra = max(1, construir_de_referencia(anillo, reglas=reglas)
               / sum(one['construir'] for one in cuadrilla))
    fuerza = min(1, sum(one['fuerza'] for one in cuadrilla) / referencia['fuerza'])
    return obra, fuerza


def dificultad(anillo, *, nido, guardia, alturas, cuadrilla, reglas):
    """Los parámetros de la partida de una celda. Crecen con el anillo, y un nido de jefe o La
    Guardia los suben por encima (en el anillo 1 no hay ni lo uno ni lo otro). Lo que ponen el
    anillo y la celda es para la brigada de referencia: con menos, hay menos bichos. Se congelan al
    empezar. `obra` ya no cambia nada en la partida: el muro solo sube matando (#604).

    `cuadrilla` son las `estadisticas` de los autómatas que cuentan (`brigada_de`).
    """
    curvas = reglas['dificultad']
    valores = {
        clave: _crece(curvas[clave], anillo)
        for clave in ('ritmo', 'tope', 'horda', 'vida_bichos', 'velocidad_bichos')}
    # Más allá de las primeras celdas los bichos aguantan más (#888). Va sobre el resultado de la
    # curva, con su `max` ya aplicado.
    duros = curvas['duros']
    if anillo >= duros['desde_anillo']:
        valores['vida_bichos'] *= duros['vida_bichos']
    escalon = curvas['gigantes']
    gigantes = 0
    if anillo >= escalon['desde_anillo']:
        gigantes = min(
            escalon['max'], 1 + (anillo - escalon['desde_anillo']) // escalon['cada_anillos'])
    nido, guardia = nido and anillo > 1, guardia and anillo > 1
    for hay, clave in ((nido, 'nido'), (guardia, 'guardia')):
        if not hay:
            continue
        extra = curvas[clave]
        valores['ritmo'] *= extra['ritmo']
        valores['vida_bichos'] *= extra['vida_bichos']
        valores['tope'] += extra['tope']
        valores['horda'] *= extra['horda']
        gigantes += extra['gigantes']

    # Los primeros anillos se ganan también llevando los autómatas de uno en uno (#580).
    primeras = curvas['primeras']
    if anillo <= primeras['hasta_anillo']:
        for clave in ('ritmo', 'tope', 'horda', 'vida_bichos'):
            valores[clave] *= primeras[clave]

    obra, fuerza = _compensa(cuadrilla, anillo, reglas=reglas)
    valores['ritmo'] *= fuerza
    # La horda encoge menos que la fuerza: también la brigada de inicio ve muchos bichos.
    tamano = fuerza ** reglas['brigada']['exponente_horda']
    valores['tope'] = max(reglas['brigada']['tope_minimo'], valores['tope'] * tamano)
    valores['horda'] *= tamano
    valores['vida_bichos'] *= fuerza ** reglas['brigada']['exponente_vida']

    duracion = reglas['duracion']
    # Cuanto menos muro falte, antes se puede cerrar.
    falta = sum(1 - altura for altura in alturas) / len(alturas)
    minima = (duracion['minima_base'] + duracion['minima_por_anillo'] * (anillo - 1)) * falta
    return {
        'anillo': anillo,
        'nido': nido,
        'guardia': guardia,
        'ritmo': round(valores['ritmo'], 2),
        # Cuántos vivos a la vez, como mucho, y cuántos son en toda la partida.
        'tope': int(valores['tope']),
        'horda': int(valores['horda']),
        'gigantes': gigantes,
        'gigante': round(fuerza, 2),
        'obra': round(obra, 2),
        'vida_bichos': round(valores['vida_bichos'], 2),
        'velocidad_bichos': round(valores['velocidad_bichos'], 2),
        'duracion_minima': int(minima),
        'duracion_maxima': duracion['maxima'],
    }


def plaga_de(anillo, azar, *, reglas):
    """La plaga de una celda: qué castas nuevas trae su horda (#824), o `None` si no trae ninguna.

    `azar` es el número propio de la celda, así que es siempre la misma. Una de cada `sin` no tiene;
    las demás se reparten entre los tipos que ya salen en ese anillo. Cada casta viaja con la `parte`
    de la horda que le toca y sus cifras.
    """
    plagas = reglas['plagas']
    tipos = [one for one in plagas['tipos'] if one['desde_anillo'] <= anillo]
    # Las dos últimas cifras ya eligen el tipo de conquista (`motor.pilones.tipo_de`).
    azar //= 100
    if not tipos or azar % plagas['sin'] == 0:
        return None
    tipo = tipos[azar // plagas['sin'] % len(tipos)]
    return {
        'key': tipo['key'], 'nombre': tipo['nombre'], 'aviso': tipo['aviso'],
        'castas': {
            casta: {'parte': parte, **plagas['castas'][casta]}
            for casta, parte in tipo['partes'].items()},
    }


def estadisticas(chasis, modulos=None, *, reglas):
    """Lo que vale dentro de la partida una máquina de este chasis con estos módulos (`{key:
    nivel}`), o `None` si el catálogo no lo tiene. La fuerza de una máquina son sus módulos: no hay
    nivel de taller (#831). Ninguno sube la `fuerza`, que mide cuánta brigada es.
    """
    base = next((one for one in reglas['automatas'] if one['key'] == chasis), None)
    if base is None:
        return None
    puestos = {clave: nivel for clave, nivel in (modulos or {}).items() if nivel}
    plus = modulos_.plus(puestos, chasis=chasis, reglas=reglas)
    propia = modulos_.propia(puestos, chasis=chasis, reglas=reglas)
    extra = lambda clave: 1 + propia.get(clave, 0)  # noqa: E731
    dano = (1 + plus['municion']) * extra('dano')
    return {
        'vida': round(base['vida'] * (1 + plus['blindaje']) * extra('vida')),
        'dano': round(base['dano'] * dano, 1),
        'disparo': round(base['disparo'] * dano, 1),
        'recarga': round(
            base['recarga'] * max(
                reglas['recarga_minima'],
                modulos_.menos(plus['refrigeracion'] + propia.get('recarga', 0), reglas=reglas)), 2),
        'velocidad': round(base['velocidad'] * (1 + plus['motor']) * extra('velocidad'), 2),
        'construir': base['construir'],
        'cadencia': round(base.get('cadencia', 0) * (1 + plus['cadencia']), 2),
        'habilidad': base['habilidad'],
        'modulos': puestos,
        'serie': round(dano, 4),
        'blindaje': round((1 + plus['blindaje']) * extra('vida'), 2),
        'prisa': round(1 + plus['cadencia'], 2),
        'doble': round(propia.get('doble', 0), 2),
        'area': round((1 + plus['optica']) * extra('area'), 2),
        'averia': round(modulos_.menos(plus['reparacion'], reglas=reglas), 2),
        'fuerza': base['fuerza'],
    }


def tirador(niveles=None, *, reglas):
    """La ametralladora del jugador en lo alto de la muralla: daño por impacto (`dano`), disparos
    por segundo (`cadencia`), lo que se calienta con cada uno (`calor`, de 0 a 1), lo que se enfría
    por segundo (`enfriado`), a qué calor vuelve tras bloquearse (`vuelve`), a cuánto de donde se
    apunta da (`radio`) y qué parte del daño le entra al gigante (`gigante`). `niveles` son las
    barras que el jugador ha comprado con monedas (`motor.modulos.tirador`).
    """
    return modulos_.tirador(niveles, reglas=reglas)


def _numero(valor):
    return (isinstance(valor, (int, float)) and not isinstance(valor, bool)
            and math.isfinite(valor))


def revisar(*, ganada, alturas, duracion, caidos, automatas, transcurrido, dificultad, reglas):
    """Si lo que cuenta el cliente al terminar se puede creer. Devuelve un `Final` o un `Rechazo`.

    Es una validación mínima: la partida corre en el navegador. `automatas` son los que entraron,
    `transcurrido` los segundos de reloj desde que empezó y `dificultad` la congelada entonces.
    """
    if (not isinstance(alturas, list) or len(alturas) != len(reglas['formas_iniciales'][0])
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
