"""Los planos de los edificios: las cifras por nivel.

Las fórmulas son funciones que valen para cualquier **plano**, sea el `Plano` de aquí (leído de
`catalogo/edificios.json`) o un `models.BuildingBlueprint`, cuyos métodos llaman a estas mismas.
Un plano tiene `base_build_cost`, `base_upgrade_cost`, `base_upkeep`, `base_capacity`, `base_rate`,
`level_growth`, `output_growth`, `upkeep_growth` y `build_seconds`.

Por qué hay tres curvas de crecimiento está contado junto a los campos del modelo.
"""

import json
from dataclasses import dataclass, fields
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path

ZERO = Decimal('0')
WHOLE = Decimal('1')
RATE = Decimal('0.0001')

FICHERO = Path(__file__).resolve().parent.parent / 'catalogo' / 'edificios.json'
# El primer nivel cuya subida pide reservas: hasta ahí, solo monedas, para no tocar la apertura.
PRECIOS_DESDE_NIVEL = json.loads(
    (FICHERO.parent / 'reservas.json').read_text(encoding='utf-8'))['precios_desde_nivel']

# Por cuánto se multiplica subir un taller al nivel que le da una máquina: `precio` en los hitos de
# su chasis (`catalogo/chasis.json`). Por (key del taller, nivel al que se llega).
RECARGOS = {
    (chasis['key'], int(nivel)): Decimal(hito['precio'])
    for chasis in json.loads((FICHERO.parent / 'chasis.json').read_text(encoding='utf-8'))
    for nivel, hito in chasis['milestones'].items() if 'precio' in hito
}


def scaled_amounts(raw, multiplier=Decimal('1'), precision=WHOLE):
    """Turn a stored amount dict ({'money': '150'}) into Decimals scaled by level."""
    return {
        key: (Decimal(str(value)) * multiplier).quantize(precision, rounding=ROUND_HALF_UP)
        for key, value in (raw or {}).items()
    }


def growth_at(plano, level):
    """Lo que el nivel multiplica: producción, silo y, en un taller, el daño del autómata."""
    return plano.output_growth ** (level - 1)


def capacity_at(plano, level):
    if level < 1:
        return ZERO
    return plano.base_capacity * growth_at(plano, level)


def rate_at(plano, level):
    if level < 1:
        return ZERO
    return plano.base_rate * growth_at(plano, level)


def upkeep_at(plano, level):
    """Lo que consume en este nivel, con su propia curva si la tiene."""
    if level < 1:
        return {}
    growth = (plano.upkeep_growth ** (level - 1)
              if plano.upkeep_growth is not None else growth_at(plano, level))
    return scaled_amounts(plano.base_upkeep, growth, RATE)


def aporte_at(plano, level):
    """Lo que este nivel sube cada parámetro del planeta **por hora**. Crece como la producción."""
    if level < 1:
        return {}
    return scaled_amounts(plano.aporte_planeta, growth_at(plano, level), RATE)


def extraccion_at(plano, level):
    """Lo que este nivel saca **por hora** del yacimiento. Cero: no perfora."""
    if level < 1:
        return ZERO
    return plano.extrae_por_hora * growth_at(plano, level)


def techo_at(plano, level):
    """Lo que este nivel sube el techo de cada reserva."""
    if level < 1:
        return ZERO
    return plano.sube_techo * growth_at(plano, level)


def cost_at(plano, current_level):
    """Cost to go from current_level to current_level + 1 (0 means the initial build).

    Al subir, lo que no son monedas (las reservas) solo se pide desde `PRECIOS_DESDE_NIVEL`. Lo que
    pida levantar el edificio se pide siempre.
    """
    if current_level < 1:
        return scaled_amounts(plano.base_build_cost)
    recargo = RECARGOS.get((plano.key, current_level + 1), Decimal('1'))
    coste = scaled_amounts(plano.base_upgrade_cost, plano.level_growth ** current_level * recargo)
    if current_level + 1 < PRECIOS_DESDE_NIVEL:
        return {clave: cantidad for clave, cantidad in coste.items() if clave == 'money'}
    return coste


def build_time(plano, current_level, *, crecimiento):
    """Segundos de obra para pasar de `current_level` al siguiente.

    `crecimiento` es `GAME_BUILD_GROWTH`.
    """
    if current_level < 1:
        return int(plano.build_seconds)
    return int(plano.build_seconds * (crecimiento ** current_level))


def tiempo_de_obra(plano, current_level, *, anillo, celdas, ajustes):
    """Segundos que tarda de verdad la obra en una colonia de `celdas` celdas.

    Hasta `GAME_BUILD_SHORT_CELLS`, lo que da `build_time`. Con más, de `GAME_BUILD_MIN_SECONDS` a
    `GAME_BUILD_MAX_SECONDS`, multiplicando por nivel y por `anillo` de la parcela, salvo que
    el plano pida más al levantarlo (el puerto): entonces manda el plano. Las obras
    instantáneas de la apertura se deciden aparte (`construccion.opening_build`).
    """
    if celdas <= ajustes.GAME_BUILD_SHORT_CELLS:
        return build_time(plano, current_level, crecimiento=ajustes.GAME_BUILD_GROWTH)
    segundos = int(
        ajustes.GAME_BUILD_MIN_SECONDS
        * ajustes.GAME_BUILD_LEVEL_GROWTH ** current_level
        * ajustes.GAME_BUILD_RING_GROWTH ** max(0, anillo - 1)
    )
    segundos = min(segundos, ajustes.GAME_BUILD_MAX_SECONDS)
    if current_level < 1:
        return max(segundos, int(plano.build_seconds))
    return segundos


@dataclass(frozen=True)
class Plano:
    """Un plano del catálogo, sin base de datos."""

    key: str
    kind: str
    produces: str
    unique: bool
    footprint: int
    max_level: int
    build_seconds: int
    base_build_cost: dict
    base_upgrade_cost: dict
    base_upkeep: dict
    base_capacity: Decimal
    base_rate: Decimal
    level_growth: Decimal
    output_growth: Decimal
    upkeep_growth: Decimal = None
    aporte_planeta: dict = None
    extrae_por_hora: Decimal = ZERO
    sube_techo: Decimal = ZERO
    pide_umbral: str = ''
    familia: str = ''

    @classmethod
    def desde_fila(cls, fila):
        """Desde una entrada de `edificios.json`. Los campos que las reglas no miran se ignoran."""
        # Estos son opcionales en el catálogo; los demás tienen que estar.
        opcionales = {'aporte_planeta': None, 'extrae_por_hora': '0', 'sube_techo': '0',
                      'pide_umbral': '', 'familia': ''}
        valores = {
            campo.name: fila.get(campo.name, opcionales[campo.name])
            if campo.name in opcionales else fila[campo.name]
            for campo in fields(cls)
        }
        for nombre in ('base_capacity', 'base_rate', 'level_growth', 'output_growth',
                       'upkeep_growth', 'extrae_por_hora', 'sube_techo'):
            if valores[nombre] is not None:
                valores[nombre] = Decimal(valores[nombre])
        return cls(**valores)

    def capacity_at(self, level):
        return capacity_at(self, level)

    def rate_at(self, level):
        return rate_at(self, level)

    def upkeep_at(self, level):
        return upkeep_at(self, level)

    def cost_at(self, current_level):
        return cost_at(self, current_level)

    def build_time(self, current_level, *, crecimiento):
        return build_time(self, current_level, crecimiento=crecimiento)


def leer(ruta=FICHERO):
    """Los planos del catálogo, por `key`. No valida: de eso se encarga `catalogo.cargar`."""
    filas = json.loads(Path(ruta).read_text(encoding='utf-8'))
    return {fila['key']: Plano.desde_fila(fila) for fila in filas}
