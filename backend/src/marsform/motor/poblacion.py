"""La población (`docs/diseno.md` §6): las viviendas y los colonos.

La colonia empieza con la tripulación del módulo de aterrizaje, que no ocupa plaza. Al terminarse un
módulo de vivienda llegan al momento tantos colonos como plazas libres haya. Traen sus raciones: la
comida no los frena. Nadie muere ni se va: si las plazas bajan, los que están se quedan, y rehacer un
módulo no trae a nadie hasta que haya más plazas que gente.

Cada umbral del planeta trae además un grupo (`colonos` en `planeta.json`), una sola vez. Vienen con
su casa: llegan aunque no haya plazas libres y no ocupan las de los módulos, así que puede haber más
gente que plazas.

Lo que frena es el precio: cada módulo cuesta `ENCARECE_POR_MODULO` veces lo que el anterior del
mismo planeta (ver `precio_de_modulo`).

Cada `COLONOS_POR_CUADRILLA` colonos llegados forman una cuadrilla de obra más; la tripulación
inicial no cuenta (ver `support.crews`).

El huerto al aire libre (pide aire respirable) ocupa `COLONOS_POR_HUERTO` colonos llegados por cada
huerto en pie, sin asignarlos a mano. Los hortelanos siguen contando igual para las plazas y las
cuadrillas.

Las cifras (provisionales) están en `catalogo/poblacion.json`.
"""

import json
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path
from typing import NamedTuple

FICHERO = Path(__file__).resolve().parent.parent / 'catalogo' / 'poblacion.json'
_CIFRAS = json.loads(FICHERO.read_text(encoding='utf-8'))
TRIPULACION_INICIAL = _CIFRAS['tripulacion_inicial']
PLAZAS_POR_MODULO = _CIFRAS['plazas_por_modulo']
ENCARECE_POR_MODULO = Decimal(_CIFRAS['encarece_por_modulo'])
COLONOS_POR_CUADRILLA = _CIFRAS['colonos_por_cuadrilla']
COLONOS_POR_HUERTO = _CIFRAS['colonos_por_huerto']
RACIONES_POR_HUERTO = _CIFRAS['raciones_por_huerto']

# La clave del plano del módulo de vivienda en `edificios.json`.
VIVIENDA = 'vivienda'
# Y la del huerto al aire libre.
HUERTO = 'huerto_exterior'


def huertos_atendidos(huertos, colonos):
    """Cuántos de los `huertos` en pie tienen su gente."""
    return min(huertos, colonos // COLONOS_POR_HUERTO)


def altas(parcelas, clave=VIVIENDA):
    """Desde cuándo cuenta cada edificio de esa `clave` (por defecto, los módulos de vivienda): `None` si ya está en pie, o cuándo acaba su obra.

    Las parcelas tienen que venir **antes de cerrar las obras vencidas**, que es cuando todavía se
    sabe a qué hora terminó cada una.
    """
    return [
        None if p.level >= 1 else p.ready_at
        for p in parcelas
        if p.blueprint_id is not None and p.blueprint.key == clave
        and (p.level >= 1 or p.ready_at is not None)
    ]


def plazas(modulos):
    return PLAZAS_POR_MODULO * modulos


def precio_de_modulo(coste_base, ya_hay):
    """Lo que cuesta levantar un módulo cuando el planeta ya tiene `ya_hay`, en pie o en obra."""
    factor = ENCARECE_POR_MODULO ** ya_hay
    return {
        clave: (cantidad * factor).quantize(Decimal('1'), rounding=ROUND_HALF_UP)
        for clave, cantidad in coste_base.items()
    }


def cuadrillas(colonos):
    """Las cuadrillas de obra que ponen los colonos llegados."""
    return colonos // COLONOS_POR_CUADRILLA


def para_otra_cuadrilla(colonos):
    """Cuántos colonos faltan para la siguiente cuadrilla."""
    return COLONOS_POR_CUADRILLA - colonos % COLONOS_POR_CUADRILLA


def de_umbrales(cruzados, ya_dados):
    """La gente que falta por dar de los umbrales `cruzados`, `{key: colonos}`.

    `ya_dados` son las `key` de los que ya la trajeron.
    """
    return {
        umbral['key']: umbral['colonos'] for umbral in cruzados
        if umbral['colonos'] and umbral['key'] not in ya_dados}


class Llegada(NamedTuple):
    cuando: object
    colonos: int


class Poblacion(NamedTuple):
    colonos: int
    # Las `Llegada` que han dejado a alguien.
    llegadas: list


def avanzar(colonos, desde, now, *, altas, de_umbral=0):
    """Llenar las plazas de los módulos terminados hasta `now`.

    `desde` es la última vez que se contó y `altas`, lo que da `altas`. Cada llegada lleva la hora en
    que se terminó su módulo (`desde` si ya estaba en pie). Contar de una vez o a trozos da lo mismo.
    `de_umbral` son los que, de `colonos`, trajo un umbral: no ocupan plaza.
    """
    llegadas = []
    terminados = sorted(
        desde if alta is None else alta for alta in altas if alta is None or alta <= now)
    for modulos, cuando in enumerate(terminados, start=1):
        libres = plazas(modulos) - (colonos - de_umbral)
        if libres > 0:
            colonos += libres
            llegadas.append(Llegada(cuando, libres))
    return Poblacion(colonos, llegadas)
