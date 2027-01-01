"""Los materiales: hielo, metales y minerales.

Salen del saqueo, de las celdas ganadas, de los nidos y de los extractores, y no tienen techo. Las
clases son las de `catalogo/yacimientos.json`. Ver `docs/diseno.md` §23.
"""

from decimal import Decimal

from .. import terrain

ZERO = Decimal('0')
CLASES = tuple(clase['key'] for clase in terrain.YACIMIENTOS['clases'])


def reservas_que_faltan(coste, existencias):
    """Cuánto falta de cada material para pagar `coste`. Vacío si alcanza."""
    faltas = {}
    for clase in CLASES:
        falta = Decimal(coste.get(clase, 0)) - Decimal((existencias or {}).get(clase, 0))
        if falta > ZERO:
            faltas[clase] = falta
    return faltas
