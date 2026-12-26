"""Abrir una obra de conquista: si se puede, con qué cuadrilla y qué queda congelado.

Aquí están las **decisiones**; cargar, bloquear, crear las filas y escribir las frases de error es
cosa de la vista (`views._open_operation`). Las cifras llegan en `ajustes`, un objeto con las
`GAME_*`, y la hora en `now`.

Una **máquina** es un taller: necesita `pk`, `soldier_type.role` (o `soldier_type` a `None`),
`slots` y `busy_count`.
"""

from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal
from typing import NamedTuple

from .. import bichos, operations, support, terrain
from . import obra as obra_motor
from . import planeta, toma

# ── los motivos para no abrir, en el orden en el que se miran ─────────────────

SIN_MAQUINAS = 'sin_maquinas'
DEMASIADOS_FRENTES = 'demasiados_frentes'
EN_LA_NIEBLA = 'en_la_niebla'
NO_ADYACENTE = 'no_adyacente'
CELDA_TOMADA = 'celda_tomada'
OBRA_ABIERTA = 'obra_abierta'
SIN_CUADRILLA = 'sin_cuadrilla'


class Celda(NamedTuple):
    """Lo que hay que saber de la celda en la que se quiere abrir."""

    tomada: bool
    con_obra: bool
    # La defensa de ahora, sin bombardeo. Ver `Parcel.current_defence`.
    defensa: Decimal


@dataclass
class Obra:
    """Una obra recién abierta, en memoria: lo que `motor.obra` necesita para avanzarla."""

    x: int
    y: int
    # Si la celda la defiende La Guardia, que cambia las fases que tiene.
    guardada: bool
    # Lo que se congela al abrir.
    defence: Decimal
    haste: Decimal
    setbacks: list
    advanced_at: datetime
    # El trabajo entero, si no sale solo de `defence` y `haste`: ver `obra.trabajo_al_abrir`.
    trabajo: Decimal = None
    progress: Decimal = Decimal('0')
    lost: Decimal = Decimal('0')
    # Si los bichos ya habían respondido al planeta al abrirla. Ver `bichos.han_respondido`.
    con_plantas: bool = False
    # La `key` del cuerpo en el que está la celda: de él salen sus guarniciones.
    cuerpo: str = planeta.MARTE

    def needs(self):
        return operations.requirements(
            self.x, self.y, self.guardada, self.con_plantas, self.cuerpo)

    def phase_list(self):
        return operations.phases_for(
            self.x, self.y, self.guardada, self.con_plantas, self.cuerpo)


class Apertura(NamedTuple):
    """Una obra que se puede abrir, con la cuadrilla que va."""

    obra: Obra
    # Una entrada por plaza mandada: la misma máquina puede salir dos veces.
    cuadrilla: list


class Rechazo(NamedTuple):
    """Por qué no se abre."""

    motivo: str
    # Los oficios sin plaza, en orden de fase. Solo con `SIN_CUADRILLA`.
    faltan: tuple = ()


def toca_area(x, y, area):
    """Si (x, y) toca alguna de esas celdas **por un lado**. Sin diagonales: ver `sweep_cells`."""
    return any(cell in area for cell in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)))


def cuadrilla(oficios, maquinas, libres=None):
    """Una plaza libre para cada oficio. Devuelve `(máquinas, oficios que faltan)`.

    Las plazas que se van reservando se descuentan aquí: si no, dos oficios que salieran del mismo
    taller contarían dos veces la misma plaza. Con `libres` (`{pk: plazas}`) se descuentan de ahí,
    que es como se reserva para varias celdas seguidas (ver `reparto.plan_de_barrido`).
    """
    elegidas, faltan = [], []
    if libres is None:
        libres = {maquina.pk: maquina.slots - maquina.busy_count for maquina in maquinas}
    for oficio in oficios:
        elegida = next(
            (m for m in maquinas
             if m.soldier_type and m.soldier_type.role == oficio and libres.get(m.pk, 0) > 0),
            None,
        )
        if elegida is None:
            faltan.append(oficio)
            continue
        libres[elegida.pk] -= 1
        elegidas.append(elegida)
    return elegidas, faltan


def abrir(x, y, *, maquinas, frentes, colonia, parcelas, semilla, mirar_celda, now, ajustes,
          barrido=False, area=None, estado=None, en_niebla=False):
    """Abrir una obra en (x, y). Devuelve una `Apertura` o un `Rechazo`.

    `maquinas` son las de la colonia; `frentes`, cuántos tiene abiertos (un barrido cuenta como
    uno); `colonia`, el conjunto de `(x, y)` que ya tiene; `parcelas`, las que tienen algo
    construido, y `semilla`, la de su mapa. `barrido` dice si la celda es parte de un barrido, que no
    gasta el tope de frentes, y `area`, las celdas de ese barrido ya abiertas, por las que se puede
    llegar a la muralla. `estado` es el del planeta, que puede acortar la obra y cambiar la guarnición, y `en_niebla`
    dice si la celda está sin reconocer (ver `motor.niebla`).

    `mirar_celda()` devuelve la `Celda`. Es una función porque solo se llama si la celda es
    alcanzable: la vista crea y bloquea su fila ahí, y no antes.

    No gasta las plazas ni apunta el frente: eso es de quien llama.
    """
    if not maquinas:
        return Rechazo(SIN_MAQUINAS)
    if not barrido and frentes >= ajustes.GAME_OPERATION_FRONTS:
        return Rechazo(DEMASIADOS_FRENTES)
    if en_niebla:
        return Rechazo(EN_LA_NIEBLA)
    if not toma.toca_colonia(x, y, colonia) and not (area and toca_area(x, y, area)):
        return Rechazo(NO_ADYACENTE)

    celda = mirar_celda()
    if celda.tomada:
        return Rechazo(CELDA_TOMADA)
    if celda.con_obra:
        return Rechazo(OBRA_ABIERTA)

    guardada = terrain.is_guarded(x, y, semilla)
    con_plantas = bichos.han_respondido(estado)
    cuerpo = planeta.MARTE if estado is None else estado.cuerpo
    elegidas, faltan = cuadrilla(
        operations.roles_needed(x, y, guardada, con_plantas, cuerpo), maquinas)
    if faltan:
        return Rechazo(SIN_CUADRILLA, tuple(faltan))

    # Ablandada por la batería, si hay una machacando la celda. Es el único sitio donde el
    # bombardeo decide algo: menos que batir. El botín no baja, que se mide contra la defensa
    # completa.
    defensa = support.softened(celda.defensa, parcelas, x, y, now)
    prisa = operations.haste(parcelas, len(colonia), ajustes=ajustes)
    return Apertura(
        obra=Obra(
            x=x,
            y=y,
            guardada=guardada,
            defence=defensa,
            # Con la colonia ya grande, las horas que dura, y lo que las acorte el planeta,
            # congelado como lo demás.
            trabajo=obra_motor.trabajo_al_abrir(
                x, y, defensa, len(colonia), prisa=prisa,
                factor=planeta.factor_obras(estado), ajustes=ajustes),
            # La prisa de la apertura, congelada aquí con la defensa: las primeras obras de una
            # colonia van mucho más rápido, y el descuento se apaga cuando la cadena está montada.
            # Es lo que hace que la primera conquista de una partida se pueda ver terminar. Ver
            # `GAME_OPERATION_HASTE`.
            haste=prisa,
            # Los contratiempos de la celda, con sus fases. **Con `guardada`**, que es lo que
            # decide cuántas fases tiene: una celda con hallazgo la defiende La Guardia, que no
            # trae rasgos, y sin pasarlo el plan de contratiempos hablaba de fases que esta obra
            # no tiene.
            setbacks=operations.setbacks(
                x, y, guardada, ajustes=ajustes, con_plantas=con_plantas, cuerpo=cuerpo),
            con_plantas=con_plantas,
            cuerpo=cuerpo,
            advanced_at=now,
        ),
        cuadrilla=elegidas,
    )
