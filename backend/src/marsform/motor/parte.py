"""El parte de la colonia: qué ha cambiado desde la última visita (`docs/diseno.md` §9).

Se compara una foto de la colonia guardada entonces con otra de ahora. La foto es un diccionario que
se puede guardar en JSON: las celdas conquistadas, los edificios en pie, las reservas y los
parámetros del planeta. La hora va aparte.
"""

from collections import Counter
from decimal import Decimal
from types import SimpleNamespace

from . import planeta

# Subidas más pequeñas no se cuentan: el parte las enseñaría como «+0».
MINIMO_RESERVA = Decimal('1')
MINIMO_PARAMETRO = Decimal('0.01')


def _clave(x, y):
    return f'{x},{y}'


def _celda(clave):
    x, y = clave.split(',')
    return int(x), int(y)


def foto(*, celdas, edificios, reservas, planeta):
    """La foto de una colonia.

    `celdas` son los `(x, y)` conquistados; `edificios`, `(x, y, plano, nivel)` de los que están en
    pie; `reservas` y `planeta`, `{clave: Decimal}`.
    """
    return {
        'celdas': sorted(_clave(x, y) for x, y in celdas),
        'edificios': {_clave(x, y): [plano, nivel] for x, y, plano, nivel in edificios},
        'reservas': {clave: str(valor) for clave, valor in reservas.items()},
        'planeta': {clave: str(valor) for clave, valor in planeta.items()},
    }


def _obras(antes, ahora, enterrados):
    """Lo levantado o subido de nivel. Una mudanza no es una obra."""
    # Lo que ha dejado su celda: si aparece igual en otra, es que se ha mudado.
    idos = Counter(
        tuple(edificio) for clave, edificio in antes.items()
        if ahora.get(clave, [None])[0] != edificio[0])
    obras = []
    for clave in sorted(ahora, key=_celda):
        plano, nivel = ahora[clave]
        previo = antes.get(clave)
        if previo and previo[0] == plano:
            if nivel <= previo[1]:
                continue
        elif idos[(plano, nivel)]:
            idos[(plano, nivel)] -= 1
            continue
        elif plano in enterrados:
            # No se construye: ha salido con la celda, que ya se cuenta como conquistada.
            continue
        x, y = _celda(clave)
        obras.append({'x': x, 'y': y, 'plano': plano, 'nivel': nivel})
    return obras


def _subidas(antes, ahora, minimo):
    subidas = {}
    for clave, valor in ahora.items():
        # Lo que la foto no tenía (un recurso añadido después) no ha «subido».
        if clave not in antes:
            continue
        subida = Decimal(valor) - Decimal(antes[clave])
        if subida >= minimo:
            subidas[clave] = subida
    return subidas


def _cruzados(valores, cuerpo):
    """Las claves de los umbrales de `cuerpo` cruzados con los parámetros de una foto."""
    estado = SimpleNamespace(cuerpo=cuerpo, **{
        **planeta.iniciales(cuerpo),
        **{clave: Decimal(valor) for clave, valor in valores.items()}})
    return [umbral['key'] for umbral in planeta.cruzados(estado)]


def parte(antes, ahora, *, segundos, minimo_segundos, cuerpo, enterrados=frozenset()):
    """Lo que ha cambiado entre dos fotos, o `None` si no toca enseñar nada.

    `segundos` son los que han pasado desde la primera. No sale si son menos de `minimo_segundos`
    o si no hay nada que contar. Los almacenes llenos y las cuadrillas paradas no son cambios: los
    añade quien llama a un parte que ya sale.

    `umbrales` son las claves de los de `cuerpo` que se han cruzado entre una foto y otra.
    """
    if segundos < minimo_segundos:
        return None
    cambios = {
        'obras': _obras(antes['edificios'], ahora['edificios'], enterrados),
        'celdas': [
            {'x': x, 'y': y}
            for x, y in sorted(map(_celda, set(ahora['celdas']) - set(antes['celdas'])))
        ],
        'reservas': _subidas(antes['reservas'], ahora['reservas'], MINIMO_RESERVA),
        'planeta': _subidas(antes['planeta'], ahora['planeta'], MINIMO_PARAMETRO),
        'umbrales': [
            clave for clave in _cruzados(ahora['planeta'], cuerpo)
            if clave not in _cruzados(antes['planeta'], cuerpo)
        ],
    }
    return cambios if any(cambios.values()) else None
