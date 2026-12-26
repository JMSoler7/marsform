"""Las reservas: lo que las perforadoras sacan de los yacimientos y se acumula hasta un techo.

El techo es el mismo para cada clase: el base de `catalogo/reservas.json` más lo que sumen las naves
de acopio. Las clases son las de los yacimientos. Las cifras son provisionales. Ver
`docs/diseno.md` §5.

### Qué tienen que tener los objetos

* **El estado:** un atributo por clase (`Decimal`): `hielo`, `metales`, `minerales`.
* **La parcela:** lo que pide `tramos.py`.
* **El plano:** lo que pide `economia.py`, más `extrae_por_hora`, `sube_techo` y `output_growth`.
"""

import json
from datetime import timedelta
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path

from .. import terrain
from . import planeta, planos
from .tramos import tramos

FICHERO = Path(__file__).resolve().parent.parent / 'catalogo' / 'reservas.json'

ZERO = Decimal('0')
# La precisión con la que se guardan las cantidades.
PASO = Decimal('0.0000000001')
MICROSEGUNDOS_POR_HORA = Decimal(3_600_000_000)


def leer(ruta=FICHERO):
    """El catálogo de las reservas, con las cifras ya en `Decimal`."""
    datos = json.loads(Path(ruta).read_text(encoding='utf-8'))
    datos['techo_base'] = Decimal(datos['techo_base'])
    return datos


CATALOGO = leer()
CLASES = tuple(clase['key'] for clase in terrain.YACIMIENTOS['clases'])


def _techo(en_pie):
    return CATALOGO['techo_base'] + sum(
        (planos.techo_at(p.blueprint, p.level) for p in en_pie), ZERO)


def _por_hora(en_pie, semilla, cuerpo):
    """Lo que sacan por hora las perforadoras en pie y con energía, por clase."""
    total = dict.fromkeys(CLASES, ZERO)
    for p in en_pie:
        cantidad = planos.extraccion_at(p.blueprint, p.level)
        if not cantidad or p.callado:
            continue
        clase = terrain.yacimiento(p.x, p.y, semilla, cuerpo)
        if clase is not None:
            total[clase] += cantidad * p.rinde
    return total


def avanzar(estado, parcelas, desde, now, *, semilla, origin_power, origin_parts,
            verdes=frozenset(), cuerpo=planeta.MARTE, ciclo=None):
    """Sumar al estado lo extraído entre `desde` y `now`, sin pasar del techo de cada tramo.

    El reloj no es suyo: `desde` es hasta cuándo está contado el planeta, y ponerlo en `now` es cosa
    de `planeta.avanzar`. Lo que ya estuviera por encima del techo se queda como está. Con `ciclo`
    (ver `planeta.Ciclo`), de noche no extrae la perforadora que se quede sin energía.
    """
    if now <= desde or not any(
            p.blueprint_id is not None and p.blueprint.extrae_por_hora for p in parcelas):
        return
    for a, b, en_pie in tramos(
            parcelas, desde, now, origin_power=origin_power, origin_parts=origin_parts,
            verdes=verdes, ciclo=ciclo):
        techo = _techo(en_pie)
        tramo = (b - a) // timedelta(microseconds=1)
        for clase, cantidad in _por_hora(en_pie, semilla, cuerpo).items():
            if not cantidad:
                continue
            antes = getattr(estado, clase)
            despues = min(techo, antes + cantidad * tramo / MICROSEGUNDOS_POR_HORA)
            setattr(estado, clase, max(antes, despues).quantize(PASO, rounding=ROUND_HALF_UP))


def situacion(parcelas, now, *, semilla, origin_power, origin_parts, verdes=frozenset(),
              cuerpo=planeta.MARTE, ciclo=None):
    """El techo y lo que se extrae **por hora** en este momento: `(techo, {clase: por_hora})`."""
    ((_, _, en_pie),) = tramos(
        parcelas, now, now, origin_power=origin_power, origin_parts=origin_parts, verdes=verdes,
        ciclo=ciclo)
    return _techo(en_pie), _por_hora(en_pie, semilla, cuerpo)
