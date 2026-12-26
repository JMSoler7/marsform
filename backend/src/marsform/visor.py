"""Lo que el visor 3D lee de la partida (`docs/diseno.md` §14).

El 3D no tiene estado propio: pinta lo que sale de aquí. El formato está en `docs/planeta-api.md`, y
quien lo cambie cambia también ese documento.
"""

from decimal import ROUND_FLOOR, Decimal
from math import ceil

from django.conf import settings
from django.utils import timezone

from . import terrain
from .models import Operation, OperationUnit, Planeta
from .motor import niebla, planeta, poblacion, terraformacion, toma
from .motor import obra as motor_obra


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
    obras = list(
        partida.obras_de_conquista().filter(outcome=Operation.ACTIVE).select_related('parcel'))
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
        'celdas': _celdas(partida, obras, planeta.tope_de_etapa(mundo)),
        'maquinas': _maquinas(automatas, obras),
    }


def _celdas(partida, obras, tope):
    """Todas las celdas del sector, por filas."""
    filas = {
        (p.x, p.y): p
        for p in partida.terreno().select_related('blueprint', 'attached_to')
    }
    propias = set(filas)
    en_conquista = {(obra.parcel.x, obra.parcel.y): obra for obra in obras}
    ayudadas = set(partida.obras_de_conquista().filter(ayudada=True)
                   .values_list('parcel__x', 'parcel__y'))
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
                        'automata': viaje.soldier_id,
                        'segundos': max(0, ceil((viaje.ready_at - now).total_seconds())),
                    }
                elif niebla.se_puede_reconocer(
                        x, y, reconocidas=reconocidas, ajustes=settings):
                    celda['reconocible'] = True
                continue

            parcela = filas.get((x, y))
            if parcela is not None:
                celda['estado'] = 'conquistada'
            elif (x, y) in en_conquista:
                celda['estado'] = 'en_conquista'
                obra = en_conquista[(x, y)]
                if ((x, y) not in ayudadas
                        and motor_obra.ayuda(obra, obra.machines(), ajustes=settings)
                        > obra.progress):
                    celda['ayuda'] = True
            else:
                celda['estado'] = 'reconocida'

            celda['dureza'] = str(terrain.cell_defence(x, y))
            yacimiento = terrain.yacimiento(x, y, partida.map_seed, partida.cuerpo_actual)
            if yacimiento:
                celda['yacimiento'] = yacimiento

            if parcela is None:
                continue
            celda['etapa'] = terraformacion.etapa(
                x, y, parcela.level, propias, tope, parcela.faenas)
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


def _maquinas(automatas, obras):
    """Una entrada por máquina: cada plaza de cada taller, esté en casa o en una obra."""
    fuera = {}
    for unidad in OperationUnit.objects.filter(
            operation__in=obras).select_related('operation__parcel'):
        celda = unidad.operation.parcel
        fuera.setdefault(unidad.soldier_id, []).append((celda.x, celda.y))

    maquinas = []
    for automata in automatas:
        taller = (automata.parcel.x, automata.parcel.y)
        en_obra = fuera.get(automata.pk, [])
        en_casa = max(0, automata.slots - len(en_obra))
        for lugar, (x, y) in [('obra', celda) for celda in en_obra] + [('taller', taller)] * en_casa:
            maquinas.append({
                'automata': automata.pk,
                'chasis': automata.soldier_type.key,
                'nombre': automata.soldier_type.name,
                'oficio': automata.soldier_type.role,
                'nivel': automata.level,
                'en': lugar,
                'x': x,
                'y': y,
                'taller': list(taller),
            })
    return maquinas
