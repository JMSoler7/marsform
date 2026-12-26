"""Lo que la colonia tenía en pie, tramo a tramo, entre dos momentos.

Lo usan las cuentas que avanzan con el tiempo real (`planeta.py` y `reservas.py`).

### Qué tienen que tener los objetos

* **La parcela:** `x`, `y`, `level`, `pending_level`, `ready_at`, `blueprint_id` y `blueprint`.
* **El plano:** lo que pide `economia.py`.
"""

from datetime import timedelta
from decimal import Decimal
from typing import NamedTuple

from . import economia, terraformacion

ZERO = Decimal('0')


class EnPie(NamedTuple):
    """Una parcela tal como estaba durante un tramo."""

    x: int
    y: int
    level: int
    blueprint_id: object
    blueprint: object
    # Consume un recurso cuyo margen es negativo en el tramo: no trabaja.
    callado: bool = False
    # Por cuánto se multiplica lo que produce (ver `terraformacion.rendimiento`).
    rinde: Decimal = Decimal('1')


def tramos(parcelas, desde, now, *, origin_power, origin_parts, verdes=frozenset(), ciclo=None):
    """Los `(desde, hasta, en_pie)` en los que se parte el intervalo: por cada obra que termina y,
    con un `ciclo` de día y noche (ver `planeta.Ciclo`), por cada cambio de turno.

    `parcelas` son las terminadas **y las que están en obra**, antes de cerrar las vencidas. Un
    edificio nuevo en obra no está en pie, y uno que sube de nivel sigue con lo de su nivel de ahora
    hasta que la obra acaba. `verdes` son las celdas verdes en `desde`, y valen para todo el intervalo.
    """
    cortes = {p.ready_at for p in parcelas if p.ready_at and desde < p.ready_at < now}
    if ciclo is not None:
        cortes.update(ciclo.cambios(desde, now))
    limites = [desde, *sorted(cortes), now]
    # Los turnos se repiten: con las mismas obras hechas, todos los días son iguales y todas las
    # noches también, así que cada caso se cuenta una vez.
    contados = {}

    for a, b in zip(limites, limites[1:]):
        de_noche = ciclo is not None and ciclo.es_de_noche(a)
        terminadas = tuple(p.ready_at is not None and p.ready_at <= a for p in parcelas)
        if (terminadas, de_noche) not in contados:
            contados[terminadas, de_noche] = _en_pie(
                parcelas, terminadas, origin_power=origin_power, origin_parts=origin_parts,
                verdes=verdes, rinde=ciclo.rinde_de_noche if de_noche else None)
        yield a, b, contados[terminadas, de_noche]


def _en_pie(parcelas, terminadas, *, origin_power, origin_parts, verdes, rinde):
    """Las `EnPie` de un tramo. `terminadas` dice, parcela a parcela, si su obra ya ha acabado, y
    `rinde`, lo que rinde cada plano que en este turno no rinde entero."""
    en_pie = []
    for p, terminada in zip(parcelas, terminadas):
        level = max(p.level, p.pending_level) if terminada else p.level
        if level >= 1 and p.blueprint_id is not None:
            en_pie.append(EnPie(
                p.x, p.y, level, p.blueprint_id, p.blueprint,
                rinde=terraformacion.rendimiento(p, verdes)))
    margen = economia.headroom(
        en_pie, origin_power=origin_power, origin_parts=origin_parts, verdes=verdes,
        rinde=rinde)
    return [
        p._replace(callado=any(
            cantidad > 0 and margen.get(recurso, ZERO) < 0
            for recurso, cantidad in p.blueprint.upkeep_at(p.level).items()))
        for p in en_pie
    ]


def segundos_en_marcha(parcelas, desde, now, **datos):
    """Cuántos segundos entre `desde` y `now` ha trabajado cada parcela, `{(x, y): segundos}`.

    Los `datos` son los de `tramos`.
    """
    total = {}
    for a, b, en_pie in tramos(parcelas, desde, now, **datos):
        segundos = Decimal((b - a) // timedelta(microseconds=1)) / 1_000_000
        for p in en_pie:
            total[p.x, p.y] = total.get((p.x, p.y), ZERO) + (ZERO if p.callado else segundos)
    return total
