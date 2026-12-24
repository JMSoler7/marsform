"""La población (`docs/diseno.md` §6). De momento, solo la comida.

La comida es un **caudal**, como la energía: no se guarda, no tiene almacén, no se gasta en construir
y ningún edificio la consume. La dan las celdas propias en etapa verde (`terraformacion.verdes`, con
el tope del planeta puesto), tengan edificio o no. Una ración alimenta a una persona.

La cifra (provisional) está en `catalogo/poblacion.json`.
"""

import json
from pathlib import Path

from . import terraformacion

FICHERO = Path(__file__).resolve().parent.parent / 'catalogo' / 'poblacion.json'
RACIONES_POR_CELDA_VERDE = json.loads(
    FICHERO.read_text(encoding='utf-8'))['raciones_por_celda_verde']


def comida_producida(niveles, tope):
    """Las raciones de la colonia. `niveles` es `{(x, y): nivel}` de todas las celdas propias."""
    return RACIONES_POR_CELDA_VERDE * len(terraformacion.verdes(niveles, tope))
