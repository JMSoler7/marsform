"""La faena: trabajar la tierra ya tomada (`docs/diseno.md` §3 y §9, decisión #198).

Cada faena sube **un paso** el suelo de una celda conquistada, hasta el verde. La etapa que se ve
sigue sin pasar del tope del planeta (`planeta.tope_de_etapa`): lo trabajado por encima se guarda en
la celda y aparece cuando el clima lo permite. Hay una sola cuadrilla de faena por planeta, aparte de
las de obra, y después de cada orden descansa `descanso_segundos` (`catalogo/faena.json`,
provisional). No cuesta nada.

### Qué tienen que recibir las funciones

`niveles`, `{(x, y): nivel}` de todas las celdas propias del planeta; `faenas`, `{(x, y): cuántas}`
lleva cada una; y `lista_en`, cuándo vuelve a estar libre la cuadrilla (`None` si no ha salido).
"""

import json
from datetime import datetime, timedelta
from pathlib import Path
from typing import NamedTuple

from . import terraformacion

FICHERO = Path(__file__).resolve().parent.parent / 'catalogo' / 'faena.json'
_DATOS = json.loads(FICHERO.read_text(encoding='utf-8'))
DESCANSO = timedelta(seconds=_DATOS['descanso_segundos'])
# El nombre de cada paso, por la etapa a la que lleva.
PASOS = {int(etapa): nombre for etapa, nombre in _DATOS['pasos'].items()}

SIN_TOMAR = 'sin_tomar'
AL_MAXIMO = 'al_maximo'
DESCANSANDO = 'descansando'


class Faena(NamedTuple):
    """Una orden aceptada: cómo queda la celda y cuándo se puede dar otra."""

    paso: str
    faenas: int
    lista_en: datetime


class Rechazo(NamedTuple):
    motivo: str


def suelo(x, y, niveles, faenas):
    """La etapa a la que ha llegado el suelo de una celda propia, sin mirar el tope del planeta."""
    return terraformacion.etapa(
        x, y, niveles[(x, y)], niveles, terraformacion.ETAPA_VERDE, faenas.get((x, y), 0))


def paso(x, y, niveles, faenas):
    """El nombre de la faena que admite la celda, o `None` si no admite ninguna."""
    if (x, y) not in niveles:
        return None
    return PASOS.get(suelo(x, y, niveles, faenas) + 1)


def espera(lista_en, now):
    """Los segundos que le quedan de descanso a la cuadrilla."""
    return 0 if lista_en is None else max(0, int((lista_en - now).total_seconds() + 0.999))


def por_trabajar(niveles, faenas):
    """Las celdas propias que admiten faena, descanse o no la cuadrilla."""
    return [(x, y) for x, y in niveles if paso(x, y, niveles, faenas)]


def trabajar(x, y, *, niveles, faenas, lista_en, now):
    """La `Faena` de la celda (x, y) si la orden se acepta ahora, o su `Rechazo`."""
    if (x, y) not in niveles:
        return Rechazo(SIN_TOMAR)
    nombre = paso(x, y, niveles, faenas)
    if nombre is None:
        return Rechazo(AL_MAXIMO)
    if lista_en is not None and now < lista_en:
        return Rechazo(DESCANSANDO)
    return Faena(nombre, faenas.get((x, y), 0) + 1, now + DESCANSO)
