"""Los talleres: qué sabe hacer un chasis, qué sabe construir una colonia y de quién es una cochera.

### Qué tienen que tener los objetos

* **El chasis:** `reach`, `cadence`, `splash` y `milestones`.
* **El plano:** `key` y `kind`.
* **La parcela:** `pk`, `x`, `y`, `level`, `blueprint`, `blueprint_id` y `attached_to_id`.

`ajustes` es un objeto con las `GAME_*`.
"""

from collections import Counter
from decimal import Decimal
from typing import NamedTuple

from .. import support
from .construccion import TALLER_KIND

# ── los motivos para no adherir una cochera ──────────────────────────────────

SIN_TALLER = 'sin_taller'
NO_TOCA = 'no_toca'
LLENO = 'lleno'


class Rechazo(NamedTuple):
    """Por qué no."""

    motivo: str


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


# ── saber construir ──────────────────────────────────────────────────────────

def chasis_de_fabrica(key, *, ajustes):
    """El chasis que desbloquea esta fábrica, o `None` si no es una fábrica.

    Se lee de `GAME_COMPONENT_LADDER` y no de una columna: la tabla ya dice quién consume qué, y
    dos sitios que dicen lo mismo acaban discrepando el día que se añade un chasis.
    """
    for chassis, _resource, factory in ajustes.GAME_COMPONENT_LADDER:
        if factory == key:
            return chassis
    return None


def sabe(plano, desbloqueados, *, ajustes):
    """Si una colonia con estos chasis `desbloqueados` puede construir este plano.

    Lo que **no** está desbloqueado está bloqueado, salvo lo que nace desbloqueado: los
    productores y el taller de partida. Es al revés de como suele hacerse - marcar lo
    bloqueado - y es a propósito: así un chasis nuevo entra bloqueado por defecto, y
    olvidarse de tocar esta función no regala nada.

    **Y con los talleres van sus fábricas.** La fábrica de un componente no sirve para nada
    sin el chasis que lo consume, así que ofrecerla antes sería vender un edificio que no
    hace nada, y regalar además la mitad de la sorpresa del hallazgo. La tabla es
    `GAME_COMPONENT_LADDER`: la fábrica de piezas nace abierta porque su chasis es el de
    aterrizaje, y las demás llegan con su máquina.
    """
    chassis = chasis_de_fabrica(plano.key, ajustes=ajustes)
    if chassis is not None:
        return chassis == ajustes.GAME_STARTING_CHASSIS or chassis in (desbloqueados or [])
    if plano.kind != TALLER_KIND:
        return True
    if plano.key == ajustes.GAME_STARTING_CHASSIS:
        return True
    return plano.key in (desbloqueados or [])


# ── las cocheras ─────────────────────────────────────────────────────────────

def talleres_al_lado(parcela, parcelas):
    """Los talleres terminados que tocan esta casilla, diagonales incluidas.

    Los candidatos a los que una cochera puede pertenecer. Adyacencia y no radio, como todo lo que
    mide `support`: lo que se busca es que haya que pensar la manzana.
    """
    return [
        other for other in parcelas
        if other.blueprint_id and other.blueprint.kind == TALLER_KIND
        and other.level >= 1 and other.pk != parcela.pk
        and max(abs(other.x - parcela.x), abs(other.y - parcela.y)) == 1
    ]


def cocheras_de(taller, parcelas):
    """Las cocheras adheridas a un taller, con las que están a medias."""
    return [
        other for other in parcelas
        if other.blueprint_id and other.blueprint.key == support.GARAGE
        and other.attached_to_id == taller.pk
    ]


def anfitrion_de_cochera(parcela, parcelas, elegido=None, cupo=None):
    """A qué taller se adhiere una cochera puesta en `parcela`. Devuelve el taller o un `Rechazo`.

    `parcelas` son las de la colonia, terminadas o en obra, con sus cocheras, y `cupo(taller)`, cuántas
    admite cada uno: una por mejora que le sirva. Con `elegido` —unas
    coordenadas `(x, y)`— manda el jugador, y lo único que se comprueba es que ese taller esté de
    verdad ahí al lado. Sin él se elige **el que menos cocheras tenga**, que es la respuesta útil
    por defecto: quien pone una cochera en la esquina entre dos talleres normalmente la quiere para
    el que va corto. Desempata la coordenada, que es lo único estable.

    Y se puede cambiar después desde su ficha (`attach_garage`), así que ninguna elección de aquí
    deja a nadie atrapado — que es lo que permite no interrumpir la construcción con una pregunta.
    """
    hosts = talleres_al_lado(parcela, parcelas)
    if not hosts:
        return Rechazo(SIN_TALLER)
    def cabe(host):
        return cupo is None or len(cocheras_de(host, parcelas)) < cupo(host)

    if elegido is not None:
        picked = next((host for host in hosts if (host.x, host.y) == elegido), None)
        if picked is None:
            return Rechazo(NO_TOCA)
        return picked if cabe(picked) else Rechazo(LLENO)
    hosts = [host for host in hosts if cabe(host)]
    if not hosts:
        return Rechazo(LLENO)
    taken = Counter(
        other.attached_to_id for other in parcelas
        if other.blueprint_id and other.blueprint.key == support.GARAGE and other.level >= 1
    )
    return min(hosts, key=lambda host: (taken[host.pk], host.x, host.y))
