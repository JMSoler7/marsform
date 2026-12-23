"""El reloj de una partida, en la terminal.

    manage.py runway                     el sector de hoy, anillo a anillo
    manage.py runway --radius 20         un sector recortado
    manage.py runway --growth 1.45       con las celdas más caras
    manage.py runway --grid              la rejilla de tamaño contra dificultad

La rejilla es la herramienta de la decisión que abrió esto: «quizás podemos mantener los parámetros
de tiempo constantes calibrando conjuntamente grandaria del mapa con dificultad por celdas». Con las
dos palancas en una tabla, esa frase se puede contestar mirándola.
"""
from decimal import Decimal

from django.conf import settings
from django.core.management.base import BaseCommand

from marsform import runway


class Command(BaseCommand):
    help = 'Cuánto tarda un jugador racional en cada hito: chasis, anillos y el mapa entero.'

    def add_arguments(self, parser):
        parser.add_argument('--radius', type=int, default=None,
                            help='Recortar el sector a este radio.')
        parser.add_argument('--growth', type=str, default=None,
                            help='Crecimiento de la defensa por anillo (hoy 1.25).')
        parser.add_argument('--grid', action='store_true',
                            help='La rejilla de tamaño contra dificultad.')
        parser.add_argument('--rings', type=int, default=None,
                            help='Enseñar sólo los primeros N anillos de la tabla.')

    def handle(self, *args, **options):
        if options['growth']:
            settings.GAME_DEFENCE_GROWTH = Decimal(options['growth'])
        runway.reset()

        if options['grid']:
            return self.grid()

        rows, marks = runway.run(radius=options['radius'])
        self.table(rows, marks, options['rings'])

    # ── una partida ───────────────────────────────────────────────────────

    def table(self, rows, marks, limit=None):
        radius = len(rows)
        self.stdout.write(self.style.MIGRATE_HEADING(
            f'\nUna partida: radio {radius}, defensa ×{settings.GAME_DEFENCE_GROWTH} por anillo'))
        self.stdout.write(
            'anillo  celdas   s/celda      horas     bancos  placas      renta/h  plazas')
        for row in rows[:limit] if limit else rows:
            self.stdout.write(
                f"{row['ring']:6d}  {row['cells']:6d}  {row['each']:8.0f}  {row['hours']:9.1f}  "
                f"{row['banks']:9d}  {row['solars']:6d}  {row['income']:11.0f}  {row['slots']:6d}")

        self.stdout.write(self.style.MIGRATE_HEADING('\nHitos'))
        for chassis, hours in sorted(marks['chassis'].items(), key=lambda one: one[1]):
            self.stdout.write(f'  {chassis:<14} {hours:8.1f} h')
        if marks['blocked']:
            self.stdout.write(self.style.WARNING(
                f"  atascada en el anillo {marks['blocked']['ring']} "
                f"a las {marks['blocked']['hours']:.1f} h"))
        if marks['map']:
            self.stdout.write(
                f"  {'el mapa entero':<14} {marks['map']:8.1f} h  "
                f"({marks['cells']} celdas, {marks['slots']} plazas al final)")
            # La cola, que es el dato que decide el tamaño del mapa: si los últimos cinco anillos son
            # la mitad del reloj, el mapa es más grande que el juego.
            tail = marks['map'] - marks['rings'].get(len(rows) - 5, 0)
            self.stdout.write(
                f"  {'los últimos 5':<14} {tail:8.1f} h  "
                f"({100 * tail / marks['map']:.0f} % del total)")

    # ── la rejilla ────────────────────────────────────────────────────────

    RADII = (15, 20, 25, 30, 40, 50)
    GROWTHS = ('1.15', '1.25', '1.35', '1.45')

    def grid(self):
        """Tamaño contra dificultad, con el reloj de la partida entera en cada casilla."""
        self.stdout.write(self.style.MIGRATE_HEADING(
            '\nHoras de juego para completar el mapa'))
        self.stdout.write('radio  celdas  ' + '  '.join(f'×{one:>6}' for one in self.GROWTHS))
        for radius in self.RADII:
            cells = (2 * radius + 1) ** 2
            line = f'{radius:5d}  {cells:6d}  '
            for growth in self.GROWTHS:
                settings.GAME_DEFENCE_GROWTH = Decimal(growth)
                runway.reset()
                _rows, marks = runway.run(radius=radius)
                line += f'{marks["map"]:7.0f}  '
            self.stdout.write(line)

        self.stdout.write(self.style.MIGRATE_HEADING('\nY lo que cuesta la apertura'))
        self.stdout.write('crec.   anillo 5   todos los chasis')
        for growth in self.GROWTHS:
            settings.GAME_DEFENCE_GROWTH = Decimal(growth)
            runway.reset()
            _rows, marks = runway.run(radius=max(self.RADII))
            last = max(marks['chassis'].values()) if marks['chassis'] else 0
            self.stdout.write(
                f'×{growth}  {marks["rings"].get(5, 0):8.1f} h  {last:14.1f} h')
        self.stdout.write(
            '\nLa apertura casi no se mueve: en el anillo 5 la exponencial no ha empezado.\n')
