"""Partidas simuladas sobre el motor, en la terminal.

    manage.py simular --semilla 7 --radio 8            # una partida, hito a hito
    manage.py simular --partidas 100 --radio 8         # cien semillas, resumidas
    manage.py simular --partidas 100 --radio 8 --json  # lo mismo, para comparar
"""
import json

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from marsform import simulador


class Command(BaseCommand):
    help = ('Juega partidas en memoria y dice cuándo se alcanza cada anillo y cada chasis, '
            'cuánto rato se pasa sin decisiones y cuántas se atascan.')

    def add_arguments(self, parser):
        parser.add_argument('--semilla', type=int, default=1,
                            help='La semilla del mapa o, con --partidas, la primera.')
        parser.add_argument('--partidas', type=int,
                            help='Jugar tantas semillas seguidas y resumirlas.')
        parser.add_argument('--radio', type=int, default=settings.GAME_WORLD_RADIUS,
                            help='El radio del sector.')
        parser.add_argument('--json', action='store_true', help='El resumen, en JSON.')

    def handle(self, *args, **options):
        radio, partidas, semilla = options['radio'], options['partidas'], options['semilla']
        if not 1 <= radio <= settings.GAME_WORLD_RADIUS:
            raise CommandError(f'El radio va de 1 a {settings.GAME_WORLD_RADIUS}.')
        if partidas is not None and partidas < 1:
            raise CommandError('Hace falta al menos una partida.')

        if partidas is None and not options['json']:
            self._una(simulador.simular(semilla, radio))
            return

        resumen = simulador.resumir([
            simulador.simular(s, radio) for s in range(semilla, semilla + (partidas or 1))])
        if options['json']:
            self.stdout.write(json.dumps(resumen, indent=2, ensure_ascii=False))
        else:
            self._muchas(resumen)

    def _una(self, partida):
        self.stdout.write(self.style.MIGRATE_HEADING(
            f'\nUna partida: semilla {partida.semilla}, radio {partida.radio}'))
        hitos = [(s, f'anillo {anillo}') for anillo, s in partida.anillos.items()]
        hitos += [(s, f'chasis {clave}') for clave, s in partida.chasis.items()]
        for segundos, nombre in sorted(hitos):
            self.stdout.write(f'  {nombre:<20} {segundos / 3600:8.2f} h')
        if partida.completada:
            self.stdout.write(
                f'  {"el mapa entero":<20} {partida.segundos / 3600:8.2f} h  '
                f'({partida.celdas} celdas)')
        else:
            self.stdout.write(self.style.WARNING(
                f'  atascada en el anillo {partida.anillo_atascado} con {partida.celdas} celdas '
                f'a las {partida.segundos / 3600:.2f} h'))
        porcentaje = 100 * partida.sin_decisiones / partida.segundos if partida.segundos else 0
        self.stdout.write(
            f'  sin decisiones: el {porcentaje:.1f} % del tiempo; '
            f'el tramo más largo, {partida.tramo_sin_decisiones / 3600:.2f} h')

    def _muchas(self, resumen):
        semillas = resumen['semillas']
        cuales = (f'1 partida: semilla {semillas[0]}' if len(semillas) == 1
                  else f'{len(semillas)} partidas: semillas {semillas[0]} a {semillas[-1]}')
        self.stdout.write(self.style.MIGRATE_HEADING(f'\n{cuales}, radio {resumen["radio"]}'))

        self._cabecera('horas hasta cada hito')
        for anillo, cifras in resumen['anillos'].items():
            self._fila(f'anillo {anillo}', cifras, resumen['partidas'])
        for clave, cifras in resumen['chasis'].items():
            self._fila(f'chasis {clave}', cifras, resumen['partidas'])

        self._cabecera('rato sin decisiones')
        rato = resumen['sin_decisiones']
        self._fila('tramo más largo (h)', rato['tramo_mas_largo_horas'], resumen['partidas'])
        self._fila('% del tiempo', rato['porcentaje_del_tiempo'], resumen['partidas'])

        atascadas = resumen['atascadas']
        self.stdout.write(f'\n  partidas atascadas: {atascadas["total"]}')
        for anillo, cuantas in atascadas['por_anillo'].items():
            self.stdout.write(self.style.WARNING(f'    en el anillo {anillo}: {cuantas}'))
        if atascadas['semillas']:
            self.stdout.write(f'    semillas: {", ".join(map(str, atascadas["semillas"]))}')

    def _cabecera(self, titulo):
        self.stdout.write(f'\n  {titulo:<24} {"mediana":>9} {"mínimo":>9} {"máximo":>9}')

    def _fila(self, nombre, cifras, total):
        valores = ' '.join(
            f'{"—":>9}' if cifras[clave] is None else f'{cifras[clave]:9.2f}'
            for clave in ('mediana', 'minimo', 'maximo'))
        # Solo se dice de cuántas sale cuando no son todas.
        nota = f'  ({cifras["partidas"]} de {total})' if cifras['partidas'] < total else ''
        self.stdout.write(f'  {nombre:<24} {valores}{nota}')
