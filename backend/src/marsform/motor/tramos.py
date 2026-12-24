"""Lo que la colonia tenía en pie, tramo a tramo, entre dos momentos.

Lo usan las cuentas que avanzan con el tiempo real (`planeta.py` y `reservas.py`).

### Qué tienen que tener los objetos

* **La parcela:** `x`, `y`, `level`, `pending_level`, `ready_at`, `blueprint_id` y `blueprint`.
* **El plano:** lo que pide `economia.py`.
"""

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


def tramos(parcelas, desde, now, *, origin_power, origin_parts, verdes=frozenset()):
    """Los `(desde, hasta, en_pie)` en los que se parte el intervalo, uno por obra que termina.

    `parcelas` son las terminadas **y las que están en obra**, antes de cerrar las vencidas. Un
    edificio nuevo en obra no está en pie, y uno que sube de nivel sigue con lo de su nivel de ahora
    hasta que la obra acaba. `verdes` son las celdas verdes en `desde`, y valen para todo el intervalo.
    """
    cortes = sorted({p.ready_at for p in parcelas if p.ready_at and desde < p.ready_at < now})
    limites = [desde, *cortes, now]

    for a, b in zip(limites, limites[1:]):
        en_pie = []
        for p in parcelas:
            terminada = p.ready_at is not None and p.ready_at <= a
            level = max(p.level, p.pending_level) if terminada else p.level
            if level >= 1 and p.blueprint_id is not None:
                en_pie.append(EnPie(
                    p.x, p.y, level, p.blueprint_id, p.blueprint,
                    rinde=terraformacion.rendimiento(p, verdes)))
        margen = economia.headroom(
            en_pie, origin_power=origin_power, origin_parts=origin_parts, verdes=verdes)
        yield a, b, [
            p._replace(callado=any(
                cantidad > 0 and margen.get(recurso, ZERO) < 0
                for recurso, cantidad in p.blueprint.upkeep_at(p.level).items()))
            for p in en_pie
        ]
