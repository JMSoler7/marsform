"""`manage.py balance` — la curva de dificultad, en una tabla.

Se mira antes de tocar cualquier número de `GAME_DEFENCE_*`, `GAME_SIEGE_PRESSURE`, `power_growth`
o una escalera de hitos. Juega asedios de verdad con el motor de verdad y con la escalera que hay
en la base de datos, así que tarda unos segundos y dice la verdad. Ver `marsform/balance.py` para
por qué no es una fórmula.

Lo que se busca en la columna del anillo es una **diagonal suave**: cada nivel abre uno o dos
anillos. Un nivel que abre cero es un nivel que el jugador paga y no nota; uno que abre seis es un
hito mal puesto. La columna de la derecha lo marca sola.
"""

from decimal import Decimal

from django.conf import settings
from django.core.management.base import BaseCommand

from ... import balance


class Command(BaseCommand):
    help = 'Mide hasta dónde llega cada nivel de taller y lo que cuesta llegar'

    def add_arguments(self, parser):
        parser.add_argument('--levels', type=int, default=20)
        # Con holgura por arriba, y no es un detalle. Con el techo a 24 los cinco últimos niveles
        # salían marcados como «muro» — abrían cero anillos — cuando lo único que pasaba era que la
        # medición se cortaba antes de donde llegan. Una tabla que informa de un muro que no existe
        # es peor que no tener tabla: invita a arreglar lo que no está roto.
        parser.add_argument('--rings', type=int, default=32)
        parser.add_argument('--chassis', default='raso')
        parser.add_argument('--growth', type=str, default=None,
                            help='Crecimiento del daño por nivel; por defecto, el del chasis')
        parser.add_argument('--sweep', type=str, default=None,
                            help='Lista de crecimientos a comparar, p. ej. 1.15,1.2,1.25')
        parser.add_argument('--grid', action='store_true',
                            help='La tabla completa de nivel × anillo')
        parser.add_argument('--guarded', action='store_true',
                            help='Mide la pelea de las celdas guardadas: La Bóveda y la Guardia')

    def handle(self, *args, **options):
        ladder, base = balance.chassis_ladder(options['chassis'])
        levels = range(1, options['levels'] + 1)
        # Recortado al sector: el mapa se acaba en `GAME_WORLD_RADIUS`, así que medir más allá mide
        # celdas que no existen. Y no es un detalle de higiene — el borde del mundo **está** donde
        # está porque es hasta donde llega una colonia con todo al tope, así que una tabla que
        # informe de anillos de fuera estaría informando de otro juego.
        edge = settings.GAME_WORLD_RADIUS
        if options['rings'] > edge:
            self.stdout.write(self.style.WARNING(
                f'El sector acaba en el anillo {edge}: se mide hasta ahí.'))
        rings = range(1, min(options['rings'], edge) + 1)

        if options['sweep']:
            self._sweep(options, ladder, base, levels, rings)
            return

        growth = Decimal(options['growth']) if options['growth'] else balance.POWER_GROWTH
        # Las celdas guardadas se miden **aparte**, porque la pregunta no es «cuánto cuesta un jefe»
        # sino «se puede tomar cuando el juego lo pone delante». Un jefe que cuesta dos o tres
        # niveles es un jefe; uno que cuesta siete es un muro con dibujo, y esa diferencia solo se
        # ve poniendo las dos tablas al lado.
        guarded = options['guarded']
        self.stdout.write(self.style.MIGRATE_HEADING(
            f'\n{options["chassis"]} · daño base {base} · crecimiento {growth}'
            + (' · CELDAS GUARDADAS (La Bóveda + La Guardia)' if guarded else '') + '\n'))
        # Las columnas de dinero enseñan **las dos caras**, y eso es lo que faltaba: lo que el
        # nivel cuesta, lo que tarda en pagarse solo con bancos —el suelo, sin conquistar nada— y
        # lo que paga **una celda** de la frontera que ese nivel abre. La última es la entrada
        # dominante de la economía, y mientras no estuvo en la tabla el informe decía que el nivel
        # 20 costaba treinta y nueve horas de banco cuando en la partida lo pagaba una celda. Si
        # `celda ÷ coste` se va muy por encima de 1, sobra el dinero.
        self.stdout.write(
            f'{"nivel":>6} {"daño":>9} {"plazas":>7} {"objs":>5} {"anillo":>7} '
            f'{"+":>3} {"coste":>9} {"6 bancos":>9} {"24":>7} {"1 celda":>9} {"×":>6}')

        previous = 0
        for level in levels:
            reach = balance.frontier(level, max_ring=rings.stop - 1, ladder=ladder,
                                     base=base, growth=growth, guarded=guarded)
            gained = reach - previous
            previous = reach
            # Y si la frontera toca el techo de la medición, se dice: es un tope de la regla, no un
            # muro del juego, y confundirlos fue exactamente el error de la primera versión.
            if reach >= rings.stop - 1:
                mark = '  ← tope de la medición'
            elif 1 <= gained <= 2:
                mark = ''
            else:
                mark = '  ← muro' if gained <= 0 else '  ← salto'
            cost = balance.upgrade_cost(level)
            loot = balance.loot_at(reach) if reach >= 1 else Decimal('0')
            ratio = (loot / cost).quantize(Decimal('0.1')) if cost > 0 else Decimal('0')
            self.stdout.write(
                f'{level:>6} {balance.cell_power(level, base, growth):>9} '
                f'{balance.slots_at(level, ladder):>7} '
                f'{balance.targets_at(level, ladder):>5} {reach:>7} {gained:>3} '
                f'{cost:>9} '
                f'{self._mins(balance.wallet_time(level, banks=6)):>9} '
                f'{self._mins(balance.wallet_time(level, banks=24)):>7} '
                f'{loot:>9} {ratio:>6}{mark}')

        if options['grid']:
            self.stdout.write(self.style.MIGRATE_HEADING(
                '\nControl que queda en el peor caso — «·» es celda perdida\n'))
            self.stdout.write(f'{"nivel":>6}' + ''.join(f'{r:>5}' for r in rings))
            for row in balance.grid(levels, rings, ladder, base, growth):
                cells = ''.join(
                    f'{"·":>5}' if c < balance.HOLD else f'{int(c):>5}'
                    for c in row['control']
                )
                self.stdout.write(f'{row["level"]:>6}{cells}')

    def _sweep(self, options, ladder, base, levels, rings):
        """Compara varios crecimientos de daño de un tirón.

        Lo que se compara no es el anillo final — con cualquier curva se llega lejos si se sube
        bastante — sino **cuántos niveles no abren nada**. Esa es la cifra que dice si la escalera
        se siente como una escalera.
        """
        self.stdout.write(self.style.MIGRATE_HEADING(
            '\nBarrido de crecimiento del daño\n'))
        self.stdout.write(f'{"crec.":>7} {"muros":>7} {"saltos":>7} {"anillo 20":>10} '
                          f'{"daño 20":>9}  frontera por nivel')
        for raw in options['sweep'].split(','):
            growth = Decimal(raw.strip())
            reaches = [
                balance.frontier(level, max_ring=rings.stop - 1, ladder=ladder,
                                 base=base, growth=growth)
                for level in levels
            ]
            gains = [reaches[0]] + [b - a for a, b in zip(reaches, reaches[1:])]
            walls = sum(1 for g in gains[1:] if g <= 0)
            jumps = sum(1 for g in gains[1:] if g > 2)
            self.stdout.write(
                f'{growth:>7} {walls:>7} {jumps:>7} {reaches[-1]:>10} '
                f'{balance.cell_power(levels.stop - 1, base, growth):>9}  '
                + ' '.join(f'{r:>2}' for r in reaches))

    @staticmethod
    def _mins(seconds):
        if seconds is None:
            return '—'
        if seconds < 3600:
            return f'{seconds // 60}m'
        return f'{seconds / 3600:.1f}h'
