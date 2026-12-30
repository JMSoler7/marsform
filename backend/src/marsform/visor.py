"""Lo que el visor 3D lee de la partida (`docs/diseno.md` §14).

El 3D no tiene estado propio: pinta lo que sale de aquí. El formato está en `docs/planeta-api.md`, y
quien lo cambie cambia también ese documento.
"""

from django.conf import settings

from . import terrain
from .motor import poblacion


def celdas_en_la_niebla(partida):
    """Las celdas del planeta que se mira de las que solo se puede decir que existen."""
    oculta = partida.niebla()
    radio = terrain.world_radius(partida.cuerpo_actual)
    return {
        (x, y)
        for y in range(-radio, radio + 1)
        for x in range(-radio, radio + 1)
        if oculta(x, y)
    }


def leer(partida, parcelas_activas, automatas):
    """El planeta que mira una partida, entero y listo para JSON.

    `parcelas_activas` y `automatas` son los que devuelve el tick, con la partida ya al día.
    """
    return {
        'radio': terrain.world_radius(partida.cuerpo_actual),
        # La misma cifra que la consola (`serialize_population`).
        'personas': poblacion.TRIPULACION_INICIAL + partida.colonos,
        'celdas': _celdas(partida),
        'maquinas': _maquinas(automatas),
    }


def _celdas(partida):
    """Todas las celdas del sector, por filas."""
    filas = {
        (p.x, p.y): p
        for p in partida.terreno().select_related('blueprint', 'attached_to')
    }
    ocultas = celdas_en_la_niebla(partida)
    nucleo = tuple(settings.GAME_ORIGIN)
    radio = terrain.world_radius(partida.cuerpo_actual)

    celdas = []
    for y in range(-radio, radio + 1):
        for x in range(-radio, radio + 1):
            celda = {'x': x, 'y': y}
            celdas.append(celda)

            if (x, y) == nucleo:
                celda['estado'] = 'nucleo'
                continue
            if (x, y) in ocultas:
                celda['estado'] = 'niebla'
                continue

            parcela = filas.get((x, y))
            if parcela is not None:
                celda['estado'] = 'conquistada'
            else:
                celda['estado'] = 'reconocida'

            celda['dureza'] = str(terrain.cell_defence(x, y))
            yacimiento = terrain.yacimiento(x, y, partida.map_seed, partida.cuerpo_actual)
            if yacimiento:
                celda['yacimiento'] = yacimiento

            if parcela is None:
                continue
            if parcela.blueprint_id:
                celda['edificio'] = {
                    'clave': parcela.blueprint.key,
                    'nivel': parcela.level,
                    'en_obra': parcela.working,
                    'lado': parcela.blueprint.footprint,
                }
            elif parcela.covered:
                celda['patio_de'] = [parcela.attached_to.x, parcela.attached_to.y]
    return celdas


def _maquinas(automatas):
    """Una entrada por máquina: cada plaza de cada taller."""
    maquinas = []
    for automata in automatas:
        x, y = automata.parcel.x, automata.parcel.y
        for _ in range(automata.slots):
            maquinas.append({
                'automata': automata.pk,
                'chasis': automata.soldier_type.key,
                'nombre': automata.soldier_type.name,
                'oficio': automata.soldier_type.role,
                'nivel': automata.level,
                'en': 'taller',
                'x': x,
                'y': y,
                'taller': [x, y],
            })
    return maquinas
