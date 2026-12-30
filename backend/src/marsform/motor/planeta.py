"""Los cuerpos: su radio, sus tormentas y su día y su noche.

Están en `catalogo/planeta.json`: Marte, donde empieza toda partida, y Ceniza (nombre provisional),
una luna helada y sin aire, con mucho hielo y poco metal (ver `yacimientos.json`), que se alcanza con
la expedición del Puerto (ver `expedicion`) y que todavía no se puede mirar ni colonizar. El radio de
Marte lo manda `GAME_WORLD_RADIUS` (ver `terrain.world_radius`). Ver `docs/diseno.md` §8.

### Las tormentas de polvo

Un cuerpo con `tormentas` tiene una en cada ventana de `cada_horas`, de `duran_horas`. Solo cambian la
luz de la batalla. No se guardan ni se sortean en vivo: dónde cae cada una dentro de su ventana sale
de la semilla del planeta y del número de ventana (ver `tormentas`).

### El día y la noche

Un cuerpo con `noche` alterna `dia_minutos` de día y `noche_minutos` de noche, sin parar. De noche,
cada edificio de `rinde` (por `key` de plano) produce solo esa fracción de lo suyo: en Ceniza, las
placas solares, nada. Como las tormentas, no se guarda: en qué punto del ciclo está cada planeta sale
de su semilla (ver `ciclo`).
"""

import json
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from hashlib import sha256
from pathlib import Path
from typing import NamedTuple

FICHERO = Path(__file__).resolve().parent.parent / 'catalogo' / 'planeta.json'

# El cuerpo en el que empieza toda partida.
MARTE = 'marte'
# Desde aquí se cuentan las ventanas de las tormentas.
EPOCA = datetime(2000, 1, 1, tzinfo=timezone.utc)


def leer(ruta=FICHERO):
    """Los cuerpos del catálogo, `{key: cuerpo}`, con las cifras ya en `Decimal`.

    Falla si hay dos cuerpos con la misma `key`, si uno no trae un `radio` entero desde 1 o si sus
    `tormentas` o su `noche` no tienen sentido.
    """
    cuerpos = {}
    for datos in json.loads(Path(ruta).read_text(encoding='utf-8')):
        key = datos['key']
        donde = f'{Path(ruta).name}, «{key}»'
        if key in cuerpos:
            raise ValueError(f'{donde}: la key está repetida')
        if type(datos.get('radio')) is not int or datos['radio'] < 1:
            raise ValueError(f'{donde}: «radio» tiene que ser un entero desde 1')
        tormenta = datos.get('tormentas')
        if tormenta is not None:
            cada, duran = tormenta.get('cada_horas'), tormenta.get('duran_horas')
            if not (type(cada) is int and type(duran) is int and 0 < duran < cada):
                raise ValueError(
                    f'{donde}: en «tormentas», «duran_horas» y «cada_horas» tienen que ser enteros, '
                    'y la primera menor que la segunda')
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
        cuerpos[key] = datos
    return cuerpos


CUERPOS = leer()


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
