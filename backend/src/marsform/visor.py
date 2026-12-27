"""Lo que el visor 3D lee de la partida (`docs/diseno.md` §14).

El 3D no tiene estado propio: pinta lo que sale de aquí. El formato está en `docs/planeta-api.md`, y
quien lo cambie cambia también ese documento.
"""

from decimal import ROUND_FLOOR, Decimal
from math import ceil

from django.conf import settings
from django.utils import timezone

from . import terrain
from .models import Planeta
from .motor import niebla, planeta, poblacion, terraformacion, toma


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
    mundo = Planeta.de(partida)
    cruzados = planeta.cruzados(mundo)
    return {
        'radio': terrain.world_radius(partida.cuerpo_actual),
        'marte': {
            # Hacia abajo, como en `serialize_planet`.
            key: str(getattr(mundo, key).quantize(Decimal('0.0001'), rounding=ROUND_FLOOR))
            for key in planeta.PARAMETROS
        },
        'umbrales': [umbral['key'] for umbral in cruzados],
        # Lo que pide cada umbral, para que el visor pueda forzar parámetros sin copiar la regla.
        'minimos': {
            umbral['key']: {key: str(minimo) for key, minimo in umbral['minimos'].items()}
            for umbral in planeta.reglas(mundo)['umbrales']
        },
        # La misma cifra que la consola (`serialize_population`).
        'personas': poblacion.TRIPULACION_INICIAL + partida.colonos,
        'celdas': _celdas(partida, planeta.tope_de_etapa(mundo)),
        'maquinas': _maquinas(automatas),
    }


def _celdas(partida, tope):
    """Todas las celdas del sector, por filas."""
    filas = {
        (p.x, p.y): p
        for p in partida.terreno().select_related('blueprint', 'attached_to')
    }
    propias = set(filas)
    ocultas = celdas_en_la_niebla(partida)
    reconocidas = partida.reconocidas()
    viajes = {
        (viaje.parcel.x, viaje.parcel.y): viaje
        for viaje in partida.viajes().filter(returned_at__isnull=True).select_related('parcel')
    }
    now = timezone.now()
    nucleo = tuple(settings.GAME_ORIGIN)
    radio = terrain.world_radius(partida.cuerpo_actual)

    celdas = []
    for y in range(-radio, radio + 1):
        for x in range(-radio, radio + 1):
            celda = {'x': x, 'y': y}
            celdas.append(celda)

            if (x, y) == nucleo:
                celda['estado'] = 'nucleo'
                if toma.toca_colonia(x, y, propias):
                    celda['etapa'] = min(terraformacion.ETAPA_DEL_NUCLEO, tope)
                continue
            if (x, y) in ocultas:
                celda['estado'] = 'niebla'
                viaje = viajes.get((x, y))
                if viaje is not None:
                    # Hacia arriba: quien vuelva a leer al acabar la cuenta ya la encuentra hecha.
                    celda['explorando'] = {
                        'segundos': max(0, ceil((viaje.ready_at - now).total_seconds())),
                    }
                elif niebla.se_puede_reconocer(
                        x, y, reconocidas=reconocidas, ajustes=settings):
                    celda['reconocible'] = True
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
            celda['etapa'] = terraformacion.etapa(
                x, y, parcela.level, propias, tope, parcela.madurado)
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
