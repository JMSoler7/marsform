"""Las zonas de la niebla: cómo se reparte el planeta y qué nidos están a tiro (issue #696).

El sector entero se parte en zonas pegadas y sin huecos, sacadas de la semilla: las mismas siempre,
sin guardar nada. La **zona de casa** (la primera) se ve desde el principio y no tiene nido; cada
una de las demás tiene su **nido grande** en una de sus celdas, y destruirlo la despeja entera.
"""

import hashlib
from functools import lru_cache
from typing import NamedTuple

CASA = 0
# Cuántas celdas busca tener una zona: las pegadas a casa y las más lejanas. Entre medias sube una
# celda y media cada dos anillos o así.
CELDAS_CERCA = 10
CELDAS_LEJOS = 20
# Cuántos nidos se procura que haya a tiro.
A_TIRO_MINIMO = 2


class Zona(NamedTuple):
    celdas: frozenset
    # La celda del nido, o `None` en la de casa.
    nido: tuple


class Reparto(NamedTuple):
    zonas: tuple
    # `{(x, y): índice en zonas}`, con todas las celdas del sector.
    de: dict


def anillo(x, y):
    return max(abs(x), abs(y))


def _azar(*datos):
    """Un número estable a partir de los datos: el mismo en cualquier máquina y siempre."""
    texto = ':'.join(str(dato) for dato in datos).encode()
    return int.from_bytes(hashlib.blake2b(texto, digest_size=8).digest(), 'big')


def _lados(x, y):
    return (x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)


def _alrededor(x, y):
    return ((x + dx, y + dy) for dx in (-1, 0, 1) for dy in (-1, 0, 1))


def tamano_de_zona(distancia):
    return min(CELDAS_LEJOS, CELDAS_CERCA + max(0, distancia - 2) * 2 // 3)


def _casa(semilla):
    """El 3×3 del Núcleo menos una esquina: el Núcleo, la celda del aterrizaje y seis por
    conquistar. Al aterrizaje (0, 1) le queda así otra zona pegada desde el primer momento."""
    esquinas = ((-1, -1), (1, -1), (-1, 1), (1, 1))
    fuera = esquinas[_azar(semilla, 'casa') % len(esquinas)]
    return {(x, y) for x, y in _alrededor(0, 0)} - {fuera}


def _crecer(inicio, cuantas, libres, semilla):
    """Una mancha compacta de hasta `cuantas` celdas libres, pegadas por los lados, desde `inicio`."""
    zona = {inicio}
    orilla = set()
    ultima = inicio
    while len(zona) < cuantas:
        orilla.update(c for c in _lados(*ultima) if c in libres and c not in zona)
        if not orilla:
            break
        ultima = min(orilla, key=lambda c: (
            -sum(lado in zona for lado in _lados(*c)),
            (c[0] - inicio[0]) ** 2 + (c[1] - inicio[1]) ** 2,
            _azar(semilla, *c)))
        orilla.remove(ultima)
        zona.add(ultima)
    return zona


@lru_cache(maxsize=64)
def reparto(semilla, radio):
    """Las zonas de un sector de este radio. No se modifica lo que devuelve: está memorizado.

    Se llena de dentro afuera: cada celda libre más cercana al centro empieza una zona. Los
    retales que quedan demasiado pequeños se reparten entre las zonas vecinas más pequeñas.
    """
    lado = range(-radio, radio + 1)
    celdas = sorted(
        ((x, y) for x in lado for y in lado),
        key=lambda c: (anillo(*c), _azar(semilla, 'orden', *c)))
    libres = set(celdas)
    zonas = [_casa(semilla) & libres]
    libres -= zonas[CASA]
    de = {celda: CASA for celda in zonas[CASA]}
    retales = []
    for inicio in celdas:
        if inicio not in libres:
            continue
        cuantas = tamano_de_zona(anillo(*inicio))
        zona = _crecer(inicio, cuantas, libres, semilla)
        libres -= zona
        if len(zona) * 2 < cuantas:
            retales.extend(sorted(zona))
            continue
        de.update((celda, len(zonas)) for celda in zona)
        zonas.append(zona)

    # Celda a celda, cada una a la más pequeña de las zonas que toca: así no engorda ninguna.
    while retales:
        sueltas = []
        for celda in retales:
            vecinas = {de[lado_] for lado_ in _lados(*celda) if de.get(lado_, CASA) != CASA}
            if not vecinas:
                sueltas.append(celda)
                continue
            destino = min(vecinas, key=lambda i: (len(zonas[i]), i))
            zonas[destino].add(celda)
            de[celda] = destino
        # En un sector de radio 3 o más siempre hay alguna zona al lado; en uno menor, casa se los
        # queda.
        if len(sueltas) == len(retales):
            zonas[CASA].update(sueltas)
            de.update((celda, CASA) for celda in sueltas)
            break
        retales = sueltas

    hechas = tuple(
        Zona(frozenset(zona), None if indice == CASA
             else min(zona, key=lambda c: _azar(semilla, 'nido', *c)))
        for indice, zona in enumerate(zonas))
    return Reparto(hechas, de)


def a_tiro(mapa, *, despejadas, colonia):
    """Los índices de las zonas con nido a las que se puede entrar, ordenados.

    Están a tiro las zonas sin despejar que tocan una celda de la colonia (diagonales incluidas).
    Si son menos de `A_TIRO_MINIMO` —se ha despejado alrededor y todavía no se ha conquistado
    hasta allí— se completan con las más cercanas: mientras quede niebla siempre hay a dónde ir.
    `despejadas` son índices; la de casa no cuenta nunca.
    """
    pendientes = set(range(len(mapa.zonas))) - set(despejadas) - {CASA}
    hay = set()
    vistas = set(colonia) or {(0, 0)}
    orilla = vistas
    distancia = 0
    while pendientes - hay and orilla and (distancia <= 1 or len(hay) < A_TIRO_MINIMO):
        nuevas = {mapa.de[c] for c in orilla if c in mapa.de} & pendientes - hay
        if distancia <= 1:
            hay |= nuevas
        else:
            hay.update(sorted(nuevas)[:A_TIRO_MINIMO - len(hay)])
        orilla = {
            vecina for celda in orilla for vecina in _alrededor(*celda)
            if vecina in mapa.de and vecina not in vistas}
        vistas = vistas | orilla
        distancia += 1
    return sorted(hay)
