"""Las obras de planeta: pagar monedas para empujar un parámetro (decisión #273).

Hay una por parámetro, en `catalogo/obras_de_planeta.json` (cifras provisionales). Se pagan y el
parámetro sube al momento: no ocupan cuadrilla ni dan renta. No tienen techo, y cada compra cuesta
`factor` veces la anterior. Solo se hacen en Marte.

Las funciones piden el estado de `motor.planeta`, con `obras` además: `{parámetro: veces compradas}`.
"""
import json
from decimal import ROUND_CEILING, Decimal
from pathlib import Path
from typing import NamedTuple

from . import planeta

FICHERO = Path(__file__).resolve().parent.parent / 'catalogo' / 'obras_de_planeta.json'

OTRO_CUERPO = 'otro_cuerpo'
SIN_MONEDAS = 'sin_monedas'


def leer(ruta=FICHERO):
    """Las obras del catálogo, `{parámetro: obra}`, con las cifras en `Decimal`."""
    obras = {}
    for datos in json.loads(Path(ruta).read_text(encoding='utf-8')):
        key = datos['key']
        donde = f'{Path(ruta).name}, «{key}»'
        if key not in planeta.PARAMETROS or key in obras:
            raise ValueError(f'{donde}: la key tiene que ser un parámetro, sin repetir')
        obra = {
            'name': datos['name'],
            **{campo: Decimal(datos[campo]) for campo in ('coste', 'factor', 'sube')},
        }
        if not (obra['coste'] > 0 and obra['factor'] > 1 and obra['sube'] > 0):
            raise ValueError(
                f'{donde}: «coste» y «sube» van por encima de cero, y «factor», de uno')
        obras[key] = obra
    if set(obras) != set(planeta.PARAMETROS):
        raise ValueError(f'{Path(ruta).name}: tiene que haber una obra por parámetro')
    return obras


OBRAS = leer()


class Compra(NamedTuple):
    """Una compra aceptada: lo que cuesta y lo que sube."""

    parametro: str
    precio: Decimal
    sube: Decimal


class Rechazo(NamedTuple):
    motivo: str


def precio(parametro, veces):
    """Las monedas que cuesta la siguiente, habiendo comprado ya `veces`."""
    obra = OBRAS[parametro]
    return (obra['coste'] * obra['factor'] ** veces).to_integral_value(ROUND_CEILING)


def comprar(estado, parametro, monedas):
    """La `Compra` de la obra de `parametro` si se acepta, o su `Rechazo`. No cambia nada."""
    if estado.cuerpo != planeta.MARTE:
        return Rechazo(OTRO_CUERPO)
    cuesta = precio(parametro, estado.obras.get(parametro, 0))
    if monedas < cuesta:
        return Rechazo(SIN_MONEDAS)
    return Compra(parametro, cuesta, OBRAS[parametro]['sube'])


def aplicar(estado, compra):
    """Subir el parámetro y apuntar la compra. Cobrar es de quien llama."""
    setattr(estado, compra.parametro, getattr(estado, compra.parametro) + compra.sube)
    estado.obras = {**estado.obras, compra.parametro: estado.obras.get(compra.parametro, 0) + 1}
