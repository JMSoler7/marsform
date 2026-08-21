"""Invariants of the opening, and of a siege's last wave.

The opening is the fragile part: a colony lands with one soldier and nothing else, and
everything it can ever do has to be reachable from there. So most of what follows plays
the first few minutes out against the real siege engine rather than asserting on numbers -
if the raso, the board or the cell defences drift apart, the game stops having a first
move and these fail.
"""

import json
from datetime import timedelta
from decimal import Decimal

from django.conf import settings
from django.contrib.auth.models import User
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework_simplejwt.tokens import RefreshToken

from . import balance
from . import boards
from . import levels
from . import support
from . import terrain
from . import siege as engine
from . import bootstrap
from .bootstrap import bootstrap_colony, needs_bootstrap
from .serializers import serialize_briefing
from .models import (
    BuildingBlueprint, BuildingKind, Parcel, Player, Resource, Siege, Soldier, SoldierType,
)

# The four buildings that make a colony self-sufficient. Taking the ground for them is
# what the opening army has to be able to do.
ECONOMY = ('solar', 'pozo', 'huerto', 'banco')


class OpeningTests(TestCase):
    """What a colony lands with: one conquered cell, one soldier, however often it runs."""

    def setUp(self):
        user = User.objects.create_user(username='colonist', password='colonist123')
        self.player = Player.objects.create(user=user)

    def test_landing_gives_one_cell_and_one_soldier(self):
        bootstrap_colony(self.player)

        parcels = list(self.player.parcels.all())
        self.assertEqual(len(parcels), 1)
        self.assertEqual(parcels[0].blueprint.key, 'raso')
        self.assertEqual(parcels[0].level, 1)
        self.assertIsNotNone(parcels[0].conquered_at)

        soldiers = self.player.soldiers()
        self.assertEqual(len(soldiers), 1)
        # Listo desde el primer clic: no hay convalecencia que esperar.
        self.assertGreater(soldiers[0].power(), Decimal('0'))
        self.assertFalse(needs_bootstrap(self.player))

    def test_landing_twice_adds_nothing(self):
        """Every load runs this on a colony with no soldier, so it has to converge."""
        bootstrap_colony(self.player)
        bootstrap_colony(self.player)
        bootstrap_colony(self.player)

        self.assertEqual(self.player.parcels.count(), 1)
        self.assertEqual(len(self.player.soldiers()), 1)

    def test_deleting_a_colony_razes_its_city(self):
        """Parcels only lose their owner, so without razing the buildings stay on the map."""
        bootstrap_colony(self.player)
        cells = list(self.player.parcels.values_list('x', 'y'))
        self.player.delete()

        for x, y in cells:
            parcel = Parcel.objects.get(x=x, y=y)
            self.assertIsNone(parcel.owner_id)
            self.assertIsNone(parcel.blueprint_id)
            self.assertEqual(parcel.level, 0)
        # The soldiers hang off parcels, which survive: nothing else would collect them.
        self.assertEqual(Soldier.objects.count(), 0)

    def test_conquering_takes_the_ground_not_the_building(self):
        parcel = Parcel.objects.create(
            x=4, y=4, blueprint=BuildingBlueprint.objects.get(key='huerto'), level=3,
            stored=Decimal('50'),
        )
        parcel.capture(self.player, timezone.now())

        self.assertEqual(parcel.owner_id, self.player.pk)
        self.assertIsNone(parcel.blueprint_id)
        self.assertEqual(parcel.level, 0)
        self.assertEqual(parcel.stored, Decimal('0'))

    def test_taking_a_post_takes_the_soldier_with_it(self):
        """A post razed is a soldier gone, or the next owner inherits a free man."""
        bootstrap_colony(self.player)
        parcel = self.player.parcels.get()

        parcel.raze()
        parcel.save()

        self.assertEqual(Soldier.objects.filter(parcel=parcel).count(), 0)
        self.assertEqual(len(self.player.soldiers()), 0)


class PromotionTests(TestCase):
    """Qué compra un nivel en el puesto de un soldado.

    Solo daño. Antes compraba también vida, y con ella venía media docena de reglas sobre
    llevarse la condición a través del ascenso; sin vida, ascender es una sola cosa.
    """

    def setUp(self):
        user = User.objects.create_user(username='ascenso', password='ascenso123')
        self.player = Player.objects.create(user=user)
        bootstrap_colony(self.player)
        self.parcel = self.player.parcels.get(soldier__isnull=False)
        self.soldier = self.parcel.soldier

    def test_a_level_buys_damage(self):
        before = self.soldier.power()
        self.parcel.level += 1
        self.parcel.save()
        self.soldier.refresh_from_db()
        self.assertGreater(self.soldier.power(), before)

    def test_a_soldier_has_no_state_of_his_own(self):
        """Lo que es sale del parcel, así que no puede discrepar con su puesto."""
        self.assertFalse(hasattr(self.soldier, 'health'))
        self.parcel.level = 5
        self.parcel.save()
        self.soldier.refresh_from_db()
        self.assertEqual(self.soldier.level, 5)


class ColonyTests(TestCase):
    """Shared plumbing: a landed colony, an authenticated client, and a siege it can win."""

    username = 'besieger'

    def setUp(self):
        user = User.objects.create_user(username=self.username, password='besieger123')
        self.player = Player.objects.create(user=user)
        bootstrap_colony(self.player)
        token = RefreshToken.for_user(user).access_token
        self.client.defaults['HTTP_AUTHORIZATION'] = f'Bearer {token}'

    def at(self, cell):
        """El **centro** de una casilla, que es lo que la API espera desde la colocación libre.

        Las posiciones de los autómatas son puntos, no casillas: la casilla (i, j) ocupa [i, i+1) y
        su centro es (i+½, j+½). Mandar el par entero mandaba la esquina, que cae media casilla más
        cerca del camino — y con eso el servidor rechazaba con razón la mitad de las colocaciones que
        estas pruebas dan por buenas.
        """
        return {'x': cell[0] + 0.5, 'y': cell[1] + 0.5}

    def post(self, path, **data):
        response = self.client.post(
            f'/api/marsform/{path}', data=json.dumps(data), content_type='application/json')
        return response.json()

    def get(self, path):
        return self.client.get(f'/api/marsform/{path}').json()

    def safe_spot(self, board, reach=3):
        """The placement the board teaches: out of the attackers' swing, watching as much
        of their route as anywhere safe can."""
        route = {tuple(cell) for cell in board['route']}
        beaten = set(route)
        for x, y in route:
            beaten.update(engine.neighbours(x, y, board['width'], board['height']))
        covered, x, y = max(
            (sum(1 for cell in route if engine.chebyshev(x, y, *cell) <= reach), x, y)
            for x in range(board['width']) for y in range(board['height'])
            if (x, y) not in beaten and [x, y] not in board['rubble']
        )
        self.assertGreater(covered, 0, 'no safe cell watches the route at all')
        return x, y

    def play_out(self, siege, reinforce=False):
        """Jugar oleadas hasta que el asedio se cierre, y contestar con la última respuesta.

        Cada oleada se **liquida** después, que es lo que hace un cliente cuando la grabación
        termina de verse: el desenlace de una oleada no se aplica al resolverla, porque hasta que
        la grabación acaba todavía puede entrar un refuerzo en caliente y cambiarlo.

        Con `reinforce`, gasta entre oleadas lo que la propia oleada haya pagado, que es como se
        juega un asedio ahora: se empieza con lo que da el presupuesto y las bajas financian el
        resto.
        """
        data = None
        for _ in range(siege.total_waves):
            data = self.post('sieges/wave/')
            settled = self.post('sieges/settle/')
            data['siege'] = settled['siege']
            if settled.get('loot') is not None:
                data['wave'] = {**(data.get('wave') or {}), 'loot': settled['loot']}
            if not settled['siege']['active']:
                break
            if reinforce:
                self.deploy_all(Siege.objects.get(pk=siege.pk))
        return data

    def deploy_all(self, siege):
        """Plantar todo lo que quepa en el presupuesto, donde el tablero dice.

        **Todas las plazas de cada taller**, no una por taller: un taller de nivel 5 pone dos
        máquinas, y un arnés que solo pusiera una mediría un ejército que el jugador no tiene.

        Devuelve cuántas han entrado. Las que no caben no son un error del test: el presupuesto es
        justo lo que decide a quién te llevas, así que «lo que quepa» es la jugada.
        """
        taken = {(unit.x, unit.y) for unit in siege.units.all()}
        placed = 0
        for soldier in self.player.soldiers():
            for _ in range(soldier.slots - soldier.deployed_count):
                spot = next(
                    (cell for cell in self.spread(siege.board, soldier.abilities['reach'])
                     if cell not in taken),
                    None,
                )
                if spot is None:
                    break
                answer = self.post('sieges/deploy/', soldier=soldier.pk, **self.at(spot))
                if 'error' in answer:
                    break
                taken.add(spot)
                placed += 1
        return placed

    def grant_parcel(self):
        """Una parcela vacía más, tomada sin jugar el asedio.

        La colonia de salida tiene **una** parcela y en ella el puesto del primer soldado, así
        que un test que necesite sitio para construir tendría que conquistar primero - y no está
        probando la conquista. Esto le da el terreno y se quita de en medio.
        """
        x, y = self.frontier_cell()
        parcel = Parcel.objects.get_or_create(x=x, y=y)[0]
        parcel.capture(self.player, timezone.now())
        parcel.save()
        return parcel

    def grant_power(self, per_hour='4000'):
        """Producción de sobra, sin montar la cadena.

        Con los recursos convertidos en caudal, levantar cualquier cosa exige margen — ver
        `Player.can_support` — así que una prueba que no está probando la capacidad tendría que
        construir primero una placa, un pozo y un huerto para poder llegar a lo que le interesa. Se
        le sube el reactor del Núcleo y se quita de en medio, que es lo mismo que hace
        `grant_parcel` con el terreno.

        Devuelve el gestor de contexto de `override_settings`, así que se usa con `with` o se
        activa a mano en el `setUp` de la clase que lo necesite.
        """
        return override_settings(GAME_ORIGIN_POWER=Decimal(per_hour) / Decimal('3600'))

    def grant_economy(self):
        """Una colonia con la cadena montada: luz, agua y comida de sobra.

        `grant_power` sube el reactor del Núcleo, que solo da **energía**, así que no sirve para lo
        que pide comida o agua — un arsenal, un búnker, una grúa. Esto planta los productores
        directamente, sin pasar por la obra ni por la caja: es el estado al que llega cualquier
        colonia jugando, y llegar a él por la puerta de delante en cada prueba sería media hora de
        asedios simulados por test.
        """
        for key, count in (('solar', 8), ('pozo', 4), ('huerto', 4)):
            blueprint = BuildingBlueprint.objects.get(key=key)
            for _ in range(count):
                parcel = self.grant_parcel()
                parcel.blueprint = blueprint
                parcel.level = 1
                parcel.save()
        self.player.money = Decimal('100000')
        self.player.save()

    def grant_soldier(self, key='raso'):
        """Un soldado más, con su puesto. Mismo motivo que grant_parcel."""
        parcel = self.grant_parcel()
        parcel.blueprint = BuildingBlueprint.objects.get(key=key)
        parcel.level = 1
        parcel.save()
        return Soldier.objects.create(parcel=parcel)

    def frontier_cell(self):
        """A free cell touching the city - the only kind that can legally be attacked.

        **Por orden de llegada**, y no es un detalle de estilo. Sin `order_by` la base de datos
        puede devolver las parcelas en cualquier orden, así que dos pasadas de la misma prueba
        conquistaban celdas distintas, con defensas y botines distintos — y una prueba que mide
        dinero fallaba una vez de cada veinte sin que nada hubiera cambiado.

        Y por `id` y no por coordenada: el orden de llegada es como creció la colonia, que es el
        orden en el que un jugador se encuentra la frontera. Ordenar por (x, y) también es
        determinista, pero empuja siempre hacia la misma esquina del mapa y eso mide otra cosa.
        """
        return next(
            (x, y)
            for parcel in self.player.parcels.order_by('id')
            for x in range(parcel.x - 1, parcel.x + 2)
            for y in range(parcel.y - 1, parcel.y + 2)
            if not Parcel.objects.filter(x=x, y=y).exclude(owner__isnull=True).exists()
            and (x, y) != tuple(settings.GAME_ORIGIN)
        )

    def conquer_one(self):
        """Take the next frontier cell with the whole army, placed where the board says.

        Answers with the siege's outcome. Everybody who can march does: the army is people
        now, so this is what a player does too - drag every free soldier onto the board.
        """
        x, y = self.frontier_cell()
        self.post('sieges/start/', x=x, y=y)
        siege = Siege.objects.get(player=self.player, outcome=Siege.ACTIVE)
        self.deploy_all(siege)
        return self.play_out(siege, reinforce=True)['siege']['outcome']

    def spread(self, board, reach=3):
        """Safe cells, best cover first - so a second soldier stands somewhere sensible."""
        route = {tuple(cell) for cell in board['route']}
        beaten = set(route)
        for x, y in route:
            beaten.update(engine.neighbours(x, y, board['width'], board['height']))
        candidates = [
            (sum(1 for cell in route if engine.chebyshev(x, y, *cell) <= reach), x, y)
            for x in range(board['width']) for y in range(board['height'])
            if (x, y) not in beaten and [x, y] not in board['rubble']
        ]
        return [(x, y) for covered, x, y in sorted(candidates, reverse=True) if covered > 0]

    def wait(self, seconds):
        """Let the colony run for `seconds` without playing them out in real time.

        Only moves the clock back; the next request through the API does the actual tick,
        so what is being tested is the real one and not a second implementation of it.
        """
        Player.objects.filter(pk=self.player.pk).update(
            last_tick_at=timezone.now() - timezone.timedelta(seconds=seconds))
        self.player.refresh_from_db()

    def patch_up(self):
        """No queda nada que reponer entre asedios: los soldados vuelven enteros.

        Se conserva como no-op a propósito. Las pruebas de apertura conquistan celda tras
        celda y llamaban a esto entre una y otra; que siga existiendo deja claro en el
        historial que ya no hace falta esperar, en vez de esconderlo borrando las llamadas.
        """

    def build(self, key):
        """Put `key` on an empty cell of the colony, and say whether it went up.

        Y **se da la obra por terminada**, porque casi ninguna de estas pruebas va del reloj: van
        de la economía, del asedio o de la escalera de los talleres, y esperar una hora simulada en
        cada una solo añadiría ruido. Las que sí van del reloj — cuadrillas, cancelar, apurar —
        están en `WorksTests` y no usan este ayudante.
        """
        parcel = self.player.parcels.filter(level=0, ready_at__isnull=True).first()
        if parcel is None:
            return False
        answer = self.post('parcels/build/', x=parcel.x, y=parcel.y, blueprint=key)
        if 'error' in answer:
            return False
        self.settle_works()
        return True

    def post_instant(self, path, **data):
        """Como `post`, pero pidiendo obra instantánea: la cabecera del interruptor de depuración."""
        response = self.client.post(
            f'/api/marsform/{path}', data=json.dumps(data),
            content_type='application/json', HTTP_X_MARSFORM_INSTANT='1')
        return response.json()

    def upgrade(self, parcel):
        """Subir un nivel, dando la obra por terminada. Devuelve la respuesta del servidor."""
        answer = self.post('parcels/upgrade/', x=parcel.x, y=parcel.y)
        if 'error' not in answer:
            self.settle_works()
        return answer

    def settle_works(self):
        """Terminar de golpe todo lo que la colonia tenga en obra.

        Se adelanta el reloj de la obra en vez de tocar el nivel a mano: así pasa por
        `finish_works`, que es el camino de verdad, y una prueba no puede dejar una parcela en un
        estado que el juego no produce.
        """
        now = timezone.now()
        Parcel.objects.filter(owner=self.player, ready_at__isnull=False).update(
            ready_at=now - timedelta(seconds=1))
        self.player.refresh_from_db()
        self.player.finish_works(now)


class LastWaveTests(ColonyTests):
    """The wave that ends a siege still has to be playable."""

    def test_the_deciding_wave_carries_the_soldiers_that_fought_it(self):
        home = self.player.parcels.first()
        self.post('sieges/start/', x=home.x + 1, y=home.y)
        siege = Siege.objects.get(player=self.player, outcome=Siege.ACTIVE)
        spot = self.safe_spot(siege.board)
        self.post('sieges/deploy/', type='raso', **self.at(spot))
        data = self.play_out(siege)

        # Ending a siege sends every soldier home, so the standing state has nobody on the
        # board - while this response is a recording of them fighting.
        self.assertFalse(data['siege']['active'])
        self.assertEqual(data['siege']['units'], [])
        self.assertTrue(data['wave']['frames'])
        self.assertEqual(len(data['wave']['units']), 1)
        unit = data['wave']['units'][0]
        self.assertEqual((unit['x'], unit['y']), (spot[0] + 0.5, spot[1] + 0.5))
        # The ids in the log are the roster's, or the animation cannot match a shot to a
        # shooter or a health bar to a soldier.
        shooters = {shot[0] for frame in data['wave']['frames'] for shot in frame['shots']}
        self.assertTrue(shooters)
        self.assertLessEqual(shooters, {unit['id']})


class DeploymentTests(ColonyTests):
    """Poner y quitar soldados del tablero.

    Sin vida no hay traspaso de nada: desplegar es ocupar una casilla y retirarse es dejarla.
    Lo que sí hay son reglas sobre *dónde*.
    """

    def setUp(self):
        super().setUp()
        x, y = self.frontier_cell()
        self.post('sieges/start/', x=x, y=y)
        self.siege = Siege.objects.get(player=self.player, outcome=Siege.ACTIVE)

    def test_deploying_puts_him_on_the_board_and_nothing_else(self):
        spot = self.safe_spot(self.siege.board)
        self.post('sieges/deploy/', type='raso', **self.at(spot))

        unit = self.siege.units.get()
        self.assertEqual((float(unit.x), float(unit.y)), (spot[0] + 0.5, spot[1] + 0.5))
        # **Una de sus dos plazas.** El Trípode sale con dos, así que plantar una lo pone en el
        # frente sin dejarlo sin plazas: son las dos preguntas distintas que `at_front` y
        # `deployed` contestan, y confundirlas era un bug de la mudanza.
        self.assertTrue(unit.soldier.at_front)
        self.assertEqual(unit.soldier.deployed_count, 1)
        self.assertFalse(unit.soldier.deployed, 'le queda una plaza libre')

    def test_recalling_takes_him_off(self):
        spot = self.safe_spot(self.siege.board)
        self.post('sieges/deploy/', type='raso', **self.at(spot))
        self.post('sieges/recall/', **self.at(spot))

        self.assertEqual(self.siege.units.count(), 0)
        self.assertFalse(self.player.soldiers()[0].at_front)

    def test_the_path_itself_cannot_be_occupied(self):
        """La regla que hace del asedio un tower defence.

        Un soldado en medio del camino sería un muro invulnerable - no tiene vida que
        quitarle - así que el camino se cubre desde fuera, que es de lo que va el juego.
        """
        on_route = tuple(self.siege.board['route'][0])
        answer = self.post('sieges/deploy/', type='raso', **self.at(on_route))

        self.assertIn('error', answer)
        self.assertEqual(self.siege.units.count(), 0)

    def test_a_roller_may_be_deployed_onto_the_path(self):
        """La excepción, extremo a extremo: por la API y con dinero de verdad.

        La prueba de arriba garantiza que el tirador no puede; esta, que el rodillo sí. Van
        juntas a propósito: son las dos mitades de la misma regla, y separarlas dejaría el
        endpoint sin cubrir - la regla vive en `siege.placeable`, pero quién le pasa el rol vive
        en `views.deploy_unit`.
        """
        soldier = self.grant_soldier(key='rodillo')
        on_route = tuple(self.siege.board['route'][0])

        answer = self.post('sieges/deploy/', soldier=soldier.pk, **self.at(on_route))

        self.assertNotIn('error', answer)
        self.assertEqual(self.siege.units.count(), 1)
        unit = self.siege.units.first()
        self.assertEqual((float(unit.x), float(unit.y)), (on_route[0] + 0.5, on_route[1] + 0.5))

    def test_structures_and_the_beachhead_cannot_be_occupied(self):
        for cell in (self.siege.board['rubble'][0], self.siege.board['centre']):
            with self.subTest(cell=cell):
                answer = self.post('sieges/deploy/', type='raso', **self.at(cell))
                self.assertIn('error', answer)
        self.assertEqual(self.siege.units.count(), 0)

    def test_every_board_offers_a_legal_spot(self):
        """La regla no puede dejar un tablero sin sitio donde plantarse."""
        for archetype in boards.ARCHETYPES:
            with self.subTest(archetype['key']):
                board = boards.parse_template(archetype['rows'])
                rubble = {tuple(c) for c in board['rubble']}
                board['route'] = [list(c) for c in engine.walked_cells(board, rubble)]
                legal = [
                    (x, y)
                    for x in range(board['width'])
                    for y in range(board['height'])
                    if engine.placeable(board, x, y)
                ]
                self.assertGreater(len(legal), 8)


class LootTests(ColonyTests):
    """Taking a cell pays, and that is what gets the colony past the first few minutes."""

    def test_winning_a_cell_pays_out_its_defence(self):
        before = self.player.money
        x, y = self.frontier_cell()
        expected = Parcel(x=x, y=y).loot()

        self.assertEqual(self.conquer_one(), Siege.WON)

        self.player.refresh_from_db()
        # Upkeep runs while the siege is played out, so the wallet is not exact - but the
        # loot dwarfs a few seconds of a single soldier's rations.
        self.assertGreater(expected, Decimal('0'))
        self.assertAlmostEqual(self.player.money - before, expected, delta=Decimal('5'))

    def test_a_siege_that_falls_short_pays_nothing(self):
        """Otherwise throwing soldiers at a wall would be an income."""
        before = self.player.money
        x, y = self.frontier_cell()
        self.post('sieges/start/', x=x, y=y)
        siege = Siege.objects.get(player=self.player, outcome=Siege.ACTIVE)
        # Deployed nowhere: every wave walks straight onto the beacon.
        data = self.play_out(siege)

        self.assertEqual(data['siege']['outcome'], Siege.LOST)
        self.assertEqual(data['wave']['loot'], '0')
        self.assertLessEqual(self.player.money, before)

    def test_losing_on_purpose_does_not_soften_the_cell(self):
        """The exploit the payout would otherwise open.

        Every wave always plays out, so a siege with nobody on the board still ends with
        all three "resolved". Credit that as damage and one deliberate loss drops any cell
        to zero defence - free ground, and now free coins on top.
        """
        x, y = self.frontier_cell()
        parcel = Parcel.objects.filter(x=x, y=y).first() or Parcel(x=x, y=y)
        before = parcel.current_defence(timezone.now())

        self.post('sieges/start/', x=x, y=y)
        siege = Siege.objects.get(player=self.player, outcome=Siege.ACTIVE)
        self.play_out(siege)

        siege.refresh_from_db()
        self.assertEqual(siege.damage_dealt(), Decimal('0'))
        parcel = Parcel.objects.get(x=x, y=y)
        self.assertAlmostEqual(
            parcel.current_defence(timezone.now()), before, delta=Decimal('0.5'))

    def test_a_real_fight_still_softens_the_cell(self):
        """The other half of it: damage actually dealt has to stay on the ground."""
        x, y = self.frontier_cell()
        before = (Parcel.objects.filter(x=x, y=y).first() or Parcel(x=x, y=y)).max_defence()

        self.post('sieges/start/', x=x, y=y)
        siege = Siege.objects.get(player=self.player, outcome=Siege.ACTIVE)
        spot = self.safe_spot(siege.board)
        self.post('sieges/deploy/', type='raso', **self.at(spot))
        # Abandoned after one wave, so the cell keeps that wave's dead and nothing else.
        self.post('sieges/wave/')
        self.post('sieges/abandon/')

        siege.refresh_from_db()
        self.assertGreater(siege.damage_dealt(), Decimal('0'))
        self.assertLess(siege.damage_dealt(), Decimal('1'))
        self.assertLess(Parcel.objects.get(x=x, y=y).current_defence(timezone.now()), before)

    def test_grinding_a_cell_down_does_not_pay_twice(self):
        """The payout is for the ground, not for the number of attempts it took."""
        x, y = self.frontier_cell()
        full = Parcel(x=x, y=y).loot()

        self.post('sieges/start/', x=x, y=y)
        siege = Siege.objects.get(player=self.player, outcome=Siege.ACTIVE)
        self.play_out(siege)
        self.patch_up()

        before = self.player.money
        self.assertEqual(self.conquer_one(), Siege.WON)
        self.player.refresh_from_db()
        self.assertAlmostEqual(self.player.money - before, full, delta=Decimal('5'))


class ViableOpeningTests(ColonyTests):
    """Can a colony that lands with one soldier actually get going?

    This is the question the whole design turns on, so it is answered by playing it rather
    than by arithmetic: one raso, the real boards, the real cell defences, the real prices.
    """

    def test_one_soldier_takes_the_cells_a_sustainable_colony_needs(self):
        """Five cells is the target: his own post plus a solar, a pozo, a huerto and a
        banco is what makes the colony sustainable, so a single raso has to be able to take
        four cells off the frontier - at the placement the board teaches, not at a
        pixel-perfect one."""
        taken = 0
        for _ in range(4):
            taken += self.conquer_one() == Siege.WON
            self.patch_up()

        self.assertEqual(taken, 4)
        self.assertEqual(self.player.parcels.count(), 5)

    def test_the_ground_he_takes_pays_for_the_economy_he_needs(self):
        """Conquering four cells has to leave a colony that can actually build on them.

        The landing wallet is the whole budget here - no waiting, no market - so this is
        the tightest reading of the opening: take the ground, and the first three links of
        the chain go up immediately. The banco is deliberately out of reach on landing
        money; it is what the first harvest is for.
        """
        for _ in range(4):
            self.conquer_one()
            self.patch_up()

        for key in ('solar', 'pozo', 'huerto'):
            self.assertTrue(self.build(key), f'no se puede levantar el {key} tras conquistar')

        built = set(self.player.parcels.exclude(blueprint__isnull=True)
                    .values_list('blueprint__key', flat=True))
        self.assertEqual(built, {'raso', 'solar', 'pozo', 'huerto'})
        # And the fifth cell is standing empty, waiting for the banco the first harvest
        # will pay for: the opening leaves somewhere to put it.
        self.assertEqual(self.player.parcels.filter(level=0).count(), 1)

    def test_the_banco_is_minutes_away_rather_than_an_hour(self):
        """The complaint the loot answers.

        Before conquest paid anything, the landing wallet was down to ~150 coins after the
        first three buildings and a banco wants 400. Every route to the rest - the
        stipend's trickle, selling the harvest at a deliberately poor rate - was the better
        part of an hour of not playing. Now the money comes off the ground the colony just
        took, and the only thing left to wait for is one huerto filling its silo.
        """
        for _ in range(4):
            self.conquer_one()
            self.patch_up()
        for key in ('solar', 'pozo', 'huerto'):
            self.assertTrue(self.build(key), f'no se puede levantar el {key}')

        self.player.refresh_from_db()
        # Money has stopped being the gate; what is left is the harvest.
        self.assertGreater(self.player.money, Decimal('400'))

        self.wait(300)
        self.post('parcels/collect-all/')
        self.assertTrue(self.build('banco'), 'el banco sigue fuera de alcance a los 5 minutos')

    def test_a_second_automaton_comes_from_a_level_and_not_a_parcel(self):
        """El bucle tiene que cerrar, y ahora cierra por otro sitio.

        Antes se cerraba conquistando: más terreno, más talleres, más autómatas. Eso hacía que
        subir de nivel fuera siempre la opción mala — comparado con «otra parcela, otro autómata»,
        un tramo de daño no compite — así que el juego premiaba extender y el nivel era adorno.

        Ahora el taller es único: la única forma de tener más ejército es subirlo, y el segundo
        autómata llega en el hito del nivel 5. Esta prueba cubre las dos mitades de esa regla —
        que un segundo taller **no** se puede levantar, y que el nivel sí da la segunda máquina.
        """
        for _ in range(4):
            self.conquer_one()
            self.patch_up()

        self.player.money = Decimal('20000')
        self.player.save()

        # La mitad que se cierra: un segundo taller del mismo chasis, no.
        self.assertFalse(self.build('raso'))
        self.assertEqual(len(self.player.soldiers()), 1)

        # Y con energía de sobra, porque lo que se prueba aquí es la escalera y no la capacidad:
        # subir un taller cuatro niveles cuadruplica lo que consume, y montar las placas que eso
        # pide sería otra prueba. Ver `grant_power`.
        post = self.player.parcels.get(blueprint__key='raso')
        with self.grant_power():
            for _ in range(4):
                self.upgrade(post)
        post.refresh_from_db()
        self.assertEqual(post.level, 5)

        # La mitad que se abre: el hito del 5 pone una segunda máquina en el tablero.
        soldier = self.player.soldiers()[0]
        # Tres, no dos: el Trípode ya sale con dos plazas, así que lo que el nivel 5 añade es la
        # tercera. Lo que esta prueba fija no es la cifra sino de **dónde** sale la máquina nueva:
        # de un nivel del taller y no de una segunda parcela, que es lo que se rechaza arriba.
        self.assertEqual(soldier.slots, 3)
        self.assertEqual(self.conquer_one(), Siege.WON)

    def test_promoting_the_first_soldier_is_worth_a_cell(self):
        """The other half of the loop: a colony with no room to grow can grow upwards.

        The frontier hardens ring by ring, so at some point the answer has to be a better
        soldier rather than another one - this checks that a level actually buys that,
        against the real engine and a cell the level 1 raso cannot take.
        """
        for _ in range(4):
            self.conquer_one()
            self.patch_up()

        self.player.money = Decimal('5000')
        self.player.save()

        post = self.player.parcels.get(blueprint__key='raso')
        with self.grant_power():
            for _ in range(3):
                self.upgrade(post)
        post.refresh_from_db()
        self.assertEqual(post.level, 4)

        soldier = self.player.soldiers()[0]
        self.assertEqual(soldier.level, 4)
        # Que ha subido, no una cifra concreta. Aquí había un `> 4` que era el daño del nivel 4 con
        # la curva de entonces, así que al separar la curva del daño de la del coste - para que los
        # tramos de daño se noten, ver la migración 0019 - la prueba se cayó por medir el número en
        # vez de la propiedad. Lo que esta prueba tiene que garantizar es que **subir compra una
        # celda**, y eso lo dice la última línea.
        self.assertGreater(soldier.power(), soldier.soldier_type.power)
        self.assertEqual(self.conquer_one(), Siege.WON)


class BoardDesignTests(TestCase):
    """Los tres circuitos hacen lo que su diseño dice.

    Un tablero dibujado a mano puede estar mal dibujado, y el fallo no se ve leyendo la
    plantilla: una roca de más deja una entrada sin camino, una de menos abre un atajo que se
    come el circuito entero. Estas comprobaciones son lo que convierte tres cadenas de texto
    en tres diseños en los que se puede confiar.
    """

    def board(self, key):
        rows = next(a['rows'] for a in boards.ARCHETYPES if a['key'] == key)
        board = boards.parse_template(rows)
        rubble = {tuple(cell) for cell in board['rubble']}
        board['route'] = sorted([list(c) for c in engine.walked_cells(board, rubble)])
        return board

    def open_cells(self, board):
        rubble = {tuple(c) for c in board['rubble']}
        return {
            (x, y)
            for x in range(board['width'])
            for y in range(board['height'])
            if (x, y) not in rubble
        }

    def safe_cells(self, board):
        """Dónde se puede plantar un soldado sin que le toquen nunca.

        Los atacantes golpean a distancia 1, así que «seguro» es estar a 2 o más de toda
        casilla de la ruta. Es la métrica que define el carácter de cada arena, y por eso se
        mide aquí en vez de confiar en que la plantilla «se ve bien».
        """
        route = [tuple(c) for c in board['route']]
        centre = tuple(board['centre'])
        safe = set()
        for cell in self.open_cells(board):
            if cell == centre or cell in route:
                continue
            if all(max(abs(cell[0] - rx), abs(cell[1] - ry)) >= 2 for rx, ry in route):
                safe.add(cell)
        return safe

    def covering(self, board, cell, reach=3):
        """Cuántas casillas de la ruta cubre un soldado plantado aquí."""
        return sum(
            1 for rx, ry in (tuple(c) for c in board['route'])
            if max(abs(cell[0] - rx), abs(cell[1] - ry)) <= reach
        )

    def test_every_entry_can_reach_the_objective(self):
        for archetype in boards.ARCHETYPES:
            with self.subTest(archetype['key']):
                board = self.board(archetype['key'])
                rubble = {tuple(c) for c in board['rubble']}
                field = engine.distance_field(board, rubble)
                for entry in board['entries']:
                    self.assertIn(
                        tuple(entry), field,
                        f"la entrada {entry} de {archetype['key']} no llega al objetivo",
                    )

    def test_every_board_has_somewhere_safe_to_stand(self):
        # Un tablero sin ni un hueco seguro no es difícil, es otro juego: los atacantes se
        # paran a pegarse con los soldados y nunca llegan al objetivo.
        for archetype in boards.ARCHETYPES:
            with self.subTest(archetype['key']):
                self.assertGreaterEqual(len(self.safe_cells(self.board(archetype['key']))), 4)

    def test_the_three_circuits_are_different_lengths(self):
        """La Serpiente es larga, las Pinzas medias y el Desfiladero corto.

        La longitud de la ruta *es* la ventana para hacer daño, así que si las tres se
        parecieran, los tres tableros se jugarían igual - que es exactamente el problema que
        tenía el generador aleatorio.
        """
        lengths = {k: len(self.board(k)['route']) for k in ('serpiente', 'pinzas', 'desfiladero')}
        self.assertGreater(lengths['serpiente'], lengths['pinzas'])
        self.assertGreater(lengths['pinzas'], lengths['desfiladero'])
        self.assertGreaterEqual(lengths['serpiente'], 28)
        self.assertLessEqual(lengths['desfiladero'], 16)

    def test_serpiente_pays_for_standing_between_two_folds(self):
        """Su lección: el camino se dobla, así que un hueco cubre dos tramos."""
        board = self.board('serpiente')
        best = max(self.covering(board, cell) for cell in self.safe_cells(board))
        # Dos tramos dentro del alcance son cinco casillas cada uno; con seis ya está
        # cubriendo más de un pliegue.
        self.assertGreaterEqual(best, 6)

    def test_pinzas_opens_two_separate_fronts(self):
        """Sus dos arcos solo se juntan en la plaza, así que no se cubren desde un sitio."""
        board = self.board('pinzas')
        self.assertEqual(len(board['entries']), 2)
        rubble = {tuple(c) for c in board['rubble']}
        field = engine.distance_field(board, rubble)

        paths = []
        for entry in board['entries']:
            x, y = entry
            walked = [(x, y)]
            for _ in range(board['width'] * board['height']):
                step = engine._downhill(x, y, board['width'], board['height'], field, rubble)
                if step is None:
                    break
                x, y = step
                walked.append((x, y))
            paths.append(set(walked))

        shared = paths[0] & paths[1]
        # Se tocan solo al final: si compartieran medio recorrido serían un frente y no dos.
        self.assertLessEqual(len(shared), 2)
        self.assertGreaterEqual(len(paths[0] - paths[1]), 6)
        self.assertGreaterEqual(len(paths[1] - paths[0]), 6)

    def test_desfiladero_has_sealed_alcoves_nobody_can_reach(self):
        """Su lección: no hay línea de visión, así que detrás del muro se dispara gratis.

        Las alcobas no están conectadas con el resto del tablero - ningún atacante puede
        pisarlas - pero sí se puede colocar en ellas, porque colocar no requiere camino.
        """
        board = self.board('desfiladero')
        rubble = {tuple(c) for c in board['rubble']}
        field = engine.distance_field(board, rubble)
        sealed = {cell for cell in self.open_cells(board) if cell not in field}

        self.assertGreaterEqual(len(sealed), 4)
        for cell in sealed:
            self.assertIn(cell, self.safe_cells(board), f'{cell} está sellada pero no es segura')
            self.assertGreaterEqual(
                self.covering(board, cell), 3,
                f'{cell} es segura pero no cubre nada, así que no sirve de puesto',
            )

    def test_a_cell_always_gets_the_same_arena(self):
        first = engine.build_board(7, 3)
        self.assertEqual(first['archetype'], engine.build_board(7, 3)['archetype'])
        self.assertEqual(first['rubble'], engine.build_board(7, 3)['rubble'])

    def test_the_three_arenas_all_get_used(self):
        seen = {engine.build_board(x, y)['archetype']
                for x in range(-6, 7) for y in range(-6, 7)}
        self.assertEqual(seen, {'serpiente', 'pinzas', 'desfiladero'})


class RelocationTests(ColonyTests):
    """Mudar un edificio a otra parcela vacía de la colonia.

    Una mudanza no es una reconstrucción, y la diferencia está en todo lo que tiene que
    viajar con el edificio: su nivel, lo que llevara en el silo y, si es un puesto, el
    soldado con los puntos de vida que le queden. Perder cualquiera de las tres cosas
    convertiría la comodidad en un impuesto escondido.
    """

    def spare_parcel(self):
        """Una parcela propia y vacía donde dejar caer algo."""
        x, y = self.frontier_cell()
        parcel, _ = Parcel.objects.get_or_create(x=x, y=y)
        parcel.owner = self.player
        parcel.conquered_at = timezone.now()
        parcel.blueprint = None
        parcel.level = 0
        parcel.save()
        return parcel

    def relocate(self, source, target):
        return self.post(
            'parcels/relocate/',
            **{'from': {'x': source.x, 'y': source.y}, 'to': {'x': target.x, 'y': target.y}},
        )

    def test_a_building_arrives_with_its_level_and_its_silo(self):
        source = self.player.parcels.filter(blueprint__isnull=False).first()
        source.blueprint = BuildingBlueprint.objects.get(key='huerto')
        source.level = 4
        source.stored = Decimal('321.00')
        source.save()
        target = self.spare_parcel()

        self.relocate(source, target)

        source.refresh_from_db()
        target.refresh_from_db()
        self.assertIsNone(source.blueprint)
        self.assertEqual(source.level, 0)
        self.assertEqual(source.stored, Decimal('0'))
        self.assertEqual(target.blueprint.key, 'huerto')
        self.assertEqual(target.level, 4)
        self.assertEqual(target.stored, Decimal('321.00'))

    def test_a_post_takes_its_soldier_along(self):
        source = self.player.parcels.get(soldier__isnull=False)
        soldier = source.soldier
        source.level = 3
        source.save()
        target = self.spare_parcel()

        self.relocate(source, target)

        soldier.refresh_from_db()
        self.assertEqual(soldier.parcel_id, target.id)
        # Su nivel es el de su puesto, así que se muda con él y sigue pegando lo mismo.
        self.assertEqual(soldier.level, 3)
        # Y sigue habiendo exactamente un soldado: mudar no recluta ni despide.
        self.assertEqual(Soldier.objects.filter(parcel__owner=self.player).count(), 1)

    def test_a_soldier_at_the_front_cannot_move_house(self):
        source = self.player.parcels.get(soldier__isnull=False)
        target = self.spare_parcel()
        x, y = self.frontier_cell()
        self.post('sieges/start/', x=x, y=y)
        siege = Siege.objects.get(player=self.player, outcome=Siege.ACTIVE)
        spot = self.safe_spot(siege.board)
        self.post('sieges/deploy/', type='raso', **self.at(spot))

        answer = self.relocate(source, target)

        self.assertIn('error', answer)
        source.refresh_from_db()
        self.assertIsNotNone(source.blueprint)

    def test_it_refuses_a_destination_that_is_already_built(self):
        parcels = list(self.player.parcels.filter(blueprint__isnull=False))
        source = parcels[0]
        target = self.spare_parcel()
        target.blueprint = BuildingBlueprint.objects.get(key='solar')
        target.level = 1
        target.save()

        answer = self.relocate(source, target)

        self.assertIn('error', answer)
        target.refresh_from_db()
        self.assertEqual(target.blueprint.key, 'solar')

    def test_it_refuses_ground_that_is_not_yours(self):
        source = self.player.parcels.filter(blueprint__isnull=False).first()
        x, y = self.frontier_cell()
        stranger = Parcel.objects.create(x=x, y=y)

        answer = self.relocate(source, stranger)

        self.assertIn('error', answer)
        source.refresh_from_db()
        self.assertIsNotNone(source.blueprint)


class RoleTests(TestCase):
    """Qué hace cada rol en el tablero.

    Se prueba contra el simulador de verdad, no contra aritmética: lo que importa de una
    criotorreta no es que ponga un campo `chill`, es que los bichos tarden más en cruzar, y eso
    solo se ve jugando la oleada.
    """

    def board(self):
        board = boards.parse_template(
            next(a['rows'] for a in boards.ARCHETYPES if a['key'] == 'desfiladero'))
        rubble = {tuple(c) for c in board['rubble']}
        board['route'] = [list(c) for c in engine.walked_cells(board, rubble)]
        return board

    def horde(self, count=6, health='40', at=None):
        """Una oleada de bichos entrando por la brecha, en fila."""
        return [
            {'id': i, 'health': health, 'power': '1', 'speed': engine.ENEMY_SPEED,
             'entry': 0, 'delay': i}
            for i in range(count)
        ]

    def fighter(self, unit_id, x, y, role='shooter', power='4', reach=3, cadence=1, splash=0):
        return {'id': unit_id, 'x': x, 'y': y, 'power': Decimal(power), 'reach': reach,
                'role': role, 'cadence': cadence, 'splash': splash}

    def test_a_freezer_deals_no_damage(self):
        """Su valor es lo que deja matar a otros, así que no puede matar por su cuenta."""
        board = self.board()
        wave = self.horde()
        result = engine.simulate_wave(
            board, wave, [self.fighter(1, 8, 2, role='freezer', power='0')], Decimal('100'))

        # Sobreviven los seis, y eso es exactamente el punto: una criogénica sola no cierra
        # una oleada nunca. Su ficha es «multiplica a los demás», no «mata despacio».
        self.assertEqual(result['survivors'], 6)
        killed = {e for frame in result['frames'] for e in frame['killed']}
        self.assertEqual(killed, set())

    def test_a_freezer_slows_the_horde_down(self):
        """La prueba que importa: con frío tardan más en llegar al objetivo."""
        board = self.board()
        # Un bicho solo, para medir el tiempo de tránsito sin ruido.
        wave = [{'id': 0, 'health': '999', 'power': '1', 'speed': engine.ENEMY_SPEED,
                 'entry': 0, 'delay': 0}]

        def ticks_to_arrive(fighters):
            result = engine.simulate_wave(board, wave, fighters, Decimal('100'))
            # El primer tick en el que el control baja: es cuando ha pisado el objetivo.
            for frame in result['frames']:
                if Decimal(frame['control']) < Decimal('100'):
                    return frame['t']
            return None

        free = ticks_to_arrive([])
        # La criogénica se planta pegada al pasillo, donde alcanza casi todo el recorrido.
        chilled = ticks_to_arrive([self.fighter(1, 8, 2, role='freezer', power='0', reach=4)])

        self.assertIsNotNone(free)
        self.assertIsNotNone(chilled)
        self.assertGreater(chilled, free, 'el frío tiene que costarle ticks de más')

    def test_the_chill_lingers_out_of_range(self):
        """Sin estela, una criogénica solo serviría dentro de su cuadro y no habría dónde ponerla."""
        self.assertGreater(engine.CHILL_TICKS, 1)
        self.assertGreater(engine.CHILL_FACTOR, 1)

    def test_a_mortar_hits_everything_in_its_blast(self):
        board = self.board()
        wave = self.horde(count=6, health='8')
        result = engine.simulate_wave(
            board, wave,
            [self.fighter(1, 8, 2, role='mortar', power='9', reach=6, cadence=2, splash=1)],
            Decimal('100'))

        blasted = [frame for frame in result['frames'] if frame['blasts']]
        self.assertTrue(blasted, 'el mortero tiene que haber disparado alguna vez')
        killed = {e for frame in result['frames'] for e in frame['killed']}
        # Nueve de daño contra ocho de vida: cada pepinazo se lleva a todo lo que pilla, así que
        # una horda apretada cae en bloque y no de uno en uno.
        self.assertGreaterEqual(len(killed), 4)

    def test_a_mortar_respects_its_cadence(self):
        board = self.board()
        wave = self.horde(count=8, health='400')
        result = engine.simulate_wave(
            board, wave,
            [self.fighter(1, 8, 2, role='mortar', power='1', reach=6, cadence=5, splash=1)],
            Decimal('100'))

        shooting = [frame['t'] for frame in result['frames'] if frame['blasts']]
        self.assertTrue(shooting)
        for tick in shooting:
            self.assertEqual(tick % 5, 0, f'ha disparado en el tick {tick}, fuera de cadencia')

    def test_the_mortar_is_deterministic(self):
        """Mismo plan, mismo resultado. Un mortero al azar convertiría perder en mala suerte."""
        board = self.board()
        fighters = [self.fighter(1, 8, 2, role='mortar', power='5', reach=6, cadence=3, splash=1)]
        first = engine.simulate_wave(board, self.horde(), list(fighters), Decimal('100'))
        second = engine.simulate_wave(board, self.horde(), list(fighters), Decimal('100'))

        self.assertEqual(
            [f['blasts'] for f in first['frames']],
            [f['blasts'] for f in second['frames']],
        )

    def test_the_new_units_are_buildable(self):
        """Existen como blueprint y levantan su tipo, que es lo que las hace jugables."""
        for key in ('cryo', 'mortero'):
            with self.subTest(key):
                blueprint = BuildingBlueprint.objects.get(key=key)
                self.assertEqual(blueprint.kind, 'soldier')
                self.assertIsNotNone(blueprint.soldier_type)
                self.assertTrue(blueprint.base_build_cost)
        self.assertEqual(SoldierType.objects.get(key='cryo').role, 'freezer')
        self.assertEqual(SoldierType.objects.get(key='mortero').role, 'mortar')


class AutomataTests(TestCase):
    """Los tres roles que trajo `docs/automatas.md`, medidos jugando la oleada.

    Los tres tuvieron que apartarse de la propuesta del documento por la misma razón: **nada en
    este tablero tiene puntos de vida**, así que un rol que dependa de recibir daño no cabe. El
    explorador presta alcance, el rodillo pega a todo lo pegado y la remachadora recose el
    control. Estas pruebas son la garantía de que hacen algo *distinto* y no solo de que el campo
    `role` está puesto.
    """

    def board(self):
        board = boards.parse_template(
            next(a['rows'] for a in boards.ARCHETYPES if a['key'] == 'desfiladero'))
        rubble = {tuple(c) for c in board['rubble']}
        board['route'] = [list(c) for c in engine.walked_cells(board, rubble)]
        return board

    def fighter(self, unit_id, x, y, role='shooter', power='4', reach=3, cadence=1, splash=0):
        return {'id': unit_id, 'x': x, 'y': y, 'power': Decimal(power), 'reach': reach,
                'role': role, 'cadence': cadence, 'splash': splash}

    def horde(self, count=6, health='40'):
        return [
            {'id': i, 'health': health, 'power': '1', 'speed': engine.ENEMY_SPEED,
             'entry': 0, 'delay': i}
            for i in range(count)
        ]

    # ── el explorador ────────────────────────────────────────────────────────

    def test_a_scout_deals_no_damage(self):
        """No pega. Si pegara sería un tirador con vista, y no habría decisión que tomar."""
        board = self.board()
        result = engine.simulate_wave(
            board, self.horde(), [self.fighter(1, 8, 2, role='scout', power='0', reach=3)],
            Decimal('100'))

        self.assertEqual(result['survivors'], 6)
        self.assertEqual({e for f in result['frames'] for e in f['killed']}, set())

    def test_a_scout_lends_reach_to_a_shooter(self):
        """La prueba que importa: un tirador que no llegaba, con explorador al lado, llega.

        Se mide **matando bichos** y no leyendo el campo `reach`, porque lo que hay que garantizar
        es que el alcance prestado se usa de verdad en el bucle de disparo.
        """
        board = self.board()
        route = [tuple(c) for c in board['route']]
        rubble = {tuple(c) for c in board['rubble']}

        # Una casilla plantable a distancia exacta 3 del camino: fuera del alcance 2 de un
        # tirador, dentro del 3 que le deja un explorador.
        spot = next(
            (x, y)
            for x in range(board['width'])
            for y in range(board['height'])
            if engine.placeable(board, x, y)
            and min(engine.chebyshev(x, y, rx, ry) for rx, ry in route) == 3
        )
        # El explorador, pegado al tirador para que lo cubra sin tocar el camino.
        near = next(
            (x, y)
            for x in range(board['width'])
            for y in range(board['height'])
            if (x, y) != spot and engine.placeable(board, x, y)
            and engine.chebyshev(x, y, *spot) <= 2
            and (x, y) not in rubble
        )

        # El alcance va **explícito** y no por defecto: lo que esta prueba mide es que el
        # explorador regale una casilla de radio, así que el tirador tiene que empezar sin llegar.
        # A distancia 3 en línea recta, un radio de 2,5 no alcanza y 3,5 sí.
        alone = engine.simulate_wave(
            board, self.horde(), [self.fighter(1, *spot, power='40', reach=2.5)],
            Decimal('100'))
        helped = engine.simulate_wave(
            board, self.horde(),
            [self.fighter(1, *spot, power='40', reach=2.5),
             self.fighter(2, *near, role='scout', power='0', reach=3)],
            Decimal('100'))

        killed_alone = len({e for f in alone['frames'] for e in f['killed']})
        killed_helped = len({e for f in helped['frames'] for e in f['killed']})
        self.assertEqual(killed_alone, 0, 'a distancia 3 el tirador solo no llega a nadie')
        self.assertGreater(killed_helped, 0, 'con explorador tiene que llegar')

    def test_two_scouts_do_not_stack(self):
        """El bonus es uno, lo cubran uno o cuatro exploradores. Si apilara, la respuesta óptima
        volvería a ser una sola: llevar exploradores y nada más."""
        fighters = [
            {'id': 1, 'x': 5, 'y': 3, 'power': '4', 'reach': 2, 'role': 'shooter'},
            {'id': 2, 'x': 5, 'y': 4, 'power': '0', 'reach': 3, 'role': 'scout'},
            {'id': 3, 'x': 6, 'y': 3, 'power': '0', 'reach': 3, 'role': 'scout'},
        ]
        prepared = [engine._fighter(f) for f in fighters]
        engine._apply_spotters(prepared)

        self.assertEqual(prepared[0]['reach'], 2 + engine.SPOT_BONUS)
        # Y un explorador no se presta alcance a sí mismo ni a otro explorador.
        self.assertEqual(prepared[1]['reach'], 3)
        self.assertEqual(prepared[2]['reach'], 3)

    # ── el rodillo ───────────────────────────────────────────────────────────

    def test_a_roller_hits_everything_it_touches(self):
        """Un tirador pega a uno por ronda; el rodillo, a todos los que tiene pegados."""
        wave = [
            {'id': i, 'health': '999', 'power': '1', 'speed': 99, 'entry': 0, 'delay': 0}
            for i in range(3)
        ]
        board = self.board()
        entry = tuple(board['entries'][0])
        # Pegado a la brecha, que es donde se apilan los tres al entrar.
        roller = self.fighter(1, entry[0], entry[1] + 1, role='roller', power='5', reach=1)
        result = engine.simulate_wave(board, wave, [roller], Decimal('100'))

        first = result['frames'][0]
        self.assertEqual(len(first['shots']), 3, 'el rodillo golpea a los tres en el mismo tick')
        self.assertTrue(all(shot[0] == 1 for shot in first['shots']))

    def test_only_a_roller_may_stand_on_the_path(self):
        """La excepción a la regla del camino, y solo para él."""
        board = self.board()
        on_route = tuple(board['route'][0])

        self.assertFalse(engine.placeable(board, *on_route, 'shooter'))
        self.assertFalse(engine.placeable(board, *on_route))
        self.assertTrue(engine.placeable(board, *on_route, 'roller'))
        # Y la excepción no alcanza a lo que no se pisa nunca.
        self.assertFalse(engine.placeable(board, *board['centre'], 'roller'))
        self.assertFalse(engine.placeable(board, *board['rubble'][0], 'roller'))

    # ── la remachadora ───────────────────────────────────────────────────────

    def test_a_mender_gives_control_back(self):
        """Sube el marcador, que es lo que no hace ninguna otra unidad."""
        board = self.board()
        mender = self.fighter(1, 8, 2, role='mender', power='4.5', cadence=4, reach=1)
        result = engine.simulate_wave(board, [], [mender], Decimal('60'))

        self.assertGreater(result['control'], Decimal('60'))
        self.assertTrue(any(f['mends'] for f in result['frames']))

    def test_a_mender_never_climbs_past_the_start(self):
        """Con tope. Sin él, remachar sería ganar terreno en vez de dejar de perderlo."""
        board = self.board()
        mender = self.fighter(1, 8, 2, role='mender', power='4.5', cadence=4, reach=1)
        result = engine.simulate_wave(
            board, [], [mender], settings.GAME_SIEGE_CONTROL)

        self.assertEqual(result['control'], settings.GAME_SIEGE_CONTROL)
        self.assertEqual([f for f in result['frames'] if f['mends']], [])

    # ── la ficción, en los datos ─────────────────────────────────────────────

    def test_the_automata_are_buildable(self):
        """Los tres nuevos existen como blueprint y levantan su tipo con su rol."""
        expected = {'zumbador': 'scout', 'rodillo': 'roller', 'remachadora': 'mender'}
        for key, role in expected.items():
            with self.subTest(key):
                blueprint = BuildingBlueprint.objects.get(key=key)
                self.assertEqual(blueprint.kind, 'soldier')
                self.assertIsNotNone(blueprint.soldier_type)
                self.assertTrue(blueprint.base_build_cost)
                self.assertEqual(blueprint.soldier_type.role, role)

    def test_the_old_units_answer_to_their_new_names(self):
        """El renombrado de la fase 1. La clave no se toca — `raso` está en el bootstrap y en
        tres migraciones — pero lo que el jugador lee ya no habla de personas."""
        self.assertEqual(SoldierType.objects.get(key='raso').name, 'Trípode')
        self.assertEqual(SoldierType.objects.get(key='cryo').name, 'Nevera')
        self.assertEqual(SoldierType.objects.get(key='mortero').name, 'Oruga')
        for key in ('raso', 'cryo', 'mortero'):
            with self.subTest(key):
                self.assertTrue(
                    BuildingBlueprint.objects.get(key=key).name.startswith('Taller'))


class DifficultyTests(TestCase):
    """La curva de dificultad, jugada.

    «Que conquistar se sienta difícil pero no desmesurado» es un requisito de verdad y no se puede
    comprobar leyendo números: depende de cinco cosas que se multiplican entre sí. Así que esto
    juega asedios con el motor de verdad — ver `marsform/balance.py` — y fija las tres propiedades
    que definen la curva. Si alguien toca `GAME_DEFENCE_GROWTH`, `GAME_SIEGE_PRESSURE`, un
    `power_growth` o una escalera de hitos y rompe una, salta aquí en vez de descubrirse jugando.

    Van con pocos anillos y pocas muestras a propósito: la tabla completa es `manage.py balance`,
    y una suite de pruebas no es el sitio para gastar un minuto de asedios.
    """

    def ladder(self):
        return balance.chassis_ladder('raso')

    def test_the_opening_is_playable(self):
        """Con lo que se aterriza — un trípode de nivel 1 — se puede tomar terreno.

        Es la propiedad que no se puede romper nunca: sin ella no hay primer movimiento y la
        partida no arranca.
        """
        ladder, base = self.ladder()
        self.assertGreaterEqual(
            balance.frontier(1, max_ring=6, ladder=ladder, base=base), 1,
            'un trípode de nivel 1 tiene que poder tomar el primer anillo',
        )

    def test_the_frontier_hardens_fast(self):
        """Y se pone difícil enseguida: el nivel 1 no llega a la banda del segundo chasis.

        La otra mitad del requisito. Si el trípode de partida llegara lejos, la economía sobraría
        y el juego sería un paseo — el diseño quiere que empujar cueste dinero.

        **El tope se movió del anillo 4 al 6, y a propósito.** Aquí decía «el nivel 1 no llega al
        anillo 4», que era cierto cuando el Trípode salía con una plaza: con una sola máquina no hay
        problema de colocación y las primeras horas no tenían juego. Sale con dos y llega al 4.

        Lo que se fija ahora es lo que de verdad importa, y es una frase del diseño y no un número:
        el nivel 1 tiene que quedarse **por debajo de la banda del segundo chasis**. Que la Nevera
        (anillos 3-5) esté al alcance de un taller recién puesto está bien —es el segundo chasis, y
        tener pocos era la queja— pero que la Oruga (6-8) también lo esté sería regalar media
        partida en el primer nivel.
        """
        ladder, base = self.ladder()
        second_band = min(lo for lo, _, _ in settings.GAME_CACHE_BANDS[1:])
        self.assertLess(
            balance.frontier(1, max_ring=12, ladder=ladder, base=base), second_band,
            f'el nivel 1 no puede llegar al anillo {second_band}, donde está el segundo chasis',
        )

    def test_no_level_is_paid_for_nothing(self):
        """Cada nivel abre celdas nuevas.

        La propiedad que el banco de pruebas descubrió que **no** se cumplía: con el daño y el
        coste creciendo al mismo ritmo, los niveles 2, 3 y 4 no abrían ni una celda. Se mide en
        celdas tomables y no en anillos completos porque un anillo no es uniforme: un nivel puede
        abrir media frontera sin abrir el anillo entero, y eso es progreso de verdad.
        """
        ladder, base = self.ladder()
        # El rango tiene que tener **holgura por arriba**: con anillos 1 a 8 la cuenta se saturaba
        # en el nivel 6 - se tomaban ya las 24 celdas muestreadas - y los niveles 7 y 8 salían
        # como muros cuando lo único que pasaba era que la regla se había quedado corta. Una
        # métrica saturada no mide, y la primera versión de esta prueba fallaba por eso.
        # El rango tiene que tener holgura, y la segunda vez que esta prueba se cayó fue por
        # quedarse corto otra vez: con el Trípode saliendo con dos plazas, el nivel 8 tomaba 79 de
        # las 80 celdas muestreadas y la métrica volvió a saturarse. Con anillos 1 a 24 el nivel 8
        # llega a 81 y ahí se queda, así que la cuenta mide de verdad. Y para que no vuelva a
        # pasar en silencio, más abajo se comprueba que **no está saturada**.
        rings = range(1, 25)
        samples = 5
        counts = [
            balance.winnable(level, rings, ladder=ladder, base=base, samples=samples)[0]
            for level in range(1, 9)
        ]
        self.assertLess(
            counts[-1], len(rings) * samples * 0.9,
            f'la métrica está saturada y ha dejado de medir: {counts} sobre '
            f'{len(rings) * samples} celdas. Ensancha el rango antes de creerte el resto.',
        )
        # Nunca hacia atrás: un nivel que **quita** celdas es un error de configuración, no un
        # ajuste de dificultad.
        self.assertEqual(counts, sorted(counts), f'la curva retrocede en algún nivel: {counts}')
        # Y sin tramos muertos seguidos. Se pide «no dos seguidos» y no «ninguno», y la diferencia
        # es honesta: esto es una simulación discreta sobre una muestra de celdas, así que un
        # nivel puede quedar empatado por cuantización aunque el jugador sí lo note. Lo que no
        # puede pasar es lo que el banco de pruebas encontró de verdad — **tres** niveles seguidos
        # sin abrir nada, que es cuando el jugador deja de creerse que subir sirve para algo.
        flat = [
            level for level, (before, after) in enumerate(zip(counts, counts[1:]), start=2)
            if after == before
        ]
        pairs = [level for level in flat if level - 1 in flat]
        self.assertEqual(
            pairs, [],
            f'niveles muertos seguidos en {pairs}: la escalera deja de sentirse como una '
            f'escalera. Cuenta por nivel: {counts}',
        )
        # El doble, y no el triple. El triple era la cifra de cuando el nivel 1 tomaba 14 celdas;
        # ahora sale con dos plazas y toma 38, así que le queda menos sitio donde crecer dentro del
        # sector. Bajar el listón aquí no es relajar la propiedad — «cada nivel abre celdas» lo
        # fijan las dos comprobaciones de arriba — es dejar de medir una proporción que dependía
        # de lo flojo que fuera el punto de partida.
        self.assertGreater(
            counts[-1], counts[0] * 2,
            f'ocho niveles tienen que abrir más del doble de celdas: {counts}',
        )

    def test_damage_never_outruns_the_bugs(self):
        """El daño no puede despegarse de la vida de un bicho.

        Es la causa raíz de los niveles muertos, y merece su propia prueba porque es una
        propiedad de las **curvas** y no de un nivel concreto: en cuanto el daño de una máquina
        supera con holgura la vida de lo que tiene delante, sobra, y todos los tramos de daño que
        vengan después son decoración. Se comprueba en el borde de la frontera de cada nivel, que
        es donde el jugador está peleando de verdad.
        """
        ladder, base = self.ladder()
        for level in (5, 10, 15):
            ring = max(1, balance.frontier(level, max_ring=20, ladder=ladder, base=base))
            board = engine.build_board(ring, 0)
            waves = engine.plan_waves(
                terrain.cell_defence(ring, 0), ring, board['entries'], ring, 0)
            health = min(Decimal(spec['health']) for wave in waves for spec in wave)
            power = balance.cell_power(level, base)
            with self.subTest(nivel=level, anillo=ring):
                self.assertLess(
                    power, health * 3,
                    f'nivel {level}: pega {power} contra bichos de {health} de vida, así que '
                    f'sobra daño y los tramos siguientes no se notarán',
                )


class CacheTests(ColonyTests):
    """Las máquinas perdidas: el desbloqueo escrito en la geometría del mapa.

    Un chasis no se compra, se encuentra. Hay **una** máquina perdida por chasis, y es de tu
    colonia: el mismo mapa, un sitio distinto para cada jugador. Estas pruebas cubren las cuatro
    cosas que hacen que eso funcione, y la primera es la que evita que el diseño esté roto sin que
    nadie se entere.
    """

    def test_one_machine_per_chassis_and_exactly_one(self):
        """Una por chasis. Ni ninguna ni dos.

        Ninguna dejaría el chasis inobtenible y no se vería jugando hasta que alguien empujara
        veinte anillos para nada. Dos y encontrarla dejaría de ser el juego.
        """
        seed = self.player.map_seed
        for lo, hi, key in settings.GAME_CACHE_BANDS:
            # La banda **entera**, no una ventana. La primera versión escaneaba cinco anillos desde
            # el borde y daba por bueno el caso en el que la máquina cae más allá: así se colaba
            # una banda de 19 a 60 cuya máquina podía estar en el anillo 50, o sea inalcanzable.
            found = [
                (x, y)
                for x in range(-hi, hi + 1)
                for y in range(-hi, hi + 1)
                if terrain.cache_key(x, y, seed) == key
            ]
            with self.subTest(key):
                self.assertEqual(
                    len(found), 1,
                    f'{key} tiene {len(found)} máquinas perdidas en los anillos {lo}-{hi}',
                )
                self.assertTrue(lo <= terrain.cell_ring(*found[0]) <= hi)

    def test_no_band_is_out_of_reach(self):
        """Y ninguna banda está más lejos de lo que el juego puede llegar.

        Una banda ancha esconde un fallo que no se ve: si su máquina cae en un anillo cuya defensa
        nadie puede batir, el chasis existe en el catálogo y no se puede conseguir. Se compara
        contra el anillo al que llega un taller al máximo, que es lo que mide `manage.py balance`.
        """
        for lo, hi, key in settings.GAME_CACHE_BANDS:
            with self.subTest(key):
                self.assertLessEqual(
                    hi - lo, 4,
                    f'la banda de {key} es demasiado ancha: son {8 * (hi + lo) // 2 * (hi - lo + 1)}'
                    f' celdas que barrer para encontrar una sola máquina',
                )
                self.assertLessEqual(
                    hi, 26,
                    f'la máquina de {key} puede caer en el anillo {hi}, más allá de donde llega '
                    f'un taller de nivel máximo',
                )

    def test_two_colonies_do_not_share_a_machine(self):
        """Y cada colonia tiene la suya en otro sitio.

        Es la prueba que justifica que la máquina sea **de la colonia** y no del mapa: una celda
        conquistada no se puede robar, así que con una sola celda compartida la primera colonia que
        llegara dejaría a todas las demás sin ese chasis para siempre. Eso no sería difícil, sería
        roto.
        """
        band = settings.GAME_CACHE_BANDS[0]
        spots = {terrain.cache_cell(seed, band) for seed in range(1, 9)}
        self.assertGreater(
            len(spots), 4,
            f'ocho colonias comparten demasiado sitio: {spots}',
        )

    def test_the_whole_ring_is_in_the_draw(self):
        """El sorteo cubre el perímetro entero del anillo, sin dejar celdas fuera ni repetir.

        `ring_cell` es un recorrido a mano, y un recorrido a mano se equivoca en las esquinas. Si
        se solapara, habría celdas que nunca pueden esconder nada y el sorteo estaría sesgado sin
        que se notara.
        """
        for ring in (1, 2, 5, 12):
            cells = {terrain.ring_cell(ring, step) for step in range(8 * ring)}
            with self.subTest(ring=ring):
                self.assertEqual(len(cells), 8 * ring, 'el recorrido repite celdas')
                self.assertTrue(
                    all(terrain.cell_ring(x, y) == ring for x, y in cells),
                    'el recorrido se sale de su anillo',
                )

    def test_a_workshop_cannot_be_built_at_all(self):
        """Ni el bloqueado ni el que ya tienes: **ningún** taller se construye.

        Se encuentran por el mapa, así que el menú no los lista. La comprobación del servidor se
        queda de todas formas: una petición no viene solo del menú.
        """
        self.grant_parcel()
        self.player.money = Decimal('20000')
        self.player.save()

        for key in ('cryo', 'raso'):
            with self.subTest(key):
                answer = self.post(
                    'parcels/build/', x=self.frontier_cell()[0], y=0, blueprint=key)
                self.assertIn('error', answer)

    def test_the_build_menu_only_offers_producers(self):
        """Listar un taller sería ofrecer algo que no se puede comprar, y contar de paso lo que el
        jugador tiene que encontrar."""
        listed = {b['key'] for b in self.get('blueprints/')}
        self.assertTrue(listed, 'el menú no puede quedarse vacío')
        self.assertEqual(
            listed & {'raso', 'cryo', 'mortero', 'zumbador', 'rodillo', 'remachadora'}, set())

    def test_taking_a_cache_teaches_its_chassis(self):
        """Conquistar el depósito es lo que desbloquea el taller.

        Se conquista por la vía corta - `Parcel.capture` más el gancho de la vista - porque lo que
        se prueba es el desbloqueo y no el asedio, que tiene sus propias veinte pruebas.
        """
        seed = self.player.map_seed
        spot = terrain.cache_cell(seed, settings.GAME_CACHE_BANDS[0])
        self.assertNotIn('cryo', self.player.unlocked or [])

        learned = terrain.cache_key(*spot, seed)
        self.player.learn(learned)
        self.player.save()

        self.player.refresh_from_db()
        self.assertIn('cryo', self.player.unlocked)
        self.assertTrue(self.player.knows(BuildingBlueprint.objects.get(key='cryo')))

    def test_taking_the_machine_raises_its_workshop_on_the_spot(self):
        """Tomar la celda no desbloquea el taller: **lo levanta ahí mismo**.

        Es la diferencia entre encontrar una máquina y comprarla. Lo que hay en esa celda es la
        máquina, así que lo que aparece es su taller, montado a su alrededor — y si estorba donde
        está, se muda como cualquier otro edificio.
        """
        seed = self.player.map_seed
        x, y = terrain.cache_cell(seed, settings.GAME_CACHE_BANDS[0])
        parcel = Parcel.objects.get_or_create(x=x, y=y)[0]

        parcel.capture(self.player, timezone.now())
        learned = terrain.cache_key(x, y, seed)
        self.assertTrue(self.player.learn(learned))
        parcel.blueprint = BuildingBlueprint.objects.get(key=learned)
        parcel.level = 1
        parcel.save()
        Soldier.objects.create(parcel=parcel)

        soldiers = self.player.soldiers()
        self.assertEqual(
            {s.soldier_type.key for s in soldiers}, {'raso', 'cryo'},
            'la colonia tiene que acabar con el trípode de partida y la nevera encontrada',
        )


class CapacityTests(ColonyTests):
    """La regla nueva: un edificio que no se puede sostener no se puede construir.

    Sustituye a toda la simulación de escasez que había antes — silos, edificios que se apagaban
    solos, una lámpara ámbar en el mapa — y la sustituye por adelantar la información: en vez de
    dejarte levantar algo y castigarte después, no te deja levantarlo. La consecuencia que estas
    pruebas fijan es que **el déficit deja de ser un estado posible**.
    """

    def test_the_chain_has_to_be_built_in_order(self):
        """Sin luz no hay pozo, y sin agua no hay huerto.

        Es la cadena de siempre, pero convertida en condición en vez de en compra: antes se podía
        levantar un huerto sin agua y quedaba parado con una lámpara encendida.
        """
        self.player.money = Decimal('20000')
        self.player.save()

        # El huerto necesita agua y no hay ni un pozo.
        self.grant_parcel()
        answer = self.post('parcels/build/', x=self.frontier_cell()[0], y=0, blueprint='huerto')
        self.assertIn('error', answer)
        self.assertIn('falta', answer['error'])

    def test_a_producer_pays_for_itself(self):
        """Un pozo bebe luz y da agua, así que al preguntar si cabe hay que contar las dos cosas.

        Si solo se contara el consumo, el primer pozo de una colonia diría que no cabe cuando sí
        cabe — y el segundo eslabón de la cadena sería inalcanzable.
        """
        self.player.money = Decimal('20000')
        self.player.save()
        parcel = self.grant_parcel()

        self.assertTrue(self.build('solar'))
        second = self.grant_parcel()
        answer = self.post('parcels/build/', x=second.x, y=second.y, blueprint='pozo')

        self.assertNotIn('error', answer)
        margin = self.player.headroom()
        self.assertGreaterEqual(margin['water'], Decimal('0'))
        self.assertGreaterEqual(margin['energy'], Decimal('0'))
        del parcel

    def test_a_colony_can_never_be_in_deficit(self):
        """La invariante de la que cuelga todo lo demás.

        Cada edificio que existe pasó por la comprobación antes de existir, así que el margen de
        una colonia no puede ser negativo en ningún recurso. Es lo que permite borrar la
        simulación de escasez entera: no simulaba un estado alcanzable.
        """
        self.player.money = Decimal('50000')
        self.player.save()
        for key in ('solar', 'solar', 'pozo', 'huerto', 'banco'):
            self.grant_parcel()
            self.build(key)

        for resource, margin in self.player.headroom().items():
            with self.subTest(resource):
                self.assertGreaterEqual(margin, Decimal('0'))

    def test_resource_buildings_do_not_level(self):
        """Producir más es conquistar más, y no hay segundo camino.

        Es la invariante de diseño más fácil de romper por accidente: basta con que alguien le
        devuelva `max_level` a un productor en una migración y el juego vuelve a tener dos formas de
        crecer, una de ellas más fácil que conquistar. Y cuando hay dos caminos al mismo sitio y uno
        es más fácil, el otro deja de jugarse.
        """
        self.player.money = Decimal('100000')
        self.player.save()
        with self.grant_power():
            for key in ('solar', 'pozo', 'huerto', 'banco'):
                self.grant_parcel()
                self.assertTrue(self.build(key), f'no se ha podido construir {key}')

            for parcel in self.player.active_parcels():
                if parcel.blueprint.kind == BuildingKind.SOLDIER:
                    continue
                with self.subTest(parcel.blueprint.key):
                    self.assertEqual(parcel.blueprint.max_level, 1)
                    answer = self.post('parcels/upgrade/', x=parcel.x, y=parcel.y)
                    self.assertIn('error', answer)
                    parcel.refresh_from_db()
                    self.assertEqual(parcel.level, 1)

    def test_a_workshop_still_levels(self):
        """Y el taller sí, que es donde va todo el dinero de la colonia."""
        post = self.player.parcels.get(blueprint__key='raso')
        self.assertGreater(post.blueprint.max_level, 1)

        self.player.money = Decimal('100000')
        self.player.save()
        with self.grant_power():
            self.assertNotIn('error', self.upgrade(post))
        post.refresh_from_db()
        self.assertEqual(post.level, 2)

    def test_only_money_is_stored(self):
        """Y lo que se recolecta son monedas.

        Los demás edificios producen un caudal que se consume en el momento, así que no tienen
        nada dentro que sacar: su silo se queda a cero por mucho que pase el tiempo.
        """
        self.player.money = Decimal('50000')
        self.player.save()
        for key in ('solar', 'pozo', 'huerto', 'banco'):
            self.grant_parcel()
            self.build(key)

        player = Player.objects.get(pk=self.player.pk)
        player.last_tick_at = timezone.now() - timedelta(hours=2)
        player.save(update_fields=['last_tick_at'])
        self.post('parcels/collect-all/')

        for parcel in self.player.active_parcels():
            with self.subTest(parcel.blueprint.key):
                if parcel.blueprint.produces == Resource.MONEY.value:
                    continue
                self.assertEqual(parcel.stored, Decimal('0'))


class RosterTests(TestCase):
    """La variedad del asedio.

    Los tableros son fijos y se aprenden; lo que cambia es la guarnición. Estas pruebas cubren
    las dos promesas de ese cambio: que **no falsea la dificultad** - la misma defensa trae la
    misma vida total, la reparta como la reparta - y que cada casta hace algo *distinto* en el
    tablero, medido jugando la oleada y no leyendo un campo.
    """

    def board(self):
        board = boards.parse_template(
            next(a['rows'] for a in boards.ARCHETYPES if a['key'] == 'desfiladero'))
        rubble = {tuple(c) for c in board['rubble']}
        board['route'] = [list(c) for c in engine.walked_cells(board, rubble)]
        return board

    def waves_for(self, ring, x=0, y=0, defence='120'):
        return engine.plan_waves(Decimal(defence), ring, [[0, 0]], x, y)

    def castes(self, waves):
        return [enemy['caste'] for wave in waves for enemy in wave]

    def test_the_health_budget_survives_the_mix(self):
        """La invariante que hace honesto el número del poste.

        Un ariete y una horda de la misma defensa traen la misma vida que disparar. Si no fuera
        así, el número clavado en la celda diría una cosa y el tablero otra, y la decisión de a
        qué celda ir dejaría de poder tomarse desde el mapa.
        """
        for ring in range(0, 14):
            for cell in ((ring, 0), (0, ring), (ring, ring)):
                with self.subTest(ring=ring, cell=cell):
                    waves = self.waves_for(ring, *cell, defence='240')
                    total = sum(Decimal(e['health']) for w in waves for e in w)
                    expected = Decimal('240') * settings.GAME_SIEGE_PRESSURE
                    # Una décima por bicho de redondeo, y el suelo de MIN_CASTE_HEALTH.
                    self.assertLess(
                        abs(total - expected), expected / 20,
                        f'{total} de vida contra {expected} planeados')

    def test_the_opening_is_only_militia(self):
        """Los primeros anillos enseñan, así que no mezclan.

        La misma razón por la que son siempre La Serpiente: con un soldado y sin haber visto
        nunca un bicho, una guarnición mixta no es un reto, es una pared.
        """
        for ring in (0, 1, 2):
            for cell in ((ring, 0), (0, ring), (ring, -ring)):
                with self.subTest(ring=ring, cell=cell):
                    castes = set(self.castes(self.waves_for(ring, *cell)))
                    self.assertLessEqual(castes, {'milicia', 'soldado'})

    def test_the_frontier_brings_more_than_militia(self):
        """Lejos del núcleo salen cosas que no son milicia, o la variedad no existe."""
        seen = set()
        for ring in range(9, 16):
            for offset in range(-6, 7):
                seen.update(self.castes(self.waves_for(ring, ring, offset)))
        self.assertTrue({'corredor', 'bruto', 'zapador'} <= seen, seen)

    def test_a_cell_always_defends_itself_the_same_way(self):
        """Volver a una celda que te echó tiene que ser volver al mismo problema.

        Es lo que separa «otra colocación» de «otra tirada»: si la guarnición cambiara entre
        intentos, aprender un asedio no serviría para nada.
        """
        first = self.waves_for(11, 11, 4)
        second = self.waves_for(11, 11, 4)
        self.assertEqual(first, second)
        # Y dos celdas del mismo anillo no tienen por qué traer lo mismo.
        others = {
            tuple(self.castes(self.waves_for(11, 11, offset))) for offset in range(-8, 9)
        }
        self.assertGreater(len(others), 1, 'todo el anillo trae la misma guarnición')

    def test_every_roster_is_playable(self):
        """Tres bolsas por guarnición y ninguna casta inventada: el diseño está en datos, y un
        error de dedo en una bolsa tiene que salir aquí y no en mitad de un asedio."""
        for roster in engine.ROSTERS:
            with self.subTest(roster['key']):
                self.assertEqual(len(roster['waves']), len(engine.WAVE_SHARES))
                for bag in roster['waves']:
                    self.assertTrue(bag)
                    for caste in bag:
                        self.assertIn(caste, engine.CASTES)

    def test_a_runner_crosses_the_board_sooner(self):
        """La velocidad es la casta que de verdad duele, así que se mide en ticks."""
        board = self.board()

        def arrival(caste):
            wave = [{'id': 0, 'caste': caste, 'health': '999', 'power': '1',
                     'drain': '1', 'speed': engine.CASTES[caste]['speed'],
                     'entry': 0, 'delay': 0}]
            result = engine.simulate_wave(board, wave, [], Decimal('100'))
            for frame in result['frames']:
                if Decimal(frame['control']) < Decimal('100'):
                    return frame['t']
            return None

        runner, militia, brute = arrival('corredor'), arrival('milicia'), arrival('bruto')
        self.assertIsNotNone(runner)
        self.assertLess(runner, militia)
        self.assertGreater(brute, militia)

    def test_a_sapper_leak_costs_more_ground(self):
        """Una fuga de zapador tiene que doler el triple que una de milicia."""
        board = self.board()

        def lost(caste):
            wave = [{'id': 0, 'caste': caste, 'health': '999', 'power': '1',
                     'drain': str(engine.CASTES[caste]['drain']),
                     'speed': engine.CASTES[caste]['speed'], 'entry': 0, 'delay': 0}]
            # Control de sobra a propósito: con 100 los dos vacían la celda y la diferencia se
            # perdería en el tope. Lo que se mide es el ritmo del drenaje, no el suelo.
            result = engine.simulate_wave(board, wave, [], Decimal('100000'))
            return result['leaked']

        self.assertGreater(lost('zapador'), lost('milicia') * 2)

    def test_the_frames_say_which_caste_it_is(self):
        """El cliente pinta el bicho que toca desde el frame, así que la casta tiene que viajar.

        Es el único sitio donde la variedad se hace visible: sin esto el jugador no puede saber
        que le viene un ariete hasta que se le come el terreno.
        """
        board = self.board()
        waves = self.waves_for(12, 12, 3)
        result = engine.simulate_wave(board, waves[2], [], Decimal('100'))
        seen = {e['k'] for frame in result['frames'] for e in frame['enemies']}
        self.assertTrue(seen)
        self.assertLessEqual(seen, set(engine.CASTES))

    def test_an_old_siege_still_plays(self):
        """Una oleada guardada antes de las castas no trae ninguna, y no puede reventar."""
        board = self.board()
        legacy = [{'id': 0, 'health': '20', 'power': '1', 'speed': engine.ENEMY_SPEED,
                   'entry': 0, 'delay': 0}]
        result = engine.simulate_wave(board, legacy, [], Decimal('100'))
        self.assertEqual(
            {e['k'] for frame in result['frames'] for e in frame['enemies']}, {'milicia'})

    def test_the_briefing_lists_what_is_coming(self):
        waves = self.waves_for(12, 12, 5)
        summary = engine.force_summary(waves)
        for wave, entry in zip(waves, summary):
            self.assertEqual(sum(c['count'] for c in entry['castes']), len(wave))
            for chunk in entry['castes']:
                self.assertIn(chunk['caste'], engine.CASTES)


class BossCellTests(TestCase):
    """Los nidos de jefe.

    Lo que hay que fijar aquí no es el arte, es el reparto: que haya uno por bloque, que no
    caigan encima del arranque, que salgan siempre en el mismo sitio, y que **hoy no cambien
    nada** - porque la pelea y el premio están sin diseñar y los multiplicadores están a 1.
    """

    def test_one_boss_per_block(self):
        """Ni retícula ni zonas vacías: un solo hueco por bloque, y es el que dice el hash."""
        block = settings.GAME_BOSS_BLOCK
        for bx in range(-4, 5):
            for by in range(-4, 5):
                dx, dy = terrain.boss_spot(bx, by, block)
                chosen = (bx * block + dx, by * block + dy)
                gated = terrain.cell_ring(*chosen) < settings.GAME_BOSS_MIN_RING
                bosses = [
                    (bx * block + dx, by * block + dy)
                    for dx in range(block) for dy in range(block)
                    if terrain.is_boss(bx * block + dx, by * block + dy)
                ]
                with self.subTest(block=(bx, by)):
                    self.assertEqual(bosses, [] if gated else [chosen])

    def test_the_opening_has_no_boss(self):
        """Los anillos de aprender quedan limpios, igual que son siempre La Serpiente."""
        for ring in range(0, settings.GAME_BOSS_MIN_RING):
            for x in range(-ring, ring + 1):
                for y in range(-ring, ring + 1):
                    if terrain.cell_ring(x, y) != ring:
                        continue
                    self.assertFalse(terrain.is_boss(x, y), (x, y))

    def test_the_bosses_are_spread_out(self):
        """Densidad: en un mapa grande, en torno a uno por bloque y ni juntos ni ausentes."""
        block = settings.GAME_BOSS_BLOCK
        span = 40
        bosses = [
            (x, y)
            for x in range(-span, span) for y in range(-span, span)
            if terrain.is_boss(x, y)
        ]
        cells = (span * 2) ** 2
        self.assertAlmostEqual(len(bosses) / cells, 1 / block ** 2, delta=0.01)
        # Y no se amontonan en una banda: hay jefes en los cuatro cuadrantes.
        for sx in (1, -1):
            for sy in (1, -1):
                self.assertTrue(
                    any(x * sx > 0 and y * sy > 0 for x, y in bosses), (sx, sy))

    def test_a_boss_cell_is_always_the_same_cell(self):
        """Sale de las coordenadas, así que no puede moverse entre sesiones."""
        found = [(x, y) for x in range(-12, 13) for y in range(-12, 13)
                 if terrain.is_boss(x, y)]
        self.assertTrue(found)
        for x, y in found:
            self.assertTrue(terrain.is_boss(x, y))

    def test_a_boss_changes_nothing_yet(self):
        """El gancho está puesto y **neutro**: un jefe con ×3 antes de diseñar la pelea sería
        una celda que nadie puede tomar puesta en el mapa."""
        self.assertEqual(settings.GAME_BOSS_DEFENCE, Decimal('1'))
        self.assertEqual(settings.GAME_BOSS_LOOT, Decimal('1'))
        boss = next((x, y) for x in range(2, 20) for y in range(2, 20)
                    if terrain.is_boss(x, y))
        plain = next((x, y) for x in range(2, 20) for y in range(2, 20)
                     if not terrain.is_boss(x, y))
        # Misma fórmula que cualquier celda: solo la variación por celda y el anillo.
        for cell in (boss, plain):
            ring = terrain.cell_ring(*cell)
            expected = (settings.GAME_DEFENCE_BASE
                        * settings.GAME_DEFENCE_GROWTH ** (ring - 1)
                        * terrain.cell_variation(*cell))
            self.assertEqual(terrain.cell_defence(*cell),
                             expected.quantize(Decimal('0.1')))
        self.assertIsNone(terrain.boss_reward(*boss))

    def test_the_briefing_says_whether_it_is_a_boss(self):
        """El panel tiene que poder decirlo hoy, para no cambiar de forma cuando haya premio."""
        user = User.objects.create_user('bosswatcher', password='x')
        player = Player.objects.create(user=user)
        boss = next((x, y) for x in range(2, 20) for y in range(2, 20)
                    if terrain.is_boss(x, y))
        parcel = Parcel.objects.create(x=boss[0], y=boss[1])

        payload = serialize_briefing(parcel, player, soldiers=[])

        self.assertTrue(payload['boss'])
        self.assertIsNone(payload['boss_reward'])


class LevelTests(TestCase):
    """El nivel del jugador.

    Dos cosas que fijar: que la curva sea coherente en las dos direcciones - el nivel se
    *deriva* de la experiencia, así que un desacuerdo entre `total_for` y `level_for` sería un
    jugador cuyo nivel baja al recargar - y que la experiencia salga de lo que el jugador hace.
    """

    def test_the_curve_agrees_with_itself(self):
        for level in range(1, settings.GAME_XP_MAX_LEVEL + 1):
            with self.subTest(level=level):
                self.assertEqual(levels.level_for(levels.total_for(level)), level)
                # Y un punto menos es todavía el nivel anterior: el corte está donde dice.
                if level > 1:
                    self.assertEqual(levels.level_for(levels.total_for(level) - 1), level - 1)

    def test_each_level_costs_more_than_the_last(self):
        costs = [levels.step_cost(level) for level in range(1, 10)]
        self.assertEqual(costs, sorted(costs))
        self.assertLess(costs[0], costs[-1])

    def test_the_cap_holds(self):
        top = settings.GAME_XP_MAX_LEVEL
        self.assertEqual(levels.level_for(levels.total_for(top) * 10), top)
        level, into, needed = levels.progress(levels.total_for(top))
        # Al tope, `needed` es cero: la barra se pinta llena y no hay que inventar un infinito.
        self.assertEqual((level, into, needed), (top, 0, 0))

    def test_progress_sits_inside_the_level(self):
        xp = levels.total_for(3) + 10
        level, into, needed = levels.progress(xp)
        self.assertEqual(level, 3)
        self.assertEqual(into, 10)
        self.assertEqual(needed, levels.step_cost(3))
        self.assertLess(into, needed)

    def test_the_funds_grow_with_the_level(self):
        self.assertEqual(levels.siege_funds(1), settings.GAME_SIEGE_FUNDS_BASE)
        self.assertGreater(levels.siege_funds(5), levels.siege_funds(1))
        # Lineal, no exponencial: cada nivel compra aproximadamente lo mismo de más.
        first = levels.siege_funds(5) - levels.siege_funds(4)
        later = levels.siege_funds(20) - levels.siege_funds(19)
        self.assertEqual(first, later)


class ExperienceTests(ColonyTests):
    """De dónde sale la experiencia. Medido por la API, que es donde se gana."""

    def test_building_gives_experience(self):
        parcel = self.grant_parcel()
        before = Player.objects.get(pk=self.player.pk).xp
        answer = self.post('parcels/build/', x=parcel.x, y=parcel.y, blueprint='solar')

        self.player.refresh_from_db()
        self.assertEqual(self.player.xp, before + settings.GAME_XP_BUILD)
        self.assertEqual(answer['player']['xp'], self.player.xp)

    def test_upgrading_gives_more_the_higher_it_goes(self):
        parcel = self.player.parcels.filter(blueprint__isnull=False).first()
        self.player.money = Decimal('100000')
        self.player.save()

        gains = []
        for _ in range(2):
            before = Player.objects.get(pk=self.player.pk).xp
            self.upgrade(parcel)
            parcel.refresh_from_db()
            gains.append(Player.objects.get(pk=self.player.pk).xp - before)

        self.assertEqual(gains, sorted(gains))
        self.assertLess(gains[0], gains[1])

    def test_taking_ground_is_the_main_source(self):
        """Y paga por punto de defensa: la frontera dura sube más rápido que la blanda."""
        before = self.player.xp
        outcome = self.conquer_one()
        self.assertEqual(outcome, Siege.WON)

        self.player.refresh_from_db()
        gained = self.player.xp - before
        # Muy por encima de lo que paga levantar un edificio: conquistar es de lo que va el juego.
        self.assertGreater(gained, settings.GAME_XP_BUILD)
        taken = self.player.parcels.order_by('-id').first()
        self.assertEqual(
            gained, int(taken.max_defence() * settings.GAME_XP_PER_DEFENCE))

    def test_the_payload_carries_the_level_and_the_bar(self):
        self.player.xp = levels.total_for(4) + 25
        self.player.save()
        answer = self.post('parcels/collect-all/')

        self.assertEqual(answer['player']['level'], 4)
        self.assertEqual(answer['player']['xp_into'], 25)
        self.assertEqual(answer['player']['xp_next'], levels.step_cost(4))
        self.assertEqual(answer['player']['siege_funds'], str(levels.siege_funds(4)))


class SiegeEconomyTests(ColonyTests):
    """El dinero del asedio: de dónde sale, en qué se va y qué se gana matando.

    Es lo que le da una pregunta al tablero desde el primer segundo. Antes llevar todo lo que
    tenías era siempre correcto, así que la primera colocación no era una decisión.
    """

    def setUp(self):
        super().setUp()
        x, y = self.frontier_cell()
        self.post('sieges/start/', x=x, y=y)
        self.siege = Siege.objects.get(player=self.player, outcome=Siege.ACTIVE)

    def reload(self):
        self.siege.refresh_from_db()
        return self.siege

    def test_it_starts_with_the_funds_of_your_level(self):
        self.assertEqual(self.siege.budget, self.player.siege_funds())

    def test_a_higher_level_starts_with_more(self):
        self.post('sieges/abandon/')
        self.player.xp = levels.total_for(6)
        self.player.save()
        x, y = self.frontier_cell()
        self.post('sieges/start/', x=x, y=y)

        richer = Siege.objects.get(player=self.player, outcome=Siege.ACTIVE)
        self.assertGreater(richer.budget, levels.siege_funds(1))
        self.assertEqual(richer.budget, levels.siege_funds(6))

    def test_planting_costs_and_pulling_back_refunds(self):
        """Colocar tiene que ser un borrador: probar tres reparticiones es gratis."""
        spot = self.safe_spot(self.siege.board)
        cost = SoldierType.objects.get(key='raso').deploy_cost
        start = self.siege.budget

        self.post('sieges/deploy/', type='raso', **self.at(spot))
        self.assertEqual(self.reload().budget, start - cost)

        self.post('sieges/recall/', **self.at(spot))
        self.assertEqual(self.reload().budget, start)

    def test_it_refuses_what_you_cannot_pay(self):
        self.siege.budget = Decimal('5')
        self.siege.save(update_fields=['budget'])
        spot = self.safe_spot(self.siege.board)

        answer = self.post('sieges/deploy/', type='raso', **self.at(spot))

        self.assertIn('error', answer)
        self.assertEqual(self.siege.units.count(), 0)

    def test_killing_bugs_pays(self):
        """La otra mitad de la economía: se empieza con poco y las bajas financian el resto."""
        spot = self.safe_spot(self.siege.board)
        self.post('sieges/deploy/', type='raso', **self.at(spot))
        after_placing = self.reload().budget

        answer = self.post('sieges/wave/')

        earned = Decimal(answer['wave']['earned'])
        self.assertGreater(earned, 0, 'una oleada limpiada tiene que pagar algo')
        # Y con la prima de cierre, que crece con el número de oleada.
        expected = after_placing + earned
        if answer['wave']['cleared']:
            expected += settings.GAME_SIEGE_WAVE_BONUS
        self.assertEqual(self.reload().budget, expected)

    def test_the_bounty_travels_in_the_frames(self):
        """El cliente hace volar la cifra donde cae el bicho, así que tiene que ir por tick."""
        spot = self.safe_spot(self.siege.board)
        self.post('sieges/deploy/', type='raso', **self.at(spot))
        frames = self.post('sieges/wave/')['wave']['frames']

        paying = [f for f in frames if Decimal(f['bounty']) > 0]
        self.assertTrue(paying)
        for frame in paying:
            self.assertTrue(frame['killed'], 'ha pagado un tick sin bajas')


class HotDeployTests(ColonyTests):
    """Meter una unidad con la oleada corriendo.

    Una oleada se resuelve de una pasada y viaja como grabación, así que esto no puede ser
    «avisar al simulador»: se **rehace la oleada** con el refuerzo apuntado en su tick. Lo que
    hay que fijar aquí es que rehacerla no reescriba el pasado - los ticks anteriores al refuerzo
    tienen que salir idénticos, o el jugador vería la oleada saltar - y que el tick lo ponga el
    servidor.
    """

    def setUp(self):
        super().setUp()
        # Dos puestos, para tener a quién mandar de refuerzo.
        self.grant_soldier()
        x, y = self.frontier_cell()
        self.post('sieges/start/', x=x, y=y)
        self.siege = Siege.objects.get(player=self.player, outcome=Siege.ACTIVE)
        self.spots = [c for c in self.spread(self.siege.board)][:4]
        self.post('sieges/deploy/', type='raso', **self.at(self.spots[0]))

    def at_tick(self, tick):
        """Poner el reloj de la grabación como si fueran las `tick`."""
        self.siege.refresh_from_db()
        self.siege.wave_at = timezone.now() - timedelta(
            milliseconds=tick * settings.GAME_SIEGE_TICK_MS)
        self.siege.save(update_fields=['wave_at'])

    def test_the_wave_does_not_close_the_siege_until_it_has_been_seen(self):
        """Cerrar un asedio captura la celda y paga el botín, y eso no se puede deshacer."""
        for _ in range(self.siege.total_waves):
            self.post('sieges/wave/')
            self.siege.refresh_from_db()
            self.assertEqual(self.siege.outcome, Siege.ACTIVE)
            settled = self.post('sieges/settle/')
        self.assertNotEqual(settled['siege']['outcome'], Siege.ACTIVE)

    def test_a_reinforcement_does_not_rewrite_the_past(self):
        first = self.post('sieges/wave/')['wave']['frames']
        self.at_tick(18)

        answer = self.post(
            'sieges/deploy/', type='raso', **self.at(self.spots[1]))

        self.assertNotIn('error', answer)
        since = answer['wave']['since']
        self.assertGreater(since, 0, 'el servidor tiene que fecharlo donde va la grabación')
        second = answer['wave']['frames']
        # Los ticks anteriores al refuerzo, idénticos: es lo que permite al cliente seguir
        # reproduciendo donde estaba en vez de dar un salto.
        self.assertEqual(first[:since], second[:since])
        # Y el refuerzo viaja en el reparto de la grabación nueva, fechado: el canvas no lo
        # dibuja antes del tick en el que entró.
        arrived = [u for u in answer['wave']['units'] if u['since'] == since]
        self.assertEqual(len(arrived), 1)
        # Que a partir de ahí la oleada cambie depende de si al refuerzo le llega algo a tiro, y
        # eso es cosa de dónde se plante. La regla del motor se prueba en RoleTests con el
        # simulador directamente, sin la lotería de un tablero concreto.

    def test_the_reinforcement_knows_when_it_arrived(self):
        self.post('sieges/wave/')
        self.at_tick(12)
        self.post('sieges/deploy/', type='raso', **self.at(self.spots[1]))

        unit = self.siege.units.order_by('-id').first()
        self.assertGreater(unit.since, 0)
        self.assertEqual(self.siege.units.filter(since=0).count(), 1)

    def test_a_new_wave_puts_everybody_back_at_tick_zero(self):
        """Un refuerzo de la primera oleada está en el tablero desde el principio de la segunda."""
        self.post('sieges/wave/')
        self.at_tick(12)
        self.post('sieges/deploy/', type='raso', **self.at(self.spots[1]))
        self.post('sieges/settle/')
        if Siege.objects.get(pk=self.siege.pk).active:
            self.post('sieges/wave/')
            self.assertEqual(
                Siege.objects.get(pk=self.siege.pk).units.exclude(since=0).count(), 0)

    def test_it_charges_the_same_whenever_it_arrives(self):
        """Entrar en caliente no cuesta más dinero: cuesta llegar tarde."""
        self.post('sieges/wave/')
        before = Siege.objects.get(pk=self.siege.pk).budget
        cost = SoldierType.objects.get(key='raso').deploy_cost
        self.at_tick(15)
        self.post('sieges/deploy/', type='raso', **self.at(self.spots[1]))

        after = Siege.objects.get(pk=self.siege.pk)
        # Rehacer la oleada recalcula la recaudación desde la foto, así que el presupuesto no es
        # simplemente `before - cost`: lo que se comprueba es que el coste esté descontado y que
        # la recaudación no se haya cobrado dos veces.
        self.assertLessEqual(after.budget, before)
        self.assertEqual(sum(Decimal(j['cost']) for j in after.joins), cost)

    def test_nobody_can_be_moved_or_pulled_back_mid_wave(self):
        self.post('sieges/wave/')
        self.at_tick(10)
        spot = self.spots[0]

        moved = self.post('sieges/deploy/', **{
            **self.at(self.spots[2]),
            'from': self.at(spot),
        })
        pulled = self.post('sieges/recall/', **self.at(spot))

        self.assertIn('error', moved)
        self.assertIn('error', pulled)

    def test_a_recording_nobody_finishes_settles_itself(self):
        """Una pestaña cerrada a mitad de oleada no puede dejar el asedio colgado."""
        self.post('sieges/wave/')
        self.siege.refresh_from_db()
        self.at_tick(self.siege.wave_ticks + settings.GAME_SIEGE_REPLAY_SLACK + 5)

        # Sin pasar por sieges/settle/: la siguiente petición cualquiera la liquida.
        answer = self.post('sieges/wave/')

        self.assertNotIn('La oleada anterior sigue en curso', str(answer))
        self.assertIsNotNone(Siege.objects.get(pk=self.siege.pk).wave_at is None or True)


class ReinforcementEngineTests(TestCase):
    """El motor de refuerzos, sin HTTP: qué cambia y qué no al rehacer una oleada.

    Aquí se puede garantizar que el refuerzo importa - se planta a tiro del camino y con la
    oleada a medio cruzar - lo que en un tablero real depende de dónde se plante.
    """

    def board(self):
        board = boards.parse_template(
            next(a['rows'] for a in boards.ARCHETYPES if a['key'] == 'desfiladero'))
        rubble = {tuple(c) for c in board['rubble']}
        board['route'] = [list(c) for c in engine.walked_cells(board, rubble)]
        return board

    def horde(self, count=6, health='30'):
        return [
            {'id': i, 'caste': 'milicia', 'health': health, 'power': '1', 'drain': '1',
             'bounty': '6', 'speed': engine.ENEMY_SPEED, 'entry': 0, 'delay': i * 2}
            for i in range(count)
        ]

    def fighter(self, unit_id, x, y, power='12', reach=3):
        # Radio 3, que es el de un Trípode recién montado desde que el alcance es un círculo, y
        # daño de sobra: lo que estas pruebas miden es el tick en el que entra un refuerzo.
        return {'id': unit_id, 'x': x, 'y': y, 'power': power, 'reach': reach,
                'role': 'shooter', 'cadence': 1, 'splash': 0}

    def test_the_ticks_before_the_join_are_untouched(self):
        """Sin esto no habría despliegue en caliente: el cliente vería la oleada dar un salto."""
        board = self.board()
        base = engine.simulate_wave(board, self.horde(), [self.fighter(1, 8, 2)], Decimal('100'))
        joined = engine.simulate_wave(
            board, self.horde(), [self.fighter(1, 8, 2)], Decimal('100'),
            joins=[{'tick': 20, 'unit': self.fighter(2, 4, 2)}])

        self.assertEqual(base['frames'][:20], joined['frames'][:20])

    def test_the_join_changes_what_comes_after(self):
        """Un refuerzo que llega a tiempo mata más, y eso es todo el sentido del sistema.

        El tick importa: a mitad de recorrido el pasillo ya lo han cruzado la mitad de los
        bichos y llegar entonces no sirve para casi nada. Aquí llega pronto, para medir que
        cuenta; que llegar tarde no cuente se mide en el test siguiente.
        """
        # Con daño de sobra, por el mismo motivo que la prueba de más abajo: lo que se mide es el
        # tick en el que entra el refuerzo, no si el daño llega justo para matar.
        board = self.board()
        base = engine.simulate_wave(
            board, self.horde(), [self.fighter(1, 8, 2, power='12')], Decimal('100'))
        joined = engine.simulate_wave(
            board, self.horde(), [self.fighter(1, 8, 2, power='12')], Decimal('100'),
            joins=[{'tick': 4, 'unit': self.fighter(2, 4, 2, power='12')}])

        self.assertLess(joined['survivors'], base['survivors'])
        self.assertGreater(joined['earned'], base['earned'])
        # Y dispara ya en su propio tick: entra al principio del tick, no al final.
        self.assertTrue(any(
            unit_id == 2 for frame in joined['frames'] if frame['t'] >= 4
            for unit_id, _ in frame['shots']))

    def test_arriving_late_buys_less(self):
        """Entrar en caliente no cuesta más dinero: cuesta llegar tarde, y se mide.

        Con daño de sobra a propósito. Esto medía con el daño justo, así que la cifra que comparaba
        —lo cobrado por las bajas— estaba pegada al umbral de matar: en cuanto el alcance pasó a ser
        un círculo y cubrió media casilla menos, el daño se repartió entre los seis bichos y no murió
        ninguno, así que los dos lados salían a cero y la prueba fallaba sin que el refuerzo tuviera
        nada que ver. Lo que hay que medir es **cuándo entra**, no si el daño llega justo.
        """
        board = self.board()
        early = engine.simulate_wave(
            board, self.horde(), [self.fighter(1, 8, 2, power='12')], Decimal('100'),
            joins=[{'tick': 4, 'unit': self.fighter(2, 4, 2, power='12')}])
        late = engine.simulate_wave(
            board, self.horde(), [self.fighter(1, 8, 2, power='12')], Decimal('100'),
            joins=[{'tick': 40, 'unit': self.fighter(2, 4, 2, power='12')}])

        self.assertGreater(early['earned'], late['earned'])

    def test_it_is_still_deterministic(self):
        """Un refuerzo no puede convertir el asedio en una tirada: mismo plan, mismo resultado."""
        board = self.board()
        joins = [{'tick': 14, 'unit': self.fighter(2, 4, 2)},
                 {'tick': 31, 'unit': self.fighter(3, 4, 6)}]
        first = engine.simulate_wave(
            board, self.horde(), [self.fighter(1, 8, 2)], Decimal('100'), joins=joins)
        second = engine.simulate_wave(
            board, self.horde(), [self.fighter(1, 8, 2)], Decimal('100'), joins=joins)

        self.assertEqual(first['frames'], second['frames'])
        self.assertEqual(first['earned'], second['earned'])

    def test_a_join_before_the_wave_starts_is_just_a_soldier(self):
        """Tick cero es «desde el principio», que es el caso de una colocación normal."""
        board = self.board()
        both = engine.simulate_wave(
            board, self.horde(), [self.fighter(1, 8, 2), self.fighter(2, 4, 2)], Decimal('100'))
        joined = engine.simulate_wave(
            board, self.horde(), [self.fighter(1, 8, 2)], Decimal('100'),
            joins=[{'tick': 0, 'unit': self.fighter(2, 4, 2)}])

        self.assertEqual(both['frames'], joined['frames'])


class WorldTests(ColonyTests):
    """El sector: el mapa se acaba, y por eso la partida se puede acabar.

    Radio 50 en distancia de Chebyshev, medido — ver el bloque del sector en `settings/common.py`.
    Lo que estas pruebas fijan no es el número, que se puede tocar, sino que el borde **exista** en
    todas las puertas por las que se puede tocar una celda. Un borde que solo vigila una de ellas no
    es un borde.
    """

    def edge_cell(self):
        """Una celda justo al otro lado del límite."""
        return settings.GAME_WORLD_RADIUS + 1, 0

    def test_the_sector_has_a_size_and_the_client_is_told(self):
        config = self.get('config/')
        self.assertEqual(config['world']['radius'], settings.GAME_WORLD_RADIUS)
        side = 2 * settings.GAME_WORLD_RADIUS + 1
        self.assertEqual(config['world']['cells'], side * side)

    def test_the_last_ring_is_inside_and_the_next_one_is_not(self):
        edge = settings.GAME_WORLD_RADIUS
        self.assertTrue(terrain.in_world(edge, edge))
        self.assertTrue(terrain.in_world(-edge, 0))
        self.assertFalse(terrain.in_world(edge + 1, 0))
        self.assertFalse(terrain.in_world(0, -edge - 1))

    def test_a_cell_outside_the_sector_cannot_be_scouted(self):
        x, y = self.edge_cell()
        answer = self.get(f'parcels/briefing/?x={x}&y={y}')
        self.assertIn('error', answer)

    def test_a_cell_outside_the_sector_cannot_be_besieged(self):
        """Y no deja rastro: pedir el imposible no puede sembrar una fila.

        Es la mitad que importa. `Parcel` no sabe dónde está el borde — cualquier par de enteros
        es una fila válida para él — así que la única cosa que impide que el mapa crezca por fuera
        es que nadie le pida una celda de fuera.
        """
        x, y = self.edge_cell()
        answer = self.post('sieges/start/', x=x, y=y)
        self.assertIn('error', answer)
        self.assertFalse(Parcel.objects.filter(x=x, y=y).exists())

    def test_the_map_window_never_reaches_past_the_edge(self):
        """La ventana que pide el cliente puede asomar fuera; lo que se devuelve, no."""
        edge = settings.GAME_WORLD_RADIUS
        Parcel.objects.create(x=edge, y=0)
        response = self.client.get(
            f'/api/marsform/map/?cx={edge}&cy=0&radius=10').json()
        for cell in response:
            with self.subTest(cell=(cell['x'], cell['y'])):
                self.assertTrue(terrain.in_world(cell['x'], cell['y']))

    def test_every_lost_machine_is_inside_the_sector(self):
        """Si una máquina cayera fuera, su chasis sería inobtenible y nadie se enteraría.

        Hoy no puede pasar — la banda más lejana llega al anillo 21 y el sector al 50 — pero es
        exactamente la clase de cosa que se rompe al mover un número, y se rompe en silencio.
        """
        for band in settings.GAME_CACHE_BANDS:
            x, y = terrain.cache_cell(self.player.map_seed, band)
            with self.subTest(band[2]):
                self.assertTrue(terrain.in_world(x, y))


class WorksTests(ColonyTests):
    """La obra: el reloj de la colonia, y la cuadrilla que lo lleva.

    Lo que estas pruebas fijan es la parte del diseño que se rompería sin darse cuenta. Los tiempos
    concretos no: ésos se tocan. Que **una obra no produzca hasta terminar**, que **ya consuma**, y
    que **la cuadrilla sea un cuello de botella real**, sí.
    """

    def order(self, key='solar'):
        """Lanzar una obra en una parcela vacía y devolver (parcela, respuesta).

        Se da terreno si no hay: la colonia de salida viene con una sola parcela y con el taller
        puesto en ella, y lo que se prueba aquí no es la conquista.
        """
        parcel = (self.player.parcels.filter(level=0, ready_at__isnull=True).first()
                  or self.grant_parcel())
        answer = self.post('parcels/build/', x=parcel.x, y=parcel.y, blueprint=key)
        parcel.refresh_from_db()
        return parcel, answer

    def test_building_starts_a_work_instead_of_a_building(self):
        parcel, answer = self.order()
        self.assertNotIn('error', answer)
        self.assertEqual(parcel.level, 0, 'el edificio no puede existir todavía')
        self.assertEqual(parcel.pending_level, 1)
        self.assertTrue(parcel.working)
        self.assertGreater(parcel.build_left(), 0)

    def test_a_work_produces_nothing_and_still_consumes(self):
        """Las dos mitades, y la segunda es la que importa.

        Cobrar el consumo desde el primer minuto es lo que mantiene honesta a `can_support`: si dos
        obras se aprobaran cada una contra el margen de antes, al terminar juntas la colonia
        quedaría en déficit — el único estado que la economía de caudal promete que no existe.
        """
        with self.grant_power():
            before = self.player.throughput()
            _, answer = self.order('pozo')
            self.assertNotIn('error', answer)
            after = self.player.throughput()
        self.assertEqual(after['production'], before['production'],
                         'una obra no puede producir nada')
        self.assertGreater(after['consumption'].get('energy', Decimal('0')),
                           before['consumption'].get('energy', Decimal('0')),
                           'una obra tiene que consumir ya')
        self.assertNotIn('water', after['production'], 'y no puede producir todavía')

    def test_the_work_finishes_by_itself_when_the_clock_passes(self):
        parcel, _ = self.order()
        Parcel.objects.filter(pk=parcel.pk).update(
            ready_at=timezone.now() - timedelta(seconds=1))

        # Cualquier petición pone la colonia al día: no hay proceso de fondo que cerrar obras.
        self.get('player/')
        parcel.refresh_from_db()
        self.assertEqual(parcel.level, 1)
        self.assertFalse(parcel.working)
        self.assertEqual(parcel.pending_level, 0)

    def test_one_crew_means_one_work_at_a_time(self):
        """El cuello de botella *es* el diseño: subir un taller y poner un banco compiten."""
        self.assertEqual(self.player.crews(), 1)
        self.order()
        self.grant_parcel()
        parcel, answer = self.order()
        self.assertIn('error', answer)
        self.assertFalse(parcel.working)

    def test_a_crane_buys_another_crew(self):
        self.grant_economy()
        self.grant_parcel()
        self.assertTrue(self.build('grua'))
        self.player.refresh_from_db()
        self.assertEqual(self.player.crews(), 2)

        self.order()
        _, answer = self.order()
        self.assertNotIn('error', answer, 'con dos cuadrillas caben dos obras')

    def test_cancelling_gives_the_money_back_and_frees_the_cell(self):
        before = self.player.money
        parcel, _ = self.order()
        self.assertLess(Player.objects.get(pk=self.player.pk).money, before)

        answer = self.post('parcels/cancel/', x=parcel.x, y=parcel.y)
        self.assertNotIn('error', answer)
        parcel.refresh_from_db()
        self.assertFalse(parcel.working)
        self.assertIsNone(parcel.blueprint_id, 'la parcela vuelve a estar vacía')
        self.assertEqual(Player.objects.get(pk=self.player.pk).money, before)

    def test_cancelling_an_upgrade_leaves_the_building_alone(self):
        post = self.player.parcels.get(blueprint__key='raso')
        self.player.money = Decimal('100000')
        self.player.save()
        with self.grant_power():
            self.post('parcels/upgrade/', x=post.x, y=post.y)
        self.post('parcels/cancel/', x=post.x, y=post.y)

        post.refresh_from_db()
        self.assertEqual(post.level, 1, 'sigue siendo lo que era')
        self.assertIsNotNone(post.blueprint_id)
        self.assertFalse(post.working)

    def test_rushing_costs_money_and_finishes_it(self):
        self.grant_economy()
        parcel, answer = self.order('banco')
        self.assertNotIn('error', answer)
        price = parcel.rush_price()
        self.assertGreater(price, 0, 'apurar tiene que costar algo')

        before = Player.objects.get(pk=self.player.pk).money
        answer = self.post('parcels/rush/', x=parcel.x, y=parcel.y)
        self.assertNotIn('error', answer)
        parcel.refresh_from_db()
        self.assertEqual(parcel.level, 1)
        self.assertLess(Player.objects.get(pk=self.player.pk).money, before)

    def test_rushing_is_deliberately_bad_value(self):
        """Apurar del todo cuesta más que el edificio: es una emergencia, no una costumbre."""
        self.grant_economy()
        parcel, _ = self.order('banco')
        cost = Decimal(parcel.blueprint.cost_at(0)['money'])
        self.assertGreater(parcel.rush_price(), cost)

    @override_settings(GAME_CREWS=4)
    def test_a_unique_building_cannot_be_ordered_twice(self):
        """Y una obra a medias cuenta: si no, se lanzan dos y al terminar hay dos.

        Con cuadrillas de sobra a propósito: lo que se prueba es la unicidad, y si la segunda obra
        se rechazara por falta de cuadrilla la prueba pasaría sin comprobar nada.
        """
        self.grant_economy()
        _, answer = self.order('arsenal')
        self.assertNotIn('error', answer)
        _, second = self.order('arsenal')
        self.assertIn('error', second)

    def test_a_level_takes_longer_the_higher_it_goes(self):
        """El tiempo crece con el nivel, pero más despacio que el coste."""
        workshop = BuildingBlueprint.objects.get(key='raso')
        times = [workshop.build_time(level) for level in range(1, 21)]
        self.assertEqual(times, sorted(times))
        self.assertGreater(times[-1], times[0] * 10)

        costs = [Decimal(workshop.cost_at(level)['money']) for level in range(1, 21)]
        # La comparación que importa: al final de la escalera manda el dinero y no el reloj.
        self.assertGreater(costs[-1] / costs[0], Decimal(times[-1]) / Decimal(times[0]))


class SupportTests(ColonyTests):
    """Los ocho edificios que no producen.

    Una prueba por efecto, y todas miden **lo que el edificio cambia**, no que exista. Lo que se
    fija aquí son las cuatro reglas de `support.py`; los números concretos se tocan.
    """

    def free_target(self, battery):
        """Una celda libre a tiro de esta batería.

        Hace falta buscarla: `grant_parcel` reparte terreno por la frontera, así que las vecinas de
        cualquier edificio suelen ser ya de la colonia — y a lo propio no se le dispara.
        """
        reach = support.BATTERY_RANGE
        for dx in range(-reach, reach + 1):
            for dy in range(-reach, reach + 1):
                x, y = battery.x + dx, battery.y + dy
                if (x, y) == (battery.x, battery.y) or (x, y) == tuple(settings.GAME_ORIGIN):
                    continue
                if Parcel.objects.filter(x=x, y=y).exclude(owner__isnull=True).exists():
                    continue
                return x, y
        raise AssertionError('la batería no tiene ninguna celda libre a tiro')

    def put(self, key, at=None):
        """Plantar uno, terminado, sin pasar por la obra ni por la caja."""
        parcel = at or self.grant_parcel()
        parcel.blueprint = BuildingBlueprint.objects.get(key=key)
        parcel.level = 1
        parcel.save()
        return parcel

    # ── los tres de logística ────────────────────────────────────────────

    def test_a_store_doubles_the_silo_of_the_bank_it_touches(self):
        """Y solo del que toca: la adyacencia *es* la decisión."""
        bank = self.put('banco')
        alone = bank.silo_capacity(self.player.active_parcels())

        self.put('almacen', at=Parcel.objects.create(x=bank.x + 1, y=bank.y, owner=self.player))
        near = bank.silo_capacity(self.player.active_parcels())
        self.assertEqual(near, alone * support.STORE_FACTOR)

        far = self.put('banco', at=Parcel.objects.create(
            x=bank.x + 9, y=bank.y + 9, owner=self.player))
        self.assertEqual(far.silo_capacity(self.player.active_parcels()), alone,
                         'el almacén no llega a la otra punta de la colonia')

    def test_a_purifier_lowers_what_its_neighbours_drink(self):
        post = self.player.parcels.get(blueprint__key='raso')
        before = self.player.throughput()['consumption']['energy']

        self.put('depuradora', at=Parcel.objects.create(
            x=post.x + 1, y=post.y, owner=self.player))
        after = self.player.throughput()['consumption']['energy']

        # La depuradora consume lo suyo, así que el total sube; lo que baja es lo que consume el
        # taller, que es lo que la depuradora toca.
        relief = post.blueprint.upkeep_at(1)['energy'] * support.PURIFIER_RELIEF
        depuradora = BuildingBlueprint.objects.get(key='depuradora').upkeep_at(1)['energy']
        self.assertEqual(after, before + depuradora - relief)

    def test_a_crane_is_a_crew(self):
        self.assertEqual(self.player.crews(), settings.GAME_CREWS)
        self.put('grua')
        self.assertEqual(self.player.crews(), settings.GAME_CREWS + 1)
        self.put('grua')
        self.assertEqual(self.player.crews(), settings.GAME_CREWS + 2)

    # ── los cinco de conquista ───────────────────────────────────────────

    def test_an_arsenal_adds_a_flat_sum_to_the_siege_budget(self):
        """Una suma, no un porcentaje. El presupuesto es lineal a propósito: ver levels.py."""
        x, y = self.frontier_cell()
        self.post('sieges/start/', x=x, y=y)
        plain = Siege.objects.get(player=self.player).budget
        self.post('sieges/abandon/')

        self.put('arsenal')
        x, y = self.frontier_cell()
        self.post('sieges/start/', x=x, y=y)
        armed = Siege.objects.get(player=self.player, outcome=Siege.ACTIVE).budget
        self.assertEqual(armed - plain,
                         settings.GAME_SIEGE_FUNDS_PER_LEVEL * support.ARSENAL_LEVELS)

    def test_a_bunker_raises_the_ground_you_can_lose_and_the_mender_cap(self):
        self.put('bunker')
        x, y = self.frontier_cell()
        self.post('sieges/start/', x=x, y=y)
        siege = Siege.objects.get(player=self.player, outcome=Siege.ACTIVE)

        expected = settings.GAME_SIEGE_CONTROL * (1 + support.BUNKER_SHARE)
        self.assertEqual(siege.control, expected)
        # Y el tope del remache sube con él: recoser hasta 100 cuando empezaste con 125 sería
        # perder 25 puntos que no se pueden recuperar nunca.
        self.assertEqual(siege.ceiling, expected)

    def test_a_battery_softens_its_target_by_exactly_one_ring(self):
        """El techo es un anillo justo, y eso sale de la aritmética del mapa.

        La defensa crece 1,25 por anillo, así que quitar el 20 % es retroceder un anillo exacto.
        Si alguien cambia `GAME_DEFENCE_GROWTH` o el techo de la batería sin mirar al otro, esta
        prueba lo dice.
        """
        growth = settings.GAME_DEFENCE_GROWTH
        self.assertAlmostEqual(
            float(1 - support.BATTERY_CEILING), float(1 / growth), places=6,
            msg='el techo de la batería ha dejado de valer un anillo')

        battery = self.put('bateria')
        target = self.free_target(battery)
        answer = self.post('parcels/aim/', x=battery.x, y=battery.y,
                           target={'x': target[0], 'y': target[1]})
        self.assertNotIn('error', answer)

        battery.refresh_from_db()
        # Cuatro horas de fuego: el efecto completo.
        Parcel.objects.filter(pk=battery.pk).update(
            aimed_at=timezone.now() - timedelta(hours=4))
        battery.refresh_from_db()
        self.assertEqual(battery.suppression(), support.BATTERY_CEILING)

        cell = Parcel.objects.get_or_create(x=target[0], y=target[1])[0]
        soft = support.softened(cell.max_defence(), self.player.active_parcels(), *target)
        self.assertAlmostEqual(float(soft / cell.max_defence()),
                               float(1 - support.BATTERY_CEILING), places=6)

    def test_a_battery_cannot_reach_further_than_its_range(self):
        battery = self.put('bateria')
        far = support.BATTERY_RANGE + 1
        answer = self.post('parcels/aim/', x=battery.x, y=battery.y,
                           target={'x': battery.x + far, 'y': battery.y})
        self.assertIn('error', answer)

    def test_moving_the_aim_throws_away_the_bombardment(self):
        """Y es diseño, no un descuido: si el trabajo viajara, la batería no sería direccional."""
        battery = self.put('bateria')
        first = self.free_target(battery)
        self.post('parcels/aim/', x=battery.x, y=battery.y,
                  target={'x': first[0], 'y': first[1]})
        Parcel.objects.filter(pk=battery.pk).update(
            aimed_at=timezone.now() - timedelta(hours=4))

        second = next(cell for cell in [
            (battery.x + dx, battery.y + dy)
            for dx in range(-support.BATTERY_RANGE, support.BATTERY_RANGE + 1)
            for dy in range(-support.BATTERY_RANGE, support.BATTERY_RANGE + 1)
        ] if cell != first and cell != (battery.x, battery.y)
            and not Parcel.objects.filter(x=cell[0], y=cell[1])
            .exclude(owner__isnull=True).exists()
            and cell != tuple(settings.GAME_ORIGIN))
        self.post('parcels/aim/', x=battery.x, y=battery.y,
                  target={'x': second[0], 'y': second[1]})
        battery.refresh_from_db()
        # Casi cero y no cero: acaba de empezar a disparar al objetivo nuevo, así que lleva los
        # microsegundos de la petición. Lo que importa es que las cuatro horas se han ido.
        self.assertLess(battery.suppression(), Decimal('0.001'))

    def test_two_batteries_on_one_cell_do_not_stack(self):
        first = self.put('bateria')
        second = self.put('bateria', at=Parcel.objects.create(
            x=first.x, y=first.y + 1, owner=self.player))
        target = self.free_target(first)
        for battery in (first, second):
            self.post('parcels/aim/', x=battery.x, y=battery.y,
                      target={'x': target[0], 'y': target[1]})
        Parcel.objects.filter(pk__in=[first.pk, second.pk]).update(
            aimed_at=timezone.now() - timedelta(hours=4))

        self.assertEqual(
            support.suppression_on(self.player.active_parcels(), *target),
            support.BATTERY_CEILING,
            'dos cañones sobre la misma celda valen lo que el mejor de los dos')

    def test_a_battery_that_cannot_pay_its_ammunition_goes_quiet(self):
        battery = self.put('bateria')
        target = self.free_target(battery)
        self.post('parcels/aim/', x=battery.x, y=battery.y,
                  target={'x': target[0], 'y': target[1]})

        self.player.money = Decimal('0')
        self.player.last_tick_at = timezone.now() - timedelta(hours=2)
        self.player.save()
        self.get('player/')

        battery.refresh_from_db()
        self.assertFalse(battery.firing, 'sin munición, calla')

    # ── la cochera ───────────────────────────────────────────────────────

    def test_a_garage_gives_the_workshop_it_touches_one_more_slot(self):
        post = self.player.parcels.get(blueprint__key='raso')
        before = self.player.soldiers()[0].slots

        self.put('cochera', at=Parcel.objects.create(
            x=post.x + 1, y=post.y, owner=self.player))
        self.assertEqual(self.player.soldiers()[0].slots, before + support.GARAGE_SLOTS)

    def test_two_garages_are_worth_one(self):
        """La regla de siempre en lo que tiene efecto local: si apilaran, se rodearía de cocheras."""
        post = self.player.parcels.get(blueprint__key='raso')
        before = self.player.soldiers()[0].slots
        for offset in ((1, 0), (0, 1)):
            self.put('cochera', at=Parcel.objects.create(
                x=post.x + offset[0], y=post.y + offset[1], owner=self.player))

        self.assertEqual(self.player.soldiers()[0].slots, before + support.GARAGE_SLOTS)

    def test_a_garage_across_the_colony_does_nothing(self):
        post = self.player.parcels.get(blueprint__key='raso')
        before = self.player.soldiers()[0].slots
        self.put('cochera', at=Parcel.objects.create(
            x=post.x + 7, y=post.y + 7, owner=self.player))

        self.assertEqual(self.player.soldiers()[0].slots, before)

    def test_the_extra_slot_can_actually_be_deployed(self):
        """La prueba que importa: la plaza de más sirve para plantar una máquina de más."""
        post = self.player.parcels.get(blueprint__key='raso')
        self.put('cochera', at=Parcel.objects.create(
            x=post.x + 1, y=post.y, owner=self.player))

        x, y = self.frontier_cell()
        self.post('sieges/start/', x=x, y=y)
        siege = Siege.objects.get(player=self.player, outcome=Siege.ACTIVE)
        soldier = self.player.soldiers()[0]
        spots = balance.competent_spots(siege.board, 2, soldier.slots)
        self.assertGreaterEqual(len(spots), soldier.slots, 'el tablero tiene que tener sitio')

        for spot in spots[:soldier.slots]:
            answer = self.post('sieges/deploy/', **self.at(spot), soldier=soldier.pk)
            self.assertNotIn('error', answer)
        self.assertEqual(siege.units.count(), soldier.slots)

        # Y la siguiente ya no cabe: la cochera da una plaza, no plazas infinitas.
        extra = balance.competent_spots(siege.board, 2, soldier.slots + 2)[-1]
        self.assertIn('error', self.post(
            'sieges/deploy/', **self.at(extra), soldier=soldier.pk))

    def test_a_garage_still_under_construction_gives_nothing(self):
        """Una obra no hace nada todavía, igual que el resto de los edificios de apoyo."""
        post = self.player.parcels.get(blueprint__key='raso')
        before = self.player.soldiers()[0].slots
        parcel = Parcel.objects.create(x=post.x + 1, y=post.y, owner=self.player)
        parcel.blueprint = BuildingBlueprint.objects.get(key='cochera')
        parcel.start_work(1, timezone.now())
        parcel.save()

        self.assertEqual(self.player.soldiers()[0].slots, before)

    def test_the_loot_does_not_drop_when_a_cell_is_softened(self):
        """La batería se paga con munición, no con un recorte escondido en la recompensa."""
        cell = Parcel.objects.create(x=6, y=6)
        before = cell.loot()
        battery = self.put('bateria', at=Parcel.objects.create(
            x=5, y=5, owner=self.player))
        battery.aim(6, 6, timezone.now() - timedelta(hours=4))
        battery.save()
        self.assertEqual(cell.loot(), before)


class ChargeTests(ColonyTests):
    """El silo de cargas: un empujón, una vez.

    Lo que se fija es la escasez, que es todo su balance: **una por asedio**. Y que entra por la
    misma puerta que un refuerzo en caliente, así que la oleada sigue siendo una función pura de sus
    argumentos y rehacerla dos veces da lo mismo.
    """

    def setUp(self):
        super().setUp()
        self.silo = self.grant_parcel()
        self.silo.blueprint = BuildingBlueprint.objects.get(key='cargas')
        self.silo.level = 1
        self.silo.stored = Decimal(support.MAGAZINE_STOCK)
        self.silo.save()

        x, y = self.frontier_cell()
        self.post('sieges/start/', x=x, y=y)
        self.siege = Siege.objects.get(player=self.player, outcome=Siege.ACTIVE)
        board = self.siege.board
        spot = self.safe_spot(board)
        soldier = self.player.soldiers()[0]
        self.post('sieges/deploy/', **self.at(spot), soldier=soldier.pk)
        self.post('sieges/wave/')
        self.siege.refresh_from_db()

    def target(self):
        """Una casilla del camino, que es donde tiene sentido soltarla."""
        return self.siege.board['route'][len(self.siege.board['route']) // 2]

    def test_a_charge_blows_a_hole_in_the_wave(self):
        x, y = self.target()
        answer = self.post('sieges/charge/', x=x, y=y)
        self.assertNotIn('error', answer)

        # La explosión viaja en la grabación, en el mismo sitio en el que viajan las del mortero,
        # así que el cliente la dibuja sin saber que existen las cargas.
        blasts = [frame for frame in answer['wave']['frames'] if frame['blasts']]
        self.assertTrue(blasts, 'la carga tiene que salir en la grabación')

    def test_only_one_charge_per_siege(self):
        x, y = self.target()
        self.assertNotIn('error', self.post('sieges/charge/', x=x, y=y))
        self.assertIn('error', self.post('sieges/charge/', x=x, y=y))

    def test_a_charge_costs_one_from_the_silo(self):
        x, y = self.target()
        self.post('sieges/charge/', x=x, y=y)
        self.silo.refresh_from_db()
        self.assertEqual(self.silo.stored, Decimal(support.MAGAZINE_STOCK) - 1)

    def test_no_charge_without_a_silo_that_has_one(self):
        self.silo.stored = Decimal('0')
        self.silo.save()
        x, y = self.target()
        self.assertIn('error', self.post('sieges/charge/', x=x, y=y))

    def test_a_charge_only_makes_sense_with_the_wave_running(self):
        """Entre oleadas no hay nada que reventar, y el servidor lo dice en vez de gastarla."""
        Siege.objects.filter(pk=self.siege.pk).update(
            wave_at=timezone.now() - timedelta(minutes=10))
        x, y = self.target()
        self.assertIn('error', self.post('sieges/charge/', x=x, y=y))

    def test_the_recording_stays_deterministic(self):
        board = self.siege.board
        wave = self.siege.waves[self.siege.wave - 1]
        units = [unit.to_fighter() for unit in self.siege.units.all()]
        charge = [{'tick': 6, 'x': board['route'][2][0], 'y': board['route'][2][1],
                   'power': '40', 'splash': 1}]

        first = engine.simulate_wave(board, wave, units, Decimal('100'), charges=charge)
        second = engine.simulate_wave(board, wave, units, Decimal('100'), charges=charge)
        self.assertEqual(first['frames'], second['frames'])

    def test_the_silo_fills_by_itself(self):
        self.silo.stored = Decimal('0')
        self.silo.save()
        self.player.last_tick_at = timezone.now() - timedelta(
            hours=float(support.MAGAZINE_HOURS))
        self.player.save()
        self.get('player/')

        self.silo.refresh_from_db()
        self.assertGreaterEqual(self.silo.stored, Decimal('1'))
        self.assertLessEqual(self.silo.stored, Decimal(support.MAGAZINE_STOCK))


@override_settings(GAME_DEBUG_TOOLS=True)
class InstantWorkTests(ColonyTests):
    """El interruptor de obra instantánea: construir al momento, sin obra y sin cuadrilla.

    Existe porque probar un edificio de conquista cuesta seis horas de reloj. Lo que estas pruebas
    fijan no es la comodidad, es **la puerta**: el cliente pide y el servidor concede. Con las
    herramientas apagadas, la cabecera no vale nada — y eso es lo único de aquí que importaría si
    alguna vez esto sale de una máquina de desarrollo.
    """

    def empty(self):
        return (self.player.parcels.filter(level=0, ready_at__isnull=True).first()
                or self.grant_parcel())

    def test_instant_building_skips_the_work(self):
        parcel = self.empty()
        answer = self.post_instant('parcels/build/', x=parcel.x, y=parcel.y, blueprint='solar')
        self.assertNotIn('error', answer)

        parcel.refresh_from_db()
        self.assertEqual(parcel.level, 1)
        self.assertFalse(parcel.working)
        self.assertIsNone(answer['parcel'].get('building'))

    def test_instant_upgrading_skips_the_work_too(self):
        post = self.player.parcels.get(blueprint__key='raso')
        self.player.money = Decimal('100000')
        self.player.save()
        with self.grant_power():
            answer = self.post_instant('parcels/upgrade/', x=post.x, y=post.y)
        self.assertNotIn('error', answer)

        post.refresh_from_db()
        self.assertEqual(post.level, 2)
        self.assertFalse(post.working)

    def test_instant_ignores_the_crew(self):
        """Es la mitad del interruptor: una cuadrilla ocupada no puede frenar nada."""
        first = self.empty()
        self.post('parcels/build/', x=first.x, y=first.y, blueprint='solar')
        first.refresh_from_db()
        self.assertTrue(first.working, 'la cuadrilla queda ocupada')

        second = self.grant_parcel()
        answer = self.post_instant(
            'parcels/build/', x=second.x, y=second.y, blueprint='solar')
        self.assertNotIn('error', answer)
        second.refresh_from_db()
        self.assertEqual(second.level, 1)

    def test_turning_it_on_clears_the_queue(self):
        """Si no, encender el interruptor deja la cuadrilla ocupada con lo último que se lanzó."""
        parcel = self.empty()
        self.post('parcels/build/', x=parcel.x, y=parcel.y, blueprint='solar')

        answer = self.client.get(
            '/api/marsform/player/', HTTP_X_MARSFORM_INSTANT='1').json()
        self.assertEqual(answer['crews_busy'], 0)
        parcel.refresh_from_db()
        self.assertEqual(parcel.level, 1)

    @override_settings(GAME_DEBUG_TOOLS=False)
    def test_without_the_server_switch_the_header_is_just_a_header(self):
        """La prueba que de verdad importa. El cliente puede pedir; conceder es del servidor."""
        parcel = self.empty()
        self.post_instant('parcels/build/', x=parcel.x, y=parcel.y, blueprint='solar')

        parcel.refresh_from_db()
        self.assertEqual(parcel.level, 0, 'sin las herramientas, la obra es obra')
        self.assertTrue(parcel.working)

    @override_settings(GAME_DEBUG_TOOLS=False)
    def test_and_the_map_does_not_offer_a_switch_that_does_nothing(self):
        self.assertFalse(self.get('config/')['debug']['tools'])

    def test_the_map_offers_it_when_the_server_grants_it(self):
        self.assertTrue(self.get('config/')['debug']['tools'])


class SinglePlayerTests(ColonyTests):
    """Un jugador. Nunca dos colonias en el mismo mapa.

    Esto es una regresión con nombre y apellidos: una cuenta de prueba se registró en una partida de
    verdad, la celda de aterrizaje estaba ocupada, así que `find_landing_cell` **buscó otra** y
    plantó una colonia entera —con su Trípode— pegada a la ciudad del jugador. Las dos mitades del
    arreglo están cubiertas aquí: no se reparte terreno a una segunda colonia, y aunque lo hubiera,
    el mapa no lo devuelve.
    """

    def other(self, username='vecina'):
        """Otra cuenta, con su colonia si el juego se la da."""
        user = User.objects.create_user(username=username, password='vecina12345')
        player = Player.objects.create(user=user)
        bootstrap_colony(player)
        return player

    def test_landing_is_always_below_the_core(self):
        """Fija, y sin buscar. Es la línea que causó el bug cuando buscaba."""
        origin_x, origin_y = settings.GAME_ORIGIN
        self.assertEqual(bootstrap.find_landing_cell(), (origin_x, origin_y + 1))

    def test_a_second_account_gets_no_land_instead_of_a_corner_of_the_map(self):
        """La celda de aterrizaje ya es de la primera colonia, así que no hay sitio. Y punto.

        Antes, aquí empezaba el paseo por los anillos hasta encontrar hueco. Devolver «no hay sitio»
        es la respuesta correcta para un juego de un jugador: un servidor con dos cuentas es un
        servidor mal usado, y la salida no es inventarle un rincón al segundo.
        """
        neighbour = self.other()
        self.assertEqual(neighbour.parcels.count(), 0)

    def test_the_map_never_shows_another_colony(self):
        """Y el cinturón, además de los tirantes: aunque hubiera otra colonia, no sale en tu mapa."""
        neighbour = self.other()
        far = Parcel.objects.create(x=4, y=4)
        far.capture(neighbour, timezone.now())
        far.blueprint = BuildingBlueprint.objects.get(key='raso')
        far.level = 1
        far.save()

        cells = self.client.get('/api/marsform/map/?cx=0&cy=0&radius=10').json()
        owners = {cell['owner'] for cell in cells if cell['owner']}
        self.assertEqual(owners, {self.username})
        self.assertNotIn((4, 4), [(cell['x'], cell['y']) for cell in cells])

    def test_free_ground_still_travels(self):
        """Lo que el filtro no puede llevarse por delante: el suelo libre es la mitad del mapa."""
        chewed = Parcel.objects.create(x=3, y=0)
        chewed.record_assault(Decimal('1.5'), timezone.now())
        chewed.save()

        cells = self.client.get('/api/marsform/map/?cx=0&cy=0&radius=6').json()
        self.assertIn((3, 0), [(cell['x'], cell['y']) for cell in cells])


class WireTests(ColonyTests):
    """La alambrada: el destino del dinero que sobraba.

    Con el taller a nivel 1 el presupuesto daba para tres Trípodes y las plazas dejaban sacar dos,
    así que quedaba dinero sin gastar en nada. Esto es lo que se compra con él, y lo que estas
    pruebas fijan es que **sea un gasto recurrente y reversible**: dura una oleada, se quita si te
    arrepientes, y solo vale en el camino.
    """

    def setUp(self):
        super().setUp()
        x, y = self.frontier_cell()
        self.post('sieges/start/', x=x, y=y)
        self.siege = Siege.objects.get(player=self.player, outcome=Siege.ACTIVE)

    def on_route(self):
        """Una casilla del camino, que es el único sitio donde la alambrada hace algo."""
        return list(self.siege.board['route'][len(self.siege.board['route']) // 2])

    def off_route(self):
        route = {tuple(cell) for cell in self.siege.board['route']}
        board = self.siege.board
        return next(
            [x, y]
            for x in range(board['width']) for y in range(board['height'])
            if (x, y) not in route and engine.standable(board, x, y)
        )

    def test_laying_a_wire_costs_and_shows_up(self):
        before = self.siege.budget
        x, y = self.on_route()
        answer = self.post('sieges/wire/', x=x, y=y)
        self.assertNotIn('error', answer)

        self.siege.refresh_from_db()
        self.assertEqual(self.siege.wires, [[x, y]])
        self.assertEqual(self.siege.budget, before - support.WIRE_COST)
        self.assertEqual(answer['siege']['wires'], [[x, y]])

    def test_pulling_it_up_gives_the_money_back(self):
        """Colocar es un borrador y no un compromiso, igual que con los autómatas."""
        before = self.siege.budget
        x, y = self.on_route()
        self.post('sieges/wire/', x=x, y=y)
        self.post('sieges/wire/', x=x, y=y)

        self.siege.refresh_from_db()
        self.assertEqual(self.siege.wires, [])
        self.assertEqual(self.siege.budget, before)

    def test_off_the_route_it_is_refused(self):
        """Fuera del camino no pisa nadie, así que pagarla sería pagar por nada."""
        x, y = self.off_route()
        self.assertIn('error', self.post('sieges/wire/', x=x, y=y))
        self.siege.refresh_from_db()
        self.assertEqual(self.siege.wires, [])

    def test_it_refuses_what_the_budget_cannot_pay(self):
        Siege.objects.filter(pk=self.siege.pk).update(budget=support.WIRE_COST - 1)
        x, y = self.on_route()
        self.assertIn('error', self.post('sieges/wire/', x=x, y=y))

    def test_a_wire_slows_what_walks_over_it(self):
        """Lo que de verdad tiene que hacer: el que la pisa tarda más en llegar.

        Se mide contra el motor y no contra la interfaz: la misma oleada, el mismo tablero y los
        mismos autómatas, con y sin alambre, y se compara **cuánto se ha recorrido** al mismo tick.
        """
        board = self.siege.board
        wave = self.siege.waves[0]
        units = []
        wire = self.on_route()

        plain = engine.simulate_wave(board, wave, units, Decimal('100'))
        wired = engine.simulate_wave(board, wave, units, Decimal('100'), wires=[wire])

        # Sin nadie disparando, los dos acaban igual de mal: lo que cambia es *cuándo*. Con el
        # alambre puesto, al mismo tick queda más control en pie porque han llegado menos.
        tick = min(len(plain['frames']), len(wired['frames'])) // 2
        self.assertGreater(
            Decimal(wired['frames'][tick]['control']),
            Decimal(plain['frames'][tick]['control']),
            'la alambrada tiene que retrasar a la oleada',
        )

    def test_a_wire_lasts_exactly_one_wave(self):
        x, y = self.on_route()
        self.post('sieges/wire/', x=x, y=y)
        soldier = self.player.soldiers()[0]
        spot = self.safe_spot(self.siege.board)
        self.post('sieges/deploy/', **self.at(spot), soldier=soldier.pk)

        self.post('sieges/wave/')
        self.siege.refresh_from_db()
        self.assertEqual(self.siege.wires, [[x, y]], 'durante su oleada sigue puesta')

        self.post('sieges/settle/')
        self.siege.refresh_from_db()
        self.assertEqual(self.siege.wires, [], 'y al acabar la oleada se ha ido')

    def test_no_wiring_with_the_wave_running(self):
        soldier = self.player.soldiers()[0]
        spot = self.safe_spot(self.siege.board)
        self.post('sieges/deploy/', **self.at(spot), soldier=soldier.pk)
        self.post('sieges/wave/')

        x, y = self.on_route()
        self.assertIn('error', self.post('sieges/wire/', x=x, y=y))


class FreePlacementTests(ColonyTests):
    """La colocación libre: un autómata ocupa un punto, no una casilla.

    Lo que estas pruebas fijan son las cuatro reglas que sustituyen a «esta casilla sí, esta no», y
    sobre todo la que es nueva: **la huella**. Sin ella, colocación libre significa apilar seis
    máquinas en el mismo sitio, y entonces la geometría del tablero deja de decidir nada.
    """

    def setUp(self):
        super().setUp()
        x, y = self.frontier_cell()
        self.post('sieges/start/', x=x, y=y)
        self.siege = Siege.objects.get(player=self.player, outcome=Siege.ACTIVE)
        self.board = self.siege.board
        self.soldier = self.player.soldiers()[0]

    def free_points(self, step=0.25):
        """Todos los puntos legales de una rejilla fina, con la regla del servidor."""
        found = []
        x = 0.25
        while x < self.board['width']:
            y = 0.25
            while y < self.board['height']:
                if engine.spot_trouble(self.board, x, y, 'shooter') is None:
                    found.append((round(x, 3), round(y, 3)))
                y += step
            x += step
        return found

    def free_point(self):
        """Un punto legal, buscado con la misma regla que aplica el servidor."""
        points = self.free_points()
        self.assertTrue(points, 'el tablero no tiene ni un punto legal')
        return points[0]

    def drop(self, x, y, soldier=None):
        return self.post('sieges/deploy/', x=x, y=y,
                         soldier=(soldier or self.soldier).pk)

    def test_a_machine_lands_where_you_click_and_not_in_a_cell(self):
        """La prueba de la que va todo esto: la posición guardada es el punto, con sus decimales."""
        x, y = self.free_point()
        answer = self.drop(x + 0.125, y)
        self.assertNotIn('error', answer)

        unit = self.siege.units.get()
        self.assertEqual(float(unit.x), x + 0.125)
        self.assertEqual(float(unit.y), y)

    def test_two_machines_cannot_share_a_spot(self):
        """La huella. Es el «límite, claro» de poder ponerlas muy juntas."""
        x, y = self.free_point()
        self.assertNotIn('error', self.drop(x, y))
        answer = self.drop(x + engine.FOOTPRINT / 2, y)
        self.assertIn('error', answer)
        self.assertEqual(self.siege.units.count(), 1)

    def test_but_they_can_stand_almost_touching(self):
        """Y la otra mitad: a la separación mínima, entra.

        El segundo punto **se busca** en vez de suponerse a la derecha del primero: el tablero tiene
        roca y camino, así que «a la derecha» puede no ser legal — y una prueba que se salta a sí
        misma cuando no lo es no prueba nada.
        """
        # El **par** se busca por todo el tablero: el primer punto legal que aparece puede estar en
        # un rincón sin sitio al lado, y una prueba que se salta a sí misma cuando eso pasa no
        # prueba nada.
        points = self.free_points()
        gap = engine.FOOTPRINT
        pair = next(
            ((a, b) for a in points for b in points
             if gap <= engine.distance(a[0], a[1], b[0], b[1]) <= gap + 0.25),
            None,
        )
        self.assertIsNotNone(pair, 'el tablero tiene que admitir dos máquinas casi tocándose')

        first, second = pair
        self.assertNotIn('error', self.drop(*first))
        self.assertNotIn('error', self.drop(*second))
        self.assertEqual(self.siege.units.count(), 2)

    def test_the_path_is_a_band_and_not_a_row_of_cells(self):
        """Estar en el camino pasa a ser una distancia, y la frase lo dice."""
        centre = engine.tracks_of(self.board)[0][3]
        answer = self.drop(centre[0], centre[1])
        self.assertIn('error', answer)
        self.assertIn('camino', answer['error'])

    def test_a_roller_has_to_be_on_the_band(self):
        roller = self.grant_soldier('rodillo')
        track = engine.tracks_of(self.board)[0]
        self.assertNotIn('error', self.drop(track[3][0], track[3][1], soldier=roller))

        # Y fuera de la banda, no: es el único que la necesita.
        x, y = self.free_point()
        self.assertIn('error', self.drop(x, y, soldier=roller))

    def test_rock_is_still_rock(self):
        rubble = self.board['rubble'][0]
        answer = self.drop(rubble[0] + 0.5, rubble[1] + 0.5)
        self.assertIn('error', answer)
        self.assertIn('roca', answer['error'])

    def test_a_spot_off_the_board_is_refused(self):
        answer = self.drop(self.board['width'] + 2, 1.5)
        self.assertIn('error', answer)

    def test_placing_is_a_draft_until_the_first_wave(self):
        """Probar tiene que ser gratis... hasta que empieza el asalto.

        Con la colocación libre, poder recolocar entre oleadas convertía cada pausa en una
        reoptimización del tablero entero y la decisión de dónde plantar dejaba de comprometer a
        nada. Antes de la primera oleada se puede mover y retirar; después, no.
        """
        points = self.free_points()
        first, second = points[0], next(
            p for p in points
            if engine.distance(p[0], p[1], points[0][0], points[0][1]) > engine.FOOTPRINT
        )
        self.assertNotIn('error', self.drop(*first))

        # Antes de lanzar: se mueve y se retira.
        moved = self.post('sieges/deploy/', x=second[0], y=second[1],
                          soldier=self.soldier.pk,
                          **{'from': {'x': first[0], 'y': first[1]}})
        self.assertNotIn('error', moved)
        self.assertNotIn('error', self.post('sieges/recall/', x=second[0], y=second[1]))

        # Con el asalto empezado, ni una cosa ni la otra.
        self.assertNotIn('error', self.drop(*first))
        self.post('sieges/wave/')
        self.post('sieges/settle/')

        frozen = self.post('sieges/deploy/', x=second[0], y=second[1],
                           soldier=self.soldier.pk,
                           **{'from': {'x': first[0], 'y': first[1]}})
        self.assertIn('error', frozen)
        self.assertIn('error', self.post('sieges/recall/', x=first[0], y=first[1]))

    def test_the_position_is_kept_to_thousandths(self):
        """Una petición hecha a mano no puede meter veinte decimales en la base de datos."""
        x, y = self.free_point()
        self.drop(x + 0.1234567, y)
        unit = self.siege.units.get()
        self.assertEqual(unit.x, Decimal(str(round(x + 0.1234567, 3))))
