"""La primera expedición a otro cuerpo (`docs/diseno.md` §8, decisión #208).

Sale de un Puerto terminado en Marte, con una carga fija que se paga al salir: monedas, de la
cartera de la partida, y reservas de Marte. Tarda lo que diga `catalogo/expedicion.json` (cifras
provisionales) y va una sola: al llegar, el destino queda alcanzado y no se manda otra.
"""

import json
from datetime import datetime, timedelta
from decimal import Decimal
from pathlib import Path
from typing import NamedTuple

from . import construccion, economia

FICHERO = Path(__file__).resolve().parent.parent / 'catalogo' / 'expedicion.json'
_CIFRAS = json.loads(FICHERO.read_text(encoding='utf-8'))
DESTINO = _CIFRAS['destino']
HORAS = _CIFRAS['horas']
CARGA = {recurso: Decimal(cantidad) for recurso, cantidad in _CIFRAS['carga'].items()}

# Los motivos para no mandarla, en el orden en el que se miran.
YA_ALCANZADO = 'ya_alcanzado'
YA_EN_CAMINO = 'ya_en_camino'
SIN_PUERTO = 'sin_puerto'
SIN_DINERO = 'sin_dinero'
SIN_RESERVAS = 'sin_reservas'


class Salida(NamedTuple):
    """Una expedición que se puede mandar."""

    coste: dict
    llega_en: datetime


class Rechazo(NamedTuple):
    """Por qué no sale. `faltas`, solo en `SIN_RESERVAS`: cuánto falta de cada una."""

    motivo: str
    faltas: dict = None


def mandar(*, hay_puerto, en_camino, alcanzado, monedas, existencias, now):
    """La `Salida` o el `Rechazo`.

    `hay_puerto` es si hay un Puerto terminado en Marte, y `existencias`, las reservas de Marte.
    """
    if alcanzado:
        return Rechazo(YA_ALCANZADO)
    if en_camino:
        return Rechazo(YA_EN_CAMINO)
    if not hay_puerto:
        return Rechazo(SIN_PUERTO)
    if monedas < CARGA.get(economia.MONEY, 0):
        return Rechazo(SIN_DINERO)
    if faltas := construccion.reservas_que_faltan(CARGA, existencias):
        return Rechazo(SIN_RESERVAS, faltas)
    return Salida(dict(CARGA), now + timedelta(hours=HORAS))
