"""La población (`docs/diseno.md` §6): la comida, las viviendas y las naves de colonos.

La comida es un **caudal**, como la energía: no se guarda, no tiene almacén, no se gasta en construir
y ningún edificio la consume. La dan las celdas propias en etapa verde (`terraformacion.verdes`, con
el tope del planeta puesto), tengan edificio o no. Una ración alimenta a una persona.

### Los colonos

La colonia empieza con la tripulación del módulo de aterrizaje, que no gasta comida ni plaza. Cada
colono que llega después ocupa una plaza de un módulo de vivienda y come una ración. Nadie muere ni
se va: si las plazas o la comida bajan, los que están se quedan y no llega nadie más.

Las naves van de una en una. Cuando hay una plaza libre **y** una ración sin dueño sale una, que
tarda `HORAS_ENTRE_NAVES` en llegar; al aterrizar bajan como mucho los que caben, y si entonces no
cabe nadie, la nave no deja a nadie. No se guarda nada más que cuántos colonos hay y cuándo llega la
próxima nave.

Cada `COLONOS_POR_CUADRILLA` colonos llegados forman una cuadrilla de obra más; la tripulación
inicial no cuenta (ver `support.crews`).

### Los hortelanos

El huerto al aire libre (pide aire respirable) es el primer oficio de fuera: cada huerto en pie
ocupa `COLONOS_POR_HUERTO` colonos llegados, sin asignarlos a mano, y da `RACIONES_POR_HUERTO`
raciones, que se suman a las de las celdas verdes. Si no hay gente para todos, los que sobran no
producen. Los hortelanos siguen contando igual para las plazas, la comida y las cuadrillas.

Las cifras (provisionales) están en `catalogo/poblacion.json`.
"""

import json
from datetime import timedelta
from pathlib import Path
from typing import NamedTuple

from . import terraformacion

FICHERO = Path(__file__).resolve().parent.parent / 'catalogo' / 'poblacion.json'
_CIFRAS = json.loads(FICHERO.read_text(encoding='utf-8'))
RACIONES_POR_CELDA_VERDE = _CIFRAS['raciones_por_celda_verde']
TRIPULACION_INICIAL = _CIFRAS['tripulacion_inicial']
PLAZAS_POR_MODULO = _CIFRAS['plazas_por_modulo']
COLONOS_POR_NAVE = _CIFRAS['colonos_por_nave']
HORAS_ENTRE_NAVES = _CIFRAS['horas_entre_naves']
COLONOS_POR_CUADRILLA = _CIFRAS['colonos_por_cuadrilla']
COLONOS_POR_HUERTO = _CIFRAS['colonos_por_huerto']
RACIONES_POR_HUERTO = _CIFRAS['raciones_por_huerto']

# La clave del plano del módulo de vivienda en `edificios.json`.
VIVIENDA = 'vivienda'
# Y la del huerto al aire libre.
HUERTO = 'huerto_exterior'

# Lo que puede faltar para que salga una nave.
FALTAN_PLAZAS = 'plazas'
FALTA_COMIDA = 'comida'


def comida_producida(niveles, tope, madurado=None):
    """Las raciones de las celdas verdes. `niveles` es `{(x, y): nivel}` de todas las celdas propias."""
    return RACIONES_POR_CELDA_VERDE * len(terraformacion.verdes(niveles, tope, madurado))


def huertos_atendidos(huertos, colonos):
    """Cuántos de los `huertos` en pie tienen su gente."""
    return min(huertos, colonos // COLONOS_POR_HUERTO)


def comida_de_huertos(huertos, colonos):
    """Las raciones que dan los `huertos` en pie con `colonos` llegados."""
    return RACIONES_POR_HUERTO * huertos_atendidos(huertos, colonos)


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


def faltas(colonos, *, plazas, comida):
    """Lo que falta para que quepa un colono más. Vacío si cabe."""
    return [
        clave for clave, tope in ((FALTAN_PLAZAS, plazas), (FALTA_COMIDA, comida))
        if tope <= colonos
    ]


def cuadrillas(colonos):
    """Las cuadrillas de obra que ponen los colonos llegados."""
    return colonos // COLONOS_POR_CUADRILLA


def para_otra_cuadrilla(colonos):
    """Cuántos colonos faltan para la siguiente cuadrilla."""
    return COLONOS_POR_CUADRILLA - colonos % COLONOS_POR_CUADRILLA


class Llegada(NamedTuple):
    cuando: object
    colonos: int


class Poblacion(NamedTuple):
    colonos: int
    # Cuándo llega la nave que está de camino, o `None` si no hay ninguna.
    proxima_nave: object
    # Las `Llegada` del intervalo que ha dejado a alguien.
    llegadas: list


def avanzar(colonos, proxima_nave, desde, now, *, altas, comida, huertos=()):
    """Poner las naves al día desde `desde`, la última vez que se contó, hasta `now`.

    `altas` es lo que da `altas`: un módulo que se termina a mitad del intervalo cuenta desde
    entonces. `comida` son las raciones de las celdas que ya eran verdes en `desde`, y valen para
    todo el intervalo (ver `terraformacion`). `huertos` son las altas de los huertos: lo que dan se
    cuenta en cada momento, según la gente que haya para atenderlos. Contar de una vez o a trozos da
    lo mismo.
    """
    llegadas = []
    momento = desde

    def en_pie(cuales, cuando):
        return sum(1 for alta in cuales if alta is None or alta <= cuando)

    def hueco(cuando):
        raciones = comida + comida_de_huertos(en_pie(huertos, cuando), colonos)
        return max(0, min(plazas(en_pie(altas, cuando)), raciones) - colonos)

    while True:
        if proxima_nave is None:
            if hueco(momento):
                proxima_nave = momento + timedelta(hours=HORAS_ENTRE_NAVES)
            else:
                # Solo puede cambiar algo cuando se termine otro módulo u otro huerto.
                momento = min(
                    (alta for alta in (*altas, *huertos)
                     if alta is not None and momento < alta <= now),
                    default=None)
                if momento is None:
                    break
                continue
        if proxima_nave > now:
            break
        bajan = min(COLONOS_POR_NAVE, hueco(proxima_nave))
        if bajan:
            colonos += bajan
            llegadas.append(Llegada(proxima_nave, bajan))
        momento, proxima_nave = proxima_nave, None

    return Poblacion(colonos, proxima_nave, llegadas)
