"""Una partida simulada sobre el motor, en la terminal.

    manage.py simular --semilla 7 --radio 8
"""
from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from marsform import simulador


class Command(BaseCommand):
    help = 'Juega una partida en memoria y dice cuándo se alcanza cada anillo y cada chasis.'

    def add_arguments(self, parser):
        parser.add_argument('--semilla', type=int, default=1, help='La semilla del mapa.')
        parser.add_argument('--radio', type=int, default=settings.GAME_WORLD_RADIUS,
                            help='El radio del sector.')

    def handle(self, *args, **options):
        radio = options['radio']
        if not 1 <= radio <= settings.GAME_WORLD_RADIUS:
            raise CommandError(f'El radio va de 1 a {settings.GAME_WORLD_RADIUS}.')
        partida = simulador.simular(options['semilla'], radio)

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
                f'  atascada con {partida.celdas} celdas a las {partida.segundos / 3600:.2f} h'))
