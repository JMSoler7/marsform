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

    `factor` es lo que la acortan las reparaciones (ver `support.factor_averias`).
    """
    return max(1, round(_crece(reglas['averia'], anillo) * factor))


def construir_de_referencia(anillo, *, reglas):
    """Lo que levanta entre todos la brigada de referencia en una celda de este anillo: cuanto más,
    antes se cierra. La lista del catálogo va por anillos y el último vale para los siguientes.
    """
    curva = reglas['brigada']['construir']
    return curva[min(anillo, len(curva)) - 1]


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


def plaga(anillo, azar, *, reglas):
    """Las castas de más que trae la horda de una celda de este anillo, o `None` si no trae. `azar`
    es el número propio de la celda, de 0 a menos de 1: la misma celda tiene siempre la misma plaga.
    Devuelve su `key` (la casta que manda, o `mezcla`), `nombre`, `aviso` y `partes`, qué parte de
    la horda es de cada casta.
    """
    plagas = reglas['plagas']
    hay = [casta for casta, desde in plagas['desde'].items() if anillo >= desde]
    if not hay or azar < plagas['sin_castas']:
        return None
    opciones = hay + (['mezcla'] if len(hay) > 1 else [])
    cual = (azar - plagas['sin_castas']) / (1 - plagas['sin_castas'])
    key = opciones[min(len(opciones) - 1, int(cual * len(opciones)))]
    partes = plagas['mezcla'] if key == 'mezcla' else plagas['manda'][key]
    return {
        'key': key, **plagas['textos'][key],
        'partes': {casta: parte for casta, parte in partes.items() if casta in hay},
    }


def castas(*, reglas):
    """Las cifras de las castas de las plagas, que viajan con la partida."""
    return {key: dict(cifras) for key, cifras in reglas['castas'].items()}


def dificultad(anillo, *, nido, guardia, alturas, cuadrilla, reglas, azar=None):
    """Los parámetros de la partida de una celda. Crecen con el anillo, y un nido de jefe o La
    Guardia los suben por encima (en el anillo 1 no hay ni lo uno ni lo otro). Lo que ponen el
    anillo y la celda es para la brigada de referencia: con menos, hay menos bichos. Se congelan al
    empezar. `obra` ya no cambia nada en la partida: el muro solo sube matando (#604). Con `azar`,
    el número de la celda, lleva además su `plaga` (ver `plaga`).

    `cuadrilla` son las `estadisticas` de los autómatas que entran.
    """
    curvas = reglas['dificultad']
    valores = {
        clave: _crece(curvas[clave], anillo)
        for clave in ('ritmo', 'tope', 'horda', 'vida_bichos', 'velocidad_bichos')}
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
        'plaga': None if azar is None else plaga(anillo, azar, reglas=reglas),
    }


def mejoras_de(chasis, *, reglas):
    """Las mejoras de cochera que le sirven a este chasis, en el orden del catálogo."""
    return [one for one in reglas['mejoras'] if chasis in one.get('solo', [chasis])]


def efecto(mejora, nivel):
    """Lo que da una mejora (su entrada del catálogo) con una cochera de este nivel, en palabras."""
    return mejora['efecto'].format(round(mejora['por_nivel'] * nivel * 100))


def estadisticas(chasis, nivel, crecimiento, *, reglas, mejoras=None):
    """Lo que vale dentro de la partida un autómata de este chasis y nivel, o `None` si el catálogo
    no lo tiene. `crecimiento` es el `power_growth` del chasis, con el que sube su daño. `mejoras` son
    las de sus cocheras, `{key: nivel}`; las que no le sirven no cuentan, y ninguna sube la fuerza.
    """
    base = next((one for one in reglas['automatas'] if one['key'] == chasis), None)
    if base is None:
        return None
    pasos = max(0, nivel - 1)
    suben = reglas['por_nivel']
    dano = float(crecimiento) ** pasos
    puestas = {
        one['key']: (mejoras or {})[one['key']]
        for one in mejoras_de(chasis, reglas=reglas) if (mejoras or {}).get(one['key'])
    }
    plus = {
        one['key']: one['por_nivel'] * puestas.get(one['key'], 0) for one in reglas['mejoras']}
    serie = suben['vida'] ** pasos
    return {
        'vida': round(base['vida'] * serie * (1 + plus['blindaje'])),
        'dano': round(base['dano'] * dano, 1),
        'disparo': round(base['disparo'] * dano, 1),
        'recarga': round(
            base['recarga'] * max(reglas['recarga_minima'], suben['recarga'] ** pasos)
            * (1 - plus['recarga']), 2),
        'velocidad': round(base['velocidad'] * suben['velocidad'] ** pasos, 2),
        'construir': round(base['construir'] * suben['construir'] ** pasos, 4),
        # Disparos por segundo; 0, sin cañón.
        'cadencia': round(base.get('cadencia', 0) * (1 + plus['cadencia']), 2),
        'habilidad': base['habilidad'],
        # Las mejoras puestas y sus factores: la vida que da la serie sola y la que añade el
        # blindaje, la prisa del cañón, la parte del tiro que se lleva un segundo bicho y cuánto
        # más abarca la habilidad.
        'mejoras': puestas,
        'serie': round(serie, 4),
        'blindaje': round(1 + plus['blindaje'], 2),
        'prisa': round(1 + plus['cadencia'], 2),
        'doble': round(plus['doble'], 2),
        'area': round(1 + plus['carga'], 2),
        # Lo que cuenta para la dificultad. Sube mucho menos que el daño: subir un taller tiene
        # que hacer las celdas más fáciles, no más difíciles.
        'fuerza': round(base['fuerza'] * suben['fuerza'] ** pasos, 2),
    }


def tirador(*, reglas):
    """La ametralladora del jugador en lo alto de la muralla: daño por impacto (`dano`), disparos
    por segundo (`cadencia`), lo que se calienta con cada uno (`calor`, de 0 a 1), lo que se enfría
    por segundo (`enfriado`), a qué calor vuelve tras bloquearse (`vuelve`), a cuánto de donde se
    apunta da (`radio`) y qué parte del daño le entra al gigante (`gigante`). Todavía no la sube
    nada: cuando haya mejoras, entran por aquí.
    """
    return dict(reglas['tirador'])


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
