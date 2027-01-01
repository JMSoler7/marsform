"""Los nidos de una partida: cuáles están a tiro y qué se sabe de cada uno.

Junta las zonas (`motor.zonas`), la regla de la niebla (`motor.niebla`) y lo guardado de cada zona.
Lo usan las vistas de la incursión, el jugador que viaja al cliente y la franja de «Ahora».
"""

from collections import Counter

from . import support, terrain
from .catalogo import INCURSION, PILONES
from .models import Planeta
from .motor import incursion, niebla, pilones, zonas
from .premios import premio_de_nido


def a_tiro(player, conocidas=None):
    """El reparto en zonas, las filas guardadas por celda de nido y los índices a tiro.

    Sin niebla no hay nidos. Una zona que ya se ve entera cuenta como despejada.
    """
    mapa = player.reparto()
    saved = {(row.x, row.y): row for row in Planeta.de(player).zonas.all()}
    if not player.con_niebla:
        return mapa, saved, []
    if conocidas is None:
        conocidas = player.conocidas()
    cleared = {index for index, zone in enumerate(mapa.zonas) if zone.celdas <= conocidas}
    cleared |= {
        mapa.de[cell] for cell, row in saved.items() if row.despejada_en and cell in mapa.de}
    return mapa, saved, zonas.a_tiro(mapa, despejadas=cleared, conocidas=conocidas)


def vigias(player):
    """Dónde hay torres de vigía en pie en el planeta que se mira."""
    return list(player.terreno().filter(
        blueprint__key=support.WATCHTOWER, level__gte=1).values_list('x', 'y'))


def ficha(player, mapa, saved, index, *, conocidas, torres):
    """Lo que se sabe de un nido: dónde está, su nivel y su dificultad, la pista, los túneles y qué despeja. Con una
    torre de vigía cerca, además, qué hay dentro."""
    zone = mapa.zonas[index]
    x, y = zone.nido
    ring = zonas.anillo(x, y)
    level = incursion.nivel(ring)
    seed, cuerpo = player.map_seed, player.cuerpo_actual
    row = saved.get(zone.nido)
    deposits = [terrain.yacimiento(cx, cy, seed, cuerpo) for cx, cy in zone.celdas]
    guarded = [c for c in zone.celdas if terrain.is_guarded(*c, seed)]
    da = premio_de_nido(player, x, y)
    card = {
        # Lo que paga (#940). Del plano, como en las celdas, solo que lo hay.
        'premio': {
            'monedas': da['monedas'], 'material': {'clase': da['material'], 'cantidad': da['cantidad']},
            'plano': bool(da['plano']), 'mejora': bool(da['mejora'])},
        'x': x, 'y': y, 'nivel': level,
        # La misma regla por anillo que la muralla (§21); el `nivel` es el de dentro.
        'dificultad': pilones.nivel_de(ring, reglas=PILONES)['key'],
        'pista': incursion.pista(yacimientos=set(deposits), gigante=bool(guarded)),
        'tuneles': incursion.tuneles(level, reglas=INCURSION),
        'sellados': row.sellados if row else [],
        'celdas': sorted(zone.celdas),
        'despeja': len(zone.celdas - conocidas),
        'detalle': None,
    }
    if niebla.informa_la_vigia(torres, zone.celdas):
        card['detalle'] = {
            'depositos': dict(Counter(one for one in deposits if one)),
            'gigantes': len(guarded),
            'nidos': sum(1 for c in zone.celdas if terrain.is_boss(*c)),
        }
    return card


def fichas(player, conocidas=None):
    """Las fichas de los nidos a tiro."""
    return sectores(player, conocidas)[0]


def sectores(player, conocidas=None):
    """Lo que queda por descubrir, para el mapa: las fichas de los nidos a tiro y, de las demás zonas
    en la niebla, solo sus celdas. A esas todavía no se puede entrar."""
    if not player.con_niebla:
        return [], []
    if conocidas is None:
        conocidas = player.conocidas()
    mapa, saved, indices = a_tiro(player, conocidas)
    torres = vigias(player)
    cards = [
        ficha(player, mapa, saved, index, conocidas=conocidas, torres=torres) for index in indices]
    far = [
        sorted(zone.celdas) for index, zone in enumerate(mapa.zonas)
        if index not in indices and not zone.celdas <= conocidas]
    return cards, far
