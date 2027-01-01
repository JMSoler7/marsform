"""Los talleres: qué sabe hacer un chasis y qué talleres tocan una celda.

### Qué tienen que tener los objetos

* **El chasis:** `reach`, `cadence`, `splash` y `milestones`.
* **El plano:** `kind`.
* **La parcela:** `pk`, `x`, `y`, `level`, `blueprint` y `blueprint_id`.
"""

from decimal import Decimal

# La clave de `models.BuildingKind.SOLDIER`, que el motor no puede importar.
TALLER_KIND = 'soldier'

# ── las habilidades ──────────────────────────────────────────────────────────

def abilities_at(chasis, level):
    """Qué sabe hacer este chasis en este nivel.

    Las columnas dan el punto de partida y los hitos lo pisan, en orden de nivel. Lo que
    devuelve es lo único que el motor de asedio lee de una unidad además de su daño:

    | clave | qué significa |
    | --- | --- |
    | `slots` | cuántas copias de este autómata caben en un tablero |
    | `targets` | a cuántos bichos pega a la vez el que dispara |
    | `reach` | alcance en casillas — radio de observación en el explorador |
    | `cadence` | ticks entre acciones |
    | `splash` | radio de la explosión del mortero |
    | `spot` | cuánto alcance regala el explorador |
    | `chill_factor` | por cuánto multiplica la nevera el tiempo de cruzar |
    | `chill_ticks` | cuántos ticks dura su frío al salir del alcance |

    Las cuatro últimas solo aparecen si un hito las pone; el motor tiene su propio valor por
    defecto para cada una, así que un chasis que no las mencione se comporta como siempre.
    """
    out = {
        'slots': 1,
        'targets': 1,
        # Los radios van en Decimal, no en entero: el alcance es un círculo. Los hitos que los
        # pisan traen su valor como texto en el JSON, así que se normalizan al leerlos.
        'reach': Decimal(chasis.reach),
        'cadence': max(1, chasis.cadence),
        'splash': Decimal(chasis.splash),
    }
    for at, gains in sorted((int(k), v) for k, v in (chasis.milestones or {}).items()):
        if at <= level:
            out.update(gains)
    for key in ('reach', 'splash'):
        out[key] = Decimal(str(out[key]))
    return out


def talleres_al_lado(parcela, parcelas):
    """Los talleres terminados que tocan esta casilla, diagonales incluidas.

    A uno de ellos pertenece el módulo que se construya aquí.
    """
    return [
        other for other in parcelas
        if other.blueprint_id and other.blueprint.kind == TALLER_KIND
        and other.level >= 1 and other.pk != parcela.pk
        and max(abs(other.x - parcela.x), abs(other.y - parcela.y)) == 1
    ]
