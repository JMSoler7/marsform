"""El planeta: sus cuatro parámetros, lo que los sube y los umbrales que se cruzan.

Las cifras (provisionales) están en `catalogo/planeta.json`. Ver `docs/diseno.md` §3.

### Qué tienen que tener los objetos

* **El estado:** un atributo por parámetro (`Decimal`) y `avanzado_en`, hasta cuándo está contado.
* **La parcela:** `x`, `y`, `level`, `pending_level`, `ready_at`, `blueprint_id` y `blueprint`.
* **El plano:** lo que pide `economia.py`, más `aporte_planeta` y `output_growth`.

Un umbral no se guarda: está cruzado si los valores llegan hoy a todos sus mínimos.
"""

import json
from datetime import datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path
from typing import NamedTuple

from . import economia, planos

FICHERO = Path(__file__).resolve().parent.parent / 'catalogo' / 'planeta.json'

ZERO = Decimal('0')
# La precisión con la que se guardan los valores.
PASO = Decimal('0.0000000001')
MICROSEGUNDOS_POR_HORA = Decimal(3_600_000_000)


def leer(ruta=FICHERO):
    """El catálogo del planeta, con las cifras ya en `Decimal`."""
    datos = json.loads(Path(ruta).read_text(encoding='utf-8'))
    for parametro in datos['parametros']:
        parametro['inicial'] = Decimal(parametro['inicial'])
    for umbral in datos['umbrales']:
        umbral['minimos'] = {
            key: Decimal(minimo) for key, minimo in umbral['minimos'].items()}
    return datos


CATALOGO = leer()
PARAMETROS = tuple(parametro['key'] for parametro in CATALOGO['parametros'])


def iniciales():
    """Los valores con los que empieza un planeta, por parámetro."""
    return {parametro['key']: parametro['inicial'] for parametro in CATALOGO['parametros']}


class Aporte(NamedTuple):
    """Lo que un edificio sube cada parámetro por hora, y durante cuánto."""

    por_hora: dict
    # Sin `desde`, aporta desde donde se quedó la cuenta; sin `hasta`, hasta ahora.
    desde: datetime = None
    hasta: datetime = None
    # Sin sostener: no aporta.
    silenciado: bool = False


def cruzados(estado):
    """Los umbrales cuyos mínimos alcanza el estado, como entradas del catálogo."""
    return [
        umbral for umbral in CATALOGO['umbrales']
        if all(getattr(estado, key) >= minimo for key, minimo in umbral['minimos'].items())
    ]


def avanzar(estado, aportes, now):
    """Sumar al estado lo aportado desde `estado.avanzado_en` hasta `now`.

    Cambia el estado en memoria y devuelve los umbrales cruzados.
    """
    inicio = estado.avanzado_en
    if now <= inicio:
        return cruzados(estado)

    # Se acumula en (unidades por hora × microsegundos), que es exacto, y se divide una sola vez.
    sumas = {}
    for aporte in aportes:
        if aporte.silenciado:
            continue
        desde = max(inicio, aporte.desde or inicio)
        hasta = min(now, aporte.hasta or now)
        if hasta <= desde:
            continue
        tramo = (hasta - desde) // timedelta(microseconds=1)
        for key, cantidad in aporte.por_hora.items():
            sumas[key] = sumas.get(key, ZERO) + Decimal(cantidad) * tramo

    for key, suma in sumas.items():
        valor = getattr(estado, key) + suma / MICROSEGUNDOS_POR_HORA
        setattr(estado, key, valor.quantize(PASO, rounding=ROUND_HALF_UP))
    estado.avanzado_en = now
    return cruzados(estado)


def ritmo(parcelas, now, *, origin_power, origin_parts):
    """Lo que sube cada parámetro **por hora** en este momento, con las mismas reglas que `aportes`.

    Salen todos los parámetros, también los que no tienen ninguna fuente.
    """
    total = dict.fromkeys(PARAMETROS, ZERO)
    for aporte in aportes(
            parcelas, now, now, origin_power=origin_power, origin_parts=origin_parts):
        if aporte.silenciado:
            continue
        for key, cantidad in aporte.por_hora.items():
            total[key] += cantidad
    return total


class _EnPie(NamedTuple):
    """Una parcela tal como estaba durante un tramo: la economía solo mira esto."""

    x: int
    y: int
    level: int
    blueprint_id: object
    blueprint: object


def aportes(parcelas, desde, now, *, origin_power, origin_parts):
    """Los `Aporte` de una colonia entre `desde` y `now`.

    `parcelas` son las terminadas **y las que están en obra**, antes de cerrar las vencidas: el
    intervalo se parte donde termina cada obra. Un edificio nuevo en obra no aporta, y uno que sube
    de nivel sigue aportando lo de su nivel de ahora hasta que la obra acaba.

    Está sin sostener, y callado, el edificio que consume un recurso cuyo margen es negativo en ese
    tramo.
    """
    if not any(p.blueprint_id is not None and p.blueprint.aporte_planeta for p in parcelas):
        return []
    cortes = sorted({p.ready_at for p in parcelas if p.ready_at and desde < p.ready_at < now})
    limites = [desde, *cortes, now]

    resultado = []
    for a, b in zip(limites, limites[1:]):
        en_pie = []
        for p in parcelas:
            terminada = p.ready_at is not None and p.ready_at <= a
            level = max(p.level, p.pending_level) if terminada else p.level
            if level >= 1 and p.blueprint_id is not None:
                en_pie.append(_EnPie(p.x, p.y, level, p.blueprint_id, p.blueprint))
        margen = economia.headroom(en_pie, origin_power=origin_power, origin_parts=origin_parts)
        for p in en_pie:
            por_hora = planos.aporte_at(p.blueprint, p.level)
            if not por_hora:
                continue
            consumo = p.blueprint.upkeep_at(p.level)
            callado = any(
                cantidad > 0 and margen.get(recurso, ZERO) < 0
                for recurso, cantidad in consumo.items())
            resultado.append(Aporte(por_hora, a, b, callado))
    return resultado
