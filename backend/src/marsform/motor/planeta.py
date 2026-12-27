"""El planeta: sus cuatro parámetros, lo que los sube y los baja, y los umbrales que se cruzan.

Las cifras (provisionales) están en `catalogo/planeta.json`, que es una lista de cuerpos: cada uno
con su radio, sus valores de salida, su tope de etapa y sus umbrales. Están Marte, donde empieza
toda partida, y Ceniza (nombre provisional), una luna helada y sin aire, con mucho hielo y poco
metal (ver `yacimientos.json`), que se alcanza con la expedición del Puerto (ver `expedicion`) y que
todavía no se puede mirar ni colonizar. El radio de Marte lo manda `GAME_WORLD_RADIUS` (ver
`terrain.world_radius`). Ver `docs/diseno.md` §3 y §8.

### Qué tienen que tener los objetos

* **El estado:** un atributo por parámetro (`Decimal`), `cuerpo`, la `key` del cuerpo cuyas reglas
  sigue, y `avanzado_en`, hasta cuándo está contado.
* **La parcela:** `x`, `y`, `level`, `pending_level`, `ready_at`, `blueprint_id` y `blueprint`.
* **El plano:** lo que pide `economia.py`, más `aporte_planeta` y `output_growth`.

Un umbral no se guarda: está cruzado si los valores llegan hoy a todos sus mínimos. Puede decir
hasta qué etapa deja llegar a las celdas (`tope_de_etapa`) y traer un `efecto`; el único que hay es
`duracion_obras`, por lo que se multiplica lo que dura una obra que se empiece con él cruzado
(construir, subir de nivel y conquistar). Las ya empezadas no cambian. Con `colonos`, al cruzarlo
llega esa gente, una sola vez (ver `motor.poblacion`).

El que lleva `sale_de_la_muralla` es el gran hito (`docs/diseno.md` §3): con él cruzado las personas
pueden salir. De momento solo se avisa.

### Las pérdidas y su suelo

Un cuerpo puede traer `perdidas`, por parámetro: lo que se pierde `por_hora`, el nombre con el que
se cuenta, su `suelo` y, si solo pasa con frío, `bajo_temperatura` (actúa mientras la temperatura
está por debajo). Una pérdida nunca baja un valor de su suelo, que es el mayor entre el `suelo` del
catálogo y el mínimo de cada umbral cruzado: lo ya conseguido no se pierde (decisión #164). Como un
umbral puede pedir dos parámetros, el suelo de uno sube en el momento en que llega el otro. La
temperatura no tiene pérdidas: de ella depende el frío.

### Las tormentas de polvo

Un cuerpo con `tormentas` tiene una en cada ventana de `cada_horas`, de `duran_horas`, y mientras
dura lo que sube la temperatura se multiplica por `temperatura`. Solo frenan: no restan ni tocan
nada más. No se guardan ni se sortean en vivo: dónde cae cada una dentro de su ventana sale de la
semilla del planeta y del número de ventana (ver `tormentas`).

### El día y la noche

Un cuerpo con `noche` alterna `dia_minutos` de día y `noche_minutos` de noche, sin parar. De noche,
cada edificio de `rinde` (por `key` de plano) produce solo esa fracción de lo suyo: en Ceniza, las
placas solares, nada. Como las tormentas, no se guarda: en qué punto del ciclo está cada planeta sale
de su semilla (ver `ciclo`).
"""

import json
from datetime import datetime, timedelta, timezone
from decimal import ROUND_CEILING, ROUND_HALF_UP, Decimal
from hashlib import sha256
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
# Desde aquí se cuentan las ventanas de las tormentas.
EPOCA = datetime(2000, 1, 1, tzinfo=timezone.utc)


def leer(ruta=FICHERO):
    """Los cuerpos del catálogo, `{key: cuerpo}`, con las cifras ya en `Decimal`.

    Falla si hay dos cuerpos con la misma `key`, si uno no trae un `radio` entero desde 1, si no
    trae justo los `PARAMETROS` o si sus `tormentas` o su `noche` no tienen sentido.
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
        tormenta = datos.get('tormentas')
        if tormenta is not None:
            cada, duran = tormenta.get('cada_horas'), tormenta.get('duran_horas')
            if not (type(cada) is int and type(duran) is int and 0 < duran < cada):
                raise ValueError(
                    f'{donde}: en «tormentas», «duran_horas» y «cada_horas» tienen que ser enteros, '
                    'y la primera menor que la segunda')
            tormenta['temperatura'] = Decimal(tormenta['temperatura'])
            if not 0 <= tormenta['temperatura'] <= 1:
                raise ValueError(f'{donde}: en «tormentas», «temperatura» va de 0 a 1')
        noche = datos.get('noche')
        if noche is not None:
            minutos = noche.get('dia_minutos'), noche.get('noche_minutos')
            if not all(type(uno) is int and uno > 0 for uno in minutos):
                raise ValueError(
                    f'{donde}: en «noche», «dia_minutos» y «noche_minutos» tienen que ser enteros '
                    'mayores que cero')
            noche['rinde'] = {
                key: Decimal(valor) for key, valor in noche.get('rinde', {}).items()}
            if not noche['rinde'] or not all(0 <= valor <= 1 for valor in noche['rinde'].values()):
                raise ValueError(f'{donde}: en «noche», «rinde» pide algún plano, de 0 a 1')
        datos.setdefault('perdidas', {})
        for clave, perdida in datos['perdidas'].items():
            if clave not in PARAMETROS or clave == 'temperatura':
                raise ValueError(f'{donde}: en «perdidas» no puede estar «{clave}»')
            for campo in ('por_hora', 'suelo', 'bajo_temperatura'):
                if campo in perdida:
                    perdida[campo] = Decimal(perdida[campo])
            if not (perdida.get('name') and 'suelo' in perdida and perdida.get('por_hora', 0) > 0):
                raise ValueError(
                    f'{donde}: cada una de las «perdidas» pide «name», «suelo» y un «por_hora» '
                    'mayor que cero')
        for umbral in datos['umbrales']:
            umbral['minimos'] = {
                clave: Decimal(minimo) for clave, minimo in umbral['minimos'].items()}
            # Sin `tope_de_etapa`, el umbral no sube el tope de partida.
            umbral.setdefault('tope_de_etapa', datos['tope_de_etapa'])
            umbral['efecto'] = {
                clave: Decimal(valor) for clave, valor in umbral.get('efecto', {}).items()}
            if type(umbral.setdefault('colonos', 0)) is not int or umbral['colonos'] < 0:
                raise ValueError(f'{donde}: en «umbrales», «colonos» es un entero, cero o más')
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


def tormentas(semilla, desde, hasta, cuerpo=MARTE):
    """Las tormentas que pisan el intervalo de `desde` a `hasta`, como pares `(empieza, acaba)`.

    Cada una cae entera dentro de su ventana. Sin `semilla`, o en un cuerpo sin `tormentas`, no hay
    ninguna.
    """
    datos = CUERPOS[cuerpo].get('tormentas')
    if datos is None or semilla is None or hasta <= desde:
        return []
    ventana = timedelta(hours=datos['cada_horas'])
    duracion = timedelta(hours=datos['duran_horas'])
    margen = (ventana - duracion) // timedelta(seconds=1)
    resultado = []
    for numero in range((desde - EPOCA) // ventana, (hasta - EPOCA) // ventana + 1):
        sorteo = int.from_bytes(sha256(f'{semilla}:{numero}'.encode()).digest()[:8], 'big')
        empieza = EPOCA + numero * ventana + timedelta(seconds=sorteo % (margen + 1))
        acaba = empieza + duracion
        if empieza < hasta and acaba > desde:
            resultado.append((empieza, acaba))
    return resultado


def tormenta_en(semilla, now, cuerpo=MARTE):
    """La tormenta que hay en el instante `now`, como `(empieza, acaba)`, o `None`."""
    encima = tormentas(semilla, now, now + timedelta(microseconds=1), cuerpo)
    return encima[0] if encima else None


class Ciclo(NamedTuple):
    """El día y la noche de un planeta. Cada vuelta empieza con el día."""

    dia: timedelta
    noche: timedelta
    # Lo que rinde de noche cada plano que la nota, `{key: fracción}`.
    rinde_de_noche: dict
    # Cuánto va corrido este planeta respecto a `EPOCA`.
    desfase: timedelta

    def _amanecer(self, instante):
        """Cuándo empezó la vuelta en la que cae este instante."""
        return instante - (instante - EPOCA - self.desfase) % (self.dia + self.noche)

    def es_de_noche(self, instante):
        return instante - self._amanecer(instante) >= self.dia

    def cambio(self, instante):
        """El primer amanecer o anochecer después de `instante`."""
        amanecer = self._amanecer(instante)
        if instante < amanecer + self.dia:
            return amanecer + self.dia
        return amanecer + self.dia + self.noche

    def cambios(self, desde, hasta):
        """Los amaneceres y anocheceres que caen dentro del intervalo, sin sus extremos."""
        borde = self.cambio(desde)
        while borde < hasta:
            yield borde
            borde = self.cambio(borde)

    def rinde(self, instante):
        """Lo que rinde en `instante` cada plano que no rinde entero, `{key: fracción}`."""
        return self.rinde_de_noche if self.es_de_noche(instante) else {}


def ciclo(semilla, cuerpo=MARTE):
    """El `Ciclo` del planeta de esta `semilla`, o `None` sin ella o en un cuerpo sin `noche`."""
    datos = CUERPOS[cuerpo].get('noche')
    if datos is None or semilla is None:
        return None
    dia = timedelta(minutes=datos['dia_minutos'])
    noche = timedelta(minutes=datos['noche_minutos'])
    sorteo = int.from_bytes(sha256(f'{semilla}:turno'.encode()).digest()[:8], 'big')
    desfase = timedelta(seconds=sorteo % ((dia + noche) // timedelta(seconds=1)))
    return Ciclo(dia, noche, datos['rinde'], desfase)


def _frenada(cuerpo, key, cantidad):
    """Lo que queda de `cantidad` por hora durante una tormenta. Solo frena lo que sube."""
    if key != 'temperatura' or cantidad <= 0:
        return cantidad
    return cantidad * CUERPOS[cuerpo]['tormentas']['temperatura']


def _netos(cuerpo, valores, ganancias, escala=1):
    """Lo que se mueve cada parámetro por hora: lo ganado menos las pérdidas que actúan.

    `valores` van multiplicados por `escala`, y los suelos salen igual. Devuelve
    `(netos, suelos)`; `suelos`, solo de las pérdidas que actúan y no dejan bajar de él.
    """
    datos = CUERPOS[cuerpo]
    netos = dict(ganancias)
    suelos = {}
    conseguidos = [
        umbral['minimos'] for umbral in datos['umbrales']
        if all(valores[key] >= minimo * escala for key, minimo in umbral['minimos'].items())
    ]
    for key, perdida in datos['perdidas'].items():
        limite = perdida.get('bajo_temperatura')
        if limite is not None:
            frio = limite * escala - valores['temperatura']
            # Justo en el límite solo hace frío si la temperatura va a menos.
            if frio < 0 or (frio == 0 and ganancias['temperatura'] >= 0):
                continue
        suelo = escala * max(
            [perdida['suelo']] + [minimos[key] for minimos in conseguidos if key in minimos])
        # Por debajo del suelo no hay nada que perder; en él, como mucho se queda donde está.
        if valores[key] < suelo:
            suelos[key] = suelo
            continue
        neto = ganancias[key] - perdida['por_hora']
        if valores[key] == suelo and neto < 0:
            neto = min(ganancias[key], ZERO)
        netos[key] = neto
        suelos[key] = suelo
    return netos, suelos


def _niveles(cuerpo, key, suelos, escala):
    """Los valores de `key` en los que puede cambiar lo que se mueve algún parámetro."""
    datos = CUERPOS[cuerpo]
    niveles = [
        umbral['minimos'][key] * escala for umbral in datos['umbrales'] if key in umbral['minimos']]
    if key == 'temperatura':
        niveles += [
            perdida['bajo_temperatura'] * escala for perdida in datos['perdidas'].values()
            if 'bajo_temperatura' in perdida]
    if key in suelos:
        niveles.append(suelos[key])
    return niveles


def avanzar(estado, aportes, now, *, semilla=None):
    """Poner al estado lo aportado y lo perdido desde `estado.avanzado_en` hasta `now`.

    Cada aporte se parte en los bordes de las tormentas de `semilla` (ver `tormentas`); sin ella,
    no hay ninguna. Las pérdidas del cuerpo cuentan aunque no haya aportes (ver `_netos`).

    Cambia el estado en memoria y devuelve los umbrales cruzados.
    """
    inicio = estado.avanzado_en
    if now <= inicio:
        return cruzados(estado)

    encima = tormentas(semilla, inicio, now, estado.cuerpo)
    vivos = []
    cortes = {inicio, now}
    for aporte in aportes:
        if aporte.silenciado:
            continue
        desde = max(inicio, aporte.desde or inicio)
        hasta = min(now, aporte.hasta or now)
        if hasta <= desde:
            continue
        vivos.append((desde, hasta, aporte.por_hora))
        cortes |= {desde, hasta}
    for empieza, acaba in encima:
        cortes |= {borde for borde in (empieza, acaba) if inicio < borde < now}
    cortes = sorted(cortes)
    # Se recorren a la vez los cortes y los aportes por orden de llegada: con la noche hay un aporte
    # por edificio y turno, y mirarlos todos en cada corte crecería con el cuadrado de la ausencia.
    vivos.sort(key=lambda vivo: vivo[0])
    activos, siguiente = [], 0

    # Se cuenta en (unidades × microsegundos por hora), que es exacto, y se divide una sola vez.
    escala = MICROSEGUNDOS_POR_HORA
    valores = {key: getattr(estado, key) * escala for key in PARAMETROS}
    antes = dict(valores)
    for a, b in zip(cortes, cortes[1:]):
        en_tormenta = any(empieza <= a < acaba for empieza, acaba in encima)
        ganancias = dict.fromkeys(PARAMETROS, ZERO)
        while siguiente < len(vivos) and vivos[siguiente][0] <= a:
            activos.append(vivos[siguiente])
            siguiente += 1
        activos = [vivo for vivo in activos if vivo[1] >= b]
        for _, _, por_hora in activos:
            for key, cantidad in por_hora.items():
                cantidad = Decimal(cantidad)
                if en_tormenta:
                    cantidad = _frenada(estado.cuerpo, key, cantidad)
                ganancias[key] += cantidad
        quedan = (b - a) // timedelta(microseconds=1)
        while quedan:
            netos, suelos = _netos(estado.cuerpo, valores, ganancias, escala)
            # Hasta el primer nivel que se alcance: ahí se vuelve a mirar.
            paso = quedan
            for key, neto in netos.items():
                if not neto:
                    continue
                for nivel in _niveles(estado.cuerpo, key, suelos, escala):
                    falta = nivel - valores[key]
                    if falta * neto > 0:
                        paso = min(paso, int((falta / neto).to_integral_value(ROUND_CEILING)))
            for key, neto in netos.items():
                valor = valores[key] + neto * paso
                if key in suelos and valor < suelos[key] < valores[key]:
                    valor = suelos[key]
                valores[key] = valor
            quedan -= paso

    for key, valor in valores.items():
        if valor != antes[key]:
            setattr(estado, key, (valor / escala).quantize(PASO, rounding=ROUND_HALF_UP))
    estado.avanzado_en = now
    return cruzados(estado)


def balance(estado, parcelas, now, *, origin_power, origin_parts, verdes=frozenset(),
            semilla=None):
    """Lo que se mueve cada parámetro de `estado` **por hora** en este momento, como
    `(netos, restas)`.

    `netos` es lo que suben los edificios, con las mismas reglas que `aportes`, menos las pérdidas;
    salen todos los parámetros. `restas` es lo que las pérdidas quitan de verdad, solo de los que
    pierden algo: en el suelo, como mucho lo que suban los edificios. Si en `now` hay una tormenta
    de `semilla`, lo que sube sale frenado, y si es de noche, no suma lo que se queda sin energía.
    """
    total = dict.fromkeys(PARAMETROS, ZERO)
    for aporte in aportes(
            parcelas, now, now, origin_power=origin_power, origin_parts=origin_parts,
            verdes=verdes, ciclo=ciclo(semilla, estado.cuerpo)):
        if aporte.silenciado:
            continue
        for key, cantidad in aporte.por_hora.items():
            total[key] += cantidad
    if tormenta_en(semilla, now, estado.cuerpo):
        total = {key: _frenada(estado.cuerpo, key, cantidad) for key, cantidad in total.items()}
    valores = {key: getattr(estado, key) for key in PARAMETROS}
    netos = _netos(estado.cuerpo, valores, total)[0]
    return netos, {key: total[key] - netos[key] for key in PARAMETROS if total[key] > netos[key]}


def ritmo(estado, parcelas, now, **datos):
    """Los netos de `balance`."""
    return balance(estado, parcelas, now, **datos)[0]


def aportes(parcelas, desde, now, *, origin_power, origin_parts, verdes=frozenset(), ciclo=None):
    """Los `Aporte` de una colonia entre `desde` y `now`.

    `parcelas` son las terminadas **y las que están en obra**, antes de cerrar las vencidas: el
    intervalo se parte donde termina cada obra y en cada cambio de turno de `ciclo` (ver
    `tramos.tramos`).

    Está sin sostener, y callado, el edificio que consume un recurso cuyo margen es negativo en ese
    tramo.
    """
    if not any(p.blueprint_id is not None and p.blueprint.aporte_planeta for p in parcelas):
        return []
    resultado = []
    for a, b, en_pie in tramos(
            parcelas, desde, now, origin_power=origin_power, origin_parts=origin_parts,
            verdes=verdes, ciclo=ciclo):
        for p in en_pie:
            por_hora = planos.aporte_at(p.blueprint, p.level)
            if por_hora:
                por_hora = {key: cantidad * p.rinde for key, cantidad in por_hora.items()}
                resultado.append(Aporte(por_hora, a, b, p.callado))
    return resultado
