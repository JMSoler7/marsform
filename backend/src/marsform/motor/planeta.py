"""El planeta: sus cuatro parámetros, lo que los sube y los umbrales que se cruzan.

Las cifras (provisionales) están en `catalogo/planeta.json`, que es una lista de cuerpos: cada uno
con su radio, sus valores de salida, su tope de etapa y sus umbrales. Están Marte, donde empieza
toda partida, y Ceniza (nombre provisional), una luna seca y sin aire a la que todavía no se puede
ir. El radio de Marte lo manda `GAME_WORLD_RADIUS` (ver `terrain.world_radius`). Ver
`docs/diseno.md` §3 y §8.

### Qué tienen que tener los objetos

* **El estado:** un atributo por parámetro (`Decimal`), `cuerpo`, la `key` del cuerpo cuyas reglas
  sigue, y `avanzado_en`, hasta cuándo está contado.
* **La parcela:** `x`, `y`, `level`, `pending_level`, `ready_at`, `blueprint_id` y `blueprint`.
* **El plano:** lo que pide `economia.py`, más `aporte_planeta` y `output_growth`.

Un umbral no se guarda: está cruzado si los valores llegan hoy a todos sus mínimos. Puede decir
hasta qué etapa deja llegar a las celdas (`tope_de_etapa`) y traer un `efecto`; el único que hay es
`duracion_obras`, por lo que se multiplica lo que dura una obra que se empiece con él cruzado
(construir, subir de nivel y conquistar). Las ya empezadas no cambian.

El que lleva `sale_de_la_muralla` es el gran hito (`docs/diseno.md` §3): con él cruzado las personas
pueden salir. De momento solo se avisa.
"""

import json
from datetime import datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path
from typing import NamedTuple

from . import planos
from .tramos import tramos

FICHERO = Path(__file__).resolve().parent.parent / 'catalogo' / 'planeta.json'

ZERO = Decimal('0')
# La precisión con la que se guardan los valores.
PASO = Decimal('0.0000000001')
MICROSEGUNDOS_POR_HORA = Decimal(3_600_000_000)
# Los parámetros que tiene todo cuerpo: cada uno es una columna de `models.Planeta`.
PARAMETROS = ('temperatura', 'presion', 'oxigeno', 'agua')
# El cuerpo en el que empieza toda partida.
MARTE = 'marte'


def leer(ruta=FICHERO):
    """Los cuerpos del catálogo, `{key: cuerpo}`, con las cifras ya en `Decimal`.

    Falla si hay dos cuerpos con la misma `key`, si uno no trae un `radio` entero desde 1 o si no
    trae justo los `PARAMETROS`.
    """
    cuerpos = {}
    for datos in json.loads(Path(ruta).read_text(encoding='utf-8')):
        key = datos['key']
        donde = f'{Path(ruta).name}, «{key}»'
        if key in cuerpos:
            raise ValueError(f'{donde}: la key está repetida')
        if type(datos.get('radio')) is not int or datos['radio'] < 1:
            raise ValueError(f'{donde}: «radio» tiene que ser un entero desde 1')
        claves = [parametro['key'] for parametro in datos['parametros']]
        if sorted(claves) != sorted(PARAMETROS):
            raise ValueError(
                f'{donde}: tiene que tener una vez cada parámetro: {", ".join(PARAMETROS)}')
        for parametro in datos['parametros']:
            parametro['inicial'] = Decimal(parametro['inicial'])
        for umbral in datos['umbrales']:
            umbral['minimos'] = {
                clave: Decimal(minimo) for clave, minimo in umbral['minimos'].items()}
            # Sin `tope_de_etapa`, el umbral no sube el tope de partida.
            umbral.setdefault('tope_de_etapa', datos['tope_de_etapa'])
            umbral['efecto'] = {
                clave: Decimal(valor) for clave, valor in umbral.get('efecto', {}).items()}
        cuerpos[key] = datos
    return cuerpos


CUERPOS = leer()


def reglas(estado):
    """La entrada del catálogo del cuerpo en el que está este estado."""
    return CUERPOS[estado.cuerpo]


def todos_los_umbrales():
    """Los umbrales de todos los cuerpos, `{key: umbral}`.

    Una `key` que se repite en varios cuerpos es el mismo umbral; sale la primera.
    """
    umbrales = {}
    for cuerpo in CUERPOS.values():
        for umbral in cuerpo['umbrales']:
            umbrales.setdefault(umbral['key'], umbral)
    return umbrales


def iniciales(cuerpo=MARTE):
    """Los valores con los que empieza un planeta en este cuerpo, por parámetro."""
    return {parametro['key']: parametro['inicial'] for parametro in CUERPOS[cuerpo]['parametros']}


class Aporte(NamedTuple):
    """Lo que un edificio sube cada parámetro por hora, y durante cuánto."""

    por_hora: dict
    # Sin `desde`, aporta desde donde se quedó la cuenta; sin `hasta`, hasta ahora.
    desde: datetime = None
    hasta: datetime = None
    # Sin sostener: no aporta.
    silenciado: bool = False


def cruzados(estado):
    """Los umbrales de su cuerpo cuyos mínimos alcanza el estado, como entradas del catálogo."""
    return [
        umbral for umbral in reglas(estado)['umbrales']
        if all(getattr(estado, key) >= minimo for key, minimo in umbral['minimos'].items())
    ]


def factor_obras(estado):
    """Por cuánto se multiplica la duración de una obra que se empiece ahora.

    Sin `estado`, ningún umbral está cruzado.
    """
    factor = Decimal('1')
    if estado is not None:
        for umbral in cruzados(estado):
            factor *= umbral['efecto'].get('duracion_obras', Decimal('1'))
    return factor


def segundos_de_obra(segundos, factor):
    """Los segundos de una construcción con el factor puesto. Lo instantáneo sigue siéndolo, y lo
    que no lo era dura al menos un segundo."""
    if segundos <= 0:
        return 0
    return max(1, int((segundos * factor).to_integral_value(rounding=ROUND_HALF_UP)))


def tope_de_etapa(estado):
    """Hasta qué etapa pueden llegar las celdas en este estado (`diseno.md` §3).

    Manda el umbral cruzado que más deje; sin ninguno, el de partida de su cuerpo.
    """
    return max(
        [reglas(estado)['tope_de_etapa']]
        + [umbral['tope_de_etapa'] for umbral in cruzados(estado)])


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


def ritmo(parcelas, now, *, origin_power, origin_parts, verdes=frozenset()):
    """Lo que sube cada parámetro **por hora** en este momento, con las mismas reglas que `aportes`.

    Salen todos los parámetros, también los que no tienen ninguna fuente.
    """
    total = dict.fromkeys(PARAMETROS, ZERO)
    for aporte in aportes(
            parcelas, now, now, origin_power=origin_power, origin_parts=origin_parts,
            verdes=verdes):
        if aporte.silenciado:
            continue
        for key, cantidad in aporte.por_hora.items():
            total[key] += cantidad
    return total


def aportes(parcelas, desde, now, *, origin_power, origin_parts, verdes=frozenset()):
    """Los `Aporte` de una colonia entre `desde` y `now`.

    `parcelas` son las terminadas **y las que están en obra**, antes de cerrar las vencidas: el
    intervalo se parte donde termina cada obra (ver `tramos.tramos`).

    Está sin sostener, y callado, el edificio que consume un recurso cuyo margen es negativo en ese
    tramo.
    """
    if not any(p.blueprint_id is not None and p.blueprint.aporte_planeta for p in parcelas):
        return []
    resultado = []
    for a, b, en_pie in tramos(
            parcelas, desde, now, origin_power=origin_power, origin_parts=origin_parts,
            verdes=verdes):
        for p in en_pie:
            por_hora = planos.aporte_at(p.blueprint, p.level)
            if por_hora:
                por_hora = {key: cantidad * p.rinde for key, cantidad in por_hora.items()}
                resultado.append(Aporte(por_hora, a, b, p.callado))
    return resultado
