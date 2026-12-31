"""El parte de las partidas jugadas, para medir la dificultad (`docs/agentes/dificultad.md`).

Solo lee. Resume, por modo, nivel y anillo, cómo acaban las partidas de verdad: cuántas se ganan,
cuánto duran, con qué se entró y lo cerca que estuvieron (`detalle`, #864).
"""
import json
from collections import defaultdict
from datetime import timedelta

from django.core.management.base import BaseCommand
from django.utils import timezone

from ...models import ConquistaJugada, Incursion, Saqueo

GANADA = 'won'
PERDIDA = 'lost'


def _tramo(anillo):
    """Los anillos, en tramos: con pocas partidas, uno a uno no dicen nada."""
    for hasta in (2, 5, 9, 14):
        if anillo <= hasta:
            return f'≤{hasta}'
    return '15+'


def _media(valores):
    valores = [v for v in valores if v is not None]
    return round(sum(valores) / len(valores), 2) if valores else None


def _niveles(mapa):
    return sum(v for v in (mapa or {}).values() if isinstance(v, (int, float)))


def _fila(partida, modo, nivel, anillo, automatas):
    """Una partida, en lo que importa para medir."""
    detalle = partida.detalle or {}
    vida = [v for v in detalle.get('vida') or [] if isinstance(v, (int, float))]
    return {
        'id': partida.pk,
        'modo': modo,
        'nivel': nivel,
        'anillo': anillo,
        'resultado': {GANADA: 'ganada', PERDIDA: 'perdida', '': 'abierta'}.get(
            partida.resultado, partida.resultado),
        'cuando': partida.iniciada_en.isoformat(timespec='minutes'),
        'duracion': partida.duracion and round(partida.duracion),
        'maquinas': len(automatas),
        'caidas': sum(1 for one in automatas if one.caido),
        # Con qué se entró: niveles de módulos entre todas las máquinas y de barras del tirador.
        'modulos': sum(_niveles(one.modulos) for one in automatas),
        'tirador': _niveles(partida.tirador),
        'abandonada': bool(detalle.get('abandonada')),
        'rechazos': [r.get('motivo') for r in detalle.get('rechazos') or []],
        # Lo cerca que estuvo: la vida que quedaba al peor y de media (de 0 a 1), y lo propio del modo.
        'vida_minima': min(vida) if vida else None,
        'vida_media': _media(vida),
        'detalle': {
            k: v for k, v in detalle.items()
            if k not in ('vida', 'rechazos', 'abandonada', 'reloj')},
    }


class Command(BaseCommand):
    help = 'El parte de las partidas jugadas, para medir la dificultad. Solo lee.'

    def add_arguments(self, parser):
        parser.add_argument('--dias', type=int, default=14, help='Cuántos días atrás (14).')
        parser.add_argument('--json', action='store_true', help='Todo, partida a partida, en JSON.')
        parser.add_argument(
            '--todas', action='store_true',
            help='También las de las cuentas de los agentes (las que empiezan por «agente»).')

    def filas(self, dias, todas):
        desde = timezone.now() - timedelta(days=dias)

        def de(modelo):
            partidas = modelo.objects.filter(iniciada_en__gte=desde).exclude(resultado='expired')
            if not todas:
                partidas = partidas.exclude(player__user__username__startswith='agente')
            return partidas.prefetch_related('automatas').order_by('iniciada_en')

        for one in de(ConquistaJugada):
            d = one.dificultad
            # La muralla no lleva nivel con nombre: se parte por anillo.
            yield _fila(one, d.get('tipo') or 'muralla', d.get('nivel') if isinstance(
                d.get('nivel'), str) else '-', d.get('anillo', 0), list(one.automatas.all()))
        for one in de(Incursion):
            yield _fila(one, 'incursion', f'n{one.nivel}', one.anillo, list(one.automatas.all()))
        for one in de(Saqueo):
            yield _fila(one, 'saqueo', f'n{one.nivel}', one.nivel, list(one.automatas.all()))

    def handle(self, *args, **options):
        filas = list(self.filas(options['dias'], options['todas']))
        if options['json']:
            self.stdout.write(json.dumps(filas, ensure_ascii=False, indent=1))
            return

        grupos = defaultdict(list)
        for fila in filas:
            grupos[fila['modo'], fila['nivel'], _tramo(fila['anillo'])].append(fila)

        self.stdout.write(
            f'Partidas de los últimos {options["dias"]} días: {len(filas)}. Las abandonadas (cerradas'
            ' al recargar) no cuentan como ganadas ni perdidas.\n')
        cabecera = ('modo', 'nivel', 'anillo', 'jugadas', 'ganadas', 'perdidas', 'aband.', 'dur. gan.',
                    'caídas', 'vida mín.', 'módulos', 'tirador')
        tabla = [cabecera]
        for (modo, nivel, tramo), grupo in sorted(grupos.items()):
            enteras = [f for f in grupo if not f['abandonada'] and f['resultado'] != 'abierta']
            ganadas = [f for f in enteras if f['resultado'] == 'ganada']
            tabla.append((
                modo, nivel, tramo, len(enteras), len(ganadas), len(enteras) - len(ganadas),
                sum(1 for f in grupo if f['abandonada']),
                _media([f['duracion'] for f in ganadas]), _media([f['caidas'] for f in enteras]),
                _media([f['vida_minima'] for f in ganadas]), _media([f['modulos'] for f in enteras]),
                _media([f['tirador'] for f in enteras])))
        anchos = [max(len(str(fila[i])) for fila in tabla) for i in range(len(cabecera))]
        for fila in tabla:
            self.stdout.write('  '.join(
                str('·' if v is None else v).ljust(anchos[i]) for i, v in enumerate(fila)))

        sin_detalle = sum(1 for f in filas if not f['detalle'] and f['vida_minima'] is None)
        rechazos = [f for f in filas if f['rechazos']]
        self.stdout.write(
            f'\n«vida mín.»: de las ganadas, la vida que le quedaba al que peor acabó (0 a 1). Cerca'
            f' de 1, sobró; cerca de 0, fue por los pelos.\nSin detalle (anteriores a guardarlo):'
            f' {sin_detalle}. Con algún cierre rechazado: {len(rechazos)}'
            + (' (' + ', '.join(f'#{f["id"]} {f["modo"]}: {f["rechazos"]}' for f in rechazos[:8]) + ')'
               if rechazos else '') + '.\nPartida a partida, con lo propio de cada modo: --json.')
