"""Lo que guarda cada celda y cada nido de una partida, antes y al ganarlos: planos, mejoras y material.

Junta lo que se tiene (máquinas, planos, módulos) con las reglas de `motor.modulos`, `motor.obras` y
`motor.incursion`. Lo usan las fichas (`serializers`, `nidos`) y lo que se cobra (`views`).
"""

import hashlib

from django.conf import settings

from . import catalogo, terrain
from .models import Soldier
from .motor import incursion, modulos, obras


def azar_de_premio(x, y, seed):
    """El número del que sale lo que guarda una celda: el mismo siempre en la misma partida."""
    return terrain.cell_hash(x * 7 + seed, y * 13 + seed * 3)


def infestada(parcel, seed):
    """Si la celda es de las duras de su anillo, que pagan más (#942). Su azar va aparte: no depende
    del tipo de conquista ni de lo que guarda."""
    azar = int.from_bytes(
        hashlib.sha256(f'infestada:{parcel.x}:{parcel.y}:{seed}'.encode()).digest()[:4], 'big')
    return obras.esta_infestada(parcel.ring, azar, reglas=catalogo.OBRAS)


def factor_de_paga(parcel, seed):
    """Por cuánto se multiplican las monedas de la celda."""
    return catalogo.OBRAS['conquista']['infestada']['paga'] if infestada(parcel, seed) else 1


def anillo_de_reto(parcel, seed):
    """El anillo con cuya dureza se pelea en la celda."""
    return obras.anillo_de_reto(parcel.ring, infestada(parcel, seed), reglas=catalogo.OBRAS)


def _propios(player):
    """Los chasis de las máquinas que ya tiene."""
    return set(Soldier.objects.filter(
        parcel__owner=player, parcel__level__gte=1).values_list('parcel__blueprint__key', flat=True))


def _chasis_al_alcance(player, anillo, propios=None):
    return modulos.al_alcance(
        anillo, _propios(player) if propios is None else propios, bandas=settings.GAME_CACHE_BANDS,
        inicial=settings.GAME_STARTING_CHASSIS, reglas=catalogo.MURALLA)


def plano_de_celda(parcel, player):
    """El plano que daría ganar ahora esta celda, `{'chasis', 'modulo'}`, o `None`."""
    propios = _propios(player)
    return modulos.plano(
        parcel.ring, azar_de_premio(parcel.x, parcel.y, player.map_seed), player.planos or [],
        chasis=_chasis_al_alcance(player, parcel.ring, propios), propios=propios,
        reglas=catalogo.MURALLA)


def _mejora(player, azar):
    """Un módulo construido que aún puede subir, `{'soldier', 'chasis', 'modulo', 'nivel'}` con el
    nivel al que llegaría, o `None`."""
    tope = catalogo.OBRAS['modulo']['tope']
    puestos = [
        {'soldier': celda.modulo_soldier_id, 'chasis': celda.modulo_soldier.soldier_type.key,
         'modulo': celda.modulo, 'nivel': nivel + 1}
        for celda in player.celdas().filter(owner=player, modulo_soldier__isnull=False)
        .exclude(modulo='').select_related('modulo_soldier').order_by('pk')
        for nivel in [(celda.modulo_soldier.modulos or {}).get(celda.modulo, 0)]
        if 0 < nivel < tope]
    return puestos[azar % len(puestos)] if puestos else None


def mejora_de_celda(parcel, player):
    """La mejora que daría ganar ahora esta celda (#943), o `None`: cuando ya no falta ningún plano,
    las celdas que los guardarían suben un nivel a un módulo."""
    azar = azar_de_premio(parcel.x, parcel.y, player.map_seed)
    if not player.planos or not modulos.toca_plano(parcel.ring, azar, reglas=catalogo.MURALLA):
        return None
    if modulos.que_faltan(parcel.ring, player.planos, chasis=_chasis_al_alcance(player, parcel.ring),
                          reglas=catalogo.MURALLA):
        return None
    return _mejora(player, azar)


def material_de_celda(parcel, player, plano):
    """El material que da la celda al ganarla: `(material, cantidad)`. Con el primer plano, el que
    cuesta levantarlo y subirlo un nivel (el tutorial hace las dos cosas al momento)."""
    if plano and not player.planos:
        coste = obras.coste_de_modulo(plano['modulo'], reglas=catalogo.OBRAS)
        coste.pop('money')
        (material, cantidad), = coste.items()
        return material, cantidad + obras.material_de_subir(1, reglas=catalogo.OBRAS)
    return obras.material_de(
        azar_de_premio(parcel.x, parcel.y, player.map_seed), especial=parcel.is_boss,
        infestada=infestada(parcel, player.map_seed), reglas=catalogo.OBRAS)


def premio_de_nido(player, x, y):
    """Lo que da despejar el nido de la celda (#940): monedas, material y un plano seguro o, si ya
    no falta ninguno, una mejora."""
    anillo = terrain.cell_ring(x, y)
    azar = azar_de_premio(x, y, player.map_seed)
    monedas, material, cantidad = incursion.premio(
        incursion.nivel(anillo), azar, reglas=catalogo.INCURSION)
    propios = _propios(player)
    faltan = modulos.primero_los_tuyos(modulos.que_faltan(
        anillo, player.planos or [], chasis=_chasis_al_alcance(player, anillo, propios),
        reglas=catalogo.MURALLA), propios)
    return {
        'monedas': monedas, 'material': material, 'cantidad': cantidad,
        # El primero de todos es siempre el mismo, como en las celdas.
        'plano': faltan[azar % len(faltan) if player.planos else 0] if faltan else None,
        'mejora': None if faltan else _mejora(player, azar),
    }


def aplicar_mejora(mejora):
    """Sube el módulo de una mejora a su nivel."""
    soldier = Soldier.objects.get(pk=mejora['soldier'])
    soldier.modulos = {**(soldier.modulos or {}), mejora['modulo']: mejora['nivel']}
    soldier.save(update_fields=['modulos'])
