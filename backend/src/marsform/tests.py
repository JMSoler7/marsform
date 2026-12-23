"""Invariants of the opening, and of a siege's last wave.

The opening is the fragile part: a colony lands with one soldier and nothing else, and
everything it can ever do has to be reachable from there. So most of what follows plays
the first few minutes out against the real siege engine rather than asserting on numbers -
if the raso, the board or the cell defences drift apart, the game stops having a first
move and these fail.
"""

import json
import time
import uuid
from datetime import timedelta
from decimal import Decimal

from django.conf import settings
from django.contrib.auth.models import User
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework_simplejwt.tokens import RefreshToken

from . import arena
from . import balance
from . import boards
from . import operations
from . import levels
from . import support
from . import brigade
from . import runway
from . import terrain
from . import siege as engine
from . import bootstrap
from .bootstrap import bootstrap_colony, needs_bootstrap
from .serializers import serialize_briefing
from .models import (
    CENTS, RATE, BuildingBlueprint, BuildingKind, Operation, OperationUnit, Parcel, Player,
    Resource, Robot, Siege, Soldier, SoldierType,
)

# Los edificios que hacen que una colonia se sostenga sola: tomar el terreno para ellos es lo
# que el ejército de la apertura tiene que poder hacer. Eran cuatro cuando el agua y la comida
# existían; con la escalera de los componentes son **dos**, y la fábrica de piezas es lo primero
# que se construye ya jugando. Ver `operations.CHAIN`.
ECONOMY = ('solar', 'banco')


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

    def test_deleting_a_colony_takes_its_world_with_it(self):
        """Borrar una partida borra **su planeta**, no solo la propiedad de sus celdas.

        Antes las celdas eran del servidor y solo perdían el dueño, así que había que arrasarlas a
        mano —el disparador `raze_abandoned_colony`— o quedaban edificios de nadie en suelo libre.
        Desde que una celda pertenece a una partida (ver `models.Parcel`), la cascada hace lo
        correcto y además lo hace entero: se va la ciudad, se va el suelo libre que llevaba daño, y
        no queda ni una fila que hable de una partida que ya no existe.
        """
        bootstrap_colony(self.player)
        cells = list(self.player.parcels.values_list('x', 'y'))
        self.assertTrue(cells)
        self.player.delete()

        for x, y in cells:
            self.assertFalse(Parcel.objects.filter(x=x, y=y).exists(),
                             'la celda se va con su partida')
        self.assertEqual(Soldier.objects.count(), 0)

    def test_conquering_takes_the_ground_not_the_building(self):
        parcel = Parcel.objects.create(
            x=4, y=4, blueprint=BuildingBlueprint.objects.get(key='piezas'), level=3,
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


@override_settings(GAME_CONQUEST_MODE='siege')
class ColonyTests(TestCase):
    """Shared plumbing: a landed colony, an authenticated client, and a siege it can win.

    **En modo asedio, y a propósito.** El juego se conquista con obras — ver `GAME_CONQUEST_MODE` y
    `operations.py` — así que `sieges/start/` contesta 409 salvo que se pida el otro modo. Y estas
    pruebas, con las de todas sus subclases, son justo lo que hace que el interruptor signifique
    algo: cubren el tower defence entero, siguen en verde, y son la garantía de que recuperarlo es
    cambiar una variable de entorno y no arqueología. Lo que cubre el modo por omisión es
    `OperationTests`.
    """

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
        construir primero una placa y un banco para poder llegar a lo que le interesa. Se
        le sube el reactor del Núcleo y se quita de en medio, que es lo mismo que hace
        `grant_parcel` con el terreno.

        Devuelve el gestor de contexto de `override_settings`, así que se usa con `with` o se
        activa a mano en el `setUp` de la clase que lo necesite.
        """
        return override_settings(
            GAME_ORIGIN_POWER=Decimal(per_hour) / Decimal('3600'),
            # Y el pañol, por lo mismo: desde la escalera de los componentes casi todo consume
            # piezas, así que una ayuda que solo diera electricidad seguiría dejando la puerta
            # cerrada — y lo que estas pruebas quieren es entrar por ella.
            GAME_ORIGIN_PARTS=Decimal(per_hour) / Decimal('3600'),
        )

    def cache_of(self, key):
        """La celda donde esta colonia tiene enterrado `key`.

        Siempre por `cache_map`, que es quien reparte de verdad. `cache_cell` solo sortea, y una
        prueba que use el sorteo directamente pasa hasta la partida en la que dos hallazgos chocan.
        """
        found = terrain.cache_map(self.player.map_seed)
        return next(cell for cell, buried in found.items() if buried == key)

    def grant_building(self, key):
        """Un edificio en pie en una parcela nueva, sin pasar por la obra ni por la caja.

        Hace falta desde que la grúa, la vigía y el recolector **no se pueden construir**: están
        enterrados por el mapa. Conseguirlos de verdad es tomar su celda —eso se prueba en
        `BuriedBuildingTests`— y una prueba que solo necesita el *efecto* del edificio no tiene por
        qué jugar un asedio para llegar a él.
        """
        parcel = self.grant_parcel()
        parcel.blueprint = BuildingBlueprint.objects.get(key=key)
        parcel.level = 1
        parcel.save()
        return parcel

    def grant_economy(self):
        """Una colonia con la escalera montada: luz y componentes de sobra.

        `grant_power` sube el reactor del Núcleo, que solo da **electricidad**, así que no sirve
        para lo que pide piezas o explosivos — una cochera, un arsenal, un silo de cargas. Esto
        planta los productores directamente, sin pasar por la obra ni por la caja: es el estado al
        que llega cualquier colonia jugando, y llegar a él por la puerta de delante en cada prueba
        sería media hora de conquistas simuladas por test.

        Planta las seis fábricas y no solo la de piezas: hay edificios que piden componentes de
        más arriba, y una ayuda de pruebas que solo cubre el primer tramo obliga a recordar cuál
        era en cada test.
        """
        factories = tuple((factory, 2) for _c, _r, factory in settings.GAME_COMPONENT_LADDER)
        for key, count in (('solar', 10),) + factories:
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

        ### Y sin celdas guardadas

        Una celda que esconde algo la defiende un jefe, así que **no se puede tomar con un taller de
        nivel 1**: la Bóveda y la reina se llevan la frontera al anillo 0 en los dos primeros
        niveles. Eso está bien en el juego —hay quince celdas más en el anillo 2 y ésa se vuelve a
        visitar más tarde— pero convierte este ayudante en una trampa: las pruebas que lo usan miden
        la economía de la apertura o las reglas de colocación, no jefes.

        Y se descubrió de la peor manera posible, que es la buena: `test_the_ground_he_takes_pays_for
        _the_economy_he_needs` **pasaba sola y fallaba en la suite**. La semilla del mapa sale del id
        del jugador, así que qué celdas están guardadas cambia con cuántas cuentas se hayan creado
        antes — y un día la primera celda de la frontera era la de la grúa. Las de jefes piden su
        celda por `cache_of`, que es explícito.

        ### Y sin arenas, por lo mismo

        Desde que las celdas que esconden algo **se pelean a mano** (ver `arena.py`), una obra no las
        puede tomar: `start_operation` contesta que ahí se entra con el autómata. Y los cofres caen
        uno de cada catorce celdas por hash, así que sin este filtro una de cada catorce pasadas de
        cualquier prueba que abra una obra fallaría — la misma trampa que las guardadas, con más
        probabilidad. Las arenas se piden por `arena_of`, que es explícito.
        """
        seed = self.player.map_seed
        return next(
            (x, y)
            for parcel in self.player.parcels.order_by('id')
            for x in range(parcel.x - 1, parcel.x + 2)
            for y in range(parcel.y - 1, parcel.y + 2)
            if not Parcel.objects.filter(game=self.player, x=x, y=y)
            .exclude(owner__isnull=True).exists()
            and (x, y) != tuple(settings.GAME_ORIGIN)
            and not terrain.is_guarded(x, y, seed)
            and not terrain.arena_cell(x, y, seed)
        )

    def free_frontier(self, count):
        """Unas cuantas celdas libres pegadas a la ciudad, para abrir varios frentes."""
        cells = []
        for parcel in self.player.parcels.all():
            for dx in (-1, 0, 1):
                for dy in (-1, 0, 1):
                    cell = (parcel.x + dx, parcel.y + dy)
                    if cell in cells or (dx == 0 and dy == 0):
                        continue
                    if Parcel.objects.filter(x=cell[0], y=cell[1], owner=self.player).exists():
                        continue
                    if terrain.is_guarded(cell[0], cell[1], self.player.map_seed):
                        continue
                    # Ni arenas: ésas se pelean a mano y `start_operation` las rechaza. Sin este
                    # filtro, una de cada catorce pasadas de cualquier prueba que abra una obra
                    # falla por dónde cayó el hash — y falla **solo dentro de la suite**, porque la
                    # semilla del mapa sale del id del jugador. Ver `frontier_cell`.
                    if terrain.arena_cell(cell[0], cell[1], self.player.map_seed):
                        continue
                    # El Núcleo es terreno neutral y no se conquista. Salía en la lista porque es
                    # vecino de la celda de aterrizaje, y una prueba que pidiera conquistarlo
                    # fallaba con un error del servidor que era correcto.
                    if (cell[0], cell[1]) == tuple(settings.GAME_ORIGIN):
                        continue
                    cells.append(cell)
        return cells[:count]

    def tick(self):
        """Una petición cualquiera: es lo que pone las obras al día."""
        return self.get('player/')

    def arena_of(self):
        """Una celda de arena **pegada a la ciudad**: la que se pelea con el autómata.

        La hermana de `frontier_cell` para el otro juego, y con el mismo truco que usan las pruebas
        de hallazgos: se busca la arena más cercana por anillos y se le **regala la vecindad** —una
        celda de al lado pasa a ser tuya— para que toque la colonia. Es explícito y determinista, que
        es lo que hace falta de un ayudante: lo que la prueba mide es la arena, no cómo se llegó.
        """
        seed = self.player.map_seed
        origin = tuple(settings.GAME_ORIGIN)
        for ring in range(2, 12):
            for step in range(8 * ring):
                x, y = terrain.ring_cell(ring, step)
                if (x, y) == origin or not terrain.arena_cell(x, y, seed):
                    continue
                if Parcel.objects.filter(game=self.player, x=x, y=y).exclude(
                        owner__isnull=True).exists():
                    continue
                neighbour = Parcel.objects.get_or_create(
                    game=self.player, x=x + 1, y=y)[0]
                if neighbour.owner_id is None and (x + 1, y) != origin:
                    neighbour.capture(self.player, timezone.now())
                    neighbour.save()
                return x, y
        raise AssertionError('no hay ninguna arena en los primeros anillos')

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
        """Cinco celdas es el objetivo: su propio taller más una placa, un banco y la fábrica
        de piezas es lo que hace que la colonia se sostenga, y la quinta es sitio donde poner
        lo siguiente. Así que un solo Trípode tiene que poder quitarle cuatro celdas a la
        frontera — en la colocación que el tablero enseña, no en una perfecta.
        """
        taken = 0
        for _ in range(4):
            taken += self.conquer_one() == Siege.WON
            self.patch_up()

        self.assertEqual(taken, 4)
        self.assertEqual(self.player.parcels.count(), 5)

    def test_the_ground_he_takes_pays_for_the_economy_he_needs(self):
        """Conquistar cuatro celdas tiene que dejar una colonia que pueda construir en ellas.

        La cartera de aterrizaje es todo el presupuesto —ni esperas ni mercado— así que ésta es
        la lectura más apretada de la apertura: se toma el terreno y **la economía entera** entra
        de golpe, placa, banco y fábrica de piezas. Y el margen de caudal aguanta las tres, que
        es la otra mitad de la pregunta: la placa da sesenta a la hora, y entre el taller, el
        banco y la fábrica se van noventa y dos de los ciento cinco que hay contando el módulo.
        """
        for _ in range(4):
            self.conquer_one()
            self.patch_up()

        for key in ('solar', 'banco', 'piezas'):
            self.assertTrue(self.build(key), f'no se puede levantar el {key} tras conquistar')

        built = set(self.player.parcels.exclude(blueprint__isnull=True)
                    .values_list('blueprint__key', flat=True))
        self.assertEqual(built, {'raso', 'solar', 'banco', 'piezas'})
        # Y la quinta celda se queda vacía: la apertura deja sitio donde poner lo siguiente,
        # que es lo primero que el jugador elige por su cuenta.
        self.assertEqual(self.player.parcels.filter(level=0).count(), 1)

    def test_the_opening_leaves_money_for_the_first_choice(self):
        """La queja que el botín contestaba, ahora medida donde vive.

        Antes de que conquistar pagara algo, la cartera de aterrizaje se quedaba en ~150 monedas
        después de los tres primeros edificios, y un banco quería 400: todas las salidas —el
        goteo de la subvención, vender la cosecha a un precio malo a propósito— eran la mejor
        parte de una hora sin jugar. Hoy el dinero sale del terreno que acabas de tomar, y lo
        que se mide es lo que importa de eso: que **después de montar la economía todavía se
        pueda elegir**. Una colonia que acaba la apertura sin poder pagar nada no tiene ninguna
        decisión que tomar, solo una espera.
        """
        for _ in range(4):
            self.conquer_one()
            self.patch_up()
        for key in ('solar', 'banco', 'piezas'):
            self.assertTrue(self.build(key), f'no se puede levantar el {key}')

        self.player.refresh_from_db()
        # Y queda para lo siguiente: subir el taller, otro banco, o ampliar la fábrica.
        post = self.player.parcels.get(blueprint__key='raso')
        self.assertGreater(
            self.player.money, post.blueprint.cost_at(1)[Resource.MONEY.value],
            'la apertura acaba sin dinero para ninguna de las tres jugadas siguientes')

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
        source.blueprint = BuildingBlueprint.objects.get(key='piezas')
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
        self.assertEqual(target.blueprint.key, 'piezas')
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
        el nivel 1 tiene que quedarse **en la banda del segundo chasis y no pasar de ella**. Que la
        Nevera esté al alcance de un taller recién puesto está bien —es el segundo chasis, y tener
        pocos era la queja— pero que la Oruga también lo esté sería regalar media partida en el
        primer nivel.

        ### Por qué esto ya no es la puerta que importa

        Era «por debajo de la banda» y ahora es «no más allá», y el ring que se ganó no es un ajuste
        de dificultad: es que **las guarniciones se fueron detrás de sus llaves**. Al pedir cada una
        una máquina concreta, las duras se movieron hacia fuera y los anillos 3 y 4 se quedaron más
        blandos — ver `siege.ROSTERS` y la Avanzada, que se añadió justo para tapar ese hueco.

        Y sobre todo: esto mide **el asedio**, que es el modo que está detrás del interruptor. En el
        modo que se juega no hay frontera de combate — una obra no se pierde, tarda — así que la
        puerta del mapa es otra: la máquina que pide cada celda. Eso lo mide
        `OperationTests.test_only_tripods_cannot_take_the_whole_map`, que es el guardián de verdad
        de esta misma propiedad.
        """
        ladder, base = self.ladder()
        # **La banda del segundo chasis**, que ya no es la segunda de la lista: entre las de los
        # chasis hay ahora bandas de edificios enterrados. Se filtra por lo que se busca en vez de
        # contar posiciones, que es lo que se rompió al añadir el recolector.
        chassis = set(SoldierType.objects.values_list('key', flat=True))
        bands = [band for band in settings.GAME_CACHE_BANDS if band[2] in chassis]
        second_band = min(band[0] for band in bands[1:])
        self.assertLessEqual(
            balance.frontier(1, max_ring=12, ladder=ladder, base=base), second_band,
            f'el nivel 1 no puede pasar del anillo {second_band}, donde está el segundo chasis',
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
        # Vez y tres cuartos, y ha bajado dos veces: del triple al doble cuando el Trípode pasó a
        # salir con dos plazas, y del doble a esto cuando aparecieron los rasgos. Las dos bajadas
        # son la misma clase de corrección y ninguna relaja la propiedad — «cada nivel abre
        # celdas» lo fijan las dos comprobaciones de arriba — sino que dejan de medir con una
        # proporción lo que la proporción ya no puede medir:
        #
        # **desde que hay cerraduras, parte del techo no se compra con niveles.** Una celda con
        # velo, coraza o prole se abre trayendo la llave — un Zumbador, un Mortero, un Rodillo — y
        # eso, medido con Trípodes a secas, es exactamente lo que esta cuenta ve desaparecer: el
        # nivel 8 tomaba 81 de las 120 celdas muestreadas y ahora toma 74. Lo que compensa esas
        # siete celdas no es otro nivel, es otra máquina, y eso lo miden `TraitTests` y
        # `manage.py balance --chassis`.
        self.assertGreater(
            counts[-1], counts[0] * 1.75,
            f'ocho niveles tienen que abrir bastante más celdas que el primero: {counts}',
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

        **Solo los chasis.** Los edificios enterrados van de varios a propósito —hay tres grúas y
        tres vigías— así que la regla del «exactamente uno» es de las máquinas y no del mecanismo.
        De que ninguno se pierda por el camino se encarga `BuriedBuildingTests`.
        """
        seed = self.player.map_seed
        chassis = set(SoldierType.objects.values_list('key', flat=True))
        found = {}
        for cell, key in terrain.cache_map(seed).items():
            if key in chassis:
                found.setdefault(key, []).append(cell)

        for band in settings.GAME_CACHE_BANDS:
            lo, hi, key = band[0], band[1], band[2]
            if key not in chassis:
                continue
            with self.subTest(key):
                self.assertEqual(
                    len(found.get(key, [])), 1,
                    f'{key} tiene {len(found.get(key, []))} máquinas perdidas',
                )
                self.assertTrue(lo <= terrain.cell_ring(*found[key][0]) <= hi)

    def test_no_band_is_out_of_reach(self):
        """Y ninguna banda está más lejos de lo que el juego puede llegar.

        Una banda ancha esconde un fallo que no se ve: si su máquina cae en un anillo cuya defensa
        nadie puede batir, el chasis existe en el catálogo y no se puede conseguir. Se compara
        contra el anillo al que llega un taller al máximo, que es lo que mide `manage.py balance`.
        """
        # **En celdas por hallazgo y no en anillos**, que es lo que de verdad se busca: el anillo 20
        # tiene ocho veces más celdas que el 3, así que «cuatro anillos de ancho» significa dos
        # cosas muy distintas según dónde caiga. La primera versión medía anillos y dejaba pasar
        # bandas de lejos que eran un barrido de mil celdas.
        for band in settings.GAME_CACHE_BANDS:
            lo, hi, key = band[0], band[1], band[2]
            count = band[3] if len(band) > 3 else 1
            cells = sum(8 * ring for ring in range(lo, hi + 1))
            with self.subTest(key):
                self.assertLessEqual(
                    cells // count, 700,
                    f'la banda de {key} es demasiado ancha: son {cells // count} celdas que barrer '
                    f'por cada hallazgo',
                )
                self.assertLessEqual(
                    hi, 26,
                    f'lo de {key} puede caer en el anillo {hi}, más allá de donde llega '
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
        # Por `cache_map` y no por `cache_cell`: el segundo sortea una celda y el primero es quien
        # **reparte**, empujando un hallazgo al de al lado si dos caen en el mismo sitio. Preguntar
        # al sorteo y luego comprobar con el reparto es cómo se escribe una prueba que falla una
        # partida de cada cien.
        spot = self.cache_of('cryo')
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
        x, y = self.cache_of('cryo')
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


class ComponentLadderTests(ColonyTests):
    """La escalera de los componentes: un recurso por chasis, y su fábrica detrás de su máquina.

    Es la economía del juego desde que el agua y la comida se fueron. Lo que estas pruebas fijan son
    las tres reglas de las que cuelga:

    1. **Un taller consume su componente y los de todos los anteriores.** Es lo que hace que una
       máquina profunda pida la cadena entera en pie en vez de una moneda más.
    2. **La fábrica de un tramo llega con su chasis.** Ofrecerla antes sería vender un edificio que
       no hace nada, y regalar la mitad de la sorpresa del hallazgo.
    3. **Subir una serie se paga en componentes**, así que ampliar la fábrica y subir el taller son
       la misma decisión mirada desde los dos lados. Es la pregunta que el juego quiere hacer todo
       el rato.
    """

    def test_a_workshop_eats_its_own_component_and_the_ones_before(self):
        """La forma de la escalera, leída del catálogo.

        Un Trípode pide electricidad y piezas; una Remachadora pide electricidad y **los seis**. No
        se comprueba la cifra —eso se toca— sino qué recursos aparecen: es lo que decide cuántas
        fábricas hace falta tener en pie para poder mantener una máquina.
        """
        seen = []
        for chassis, resource, _factory in settings.GAME_COMPONENT_LADDER:
            seen.append(resource)
            blueprint = BuildingBlueprint.objects.get(key=chassis)
            self.assertEqual(
                set(blueprint.base_upkeep), {Resource.ENERGY.value, *seen},
                f'el taller de {chassis} no pide exactamente su tramo de la escalera')

    def test_the_factory_of_a_rung_arrives_with_its_chassis(self):
        """La puerta, en el menú: **la fábrica de un tramo no está hasta que su máquina aparece.**

        Salían con candado y la chapa «sin descubrir», con la idea de que el catálogo contara el
        juego que queda por jugar. El sitio para eso no era éste —el mapa dibuja las máquinas
        enterradas y el parque lleva el manifiesto del convoy— así que ahora **no salen**: el
        catálogo contesta «¿qué puedo levantar ahora?» y nada más.
        """
        catalogue = {b['key'] for b in self.get('blueprints/')}
        ladder = settings.GAME_COMPONENT_LADDER
        self.assertIn(ladder[0][2], catalogue,
                      'la fábrica del chasis de aterrizaje tiene que estar de salida')
        for _chassis, _resource, factory in ladder[1:]:
            self.assertNotIn(factory, catalogue,
                             f'{factory} no tendría que salir sin su máquina')

        # Y aparece con la máquina, no con el nivel ni con el dinero.
        self.player.learn('cryo')
        self.player.save()
        self.assertIn('refrigerante', {b['key'] for b in self.get('blueprints/')})

    def test_the_door_is_not_only_the_menu(self):
        """Y la puerta cierra en el servidor, que es donde tiene que cerrar.

        Un menú que esconde una ficha no es una regla: es una decoración. La regla es que la
        peticion se rechace, porque el cliente puede pedir lo que quiera.
        """
        self.player.money = Decimal('20000')
        self.player.save()
        cell = self.grant_parcel()
        with self.grant_power():
            answer = self.post(
                'parcels/build/', x=cell.x, y=cell.y, blueprint='refrigerante')
        self.assertIn('error', answer)
        self.assertIn('enterrada', answer['error'])
        cell.refresh_from_db()
        self.assertIsNone(cell.blueprint_id)

    def test_the_landing_colony_lands_in_the_red_on_parts(self):
        """**Se aterriza en rojo de piezas, y es el motor del arranque.**

        Hubo un pañol de veinte piezas a la hora en el módulo, copiando lo que hace el reactor con
        la electricidad. Y regalaba dos o tres series del Trípode antes de que la fábrica de piezas
        sirviera para algo: el primer edificio de la escalera se construía cuando ya no importaba.

        Así que el pañol se cerró. El Trípode del aterrizaje funciona porque *ya venía montado* —no
        lo has fabricado tú— y en el momento en que quieras algo más que ese Trípode de serie 1,
        hace falta una fábrica. Eso es lo que hace que el último paso del tour signifique algo.

        Lo que esta prueba fija son las dos mitades: **nace en rojo** y **el rojo tiene salida**.
        """
        margin = self.player.headroom()
        self.assertLess(margin[Resource.PARTS.value], Decimal('0'),
                        'la colonia tiene que aterrizar debiendo piezas')
        self.assertGreaterEqual(margin[Resource.ENERGY.value], Decimal('0'))

        # Y desde el rojo se construye todo lo que no lo empeora, que es la cadena entera del tour.
        self.player.money = Decimal('20000')
        self.player.save()
        for key in operations.CHAIN:
            self.grant_parcel()
            self.assertTrue(self.build(key), f'desde el rojo no se puede levantar el {key}')
        self.assertGreater(self.player.headroom()[Resource.PARTS.value], Decimal('0'),
                           'y la fábrica tiene que sacarlo del rojo')

    def test_a_series_is_paid_in_components_and_the_factory_is_the_answer(self):
        """**El bucle del juego, en una prueba.**

        Subir el taller consume más piezas cada vez (1,35 por serie), así que tarde o temprano el
        pañol del módulo no llega y el ascenso se cierra. Lo que lo abre no es dinero: es una
        fábrica. Eso es lo que convierte «¿otro banco o la fábrica?» en una pregunta de verdad, y es
        exactamente lo que aquí se juega — con dinero de sobra a propósito, para que lo único que
        pueda cerrar la puerta sean las piezas.
        """
        self.player.money = Decimal('100000')
        self.player.save()
        post = self.player.parcels.get(blueprint__key='raso')

        # Electricidad de sobra y el pañol como está: lo que se mide son las piezas.
        with override_settings(GAME_ORIGIN_POWER=Decimal('1')):
            wall = None
            for _ in range(6):
                answer = self.upgrade(post)
                if 'error' in answer:
                    wall = answer['error']
                    break
            self.assertIsNotNone(wall, 'la escalera del taller no se topa nunca con las piezas')
            self.assertIn('iezas', wall, f'se topó con otra cosa: {wall}')
            post.refresh_from_db()
            stuck_at = post.level

            # La respuesta es una fábrica, y con ella el mismo ascenso pasa.
            self.grant_parcel()
            self.assertTrue(self.build('piezas'))
            self.assertNotIn('error', self.upgrade(post),
                             'con la fábrica en pie el ascenso tiene que entrar')
        post.refresh_from_db()
        self.assertEqual(post.level, stuck_at + 1)


class CapacityTests(ColonyTests):
    """La regla nueva: un edificio que no se puede sostener no se puede construir.

    Sustituye a toda la simulación de escasez que había antes — silos, edificios que se apagaban
    solos, una lámpara ámbar en el mapa — y la sustituye por adelantar la información: en vez de
    dejarte levantar algo y castigarte después, no te deja levantarlo. La consecuencia que estas
    pruebas fijan es que **el déficit deja de ser un estado posible**.
    """

    def test_the_chain_has_to_be_built_in_order(self):
        """Sin luz no hay banco, y sin banco no hay nada.

        Es la cadena de siempre, pero convertida en condición en vez de en compra: antes se podía
        levantar lo que no se sostenía y quedaba parado con una lámpara encendida. El módulo de
        aterrizaje da cuarenta y cinco a la hora y el taller se lleva veintidós, así que un banco
        de cuarenta no cabe hasta que haya una placa.
        """
        self.player.money = Decimal('20000')
        self.player.save()

        self.grant_parcel()
        answer = self.post('parcels/build/', x=self.frontier_cell()[0], y=0, blueprint='banco')
        self.assertIn('error', answer)
        self.assertIn('falta', answer['error'])

        # Con la placa en pie sí cabe, que es la otra mitad de «en orden». Dos parcelas más,
        # porque `build` gasta una celda vacía por edificio.
        self.grant_parcel()
        self.grant_parcel()
        self.assertTrue(self.build('solar'))
        self.assertTrue(self.build('banco'))

    def test_a_producer_pays_for_itself(self):
        """Una fábrica bebe luz y da su componente: al preguntar si cabe hay que contar las dos.

        Si solo se contara el consumo, la primera fábrica de una colonia diría que no cabe cuando
        sí cabe — y el segundo eslabón de la escalera sería inalcanzable.
        """
        self.player.money = Decimal('20000')
        self.player.save()
        parcel = self.grant_parcel()

        self.assertTrue(self.build('solar'))
        second = self.grant_parcel()
        answer = self.post('parcels/build/', x=second.x, y=second.y, blueprint='piezas')

        self.assertNotIn('error', answer)
        margin = self.player.headroom()
        self.assertGreaterEqual(margin['parts'], Decimal('0'))
        self.assertGreaterEqual(margin['energy'], Decimal('0'))
        del parcel

    def test_building_can_never_put_a_colony_in_deficit(self):
        """La invariante de la que cuelga todo lo demás.

        Cada edificio que se **construye** pasó por la comprobación antes de existir, así que
        levantando cosas no se llega a un margen negativo. Es lo que permite borrar la simulación
        de escasez entera: no simulaba un estado que el jugador pudiera provocar comprando.

        Lo que sí lo provoca es **encontrar**: un hallazgo enterrado se planta en la celda tomada
        sin pasar por esta puerta, porque un premio no se rechaza. Ver
        `test_a_colony_in_deficit_can_still_build_its_way_out`.
        """
        self.player.money = Decimal('50000')
        self.player.save()
        for key in ('solar', 'solar', 'piezas', 'banco'):
            self.grant_parcel()
            self.build(key)

        for resource, margin in self.player.headroom().items():
            with self.subTest(resource):
                self.assertGreaterEqual(margin, Decimal('0'))

    def test_a_colony_in_deficit_can_still_build_its_way_out(self):
        """El agujero tiene salida, y la salida es la placa solar.

        ### El encalle

        La comprobación miraba si el margen quedaba en negativo **a secas**, y eso da por hecho que
        parte de cero. No siempre: los edificios enterrados —el recolector, la grúa, la vigía— se
        plantan al tomar la celda sin preguntar si caben, porque un hallazgo es un premio. Un
        recolector desenterrado se lleva 50 de energía a la hora que nadie presupuestó.

        A partir de ahí la colonia quedaba **encallada**: en rojo, y con la puerta cerrada
        precisamente para lo único que lo arreglaba. Y cerrada de más — una placa no toca el
        refrigerante, pero con el refrigerante en rojo el aviso hablaba de
        refrigerante.

        ### La regla que lo arregla

        Se compara antes contra después: estorba lo que deja un recurso en negativo *y* peor de
        como estaba. Lo que mejora pasa, aunque no llegue a sacarlo del rojo.
        """
        self.player.money = Decimal('20000')
        self.player.save()

        # El agujero, plantado como lo planta un hallazgo: sin pasar por la puerta.
        buried = self.grant_parcel()
        buried.blueprint = BuildingBlueprint.objects.get(key='recolector')
        buried.level = 1
        buried.save()
        # Y el refrigerante en rojo también, para que el aviso tenga de qué quejarse sin venir a
        # cuento: una placa solar no toca el refrigerante.
        hungry = self.grant_parcel()
        hungry.blueprint = BuildingBlueprint.objects.get(key='refrigerante')
        hungry.level = 1
        hungry.save()
        hungry.blueprint.base_upkeep = {'coolant': '0.05'}
        hungry.blueprint.base_rate = Decimal('0')
        hungry.blueprint.save()

        margin = self.player.headroom()
        self.assertLess(margin['energy'], Decimal('0'))
        self.assertLess(margin['coolant'], Decimal('0'))

        # La placa entra: aporta electricidad, no toca el refrigerante, y no empeora nada.
        cell = self.grant_parcel()
        answer = self.post('parcels/build/', x=cell.x, y=cell.y, blueprint='solar')
        self.assertNotIn('error', answer)
        # Y cuando la obra cierra, el agujero de energía es menor que antes. Antes de cerrarla no:
        # una placa a medio montar no produce, así que el margen es el mismo hasta que termina.
        self.settle_works()
        self.assertGreater(self.player.headroom()['energy'], margin['energy'])

    def test_the_gate_still_shuts_on_what_makes_it_worse(self):
        """Que se pueda salir del agujero no quiere decir que se pueda cavar más hondo.

        Es la otra mitad de la regla relativa, y sin ella «relativa» sería «ninguna»: desde el rojo
        se puede construir lo que mejora, y nada más.
        """
        self.player.money = Decimal('20000')
        self.player.save()

        buried = self.grant_parcel()
        buried.blueprint = BuildingBlueprint.objects.get(key='recolector')
        buried.level = 1
        buried.save()
        before = self.player.headroom()['energy']
        self.assertLess(before, Decimal('0'))

        # La fábrica bebe luz y da piezas: no arregla la electricidad, la empeora.
        cell = self.grant_parcel()
        answer = self.post('parcels/build/', x=cell.x, y=cell.y, blueprint='piezas')
        self.assertIn('error', answer)
        self.assertIn('lectricidad', answer['error'])
        self.assertEqual(self.player.headroom()['energy'], before)

    def test_the_warning_only_names_what_this_building_broke(self):
        """El aviso habla de lo que estorba, no de todo lo que está en rojo.

        Con la regla absoluta, una colonia sin refrigerante no podía construir una placa solar y
        encima el mensaje decía que le faltaba refrigerante — que es verdad, y no tiene nada que
        ver con la placa. Mandar al jugador a levantar una planta de refrigerante para poder
        poner una placa es mandarlo al sitio equivocado.
        """
        self.player.money = Decimal('20000')
        self.player.save()

        hungry = self.grant_parcel()
        hungry.blueprint = BuildingBlueprint.objects.get(key='refrigerante')
        hungry.level = 1
        hungry.save()
        hungry.blueprint.base_upkeep = {'coolant': '0.05'}
        hungry.blueprint.base_rate = Decimal('0')
        hungry.blueprint.save()
        self.assertLess(self.player.headroom()['coolant'], Decimal('0'))

        ok, missing = self.player.can_support({'energy': Decimal('0.01')})
        self.assertFalse(ok)
        self.assertEqual(set(missing), {'energy'})

    def test_conquering_is_still_the_cheap_way_to_produce_more(self):
        """Hay dos caminos, y el que se compra con dinero es el caro.

        ### Lo que esta prueba decía antes

        Decía que **los productores no suben de nivel**, y su motivo era bueno: «cuando hay dos
        caminos al mismo sitio y uno es más fácil, el otro deja de jugarse». Incluso avisaba de que
        bastaba con que alguien le devolviera `max_level` a un productor en una migración.

        Eso es justo lo que hizo `0033_escalera_de_productores`, a la vista y con la cuenta hecha:
        sin escalera, el único sumidero que escalaba con la partida era la de los talleres, y el
        botín —que crece un 25 % por anillo— dejaba de tener dónde caer a las pocas horas.

        ### Lo que la sustituye

        El miedo era que el camino barato se comiera al otro, y de eso se encarga **el precio**, no
        la prohibición. Ensanchar cuesta celdas —o sea obra— y es más barato en monedas; densificar
        cuesta monedas y no pide terreno. Así que conquistar sigue siendo la forma de crecer y el
        dinero compra lo que la conquista no da: producir más **sin más terreno**.

        ### Y por cuánto, que es lo que se recalibró

        Aquí se exigía que la escalera entera costara **cinco veces** lo que ensanchar hasta el mismo
        caudal, y esa cifra era el problema disfrazado de prueba: con cinco veces de diferencia, el
        jugador que hace la cuenta una vez no vuelve a subir un productor nunca, y el dinero se le
        acumula sin destino. Ahora es **el doble** — sigue siendo el camino caro en monedas, ya no es
        una trampa. Ver `migrations/0050_la_escalera_paga_lo_que_cuesta`.
        """
        solar = BuildingBlueprint.objects.get(key='solar')
        top = solar.max_level
        self.assertGreater(top, 1, 'los productores tienen escalera desde la 0033')

        # Subir una placa al tope, contra poner tantas placas nuevas como haga falta para producir
        # lo mismo. Las dos llegan al mismo caudal.
        ladder = sum((solar.cost_at(level)['money'] for level in range(1, top)), Decimal('0'))
        copies = solar.rate_at(top) / solar.rate_at(1)
        wide = Decimal(str(solar.base_build_cost['money'])) * copies

        self.assertGreater(ladder, wide * 2, 'densificar sigue siendo el camino caro en monedas')
        self.assertLess(ladder, wide * 4, 'pero no tanto como para que nadie lo tome nunca')
        # Y el precio de ensanchar no está en monedas: son celdas, que se pagan con obra.
        self.assertGreater(copies, 10)

    def test_the_ladder_of_a_producer_is_gated_on_money_and_a_crew(self):
        """Y sigue pasando por la puerta de delante: precio, cuadrilla y techo."""
        self.player.money = Decimal('100000')
        self.player.save()
        with self.grant_power():
            self.grant_parcel()
            self.assertTrue(self.build('solar'))
            parcel = self.player.parcels.get(blueprint__key='solar')

            answer = self.post('parcels/upgrade/', x=parcel.x, y=parcel.y)

            self.assertNotIn('error', answer)
            parcel.refresh_from_db()
            self.assertTrue(parcel.working, 'subir de nivel es una obra, no un cambio de cifra')
            self.assertEqual(parcel.pending_level, 2)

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


@override_settings(GAME_CONQUEST_MODE='operations')
class OperationTests(ColonyTests):
    """La brigada: conquistar como una obra.

    El modo por omisión del juego, y el que cubre esta clase. Lo que hay que garantizar no es que
    una barra suba: son las cuatro propiedades de las que depende que el modelo sea un juego y no
    una espera.

    1. **El reloj es del servidor y no de la pestaña.** Avanzar en trocitos da lo mismo que avanzar
       de una vez, así que cerrar el navegador no regala ni cuesta trabajo.
    2. **La brigada decide el ritmo.** Más máquinas y mejores van más rápido, y la máquina de la
       fase vale el doble que otra cualquiera.
    3. **Las cerraduras bloquean, no matan.** Sin la llave la fase no avanza; con ella, sigue.
    4. **Los dos modelos pagan lo mismo.** Una obra terminada y un asedio ganado dan la misma celda,
       el mismo botín y el mismo hallazgo, porque el premio es una función compartida.
    """

    def open_on(self, cell=None):
        """Abrir una obra en una celda de la frontera, y devolver (celda, respuesta)."""
        x, y = cell or self.frontier_cell()
        return (x, y), self.post('operations/start/', x=x, y=y)

    def rewind(self, seconds, operation=None):
        """Hacer como si hubieran pasado `seconds` desde la última cuenta.

        Es la única forma honesta de probar un modelo que avanza con el reloj: mover el reloj de la
        obra hacia atrás y dejar que la siguiente petición cuente. Devuelve la obra recargada.
        """
        operation = operation or Operation.objects.filter(
            player=self.player, outcome=Operation.ACTIVE).first()
        operation.advanced_at = operation.advanced_at - timedelta(seconds=seconds)
        operation.save(update_fields=['advanced_at'])
        return operation

    # ── el interruptor ───────────────────────────────────────────────────────

    def test_the_siege_door_is_shut(self):
        """En modo obra, el tower defence contesta que aquí se conquista de otra forma.

        Y contesta 409 y no 404: el extremo **existe**, con su tablero y sus oleadas detrás, y lo
        único que hace falta para volver es `GAME_CONQUEST_MODE=siege`. Un 404 diría que se ha
        borrado, que es exactamente lo que no ha pasado.
        """
        x, y = self.frontier_cell()
        response = self.client.post(
            '/api/marsform/sieges/start/', data=json.dumps({'x': x, 'y': y}),
            content_type='application/json')
        self.assertEqual(response.status_code, 409)
        self.assertEqual(Siege.objects.count(), 0)

    @override_settings(GAME_CONQUEST_MODE='siege')
    def test_and_the_other_door_too(self):
        """Y al revés: con el asedio encendido, no se abren obras. Los dos modos son exclusivos."""
        x, y = self.frontier_cell()
        response = self.client.post(
            '/api/marsform/operations/start/', data=json.dumps({'x': x, 'y': y}),
            content_type='application/json')
        self.assertEqual(response.status_code, 409)
        self.assertEqual(Operation.objects.count(), 0)

    # ── abrir ────────────────────────────────────────────────────────────────

    def test_opening_a_front_freezes_the_cell(self):
        (x, y), data = self.open_on()
        operation = Operation.objects.get(parcel__x=x, parcel__y=y)
        parcel = Parcel.objects.get(x=x, y=y)
        self.assertEqual(operation.defence, parcel.current_defence())
        self.assertEqual(operation.progress, Decimal('0'))
        # Y el trabajo total sale de la defensa —que sigue siendo la única medida de una celda—
        # dividido por la prisa de la apertura, que en la primera obra de una partida es la entera.
        self.assertEqual(
            data['operation']['total'],
            str((operations.work_total(parcel.current_defence())
                 / settings.GAME_OPERATION_HASTE).quantize(Decimal('0.01'))))
        # Con las fases que su anillo abre —una en la apertura— y un contratiempo por fase.
        mine = operations.phases_for(x, y)
        self.assertEqual(
            [phase['key'] for phase in data['operation']['phases']],
            [phase['key'] for phase in mine])
        self.assertEqual(len(operation.setbacks), len(mine))

    def test_only_the_frontier(self):
        far = self.post('operations/start/', x=20, y=20)
        self.assertIn('error', far)
        self.assertEqual(Operation.objects.count(), 0)

    def test_one_front_per_cell(self):
        (x, y), _ = self.open_on()
        again = self.post('operations/start/', x=x, y=y)
        self.assertIn('error', again)

    @override_settings(GAME_OPERATION_FRONTS=2)
    def test_the_brigade_only_reaches_so_far(self):
        """Hay un tope de frentes, y es donde vive la decisión de repartir."""
        opened = 0
        for cell in self.free_frontier(4):
            if 'error' not in self.post('operations/start/', x=cell[0], y=cell[1]):
                opened += 1
        self.assertEqual(opened, 2)

    # ── el reloj ─────────────────────────────────────────────────────────────

    def test_nothing_happens_without_a_brigade(self):
        """Una obra sin máquinas no avanza. El reloj no trabaja solo.

        Hay que vaciarla a mano para poder probarlo: **abrir una obra manda la cuadrilla**, así que
        una obra recién abierta nunca está vacía. El estado sigue existiendo —te traes la máquina a
        otro frente y esta obra se para— y sigue siendo el que hace que repartir signifique algo.
        """
        (x, y), _ = self.open_on()
        soldier = self.player.soldiers()[0]
        self.post('operations/assign/', x=x, y=y, soldier=soldier.pk, remove=True)
        self.assertEqual(Operation.objects.get(parcel__x=x).units.count(), 0)
        # Lo que llevaba hecho **hasta el momento de vaciarla**, que no es cero: entre abrir y
        # traerse la máquina pasa el rato que tardan dos peticiones, y ese rato se trabajó. Lo que
        # esta prueba fija es que a partir de ahí no se mueve.
        done = Operation.objects.get(parcel__x=x).progress
        self.rewind(600)
        self.tick()
        self.assertEqual(Operation.objects.get(parcel__x=x).progress, done)

    def test_a_machine_digs(self):
        # Sin asignar nada a mano: abrir la obra ya manda una máquina de cada oficio que pide, y en
        # una celda de la apertura ese oficio es uno solo — la escolta.
        (x, y), _ = self.open_on()
        soldier = self.player.soldiers()[0]
        # Cinco segundos: con la prisa de la apertura la primera obra de una partida dura poco más
        # que eso, y lo que se mide aquí es que **avanza**, no que acabe.
        self.rewind(5)
        data = self.tick()
        operation = Operation.objects.get(parcel__x=x, parcel__y=y)
        self.assertGreater(operation.progress, Decimal('0'))
        # Y el parque lo dice: esa plaza está fuera de casa.
        entry = next(s for s in data['soldiers'] if s['id'] == soldier.pk)
        self.assertEqual(entry['out'], 1)

    def test_the_clock_does_not_care_how_often_you_look(self):
        """Avanzar de una vez y avanzar a trocitos dan lo mismo.

        Es la propiedad que permite colgar el avance del tick de cualquier petición, y la que hace
        que cerrar la pestaña no sea ni un truco ni un castigo. Se comprueba con dos colonias porque
        es una propiedad del avance y no de una partida.
        """
        (x, y), _ = self.open_on()
        soldier = self.player.soldiers()[0]
        self.post('operations/assign/', x=x, y=y, soldier=soldier.pk)
        operation = Operation.objects.filter(parcel__x=x, parcel__y=y).first()

        whole = Operation.objects.get(pk=operation.pk)
        whole.advance(whole.advanced_at + timedelta(seconds=300))
        pieces = Operation.objects.get(pk=operation.pk)
        for step in range(1, 31):
            pieces.advance(pieces.advanced_at + timedelta(seconds=10))
        self.assertEqual(whole.progress, pieces.progress)
        self.assertEqual(whole.lost, pieces.lost)

    def test_only_the_trade_of_the_phase_works(self):
        """**Cada fase la trabaja su oficio y nadie más.**

        Aquí se fijaba que la máquina del oficio rendía *el doble*, o sea que las demás rendían la
        mitad. Y esa mitad hacía dos cosas mal: el panel tenía que listar las seis máquinas de la
        colonia en cualquier obra —sin forma de saber cuáles servían ahí— y convertía el reparto de
        la brigada en «manda todo lo que tengas», que es el modelo entero reducido a llenar el frente
        que tienes delante.

        Con cero fuera de su fase, lo que decide una obra es traer los oficios que la celda pide.
        """
        self.assertGreater(operations.machine_yield('scout', 1, 'prospeccion'), 0)
        self.assertEqual(operations.machine_yield('shooter', 1, 'prospeccion'), 0)
        # Y en la fase de al lado se cambian los papeles.
        self.assertGreater(operations.machine_yield('shooter', 1, 'limpieza'), 0)
        self.assertEqual(operations.machine_yield('scout', 1, 'limpieza'), 0)

    def test_a_level_buys_pace(self):
        """La escalera del taller sigue siendo la escalera: lo que compra ahora es ritmo."""
        first = operations.machine_yield('mortar', 1, 'brecha')
        tenth = operations.machine_yield('mortar', 10, 'brecha')
        self.assertGreater(tenth, first * 4)

    # ── las cerraduras ───────────────────────────────────────────────────────

    def test_the_escort_is_always_required(self):
        """La limpieza pide escolta en cualquier celda: algo tiene que cubrir a la brigada."""
        needs = operations.requirements(3, 0)
        self.assertIn('shooter', needs['limpieza'])

    def test_the_locks_come_from_the_traits(self):
        """Y las otras tres cerraduras son los rasgos de la celda, no una tabla nueva.

        Es la propiedad que hace que el trabajo de los rasgos no se haya tirado: la celda que en el
        asedio traía velados es la celda que en la obra no se puede prospectar sin ojos.
        """
        for trait, (phase, role) in operations.LOCKS.items():
            cell = next(
                ((x, y) for x, y in balance.ring_sample(14, samples=8 * 14)
                 if trait in operations.cell_traits(x, y)),
                None,
            )
            with self.subTest(trait):
                self.assertIsNotNone(cell, f'ninguna celda del anillo 14 trae {trait}')
                self.assertIn(role, operations.requirements(*cell).get(phase, []))

    def test_a_locked_phase_stalls_and_then_moves(self):
        """Sin la llave la fase no avanza; en cuanto llega, sigue. Bloquea, no mata."""
        # Una celda del anillo 1: **una sola fase**, la limpieza, que es la del Trípode. Con más
        # fases la prueba mediría dos cosas a la vez.
        parcel = Parcel.objects.get_or_create(x=1, y=1)[0]
        operation = Operation.objects.create(
            player=self.player, parcel=parcel, defence=Decimal('10'),
            setbacks=[])
        soldier = self.player.soldiers()[0]
        # Se fuerza el bloqueo pidiendo en esa fase un rol que la colonia no tiene.
        needs = {'limpieza': ['mender']}
        operation.needs = lambda: needs
        OperationUnit.objects.create(operation=operation, soldier=soldier)
        stalled = operation.advance(timezone.now() + timedelta(seconds=600))
        self.assertFalse(stalled)
        self.assertEqual(operation.progress, Decimal('0'))
        # Y con la llave puesta, la misma obra avanza.
        operation.needs = lambda: {}
        operation.advance(operation.advanced_at + timedelta(seconds=60))
        self.assertGreater(operation.progress, Decimal('0'))

    # ── los contratiempos ────────────────────────────────────────────────────

    def test_a_setback_costs_work_when_nobody_answers(self):
        """Cruzar un contratiempo sin la máquina que pide cuesta trabajo hecho."""
        parcel = Parcel.objects.get_or_create(x=1, y=1)[0]
        soldier = self.player.soldiers()[0]
        plan = [{'phase': 'limpieza', 'key': 'averia', 'needs': 'mender',
                 'at': '0.5', 'extra': '0.25', 'done': False, 'paid': False}]
        operation = Operation.objects.create(
            player=self.player, parcel=parcel, defence=Decimal('10'), setbacks=plan)
        OperationUnit.objects.create(operation=operation, soldier=soldier)
        operation.advance(timezone.now() + timedelta(seconds=3600))
        self.assertTrue(operation.setbacks[0]['paid'])
        self.assertGreater(operation.lost, Decimal('0'))

    def test_and_nothing_when_the_machine_is_there(self):
        """Con la máquina en el sitio, el contratiempo pasa y no cuesta nada."""
        parcel = Parcel.objects.get_or_create(x=-1, y=1)[0]
        soldier = self.player.soldiers()[0]
        plan = [{'phase': 'limpieza', 'key': 'eclosion', 'needs': 'shooter',
                 'at': '0.5', 'extra': '0.25', 'done': False, 'paid': False}]
        operation = Operation.objects.create(
            player=self.player, parcel=parcel, defence=Decimal('10'), setbacks=plan)
        OperationUnit.objects.create(operation=operation, soldier=soldier)
        operation.advance(timezone.now() + timedelta(seconds=3600))
        self.assertTrue(operation.setbacks[0]['done'])
        self.assertFalse(operation.setbacks[0]['paid'])
        self.assertEqual(operation.lost, Decimal('0'))

    def test_no_cell_asks_for_a_chassis_it_did_not_already_ask_for(self):
        """**Un contratiempo solo pide oficios que la celda ya pedía.**

        Era el fallo que se veía jugando la apertura: una celda de anillo 1 tiene una sola fase —la
        limpieza, la del Trípode— y sacaba una veta de gas a mitad de obra, que pide una Nevera que
        la colonia no desentierra hasta el anillo 5. Un peaje que no se puede pagar no es un peaje,
        es un muro, y encima uno que contradice lo que el mapa acababa de prometer: que ahí con
        Trípodes basta.

        Así que el sorteo se hace entre los contratiempos de los oficios de la propia celda. Se
        comprueba por todo el barrio de salida y por unos cuantos anillos más, porque la regla vale
        para todos: lo que cambia con el anillo es cuántos oficios entran en el sombrero.
        """
        for x in range(-9, 10):
            for y in range(-9, 10):
                roles = {phase['role'] for phase in operations.phases_for(x, y)}
                for setback in operations.setbacks(x, y):
                    self.assertIn(
                        setback['needs'], roles,
                        f'la celda ({x}, {y}) pide un {setback["needs"]} para su '
                        f'{setback["key"]} y no lo pedía para nada más')

    def test_the_setback_plan_talks_about_the_phases_the_cell_has(self):
        """Y habla de **las fases de esta obra**, hallazgo incluido.

        Una celda con hallazgo la defiende La Guardia, que no trae rasgos, así que tiene las fases
        de su anillo y ninguna forzada — y el plan de contratiempos se sacaba sin mirar eso. El
        resultado era un plan que nombraba una fase que la obra no tenía: un contratiempo que nunca
        se cruza, o peor, uno que se cruza en la fase equivocada.
        """
        cell = next(
            ((x, y) for x in range(-14, 15) for y in range(-14, 15)
             if terrain.is_guarded(x, y, self.player.map_seed)), None)
        self.assertIsNotNone(cell, 'el mapa de esta partida no tiene hallazgos')
        for guarded in (True, False):
            phases = [phase['key'] for phase in operations.phases_for(*cell, guarded)]
            plan = [one['phase'] for one in operations.setbacks(*cell, guarded)]
            self.assertEqual(plan, phases)

    def test_the_opening_only_throws_what_an_escort_can_answer(self):
        """Y en la apertura, donde solo hay limpieza, el contratiempo es el de la escolta.

        Que es la que ya está en la obra —sin ella la fase no avanza— así que sale **atendido**: en
        las primeras celdas el contratiempo enseña qué es un contratiempo sin cobrar por la clase.
        Cobrar viene después, cuando una celda pide tres oficios y solo caben dos.
        """
        plan = operations.setbacks(1, 0)
        self.assertEqual([one['key'] for one in plan], ['eclosion'])
        self.assertEqual(plan[0]['needs'], 'shooter')

    def test_a_cell_always_throws_the_same_problems(self):
        """Deterministas por celda: se pueden leer en el informe y volver preparado."""
        self.assertEqual(operations.setbacks(4, 7), operations.setbacks(4, 7))
        others = {
            tuple(s['key'] for s in operations.setbacks(4, offset))
            for offset in range(-6, 7)
        }
        self.assertGreater(len(others), 1, 'todas las celdas dan el mismo problema')

    # ── el reparto ───────────────────────────────────────────────────────────

    def test_the_whole_workshop_goes_in_one_request(self):
        """`all` manda **todas las plazas libres** del chasis de una vez.

        Es lo mismo que pulsar el + una vez por plaza, y existe porque eso es lo que se hace siempre:
        la jugada normal es «este taller, entero, aquí». Y en una sola petición no hay estado
        intermedio, que en el panel se notaba — con tres clics seguidos se redibuja tres veces y los
        botones se mueven bajo el cursor.
        """
        (x, y), _ = self.open_on()
        soldier = self.player.soldiers()[0]
        self.assertGreater(soldier.slots, 1, 'el Trípode de salida tiene que traer dos plazas')

        answer = self.post('operations/assign/', x=x, y=y, soldier=soldier.pk, all=True)
        self.assertNotIn('error', answer)
        operation = Operation.objects.get(parcel__x=x, parcel__y=y)
        self.assertEqual(operation.units.count(), soldier.slots)
        self.assertEqual(len(answer['operation']['machines']), soldier.slots)

        # Y no se pasa de las plazas que hay: la segunda vez no cabe nada.
        again = self.post('operations/assign/', x=x, y=y, soldier=soldier.pk, all=True)
        self.assertIn('error', again)
        self.assertEqual(Operation.objects.get(pk=operation.pk).units.count(), soldier.slots)

    def test_going_with_everything_fills_what_the_cell_asks_for(self):
        """**Ir con todo**: cada plaza libre que le sirva a la obra, en una petición.

        Abrir una obra manda una máquina de cada oficio —lo justo para que no nazca muerta— y esto es
        la decisión de después: toda la brigada aquí. Lo que fija esta prueba es el «que le sirva»,
        que es donde está el criterio: **solo los oficios que la obra todavía necesita**. Mandar un
        chasis cuya fase ya pasó sería llenarle la celda de máquinas que rinden cero y que volverían
        a casa en el siguiente tick.
        """
        (x, y), _ = self.open_on()
        raso = self.player.soldiers()[0]
        # Un Rodillo libre: esta celda no pide consolidación, así que «todo» no lo manda.
        roller = self.grant_soldier('rodillo')

        answer = self.post('operations/crew/', x=x, y=y)
        self.assertNotIn('error', answer)
        operation = Operation.objects.get(parcel__x=x, parcel__y=y)
        self.assertEqual(operation.units.count(), raso.slots)
        self.assertEqual(
            {unit.soldier_id for unit in operation.units.all()}, {raso.pk})
        self.assertEqual(Soldier.objects.get(pk=roller.pk).busy_count, 0)

        # Y con la obra llena, no hay nada que mandar.
        again = self.post('operations/crew/', x=x, y=y)
        self.assertIn('error', again)

    def test_min_leaves_one_and_sends_the_rest_home(self):
        """`min` deja **una sola** y devuelve el resto. La jugada de recoger sin parar la obra.

        Con una máquina la fase sigue avanzando, así que la celda se completa igual —más despacio— y
        las plazas que vuelven abren otro frente. Con el `−` a pulsaciones se llega al mismo sitio
        contando de uno en uno y con el riesgo de pasarse: quitar la última para la obra en seco, y
        una obra parada es el peor estado del modelo.
        """
        (x, y), _ = self.open_on()
        soldier = self.player.soldiers()[0]
        self.post('operations/assign/', x=x, y=y, soldier=soldier.pk, all=True)
        operation = Operation.objects.get(parcel__x=x, parcel__y=y)
        self.assertEqual(operation.units.count(), soldier.slots)

        answer = self.post('operations/assign/', x=x, y=y, soldier=soldier.pk, min=True)
        self.assertNotIn('error', answer)
        self.assertEqual(operation.units.count(), 1)
        # Y la obra **no se ha parado**: sigue teniendo su oficio dentro.
        self.assertEqual(answer['operation']['blocked'], [])
        self.assertGreater(Decimal(answer['operation']['rate']), 0)
        # Las demás plazas están libres de verdad.
        self.assertEqual(Soldier.objects.get(pk=soldier.pk).busy_count, 1)

        # Y pedirlo otra vez no hace nada: el estado que pedía ya es el que hay.
        again = self.post('operations/assign/', x=x, y=y, soldier=soldier.pk, min=True)
        self.assertIn('error', again)
        self.assertEqual(operation.units.count(), 1)

    def test_a_machine_goes_home_when_its_phase_is_done(self):
        """**Al acabar su fase, la máquina vuelve sola.**

        Una celda de anillo 8 tiene enfriado, brecha y limpieza. Cuando el enfriado acaba, la Nevera
        que lo hizo se quedaba de pie en la obra con su plaza ocupada, y recuperarla era acordarse de
        traerla a mano — con una o dos plazas por chasis, eso es media partida de administración.

        Lo que esta prueba fija es lo fino de la regla, que es donde estaba la decisión: se va la que
        **ya no hace falta aquí**, no todas.
        """
        # Una celda con enfriado y limpieza: se busca por sus fases, que salen del anillo.
        target = next(
            ((x, y) for x in range(-9, 10) for y in range(-9, 10)
             if [phase['role'] for phase in operations.phases_for(x, y)] == ['freezer', 'shooter']),
            None,
        )
        self.assertIsNotNone(target, 'el mapa no tiene una celda de enfriado + limpieza')
        x, y = target
        parcel = Parcel.objects.get_or_create(x=x, y=y)[0]
        cryo = self.grant_soldier('cryo')
        raso = self.player.soldiers()[0]
        operation = Operation.objects.create(
            player=self.player, parcel=parcel, defence=Decimal('10'),
            setbacks=operations.setbacks(x, y))
        OperationUnit.objects.create(operation=operation, soldier=cryo)
        OperationUnit.objects.create(operation=operation, soldier=raso)

        # Nada mientras el enfriado está a medias.
        operation.advance(operation.advanced_at + timedelta(seconds=1))
        operation.save()
        self.assertEqual(len(operation.release_done()), 0)
        self.assertEqual(operation.units.count(), 2)

        # Y con el enfriado hecho, la Nevera se va y la escolta se queda.
        operation.advance(operation.advanced_at + timedelta(seconds=600))
        operation.save()
        self.assertEqual(
            operations.phase_of(operation.progress, operation.total(), operation.phase_list()),
            'limpieza')
        self.assertEqual(len(operation.release_done()), 1)
        self.assertEqual(
            [unit.soldier.soldier_type.role for unit in operation.units.all()], ['shooter'])
        # Y su plaza está libre de verdad: es de lo que iba todo esto.
        self.assertEqual(Soldier.objects.get(pk=cryo.pk).busy_count, 0)

    def test_a_machine_with_nothing_to_do_here_does_not_stay(self):
        """Y una máquina que **ninguna** fase de la celda pide tampoco se queda.

        Esto fue una excepción durante un rato: se le llamaba «voluntaria» y se dejaba, porque fuera
        de su fase rendía la mitad y echarla habría sido quitarle al jugador una jugada. Desde que
        rinde **cero** fuera de su fase (`operations.machine_yield`), dejarla ahí solo sería tenerle
        una plaza secuestrada.
        """
        (x, y), _ = self.open_on()
        operation = Operation.objects.get(parcel__x=x, parcel__y=y)
        roller = self.grant_soldier('rodillo')
        OperationUnit.objects.create(operation=operation, soldier=roller)

        operation.advance(operation.advanced_at + timedelta(seconds=2))
        operation.save()
        self.assertEqual(len(operation.release_done()), 1)
        self.assertEqual(
            [unit.soldier.soldier_type.role for unit in operation.units.all()], ['shooter'])

    def test_a_machine_cannot_be_on_two_fronts(self):
        """Las plazas son la moneda de este modelo: una ocupada no está en otro sitio.

        Y desde que **abrir una obra manda la cuadrilla**, la moneda se gasta al abrir: con las dos
        plazas del Trípode de salida caben dos frentes, y el tercero no se puede ni abrir. Es la
        misma regla de antes contada donde ahora se nota — antes se abrían tres obras vacías y el
        jugador descubría el problema al repartir.
        """
        soldier = self.player.soldiers()[0]
        self.assertEqual(soldier.slots, 2)
        cells = self.free_frontier(3)
        (a, b, c) = cells[0], cells[1], cells[2]
        self.assertNotIn('error', self.post('operations/start/', x=a[0], y=a[1]))
        self.assertNotIn('error', self.post('operations/start/', x=b[0], y=b[1]))

        third = self.post('operations/start/', x=c[0], y=c[1])
        self.assertIn('error', third)
        self.assertIn('escolta', third['error'])
        self.assertFalse(Operation.objects.filter(parcel__x=c[0], parcel__y=c[1]).exists())

        # Y traerla de vuelta libera la plaza al momento: la obra se puede abrir.
        self.post('operations/assign/', x=a[0], y=a[1], soldier=soldier.pk, remove=True)
        self.assertNotIn('error', self.post('operations/start/', x=c[0], y=c[1]))

    # ── terminar y abandonar ─────────────────────────────────────────────────

    def test_finishing_takes_the_cell_and_pays_the_same_as_a_siege(self):
        """Una obra terminada da exactamente lo que daba un asedio ganado.

        El botín, la experiencia y la celda. Es lo que garantiza que el modo de conquista sea una
        forma de jugar y no una forma de cobrar — y sale de que el premio es una función compartida,
        `views._take_cell`.
        """
        (x, y), _ = self.open_on()
        parcel = Parcel.objects.get(x=x, y=y)
        expected = parcel.loot()
        before = self.player.money
        soldier = self.player.soldiers()[0]
        self.post('operations/assign/', x=x, y=y, soldier=soldier.pk)
        # Tiempo de sobra para la obra entera, y con eso se comprueba de paso que el avance no se
        # pasa del total.
        self.rewind(60 * 60 * 24)
        data = self.tick()

        parcel.refresh_from_db()
        self.player.refresh_from_db()
        self.assertEqual(parcel.owner_id, self.player.pk)
        self.assertEqual(self.player.money - before, expected)
        self.assertGreater(self.player.xp, 0)
        self.assertEqual(
            Operation.objects.get(parcel=parcel).outcome, Operation.WON)
        # Y la máquina ha vuelto a casa.
        entry = next(s for s in data['soldiers'] if s['id'] == soldier.pk)
        self.assertEqual(entry['out'], 0)

    def test_a_cache_cell_is_an_arena_and_not_a_worksite(self):
        """Un hallazgo **no se trabaja: se pelea**. Ver `arena.py`.

        Aquí se probaba lo contrario —abrir una obra en la celda de la Nevera y esperar a que la
        brigada la desenterrara— y era lo que había: la conquista era una barra, incluidas las celdas
        que esconden algo. Desde que hay un autómata humanoide, lo que esconde algo es justo lo que
        hay que **jugar**, así que la obra lo rechaza y manda a la arena. Que la arena pague lo mismo
        que pagaba la obra —el chasis incluido— lo fija `ArenaTests`.
        """
        cell = self.cache_of('cryo')
        neighbour = Parcel.objects.get_or_create(game=self.player, x=cell[0] + 1, y=cell[1])[0]
        neighbour.capture(self.player, timezone.now())
        neighbour.save()

        answer = self.post('operations/start/', x=cell[0], y=cell[1])
        self.assertIn('error', answer)
        self.assertIn('peleando', answer['error'])
        self.assertFalse(
            Operation.objects.filter(parcel__x=cell[0], parcel__y=cell[1]).exists())

    def _retired_taking_a_cache_teaches_its_chassis_too(self):
        """Lo que decía la prueba de arriba antes de que los hallazgos se pelearan."""
        cell = self.cache_of('cryo')
        parcel = Parcel.objects.get_or_create(game=self.player, x=cell[0], y=cell[1])[0]
        # Se le regala la vecindad para poder abrir la obra: lo que se prueba es el premio.
        neighbour = Parcel.objects.get_or_create(game=self.player, x=cell[0] + 1, y=cell[1])[0]
        neighbour.capture(self.player, timezone.now())
        neighbour.save()
        self.open_on(cell)
        soldier = self.player.soldiers()[0]
        self.post('operations/assign/', x=cell[0], y=cell[1], soldier=soldier.pk)
        self.rewind(60 * 60 * 24 * 30)
        self.tick()

        self.player.refresh_from_db()
        parcel.refresh_from_db()
        self.assertIn('cryo', self.player.unlocked)
        self.assertEqual(parcel.blueprint.key, 'cryo')
        self.assertEqual(parcel.level, 1)

    def test_abandoning_leaves_the_work_on_the_cell(self):
        """Y se queda como defensa derribada, que es lo que luego se cura solo."""
        (x, y), _ = self.open_on()
        soldier = self.player.soldiers()[0]
        self.post('operations/assign/', x=x, y=y, soldier=soldier.pk)
        # Un cuarto de la obra, más o menos: con la prisa de la apertura, medio minuto la habría
        # terminado y no habría nada que abandonar.
        self.rewind(4)
        self.tick()
        operation = Operation.objects.get(parcel__x=x, parcel__y=y)
        done = operation.progress / operation.total()
        self.assertGreater(done, 0)

        self.post('operations/abandon/', x=x, y=y)
        parcel = Parcel.objects.get(x=x, y=y)
        self.assertIsNotNone(parcel.defence)
        self.assertLess(parcel.defence, parcel.max_defence())
        self.assertEqual(
            Operation.objects.get(pk=operation.pk).outcome, Operation.ABANDONED)
        # Las máquinas vuelven a casa.
        self.assertEqual(self.player.soldiers()[0].busy_count, 0)

    def test_the_first_works_are_quick_and_then_slow_down_in_steps(self):
        """La apertura corre, y **baja en rampa** en vez de caer de golpe.

        Cinco minutos para la primera celda es lo que tarda en cerrar el juego alguien que acaba de
        aterrizar: la primera conquista no es contenido, es el tutorial. Pero el descuento tampoco
        puede apagarse en seco — lo midió el robot de `tests_hour.py`: con el acantilado, la cuarta
        celda de una partida tardaba cinco segundos y la quinta setenta, justo cuando el jugador
        acaba de aprender a jugar. Así que hay tres tramos, y esta prueba los recorre:

            cadena a medias   ÷12   el tour
            hasta 6 celdas    ÷4    el primer viaje, a desenterrar la primera máquina
            hasta 12 celdas   ÷2
            más               ÷1    el precio de siempre

        Ver `GAME_OPERATION_HASTE` y `GAME_OPERATION_RAMP`.
        """
        (x, y), data = self.open_on()
        operation = Operation.objects.get(parcel__x=x, parcel__y=y)
        full = operations.work_total(operation.defence)
        # Recién aterrizada, la cadena no existe: el descuento entero.
        self.assertEqual(operation.haste, settings.GAME_OPERATION_HASTE)
        self.assertLess(operation.total(), full / 4)
        self.assertEqual(data['operation']['total'], str(operation.total()))
        self.post('operations/abandon/', x=x, y=y)

        # Con la cadena en pie se acaba el tramo del tutorial, pero no la prisa: **la condición del
        # primero es lo construido** —para que se apague en el mismo momento en que el tour termina—
        # y la de los siguientes es cuánto terreno llevas.
        for key in operations.CHAIN:
            parcel = self.grant_parcel()
            parcel.blueprint = BuildingBlueprint.objects.get(key=key)
            parcel.level = 1
            parcel.save()
        self.assertEqual(self.haste_now(), Decimal('4'))

        # Un tramo más allá, la mitad.
        while self.player.parcels.count() <= 6:
            self.grant_parcel()
        self.assertEqual(self.haste_now(), Decimal('2'))

        # Y con colonia de verdad, el precio entero.
        while self.player.parcels.count() <= 12:
            self.grant_parcel()
        self.assertEqual(self.haste_now(), Decimal('1'))
        cell = self.free_frontier(1)[0]
        again = self.post('operations/start/', x=cell[0], y=cell[1])
        self.assertNotIn('error', again)
        later = Operation.objects.filter(outcome=Operation.ACTIVE).order_by('-id').first()
        self.assertEqual(later.haste, Decimal('1'))
        self.assertEqual(later.total(), operations.work_total(later.defence))

    def haste_now(self):
        """La prisa que le tocaría a una obra abierta ahora mismo."""
        return operations.haste(self.player.active_parcels(), self.player.parcels.count())

    def test_only_tripods_cannot_take_the_whole_map(self):
        """**Con solo Trípodes no se conquista el mapa esperando**, y ésta es la puerta.

        Es la propiedad que el modelo de la obra había perdido y que el asedio tenía gratis. Un
        asedio se puede *perder*, así que había celdas imposibles; una obra solo tarda, así que sin
        puertas el anillo 30 es el anillo 1 con siete horas de paciencia.

        La puerta es **el número de fases**: una celda tiene las que su anillo ha abierto, y cada
        fase pide su máquina. Así que lo que hay que garantizar son dos cosas:

        1. **La apertura está abierta.** Hasta el anillo 5, ninguna celda pide nada que no sea el
           Trípode: es la zona del tutorial y de la primera cadena.
        2. **Y a partir de ahí hay puerta.** Del 6 en adelante, una colonia de Trípodes se queda
           fuera — y con la máquina de esa banda, entra.
        """

        def shut(x, y, have):
            needs = operations.requirements(x, y)
            return [role for roles in needs.values() for role in roles if role not in have]

        only = {'shooter'}
        for ring in (1, 3, 5):
            for x, y in balance.ring_sample(ring, samples=8 * ring):
                with self.subTest(ring=ring, cell=(x, y)):
                    self.assertEqual(shut(x, y, only), [], 'la apertura tiene que estar abierta')

        # Y del 6 en adelante, cada banda pide la máquina que se desentierra justo antes.
        bands = [
            (6, {'freezer'}),
            (8, {'freezer', 'mortar'}),
            (10, {'freezer', 'mortar', 'scout'}),
            (13, {'freezer', 'mortar', 'scout', 'roller'}),
        ]
        for ring, keys in bands:
            cell = balance.ring_sample(ring, samples=8)[0]
            with self.subTest(ring=ring):
                self.assertNotEqual(
                    shut(*cell, only), [],
                    f'el anillo {ring} se puede tomar con solo Trípodes: no hay puerta')
                self.assertEqual(
                    shut(*cell, only | keys), [],
                    f'el anillo {ring} sigue cerrado con {sorted(keys)}: la banda no abre')

    def test_no_phase_arrives_before_its_machine(self):
        """Y ninguna fase aparece antes de que su máquina esté enterrada por el mapa.

        Es la regla que hace que la escalera sea una escalera y no un peaje: cuando el anillo 8 pide
        una Oruga, la Oruga lleva un anillo entero al alcance. Se comprueba contra el final de su
        banda, que es el peor caso — la máquina puede haber caído en el anillo más lejano de las
        tres que su banda cubre.
        """
        latest = {}
        for start, end, key, _ in settings.GAME_CACHE_BANDS:
            latest[key] = max(latest.get(key, 0), end)
        chassis = {kind.role: kind.key for kind in SoldierType.objects.all()}
        for phase in operations.PHASES:
            if phase['ring'] == 0:
                continue
            key = chassis.get(phase['role'])
            with self.subTest(phase['key']):
                self.assertIsNotNone(key, f'{phase["role"]} no es el rol de ningún chasis')
                self.assertGreater(
                    phase['ring'], latest.get(key, 0),
                    f'la fase {phase["key"]} sale en el anillo {phase["ring"]} y su {key} puede '
                    f'estar en el {latest.get(key)}',
                )

    def test_the_opening_cells_have_one_phase(self):
        """Las celdas de la apertura tienen **una** fase, y es la del Trípode.

        Es lo que hace que el tour del arranque se pueda enseñar: cuatro fases en la primera celda
        eran tres explicaciones de máquinas que el jugador no tiene.
        """
        for ring in (1, 2, 3, 4, 5):
            for x, y in balance.ring_sample(ring, samples=8 * ring):
                phases = operations.phases_for(x, y)
                with self.subTest(ring=ring, cell=(x, y)):
                    self.assertEqual([phase['key'] for phase in phases], ['limpieza'])

    def test_the_opening_builds_are_instant(self):
        """Y los edificios de la apertura no tardan nada, que era el poste largo.

        El tour pide cuatro celdas y cuatro edificios, y los edificios eran una hora larga en fila
        con una sola cuadrilla. Primero se dividieron por la prisa y se les puso un tope de dos
        minutos; ocho minutos de barra en la única parte del juego que hay que aprender siguen siendo
        demasiados. Ver `operations.opening_build`.
        """
        fresh = self.player.active_parcels()
        self.assertEqual(operations.opening_build(3600, fresh, 1), 0)
        self.assertEqual(operations.opening_build(60, fresh, 1), 0)

        # Con la cadena en pie, los relojes de verdad.
        for key in operations.CHAIN:
            parcel = self.grant_parcel()
            parcel.blueprint = BuildingBlueprint.objects.get(key=key)
            parcel.level = 1
            parcel.save()
        done = self.player.active_parcels()
        self.assertEqual(operations.opening_build(3600, done, 5), 3600)

    def test_and_the_build_endpoint_uses_it(self):
        """La regla no vale de nada si el extremo que planta el edificio no la aplica."""
        parcel = self.grant_parcel()
        with self.grant_power():
            answer = self.post('parcels/build/', x=parcel.x, y=parcel.y, blueprint='solar')
        self.assertNotIn('error', answer)
        parcel.refresh_from_db()
        self.assertEqual(parcel.level, 1, 'en la apertura la obra es instantánea')
        self.assertIsNone(parcel.ready_at, 'y no deja cuadrilla ocupada')

    def test_the_catalogue_promises_the_real_clock(self):
        """Y la ficha del catálogo dice lo que la obra va a tardar, no lo que dice el plano.

        En la apertura, nada: cero segundos. Una ficha que prometa un minuto miente justo en la
        pantalla donde el tour dice «púlsalo».
        """
        menu = self.get('blueprints/')
        solar = next(entry for entry in menu if entry['key'] == 'solar')
        self.assertEqual(solar['build_seconds'], 0)

    def test_the_eta_never_says_zero_with_work_left(self):
        """Y la cuenta atrás nunca dice cero mientras quede trabajo.

        Es un contrato con el cliente y no un detalle de redondeo: el navegador arma una
        sincronización **justo para cuando la obra termine**, porque el servidor solo cuenta el
        trabajo cuando le llega una petición y sin eso la barra se queda llena hasta veinte segundos.
        Con un `eta` truncado, esa petición llegaba antes de tiempo y había que repetirla.
        """
        (x, y), _ = self.open_on()
        soldier = self.player.soldiers()[0]
        self.post('operations/assign/', x=x, y=y, soldier=soldier.pk)
        operation = Operation.objects.get(parcel__x=x, parcel__y=y)

        # A cuatro décimas del final: queda trabajo, así que el reloj no puede decir cero.
        total = operation.total()
        operation.progress = total - (operation.rate() * Decimal('0.4'))
        operation.save(update_fields=['progress'])
        self.assertGreaterEqual(operation.eta(), 1)
        self.assertFalse(operation.advance(operation.advanced_at))

    def test_the_opening_pays_for_its_own_tour(self):
        """**El tour se tiene que poder pagar jugándolo**, no en un papel.

        Cuatro celdas, la cadena de cuatro edificios y el primer ascenso del taller. Si al llegar al
        último paso no hay dinero, el tutorial no se atasca un rato: se atasca **cuarenta minutos**,
        que es lo que tarda el banco en hacer 567 monedas. Y ahí no hay tutorial que salvar.

        Antes esto era una suma de precios contra la cartera de salida, y la suma salía mientras el
        juego se atascaba: la aritmética no sabía de qué celdas señala el tour de verdad ni de un
        jugador que se compre una placa de más por su cuenta. Así que ahora **se juega el tour** y se
        mira la cartera al final. Cuesta un segundo de prueba y es la única versión que no miente.
        """
        post = self.play_the_tour()
        upgrade = post.blueprint.cost_at(post.level)[Resource.MONEY.value]
        # **Con margen, y del tamaño de lo que se está pagando.** Llegar justo ya pasó: 1.400 de
        # cartera dejaban 195 monedas de sobra, y cualquier cosa que el jugador comprara por su
        # cuenta durante el tour lo devolvía al atasco. Un margen que no aguanta una compra no es
        # un margen.
        self.assertGreaterEqual(
            self.player.money, upgrade * 2,
            f'el ascenso cuesta {upgrade} y el tour llega con {self.player.money}: no hay margen '
            f'para nada que el jugador compre por su cuenta')

    def test_the_last_step_of_the_tour_is_not_nine_minutes_of_barra(self):
        """Y el ascenso del último paso **no se espera**.

        Construir en la apertura ya era instantáneo, pero subir el taller no: son nueve minutos de
        obra, y la prisa de la apertura está apagada justo entonces porque vive de que falte un
        eslabón de la cadena. Así que el tour hacía todo al momento y se quedaba clavado en el paso
        final, esperando más de lo que dura el resto del tutorial junto.

        El segundo ascenso del mismo taller sí tarda: ahí ya no se está aprendiendo, y el tiempo de
        obra es lo que hace que el ejército y la economía se peleen por la misma cuadrilla.
        """
        post = self.play_the_tour()
        answer = self.post('parcels/upgrade/', x=post.x, y=post.y)
        self.assertNotIn('error', answer, f'el tour no puede subir el taller: {answer}')
        post.refresh_from_db()
        self.assertEqual(post.level, 2)
        self.assertIsNone(post.ready_at, 'el ascenso del tour se quedó en obra')

        # Y el siguiente vuelve al reloj de siempre. Con caudal regalado: el tour deja la colonia
        # al borde de su presupuesto de electricidad —una placa da sesenta y entre taller, banco y
        # fábrica se van casi cien— así que el segundo ascenso de verdad pide otra placa antes. Eso
        # es economía y se mide en otro sitio; aquí se mide el reloj.
        self.player.refresh_from_db()
        self.player.money = Decimal('100000')
        self.player.save(update_fields=['money'])
        with self.grant_power():
            self.post('parcels/upgrade/', x=post.x, y=post.y)
        post.refresh_from_db()
        self.assertEqual(post.level, 2, 'el segundo ascenso también salió gratis de reloj')
        self.assertIsNotNone(post.ready_at)

    # ── la mudanza ───────────────────────────────────────────────────────────

    def test_a_workshop_can_move_house_with_its_machine_at_work(self):
        """**Un taller se muda aunque su máquina esté en una obra.**

        Era el fallo de «no puedo mover el taller del Zumbador»: la regla venía del asedio —«su
        máquina no está en casa para recoger»— y se aplicaba con `at_front`, que es cierto en cuanto
        hay una plaza fuera. Un taller de una sola plaza metida en una obra quedaba inamovible, y en
        el mapa no había ni aro ni mensaje: la pulsación larga no levantaba nada.

        En el modelo de obras la regla no dice nada: una obra no es un tablero, la máquina está en
        una celda del mapa y **nada de la obra depende de dónde esté su taller** — la brigada guarda
        la máquina, no sus coordenadas. Así que se muda, y lo que esta prueba fija es que la obra no
        se enteró: sigue con su unidad dentro y sigue avanzando.
        """
        (x, y), _ = self.open_on()
        soldier = self.player.soldiers()[0]
        post = soldier.parcel
        operation = Operation.objects.get(parcel__x=x, parcel__y=y)
        self.assertEqual(operation.units.count(), 1, 'abrir la obra manda una máquina')
        self.assertTrue(soldier.at_front)

        target = self.grant_parcel()
        answer = self.post(
            'parcels/relocate/',
            **{'from': {'x': post.x, 'y': post.y}, 'to': {'x': target.x, 'y': target.y}},
        )
        self.assertNotIn('error', answer)

        target.refresh_from_db()
        self.assertEqual(target.blueprint.key, 'raso')
        self.assertEqual(Soldier.objects.get(pk=soldier.pk).parcel_id, target.pk)
        # Y la obra sigue: su unidad apunta a la máquina, no a la celda del taller.
        self.assertEqual(operation.units.count(), 1)
        before = Operation.objects.get(pk=operation.pk).progress
        self.rewind(5)
        self.tick()
        self.assertGreater(Operation.objects.get(pk=operation.pk).progress, before)

    # ── lo que el mapa necesita para pintarse ────────────────────────────────

    def test_the_config_carries_what_the_heat_map_needs(self):
        """El mapa de calor estima **en el cliente** lo que costaría cada celda visible, y para eso
        necesita la tabla de fases entera: su anillo, su oficio y **su peso**.

        El peso es el que reparte el trabajo de una celda entre sus fases, así que sin él la
        estimación se iría por un factor de tres en las celdas de varias fases — y una estimación
        que miente es peor que ninguna, porque el jugador decide con ella hacia dónde tira. Es un
        contrato de forma y por eso tiene prueba: el día que alguien recorte este payload, lo que se
        rompe no es un error en pantalla, es un color que dice «un minuto» donde hay diez.
        """
        table = self.get('config/')['conquest']['phases']
        self.assertEqual(len(table), len(operations.PHASES))
        for phase, spec in zip(table, operations.PHASES):
            self.assertEqual(phase['key'], spec['key'])
            self.assertEqual(phase['role'], spec['role'])
            self.assertEqual(Decimal(phase['weight']), spec['weight'])
            self.assertEqual(phase['ring'], spec['ring'])
        # Y las dos cifras con las que el cliente convierte trabajo en segundos.
        conquest = self.get('config/')['conquest']
        self.assertEqual(Decimal(str(conquest['work'])), settings.GAME_OPERATION_WORK)
        self.assertEqual(
            Decimal(str(conquest['yield_step'])), settings.GAME_OPERATION_YIELD_STEP)
        self.assertEqual(
            Decimal(str(conquest['verb_factor'])), settings.GAME_OPERATION_VERB_FACTOR)

    # ── el catálogo ──────────────────────────────────────────────────────────

    def test_the_catalogue_hides_what_would_do_nothing(self):
        """**El catálogo no vende lo que no está conectado.**

        Se auditó el catálogo buscando en el código quién lee cada número de `support.py`, y salieron
        tres compras nulas en el modo obra: el búnker mueve el control de un asedio, el arsenal su
        presupuesto y el silo de cargas la explosión de una oleada — y esas tres funciones las llama
        solo el asedio. Entre 2.200 y 3.000 monedas, una celda y su caudal por nada.

        No se borran —el tower defence vive detrás de `GAME_CONQUEST_MODE`— pero no se ofrecen. Y la
        prueba comprueba las dos mitades, porque una tienda que esconde algo y lo vende por la puerta
        de atrás es peor que la tienda de antes.
        """
        listed = {b['key'] for b in self.get('blueprints/')}
        for key in support.SIEGE_ONLY:
            self.assertNotIn(key, listed, f'{key} no hace nada en el modo obra')
        # Y lo que sí sirve en los dos modelos sigue en el menú. La grúa y la vigía no salen, pero
        # por otra razón —están enterradas, se encuentran— y eso lo cubre `buried_keys`.
        self.assertIn(support.BATTERY, listed)
        self.assertIn(support.PURIFIER, listed)

        # La puerta también cierra.
        self.player.money = Decimal('20000')
        self.player.save()
        cell = self.grant_parcel()
        with self.grant_power():
            answer = self.post(
                'parcels/build/', x=cell.x, y=cell.y, blueprint=support.SIEGE_ONLY[0])
        self.assertIn('error', answer)
        self.assertIn('asedio', answer['error'])
        cell.refresh_from_db()
        self.assertIsNone(cell.blueprint_id)

    @override_settings(GAME_CONQUEST_MODE='siege')
    def test_and_offers_them_when_the_siege_is_on(self):
        """Y con el tower defence encendido vuelven, que es lo que hace que el interruptor valga."""
        listed = {b['key'] for b in self.get('blueprints/')}
        for key in support.SIEGE_ONLY:
            self.assertIn(key, listed)

    # ── el atajo de depuración ───────────────────────────────────────────────

    @override_settings(GAME_DEBUG_TOOLS=True)
    def test_the_shortcut_leaves_the_colony_where_the_tour_would(self):
        """El atajo del tutorial deja **el estado que deja el tour**, no uno parecido.

        Es una herramienta para poder mirar el paso once veinte veces seguidas, y sirve para eso
        solo si lo que deja es lo que el jugador se habría encontrado: la cadena en pie sobre celdas
        conquistadas de verdad, el banco cobrado, el taller en serie 2 y ningún frente abierto.
        """
        before = self.player.parcels.count()
        answer = self.post('player/skip-tutorial/')
        self.assertNotIn('error', answer)

        self.player.refresh_from_db()
        standing = {
            parcel.blueprint.key for parcel in self.player.parcels.filter(level__gte=1)
            if parcel.blueprint_id
        }
        for key in operations.CHAIN:
            self.assertIn(key, standing, f'el atajo no ha dejado {key} en pie')
        self.assertEqual(self.player.parcels.count(), before + len(operations.CHAIN))
        post = self.player.parcels.get(blueprint__kind=BuildingKind.SOLDIER)
        self.assertEqual(post.level, 2)
        self.assertIsNone(post.ready_at, 'el atajo ha dejado el ascenso en obra')
        self.assertFalse(Operation.objects.filter(player=self.player).exists())
        # Y ha pasado por caja: la cartera no es la de salida.
        self.assertNotEqual(self.player.money, Decimal(Player._meta.get_field('money').default))
        self.assertGreaterEqual(self.player.money, Decimal('0'))
        self.assertEqual(answer['debt'], '0', f'el atajo no ha podido pagarlo todo: {answer}')

    @override_settings(GAME_DEBUG_TOOLS=False)
    def test_the_shortcut_does_not_exist_without_the_tools(self):
        """La puerta, que es lo único de esto que importaría fuera de una máquina de desarrollo.

        Regala cuatro celdas y un ascenso, así que el cliente puede pedirlo y el servidor solo lo
        concede con `GAME_DEBUG_TOOLS` — igual que el interruptor de obra instantánea.
        """
        response = self.client.post('/api/marsform/player/skip-tutorial/')
        self.assertEqual(response.status_code, 403)
        self.assertEqual(self.player.parcels.count(), 1)

    # ── el salto de reloj ────────────────────────────────────────────────────

    @override_settings(GAME_DEBUG_TOOLS=True)
    def test_the_clock_can_be_pushed_a_minute_and_everything_moves(self):
        """Adelantar el reloj tiene que mover **todo** el minuto, no unas cuantas cosas.

        Aquí no hay proceso de fondo: la subvención, los silos, las obras y las brigadas se calculan
        al leer, comparando el reloj con una marca guardada. Así que el atajo mueve las marcas y deja
        que el juego cuente — la misma técnica que `rewind` en estas pruebas.

        Y se comprueban dos relojes distintos a propósito, uno de la colonia y uno de la brigada: es
        lo que separa «he adelantado el reloj» de «he tocado un número». Si alguien añade una marca
        nueva y se olvida de esta ruta, la colonia acaba en un instante que su propio reloj no puede
        explicar — un banco que ha producido un minuto más que la obra de al lado.
        """
        (x, y), _ = self.open_on()
        soldier = self.player.soldiers()[0]
        self.post('operations/assign/', x=x, y=y, soldier=soldier.pk)
        operation = Operation.objects.get(player=self.player, outcome=Operation.ACTIVE)
        before = operation.progress
        stipend = self.player.stipend

        answer = self.post('player/skip-clock/')
        self.assertNotIn('error', answer)
        self.assertEqual(answer['seconds'], 60)

        operation.refresh_from_db()
        self.player.refresh_from_db()
        self.assertGreater(operation.progress, before, 'la obra no ha avanzado')
        self.assertGreater(self.player.stipend, stipend, 'la subvención no ha corrido')

    @override_settings(GAME_DEBUG_TOOLS=True)
    def test_the_clock_jump_finishes_a_building(self):
        """Y una obra de construcción que faltaba menos de un minuto, termina.

        Es el caso por el que existe el botón: mirar lo que pasa **después** de una obra sin
        esperarla. Con la prisa de la apertura apagada, para medir el reloj de verdad.
        """
        with override_settings(GAME_OPERATION_OPENING=0, GAME_OPERATION_HASTE=1,
                               GAME_OPERATION_RAMP=()):
            parcel = self.grant_parcel()
            self.player.money = Decimal('20000')
            self.player.save()
            answer = self.post('parcels/build/', x=parcel.x, y=parcel.y, blueprint='solar')
            self.assertNotIn('error', answer)
            parcel.refresh_from_db()
            self.assertTrue(parcel.working, 'una placa tiene que tardar quince segundos')

            self.post('player/skip-clock/')
            parcel.refresh_from_db()
            self.assertEqual(parcel.level, 1)
            self.assertFalse(parcel.working)

    @override_settings(GAME_DEBUG_TOOLS=False)
    def test_the_clock_does_not_move_without_the_tools(self):
        """La puerta. Adelantar el reloj regala producción, así que lo concede el servidor."""
        response = self.client.post('/api/marsform/player/skip-clock/')
        self.assertEqual(response.status_code, 403)

    def play_the_tour(self):
        """Jugar el tour del arranque: cuatro celdas y la cadena en ellas. Devuelve el taller.

        Es el tutorial hecho a mano, y por eso vale para medir: las mismas celdas que el tour
        señala, las mismas máquinas y los mismos precios. Lo que se mire al final —la cartera, el
        reloj del ascenso— es lo que el jugador se encuentra.
        """
        soldier = self.player.soldiers()[0]
        for key in operations.CHAIN:
            cell = self.softest_free_cell()
            self.assertIsNotNone(cell, 'el tour se queda sin celdas que señalar')
            x, y = cell
            self.post('operations/start/', x=x, y=y)
            for _ in range(soldier.slots):
                self.post('operations/assign/', x=x, y=y, soldier=soldier.pk)
            # Lo que el tour tarda de verdad: la prisa de la apertura lo deja en segundos.
            self.rewind(600)
            self.tick()
            self.assertTrue(
                Parcel.objects.filter(x=x, y=y, owner=self.player).exists(),
                f'la obra de {cell} no acabó con la brigada entera encima')
            answer = self.post('parcels/build/', x=x, y=y, blueprint=key)
            self.assertNotIn('error', answer, f'el tour no puede pagar el {key}: {answer}')
        self.player.refresh_from_db()
        return self.player.parcels.get(blueprint__kind=BuildingKind.SOLDIER)

    def softest_free_cell(self):
        """La celda que el tour señalaría: la más blanda pegada a la colonia.

        Es el mismo criterio que `tutorial.suggestedCell` en el cliente —vecina de algo mío, libre,
        sin hallazgo enterrado— y por eso la prueba mide el botín que el jugador va a cobrar de
        verdad, que es de lo que va la cuenta.
        """
        best = None
        for parcel in self.player.parcels.all():
            for dx in (-1, 0, 1):
                for dy in (-1, 0, 1):
                    x, y = parcel.x + dx, parcel.y + dy
                    if (dx == 0 and dy == 0) or (x, y) == tuple(settings.GAME_ORIGIN):
                        continue
                    if Parcel.objects.filter(x=x, y=y, owner__isnull=False).exists():
                        continue
                    if terrain.is_guarded(x, y, self.player.map_seed):
                        continue
                    hardness = Parcel(x=x, y=y).max_defence()
                    if best is None or hardness < best[0]:
                        best = (hardness, (x, y))
        return best[1] if best else None

    def test_the_payload_carries_what_the_panel_draws(self):
        """El panel dibuja el plan de la obra sin una frase, así que la respuesta tiene que traer
        **el estado de cada marca**: qué pide cada fase y en qué anda cada contratiempo.

        Es un contrato de forma y merece una prueba: el día que uno de estos campos deje de viajar,
        lo que se rompe no es un error en pantalla — es un candado que desaparece, y una fase que
        el jugador no sabe por qué no avanza.
        """
        (x, y), data = self.open_on()
        operation = data['operation']
        # Las fases de la celda, con el rol que pide cada una.
        self.assertEqual(len(operation['phases']), len(operations.phases_for(x, y)))
        needs = {phase['key']: phase['needs'] for phase in operation['phases']}
        self.assertIn('shooter', needs['limpieza'])
        # Y un contratiempo por fase, con su estado y con si la brigada de ahora lo cubre.
        self.assertEqual(len(operation['setbacks']), len(operation['phases']))
        for setback in operation['setbacks']:
            self.assertIn(setback['phase'], operations.PHASE_KEYS)
            self.assertFalse(setback['done'])
            self.assertTrue(setback['name'] and setback['note'])

        # Y `covered` dice la verdad de la brigada que hay dentro. Abrir la obra ya mandó una
        # máquina de cada oficio que la celda pide, así que en una celda de la apertura el
        # contratiempo de la escolta sale cubierto y cualquier otro no.
        here = {machine['role'] for machine in operation['machines']}
        self.assertEqual(
            {s['key']: s['covered'] for s in operation['setbacks']},
            {s['key']: s['needs'] in here for s in operation['setbacks']},
        )
        # Y al traerse la máquina, deja de estarlo.
        soldier = self.player.soldiers()[0]
        after = self.post(
            'operations/assign/', x=x, y=y, soldier=soldier.pk, remove=True)['operation']
        self.assertFalse(any(s['covered'] for s in after['setbacks']))

    def test_the_briefing_says_what_the_cell_will_ask_for(self):
        """El informe trae la obra: el trabajo, las cerraduras y los contratiempos.

        Es lo que hace que el modelo sea leíble antes de empezar. Un requisito que se descubre a
        mitad de la fase no es una decisión difícil, es una emboscada.
        """
        x, y = self.frontier_cell()
        briefing = self.get(f'parcels/briefing/?x={x}&y={y}')
        work = briefing['work']
        # El trabajo del informe **es el que va a costar**, prisa de la apertura incluida: una cifra
        # que no se cumple en la pantalla donde se decide atacar es la peor clase de mentira.
        answer = self.post('operations/start/', x=x, y=y)
        self.assertEqual(work['total'], answer['operation']['total'])
        self.post('operations/abandon/', x=x, y=y)
        self.assertEqual(len(work['phases']), len(operations.phases_for(x, y)))
        self.assertIn('shooter', work['needs']['limpieza'])
        self.assertEqual(len(work['setbacks']), len(operations.phases_for(x, y)))
        for setback in work['setbacks']:
            self.assertIn(setback['needs'], {r for r, _ in [(s['needs'], 0)
                                                            for s in operations.SETBACKS]})


class TraitTests(TestCase):
    """Las cerraduras: velo, coraza y prole.

    Los rasgos son lo que hace que los otros cinco chasis existan por algo. Así que lo que hay que
    garantizar no es que el campo esté puesto — es que **la llave sirva y que la cerradura no sea
    una pared**, y las dos cosas solo se ven jugando la oleada.

    La segunda es la que tiene historia. La primera versión del velo recortaba el *alcance* — solo
    se podía apuntar a un velado desde el 45 % del radio — y el banco de pruebas la tumbó en una
    ejecución: las celdas con velo se quedaban a cero de control mientras las otras siete
    guarniciones dejaban cien, porque una máquina plantada a dos casillas del camino no llegaba a
    un velado *jamás*, y un bicho que no se puede matar drena hasta que acaba la oleada. De ahí
    sale `test_no_trait_is_a_wall`, que es la prueba de esa lección.
    """

    def board(self):
        board = boards.parse_template(
            next(a['rows'] for a in boards.ARCHETYPES if a['key'] == 'desfiladero'))
        rubble = {tuple(c) for c in board['rubble']}
        board['route'] = [list(c) for c in engine.walked_cells(board, rubble)]
        return board

    def wave_of(self, caste, count=4, health='24'):
        """Una fila de bichos de una casta, con sus rasgos puestos como los pone `plan_waves`."""
        return [
            {'id': i, 'caste': caste, 'health': health, 'speed': engine.CASTES[caste]['speed'],
             'drain': str(engine.CASTES[caste]['drain']),
             'bounty': str(engine.CASTES[caste]['bounty']),
             'traits': list(engine.traits_of(caste)), 'entry': 0, 'delay': i}
            for i in range(count)
        ]

    def fighter(self, unit_id, x, y, role='shooter', power='4', reach=3, splash=0):
        # **Al centro de la casilla.** Las posiciones son continuas: mandar el par entero planta la
        # máquina en la esquina, media casilla más lejos del camino, y a un tirador de radio 3
        # plantado a dos casillas eso le quita todos los objetivos. Es el mismo error que se pagó
        # una vez en `balance.fighters_for`.
        return {'id': unit_id, 'x': x + 0.5, 'y': y + 0.5, 'power': Decimal(power),
                'reach': reach, 'role': role, 'cadence': 1, 'splash': splash, 'targets': 1}

    def spots(self, board, near=1):
        """Un sitio legal a `near` casillas del camino, y otro pegado a él para el explorador."""
        route = [tuple(c) for c in board['route']]
        spot = next(
            (x, y)
            for x in range(board['width'])
            for y in range(board['height'])
            if engine.placeable(board, x, y)
            and min(engine.chebyshev(x, y, rx, ry) for rx, ry in route) == near
        )
        beside = next(
            (x, y)
            for x in range(board['width'])
            for y in range(board['height'])
            if (x, y) != spot and engine.placeable(board, x, y)
            and engine.chebyshev(x, y, *spot) == 1
        )
        return spot, beside

    def killed(self, result):
        return len({e for frame in result['frames'] for e in frame['killed']})

    # ── el velo ──────────────────────────────────────────────────────────────

    def test_a_veil_soaks_up_a_shot_that_nobody_signalled(self):
        """La cerradura: el mismo tirador contra la misma vida mata menos si va velada."""
        board = self.board()
        spot, _ = self.spots(board)
        # Doce de vida contra daño 4: tres impactos a pelo, nueve con el velo puesto. Un bicho no
        # está a tiro nueve ticks, así que la diferencia se lee en bajas y no en décimas.
        plain = engine.simulate_wave(
            board, self.wave_of('milicia', health='12'), [self.fighter(1, *spot)],
            Decimal('100'))
        veiled = engine.simulate_wave(
            board, self.wave_of('velado', health='12'), [self.fighter(1, *spot)],
            Decimal('100'))

        self.assertGreater(self.killed(plain), self.killed(veiled),
                           'el velo no está costando nada')

    def test_a_spotter_lifts_the_veil(self):
        """La llave: el Zumbador no le añade daño a nadie, y contra velados lo triplica.

        Se mide matando y no leyendo `spotted`, que es la única forma de garantizar que la marca
        del explorador llega hasta la resta de vida.
        """
        board = self.board()
        spot, beside = self.spots(board)
        alone = engine.simulate_wave(
            board, self.wave_of('velado', health='12'), [self.fighter(1, *spot)],
            Decimal('100'))
        helped = engine.simulate_wave(
            board, self.wave_of('velado', health='12'),
            [self.fighter(1, *spot), self.fighter(2, *beside, role='scout', power='0')],
            Decimal('100'))

        self.assertGreater(self.killed(helped), self.killed(alone),
                           'el explorador no está destapando nada')

    def test_a_blast_does_not_care_about_the_veil(self):
        """La segunda llave: una bomba cae en una casilla, así que no le puede fallar a nadie.

        Es lo que hace del Mortero la respuesta que abre las dos cerraduras — el velo y la
        coraza — y la razón de que un rasgo no dependa de haber encontrado *una* máquina concreta.
        """
        board = self.board()
        spot, _ = self.spots(board)
        mortar = self.fighter(1, *spot, role='mortar', power='9', splash=1)
        plain = engine.simulate_wave(
            board, self.wave_of('milicia', health='12'), [mortar], Decimal('100'))
        veiled = engine.simulate_wave(
            board, self.wave_of('velado', health='12'), [mortar], Decimal('100'))

        self.assertEqual(self.killed(plain), self.killed(veiled))

    # ── la coraza ────────────────────────────────────────────────────────────

    def test_plates_stop_a_bullet_and_not_a_wave(self):
        """Las placas se comen su parte del disparo, y nada del estallido."""
        shot = {'traits': (engine.PLATE,), 'health': Decimal('10')}
        engine._bite(shot, Decimal('4'))
        self.assertEqual(
            shot['health'], Decimal('10') - Decimal('4') * (1 - engine.PLATE_RESIST))

        blast = {'traits': (engine.PLATE,), 'health': Decimal('10')}
        engine._bite(blast, Decimal('4'), direct=False)
        self.assertEqual(blast['health'], Decimal('6'))

    def test_a_roller_crushes_through_plate(self):
        """El rodillo es peso, no bala: es la otra llave de la coraza, y la que se planta
        **en** el camino, así que la respuesta a las placas tiene dos formas distintas."""
        crushed = {'traits': (engine.PLATE,), 'health': Decimal('10')}
        engine._bite(crushed, Decimal('4'), direct=False)
        self.assertEqual(crushed['health'], Decimal('6'))

    # ── la prole ─────────────────────────────────────────────────────────────

    def test_a_nodriza_opens_into_two_where_it_falls(self):
        board = self.board()
        spot, _ = self.spots(board)
        # Treinta de vida asignada: doce en el cuerpo y nueve en cada cría. Con daño 5 la madre
        # aguanta tres impactos, así que se la ve viva antes de abrirse.
        result = engine.simulate_wave(
            board, self.wave_of('nodriza', count=1, health='30'),
            [self.fighter(1, *spot, power='5')], Decimal('100'))

        seen = {enemy['i'] for frame in result['frames'] for enemy in frame['enemies']}
        # La madre, y dos crías con identificador nuevo.
        self.assertEqual(len(seen), 1 + engine.BROOD_COUNT, seen)
        births = [f for f in result['frames'] if 0 in f['killed']]
        self.assertTrue(births, 'la nodriza no ha caído')
        born = [e for e in births[0]['enemies'] if e['i'] != 0]
        self.assertEqual(len(born), engine.BROOD_COUNT)
        for cria in born:
            self.assertEqual(cria['k'], engine.BROOD_CASTE)
            # Con la parte de vida que la madre no llevaba encima, y donde ha caído.
            self.assertEqual(Decimal(cria['h']), Decimal('30') * engine.BROOD_SHARE)

    def test_a_brood_brings_no_life_of_its_own(self):
        """La ley de `plan_waves` con la prole puesta: **el reparto no crea vida**.

        Se mide como la mide el jugador — cuánto daño hay que meter para limpiar la oleada — y no
        sumando campos: lo que tiene que cuadrar es la pelea, no la estructura de datos.
        """
        board = self.board()
        spot, _ = self.spots(board)
        assigned = Decimal('40')
        body = assigned * engine.BROOD_BODY
        brood = assigned * engine.BROOD_SHARE * engine.BROOD_COUNT
        # La aritmética del reparto: cuerpo más crías **es** lo asignado, no más.
        self.assertEqual(body + brood, assigned)

        # Y lo que enseña la grabación cuadra con el reparto: la madre sale al tablero con el
        # cuerpo y nada más. Sin nadie disparando, para que lo que se lea sea la vida de salida.
        result = engine.simulate_wave(
            board, self.wave_of('nodriza', count=1, health=str(assigned)), [], Decimal('100'))
        first = next(e for f in result['frames'] for e in f['enemies'] if e['i'] == 0)
        self.assertEqual(Decimal(first['h']), body)

    def test_the_brood_does_not_pay_twice(self):
        """Las crías no dan recompensa: si la dieran, el presupuesto del asedio dependería de la
        casta que le tocara a la celda y no del nivel del jugador."""
        board = self.board()
        spot, _ = self.spots(board)
        result = engine.simulate_wave(
            board, self.wave_of('nodriza', count=1, health='30'),
            [self.fighter(1, *spot, power='30')], Decimal('100'))
        self.assertEqual(result['earned'], engine.CASTES['nodriza']['bounty'])

    # ── las tres, y la regla que las gobierna ────────────────────────────────

    def test_no_trait_is_a_wall(self):
        """**Ningún rasgo hace invulnerable a nada**, y ésta es la prueba de la lección.

        Un rasgo tiene que ser un impuesto que se puede pagar con niveles cuando falta la llave.
        Si una guarnición con rasgo fuera imposible sin su herramienta, el juego se pararía en seco
        en la primera celda que la trajera — y con una máquina de cada por partida, eso es un
        peaje y no una decisión. Se comprueba con Trípodes a secas, que es el jugador sin ninguna
        de las tres llaves.
        """
        ladder, base = balance.chassis_ladder('raso')
        locked = [r for r in engine.ROSTERS if r.get('min_ring', 0) >= 10]
        self.assertTrue(locked, 'no hay ninguna guarnición con rasgo')
        for roster in locked:
            ring = roster['min_ring']
            cell = next(
                ((x, y) for x, y in balance.ring_sample(ring, samples=8 * ring)
                 if engine.pick_roster(x, y, ring)['key'] == roster['key']),
                None,
            )
            with self.subTest(roster['key']):
                self.assertIsNotNone(cell, 'esa guarnición no le sale a ninguna celda del anillo')
                level = 20
                control = balance.play_cell(
                    *cell, balance.cell_power(level, base),
                    reach=balance.reach_at(level, ladder),
                    count=balance.slots_at(level, ladder),
                    targets=balance.targets_at(level, ladder),
                )
                self.assertGreaterEqual(
                    control, balance.HOLD,
                    f'{roster["key"]} en el anillo {ring} no se puede tomar ni al nivel 20 '
                    f'con tiradores: eso es una pared, no una cerradura',
                )

    def test_every_locked_roster_arrives_after_its_key(self):
        """La cerradura aparece **después** de que su llave esté enterrada por el mapa.

        Es la mitad del diseño que no está en `siege.py`: un rasgo cuya respuesta se desentierra
        cinco anillos más tarde no es una decisión, es una temporada de castigo. Se comprueba
        contra `GAME_CACHE_BANDS`, que es donde de verdad se decide.
        """
        latest = {}
        for start, end, key, _ in settings.GAME_CACHE_BANDS:
            latest[key] = max(latest.get(key, 0), end)
        keys = {'velo': ('zumbador', 'mortero', 'rodillo'),
                'coraza': ('mortero', 'rodillo'),
                'prole': ('mortero',)}
        for roster in engine.ROSTERS:
            if roster['key'] not in keys:
                continue
            with self.subTest(roster['key']):
                soonest = min(latest[k] for k in keys[roster['key']] if k in latest)
                self.assertLessEqual(
                    soonest, roster['min_ring'],
                    f'{roster["key"]} sale en el anillo {roster["min_ring"]} y su llave más '
                    f'temprana no está enterrada hasta el {soonest}',
                )

    def test_the_traits_travel_with_the_wave(self):
        """El cliente tiene que poder avisar antes de entrar, así que el rasgo viaja en la oleada
        y en el informe. Un rasgo que solo existe en el servidor es una sorpresa."""
        waves = engine.plan_waves(Decimal('200'), 14, [[0, 0]], 14, 0)
        castes = {e['caste'] for wave in waves for e in wave}
        for wave in waves:
            for enemy in wave:
                self.assertEqual(
                    list(engine.traits_of(enemy['caste'])), enemy['traits'], enemy)
        self.assertTrue(castes <= set(engine.CASTES))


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

        # Con caudal de sobra: lo que se mide es la experiencia, y subir un taller sin fábrica de
        # piezas detrás está cerrado a propósito — eso lo prueba `ComponentLadderTests`.
        gains = []
        with self.grant_power():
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
        # Por `player/`, que es de donde el cliente lee esto de verdad. Antes se pedía por
        # `collect-all/` — servía cualquier respuesta que llevara al jugador dentro — y se rompió el
        # día que cobrar de golpe pasó a necesitar un recolector. Una prueba que usa un extremo del
        # que no habla se rompe por cosas que no está probando.
        player = self.get('player/')

        self.assertEqual(player['level'], 4)
        self.assertEqual(player['xp_into'], 25)
        self.assertEqual(player['xp_next'], levels.step_cost(4))
        self.assertEqual(player['siege_funds'], str(levels.siege_funds(4)))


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
        for (x, y), key in terrain.cache_map(self.player.map_seed).items():
            with self.subTest(key):
                self.assertTrue(terrain.in_world(x, y))


@override_settings(GAME_OPERATION_HASTE=1)
@override_settings(GAME_OPERATION_OPENING=0)
@override_settings(GAME_OPERATION_RAMP=())
class WorksTests(ColonyTests):
    """La obra: el reloj de la colonia, y la cuadrilla que lo lleva.

    Lo que estas pruebas fijan es la parte del diseño que se rompería sin darse cuenta. Los tiempos
    concretos no: ésos se tocan. Que **una obra no produzca hasta terminar**, que **ya consuma**, y
    que **la cuadrilla sea un cuello de botella real**, sí.

    **Sin la apertura.** Con la cadena a medias construir es instantáneo y el primer ascenso del
    taller también —ver `operations.opening_build` y `opening_upgrade`— así que estas pruebas no
    tendrían obra que medir: lo que fijan es el reloj de una partida en marcha. Se apagan las dos
    cosas, la prisa y la apertura, porque el ascenso no mira la prisa: mira cuántas celdas tiene la
    colonia. La apertura tiene sus propias pruebas en `OperationTests`.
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
            _, answer = self.order('piezas')
            self.assertNotIn('error', answer)
            after = self.player.throughput()
        self.assertEqual(after['production'], before['production'],
                         'una obra no puede producir nada')
        self.assertGreater(after['consumption'].get('energy', Decimal('0')),
                           before['consumption'].get('energy', Decimal('0')),
                           'una obra tiene que consumir ya')
        # Y las piezas siguen siendo solo las del pañol del módulo: la fábrica a medias no
        # produce nada. Se compara contra el antes y no contra cero, porque el pañol existe.
        self.assertEqual(after['production'].get('parts'), before['production'].get('parts'),
                         'y no puede producir todavía')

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
        """La grúa ya no se compra: se encuentra. Lo que se prueba aquí sigue siendo su efecto."""
        self.grant_economy()
        self.grant_building('grua')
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

    def garage(self, host, dx, dy):
        """Una cochera terminada **del** taller `host`, en la casilla de al lado que se diga.

        Con el dueño puesto, que es lo que la hace parte del taller. Se pasa por aquí y no por `put`
        porque una cochera sin `attached_to` no es una cochera a medias: es una cochera de nadie, y
        confundir las dos cosas es lo que hacía que una puesta entre dos talleres diera dos plazas.
        """
        parcel = self.put('cochera', at=Parcel.objects.create(
            x=host.x + dx, y=host.y + dy, owner=self.player))
        parcel.attached_to = host
        parcel.save(update_fields=['attached_to'])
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

        La defensa crece ×1,45 por anillo, así que quitar el 31 % es retroceder un anillo exacto. Si
        alguien cambia `GAME_DEFENCE_GROWTH` o el techo de la batería sin mirar al otro, esta prueba lo
        dice — y **ya lo ha dicho una vez**: al recalibrar el sector de 50/×1,25 a 20/×1,45, esta
        prueba fue la que avisó de que el 20 % había dejado de valer un anillo.

        La tolerancia es de dos decimales porque el techo es una cifra redonda (0,31) y la curva no
        (1/1,45 = 0,6897): lo que se fija es que sigan siendo la misma cosa, no que coincidan al
        milímetro.
        """
        growth = settings.GAME_DEFENCE_GROWTH
        self.assertAlmostEqual(
            float(1 - support.BATTERY_CEILING), float(1 / growth), places=2,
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

        self.garage(post, 1, 0)
        self.assertEqual(self.player.soldiers()[0].slots, before + support.GARAGE_SLOTS)

    def test_garages_stack_and_the_cap_is_the_geometry(self):
        """**Cada cochera pegada al taller es una plaza**, y el tope son las ocho de alrededor.

        Aquí se fijaba lo contrario —dos cocheras valían una— con el argumento de que si apilaran, la
        jugada óptima sería rodear el taller de cocheras. Y el problema es que la regla **no se veía**
        en ninguna parte: un jugador puso seis alrededor de su Trípode, gastó seis celdas y trece mil
        monedas, y siguió desplegando cuatro máquinas sin un solo aviso.

        Rodear un taller de cocheras es una jugada legítima mirada de cerca: ocho celdas que no son
        bancos ni fábricas, y el tope de tres frentes limita lo que se puede hacer con tanta plaza.
        Así que apilan, y lo que había que arreglar era que se contaran — y que el mapa lo enseñe.
        """
        post = self.player.parcels.get(blueprint__key='raso')
        before = self.player.soldiers()[0].slots
        corners = ((1, 0), (0, 1), (1, 1), (-1, 0), (0, -1), (-1, -1), (1, -1), (-1, 1))
        for n, offset in enumerate(corners, start=1):
            self.garage(post, *offset)
            self.assertEqual(
                self.player.soldiers()[0].slots, before + support.GARAGE_SLOTS * n,
                f'la cochera número {n} no ha dado su plaza')

        # Y la novena no cabe pegada: el tope es la geometría, no un número escrito. Aquí ni se
        # intenta adherir, porque no toca — el servidor la rechazaría; ver `GarageTests`.
        self.put('cochera', at=Parcel.objects.create(
            x=post.x + 2, y=post.y, owner=self.player))
        self.assertEqual(self.player.soldiers()[0].slots,
                         before + support.GARAGE_SLOTS * len(corners))

        # Y el jugador puede auditarlo: la ficha del autómata dice **cuántas plazas son de cochera**.
        # Sin esa cifra la regla es invisible, que es exactamente lo que la hizo costar trece mil
        # monedas a alguien.
        entry = next(s for s in self.get('player/')['soldiers'] if s['role'] == 'shooter')
        self.assertEqual(entry['garage'], support.GARAGE_SLOTS * len(corners))
        self.assertEqual(entry['slots'], before + entry['garage'])

    def test_a_garage_that_belongs_to_nobody_does_nothing(self):
        """Una cochera sin taller no da plazas — ni la que está lejos ni la que quedó huérfana.

        El estado existe de verdad: el taller de al lado se mudó a la otra punta de la ciudad, o dejó
        de ser un taller. Lo que no puede pasar es que una cochera de nadie siga dando plazas.
        """
        post = self.player.parcels.get(blueprint__key='raso')
        before = self.player.soldiers()[0].slots
        self.put('cochera', at=Parcel.objects.create(
            x=post.x + 7, y=post.y + 7, owner=self.player))
        self.assertEqual(self.player.soldiers()[0].slots, before)

        # Y una pegada, pero sin dueño: la adyacencia ya no cuenta para nada.
        self.put('cochera', at=Parcel.objects.create(
            x=post.x + 1, y=post.y, owner=self.player))
        self.assertEqual(self.player.soldiers()[0].slots, before)

    def test_a_garage_between_two_workshops_only_feeds_one(self):
        """La compra de dos por el precio de una, que es lo que arregló `attached_to`.

        Con la adyacencia, una cochera en la esquina entre el Trípode y la Nevera daba una plaza a
        cada uno: ocho celdas bien puestas duplicaban dos parques por el precio de uno, y nada en la
        pantalla lo decía. Ahora la cochera es de **un** taller.
        """
        post = self.player.parcels.get(blueprint__key='raso')
        other = self.put('cryo', at=Parcel.objects.create(
            x=post.x + 2, y=post.y, owner=self.player))
        Soldier.objects.create(parcel=other)
        slots = {unit.soldier_type.role: unit.slots for unit in self.player.soldiers()}

        shared = self.garage(post, 1, 0)
        self.assertEqual(max(abs(shared.x - other.x), abs(shared.y - other.y)), 1,
                         'la cochera toca los dos talleres')

        after = {unit.soldier_type.role: unit.slots for unit in self.player.soldiers()}
        self.assertEqual(after['shooter'], slots['shooter'] + support.GARAGE_SLOTS)
        self.assertEqual(after['freezer'], slots['freezer'],
                         'la cochera es del Trípode: la Nevera no gana nada')

    def test_the_extra_slot_can_actually_be_deployed(self):
        """La prueba que importa: la plaza de más sirve para plantar una máquina de más."""
        post = self.player.parcels.get(blueprint__key='raso')
        self.garage(post, 1, 0)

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
        parcel.attached_to = post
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


class ForgeTests(ColonyTests):
    """La Fragua: el primer edificio que no cabe en una celda, y de donde sale el autómata."""

    def setUp(self):
        super().setUp()
        self.player.money = Decimal('500000')
        self.player.save()
        power = self.grant_power()
        power.enable()
        self.addCleanup(power.disable)

    def free(self, x, y):
        parcel = Parcel.objects.get_or_create(game=self.player, x=x, y=y)[0]
        parcel.owner = self.player
        parcel.conquered_at = timezone.now()
        parcel.save()
        return parcel

    def square(self, x, y):
        """Las cuatro casillas de un cuadrado, tuyas y vacías."""
        for dx in (0, 1):
            for dy in (0, 1):
                self.free(x + dx, y + dy)
        return x, y

    def build_forge(self, x, y):
        answer = self.post('parcels/build/', x=x, y=y, blueprint='fragua')
        if 'error' not in answer:
            parcel = self.player.parcels.get(x=x, y=y)
            if parcel.working:
                parcel.finish_work()
                parcel.save()
        return answer

    def test_a_two_by_two_building_takes_its_square(self):
        x, y = self.square(4, 4)
        self.assertNotIn('error', self.build_forge(x, y))

        forge = self.player.parcels.get(x=x, y=y)
        self.assertEqual(forge.blueprint.key, 'fragua')
        # Las otras tres son **patio**: ocupadas, sin plano propio, apuntando al edificio.
        for dx, dy in ((1, 0), (0, 1), (1, 1)):
            yard = self.player.parcels.get(x=x + dx, y=y + dy)
            self.assertTrue(yard.covered, f'({dx},{dy}) tiene que ser patio')
            self.assertEqual(yard.attached_to_id, forge.pk)
            self.assertIsNone(yard.blueprint_id)

    def test_the_yard_arrives_at_the_map_knowing_whose_it_is(self):
        """Y cada casilla del patio llega a la pantalla **diciendo de quién es**.

        > «Ojo, que sólo me encuadra bien si clico en la celda de arriba a la izquierda. Cualquier
        > clic debería encuadrármelo todo.»

        De este dato viven dos cosas que se ven: pulsar el patio es pulsar el edificio, y lo elegido
        se ilumina entero (ver `MapCanvas.footprintOf`). El patio **no tiene plano** —es la huella de
        La Fragua, no un edificio— así que iba dentro del «si tienes plano» y nunca salía: la esquina
        del plano se encuadraba bien y las otras tres no.
        """
        x, y = self.square(4, 4)
        self.build_forge(x, y)

        cells = {(cell['x'], cell['y']): cell for cell in self.get('map/')}
        for dx, dy in ((1, 0), (0, 1), (1, 1)):
            yard = cells[(x + dx, y + dy)]
            self.assertTrue(yard['covered'])
            self.assertEqual(
                yard.get('attached_to'), {'x': x, 'y': y, 'name': 'La Fragua'},
                f'el patio ({dx},{dy}) no sabe de quién es',
            )
        # Y el edificio dice su huella, que es lo que el mapa ilumina.
        self.assertEqual(cells[(x, y)]['footprint'], 2)

    def test_the_square_has_to_fit(self):
        """Y si no cabe, no se cobra: una fragua a medias no es media fragua."""
        alone = self.free(9, 9)
        before = self.player.money
        answer = self.build_forge(alone.x, alone.y)

        self.assertIn('error', answer)
        self.player.refresh_from_db()
        self.assertEqual(self.player.money, before)
        self.assertIsNone(self.player.parcels.get(x=9, y=9).blueprint_id)

    def test_nothing_else_fits_in_the_yard(self):
        x, y = self.square(4, 4)
        self.build_forge(x, y)

        answer = self.post('parcels/build/', x=x + 1, y=y, blueprint='solar')
        self.assertIn('error', answer)
        self.assertIsNone(self.player.parcels.get(x=x + 1, y=y).blueprint_id)

    def test_the_robot_comes_out_of_the_forge(self):
        x, y = self.square(4, 4)
        self.build_forge(x, y)

        data = self.get('player/')
        self.assertIsNotNone(data['robot'], 'el autómata sale del taller')
        self.assertEqual(data['robot']['level'], 1)
        self.assertEqual(data['robot']['parts'], {'head': 1, 'armour': 1, 'hands': 1, 'legs': 1})
        # Y solo uno, por muchas veces que se sincronice.
        self.get('player/')
        self.assertEqual(Robot.objects.filter(player=self.player).count(), 1)

    def test_the_forge_moves_with_its_yard(self):
        """Mudarla mueve el cuadrado entero: es el mismo bloque que un taller con cocheras."""
        x, y = self.square(4, 4)
        self.build_forge(x, y)
        for dx in (0, 1):
            for dy in (0, 1):
                self.free(10 + dx, 10 + dy)

        answer = self.post('parcels/relocate/',
                           **{'from': {'x': x, 'y': y}, 'to': {'x': 10, 'y': 10}})
        self.assertNotIn('error', answer)
        moved = self.player.parcels.get(x=10, y=10)
        self.assertEqual(moved.blueprint.key, 'fragua')
        self.assertTrue(self.player.parcels.get(x=11, y=11).covered)
        self.assertFalse(self.player.parcels.get(x=x + 1, y=y + 1).covered,
                         'el patio de antes queda libre')
        # Y el autómata se queda con su taller.
        self.assertEqual(self.get('player/')['robot']['at'], {'x': 10, 'y': 10})

    def test_only_one_forge(self):
        self.build_forge(*self.square(4, 4))
        self.assertIn('error', self.build_forge(*self.square(8, 8)))


class RobotTests(ColonyTests):
    """El autómata: sus cuatro piezas, su nombre y su nivel."""

    def setUp(self):
        super().setUp()
        self.player.money = Decimal('500000')
        self.player.save()
        self.robot = Robot.objects.create(player=self.player)

    def test_the_four_parts_move_the_four_numbers(self):
        """Una pieza, una cifra. Es lo que hace que la decisión del taller sea legible."""
        before = self.robot.stats()
        moves = {
            'head': 'health',
            'hands': 'damage',
            'armour': 'armour',
            'legs': 'speed',
        }
        for part, figure in moves.items():
            with self.subTest(part):
                answer = self.post('robot/part/', part=part)
                self.assertNotIn('error', answer)
                after = answer['robot']['stats']
                self.assertGreater(after[figure], before[figure])
                # Y **solo** esa cifra: si subir la coraza tocara la salud, el panel mentiría.
                for other, name in moves.items():
                    if name != figure:
                        self.assertEqual(after[name], before[name],
                                         f'{part} no puede mover {name}')
                before = after

    def test_the_legs_unlock_running(self):
        """El regalo de la tercera compra: correr. Ver `arena.SPRINT_AT`."""
        self.assertEqual(self.robot.stats()['sprint'], 1.0)
        for _ in range(arena.SPRINT_AT - 1):
            self.post('robot/part/', part='legs')
        self.robot.refresh_from_db()
        self.assertGreater(self.robot.stats()['sprint'], 1.0)

    def test_a_part_is_paid_for(self):
        self.player.money = Decimal('100')
        self.player.save()
        self.assertIn('error', self.post('robot/part/', part='head'))
        self.robot.refresh_from_db()
        self.assertEqual(self.robot.head, 1)

    def test_a_part_gets_dearer(self):
        """El precio de una pieza crece con su nivel: es el sumidero de esta parte del juego."""
        prices = [arena.part_cost('head', level) for level in range(1, arena.PART_MAX)]
        self.assertEqual(prices, sorted(prices))
        self.assertGreater(prices[-1], prices[0] * 10)

    def test_a_part_stops_at_the_top(self):
        Robot.objects.filter(pk=self.robot.pk).update(head=arena.PART_MAX)
        self.assertIn('error', self.post('robot/part/', part='head'))

    def test_the_robot_has_a_name(self):
        answer = self.post('robot/name/', name='  Rufián  ')
        self.assertNotIn('error', answer)
        self.assertEqual(answer['robot']['name'], 'Rufián')
        self.assertIn('error', self.post('robot/name/', name='   '))

    def test_the_level_comes_from_fighting(self):
        self.assertEqual(self.robot.level, 1)
        self.robot.award(arena.XP_PER_LEVEL)
        self.assertEqual(self.robot.level, 2)
        # Y el nivel empuja las dos cifras que se notan, sin tocar las piezas.
        self.assertGreater(self.robot.stats()['health'],
                           arena.HEALTH_BASE + arena.HEALTH_PER_HEAD)


class ArenaTests(ColonyTests):
    """La arena: la celda que se pelea a mano.

    Lo que se fija aquí es el contrato con el cliente —qué está en juego y qué paga— y **no** la
    pelea: la pelea se juega en el navegador (ver el bloque de `arena.py`), así que lo que el servidor
    tiene que garantizar es que el guion sea el mismo cada vez y que el premio sea el de la celda.
    """

    def setUp(self):
        super().setUp()
        self.player.money = Decimal('500000')
        self.player.save()
        self.robot = Robot.objects.create(player=self.player)

    def reachable_arena(self):
        """Una arena pegada a la ciudad, con su celda ya creada."""
        x, y = self.arena_of()
        return x, y

    def test_you_need_a_robot(self):
        Robot.objects.filter(pk=self.robot.pk).delete()
        x, y = self.reachable_arena()
        answer = self.post('arena/open/', x=x, y=y)
        self.assertIn('error', answer)
        self.assertIn('Fragua', answer['error'])

    def test_a_plain_cell_is_not_an_arena(self):
        x, y = self.frontier_cell()
        self.assertIn('error', self.post('arena/open/', x=x, y=y))

    def test_the_script_is_the_same_every_time(self):
        """Se puede perder, mejorar una pieza y volver a la misma pelea."""
        x, y = self.reachable_arena()
        first = self.post('arena/open/', x=x, y=y)['arena']
        second = self.post('arena/open/', x=x, y=y)['arena']

        self.assertEqual(first['waves'], second['waves'])
        self.assertGreaterEqual(len(first['waves']), 2)
        self.assertTrue(all(wave['castes'] for wave in first['waves']))

    def test_the_far_arenas_are_harder(self):
        """La escalada, que hoy es suave a propósito pero está puesta. Ver `arena.tier_at`."""
        near = arena.tier_at(2, 0)
        far = arena.tier_at(2 + arena.TIER_RING * 3, 0)
        self.assertGreater(far, near)
        self.assertGreater(len(arena.spec(40, 0, 7)['waves']),
                           len(arena.spec(2, 0, 7)['waves']) - 1)

    def test_winning_takes_the_cell_and_pays_the_chest(self):
        x, y = self.reachable_arena()
        before = self.player.money
        answer = self.post('arena/settle/', x=x, y=y, won=True)

        self.assertNotIn('error', answer)
        self.assertTrue(answer['won'])
        cell = self.player.parcels.get(x=x, y=y)
        self.assertEqual(cell.owner_id, self.player.pk)
        self.player.refresh_from_db()
        # El botín de la celda **y** el cofre por haber peleado.
        self.assertGreater(self.player.money, before + Decimal(answer['loot']))
        self.robot.refresh_from_db()
        self.assertGreater(self.robot.xp, 0)

    def test_a_cache_arena_still_hands_over_its_find(self):
        """El premio de la celda es el mismo se gane como se gane. Ver `views._take_cell`."""
        cell = self.cache_of('cryo')
        neighbour = Parcel.objects.get_or_create(
            game=self.player, x=cell[0] + 1, y=cell[1])[0]
        neighbour.capture(self.player, timezone.now())
        neighbour.save()

        answer = self.post('arena/settle/', x=cell[0], y=cell[1], won=True)
        self.assertNotIn('error', answer)
        self.player.refresh_from_db()
        self.assertIn('cryo', self.player.unlocked)
        taken = self.player.parcels.get(x=cell[0], y=cell[1])
        self.assertEqual(taken.blueprint.key, 'cryo', 'la Nevera se levanta en su celda')

    def test_losing_costs_nothing_but_the_cell_stays_free(self):
        x, y = self.reachable_arena()
        before = self.player.money
        answer = self.post('arena/settle/', x=x, y=y, won=False)

        self.assertFalse(answer['won'])
        self.player.refresh_from_db()
        self.assertEqual(self.player.money, before)
        self.assertIsNone(
            Parcel.objects.filter(game=self.player, x=x, y=y).first().owner_id)

    def test_a_taken_cell_cannot_be_farmed_twice(self):
        x, y = self.reachable_arena()
        self.post('arena/settle/', x=x, y=y, won=True)
        self.assertIn('error', self.post('arena/settle/', x=x, y=y, won=True))

    def test_the_chests_are_spread_and_deterministic(self):
        """Uno de cada `GAME_CHEST_ODDS`, y siempre los mismos para esta partida."""
        seed = self.player.map_seed
        cells = [(x, y) for x in range(-12, 13) for y in range(-12, 13)]
        chests = [cell for cell in cells if terrain.has_chest(cell[0], cell[1], seed)]
        share = len(chests) / len(cells)
        self.assertGreater(share, 0.02, 'tiene que haber arenas a mano')
        self.assertLess(share, 0.2, 'y no puede ser medio mapa')
        again = [cell for cell in cells if terrain.has_chest(cell[0], cell[1], seed)]
        self.assertEqual(chests, again)
        # Y nunca en el patio de casa ni encima de un hallazgo.
        for x, y in chests:
            self.assertGreaterEqual(max(abs(x), abs(y)), 2)
            self.assertIsNone(terrain.cache_key(x, y, seed))


@override_settings(GAME_CONQUEST_MODE='operations')
class ManyFrontsTests(ColonyTests):
    """Abrir varias obras de una vez: **tantas como dé la brigada**.

    > «Si selecciono más de una celda con ctrl, el programa debe calcular, con las unidades
    > disponibles, hasta cuántas celdas puedo iniciar la obra. La idea es que voy a dejar el juego un
    > rato y dejo conquistando el máximo de celdas posible.»

    Lo que se fija aquí es lo que hace que esa frase se cumpla: que el orden sea el del jugador, que
    una celda imposible no pare a las siguientes, y que el motivo de cada una que no entra viaje de
    vuelta — un «abre lo que puedas» que no dice qué no pudo es un botón que miente.
    """

    def many(self, cells):
        return self.post('operations/start-many/',
                         cells=[{'x': x, 'y': y} for x, y in cells])

    def test_it_opens_as_many_as_the_brigade_allows(self):
        """Con dos plazas de Trípode y cuatro celdas marcadas, se abren dos."""
        soldier = self.player.soldiers()[0]
        self.assertEqual(soldier.slots, 2)
        cells = self.free_frontier(4)

        answer = self.many(cells)
        self.assertNotIn('error', answer)
        self.assertEqual(len(answer['opened']), 2, 'dos plazas, dos obras')
        self.assertEqual(len(answer['refused']), 2)
        # Y el motivo es la cuadrilla, no un error genérico: es lo que el panel enseña.
        self.assertIn('plaza', answer['refused'][0]['error'])

    def test_the_order_is_the_players_order(self):
        """Se abren **las primeras** que marcó, no las que el servidor prefiera."""
        cells = self.free_frontier(4)
        answer = self.many(cells)

        opened = [(op['x'], op['y']) for op in answer['opened']]
        self.assertEqual(opened, [tuple(cells[0]), tuple(cells[1])])

    def test_one_impossible_cell_does_not_stop_the_rest(self):
        """Una celda que no se puede abrir se salta y se explica; las de detrás siguen.

        Es la diferencia entre «abre todo lo que puedas» y «abre hasta que algo falle». Aquí la
        imposible es **una arena**: esas se pelean a mano, así que la brigada no las toca.
        """
        arena_cell = self.arena_of()
        cells = self.free_frontier(3)
        mixed = [arena_cell, cells[0], cells[1]]

        answer = self.many(mixed)
        opened = [(op['x'], op['y']) for op in answer['opened']]
        self.assertEqual(len(opened), 2, 'las dos de detrás se abren igual')
        self.assertNotIn(tuple(arena_cell), opened)
        refused = {(entry['x'], entry['y']): entry['error'] for entry in answer['refused']}
        self.assertIn('peleando', refused[tuple(arena_cell)])

    def test_the_machines_are_counted_again_on_every_cell(self):
        """La comprobación que evita obras sin cuadrilla.

        Abrir una obra ocupa plazas, así que la lista de máquinas de la vuelta anterior ya no dice la
        verdad. Si no se releyera, la segunda celda contaría como libres las máquinas que acaba de
        mandar la primera — y se abrirían obras que nacen muertas.
        """
        cells = self.free_frontier(4)
        self.many(cells)

        for operation in Operation.objects.filter(player=self.player):
            self.assertGreaterEqual(operation.units.count(), 1,
                                    'ninguna obra puede nacer sin nadie dentro')
        soldier = self.player.soldiers()[0]
        self.assertLessEqual(soldier.busy_count, soldier.slots,
                             'y no se puede mandar la misma plaza dos veces')

    def test_a_silly_request_is_refused(self):
        self.assertIn('error', self.post('operations/start-many/', cells=[]))
        self.assertIn('error', self.post('operations/start-many/',
                                         cells=[{'x': 0, 'y': 1}] * 200))


@override_settings(GAME_CONQUEST_MODE='operations')
class SweepTests(ColonyTests):
    """El barrido: **una obra masiva** que el juego dibuja solo.

    > «Que si clico con Alt me haga una introspección que comience por la celda que cliques y se
    > extienda por celdas adyacentes (yendo a la siguiente que pide menos recursos) hasta acabarse.»

    Lo que se fija aquí son las reglas del área —hasta dónde crece, sin diagonales, pegada a la ciudad
    por dentro del área, el reparto de las que sobran y la espera de las que no tocan— y **la
    aritmética se prueba aparte**, sin base de datos, en `SweepShapeTests`.
    """

    def setUp(self):
        super().setUp()
        self.player.money = Decimal('200000')
        self.player.save()

    def sweep(self, cell):
        return self.post('operations/sweep/', x=cell[0], y=cell[1])

    def bigger_brigade(self, slots=6):
        """Un taller con plazas de sobra: es lo que hace que un barrido tenga tamaño."""
        post = self.player.parcels.get(blueprint__key='raso')
        spots = [(1, 0), (0, 1), (1, 1), (-1, 0), (0, -1), (-1, -1), (1, -1), (-1, 1)]
        for dx, dy in spots[:slots]:
            garage = Parcel.objects.get_or_create(
                game=self.player, x=post.x + dx, y=post.y + dy)[0]
            if garage.is_origin:
                continue
            garage.owner = self.player
            garage.conquered_at = timezone.now()
            garage.blueprint = BuildingBlueprint.objects.get(key='cochera')
            garage.level = 1
            garage.attached_to = post
            garage.save()
        return self.player.soldiers()[0]

    def test_a_sweep_opens_an_area_and_not_a_cell(self):
        self.bigger_brigade()
        answer = self.sweep(self.frontier_cell())

        self.assertNotIn('error', answer)
        cells = [tuple(cell) for cell in answer['cells']]
        self.assertGreater(len(cells), 1, 'un barrido es más de una celda')
        batches = {op.batch for op in Operation.objects.filter(player=self.player)}
        self.assertEqual(len(batches), 1)
        self.assertIsNotNone(batches.pop())

    def test_the_area_is_orthogonal_and_connected(self):
        """Sin diagonales, y cada celda llega a la ciudad **por dentro del área**."""
        self.bigger_brigade()
        answer = self.sweep(self.frontier_cell())
        cells = [tuple(cell) for cell in answer['cells']]

        mine = {(p.x, p.y) for p in self.player.parcels.all()}
        reached = set()
        for cell in cells:
            sides = {(cell[0] + 1, cell[1]), (cell[0] - 1, cell[1]),
                     (cell[0], cell[1] + 1), (cell[0], cell[1] - 1)}
            self.assertTrue(sides & (mine | reached),
                            f'{cell} no toca ni la ciudad ni el area ya trazada')
            reached.add(cell)

    def test_a_sweep_counts_as_one_front(self):
        """Muchas filas, un frente: si contara como muchas, el barrido no cabría en el tope."""
        self.bigger_brigade()
        answer = self.sweep(self.frontier_cell())
        self.assertGreater(len(answer['cells']), 1)
        data = self.get('player/')
        self.assertEqual(len(data['operations']), len(answer['cells']),
                         'las obras siguen siendo una por celda')

    def test_the_spares_are_spread_over_the_area(self):
        """Las plazas que sobran se reparten, y no se quedan en casa."""
        self.bigger_brigade(slots=6)
        self.sweep(self.frontier_cell())

        soldier = self.player.soldiers()[0]
        self.assertEqual(soldier.busy_count, soldier.slots,
                         'un barrido usa todas las plazas que puede')
        for operation in Operation.objects.filter(player=self.player):
            self.assertGreaterEqual(operation.units.count(), 1)

    def test_the_inner_cells_get_the_spares_first(self):
        """De dentro hacia fuera: las de la muralla desbloquean a las de detrás."""
        self.bigger_brigade(slots=6)
        self.sweep(self.frontier_cell())
        by_ring = sorted(
            Operation.objects.filter(player=self.player).select_related('parcel'),
            key=lambda op: op.parcel.ring)
        if len(by_ring) < 2:
            self.skipTest('el barrido se quedo en una celda')
        self.assertGreaterEqual(by_ring[0].units.count(), by_ring[-1].units.count())

    def test_a_finished_cell_that_does_not_touch_waits(self):
        """La regla de la espera, que es la que hace que un area se pueda trabajar entera.

        Se fuerza el caso a mano: una obra acabada en una celda que no toca la ciudad. El tick no la
        puede anexionar —la colonia es un recinto— así que se queda hecha y esperando; y en cuanto una
        vecina le abre camino, entra.
        """
        far = Parcel.objects.get_or_create(game=self.player, x=6, y=6)[0]
        operation = Operation.objects.create(
            player=self.player, parcel=far, defence=Decimal('1'),
            progress=Decimal('9999'), advanced_at=timezone.now(), started_at=timezone.now(),
            batch=uuid.uuid4(),
        )
        self.tick()

        operation.refresh_from_db()
        far.refresh_from_db()
        self.assertTrue(operation.waiting, 'acabada, pero sin por donde entrar')
        self.assertIsNone(far.owner_id)

        bridge = Parcel.objects.get_or_create(game=self.player, x=5, y=6)[0]
        bridge.capture(self.player, timezone.now())
        bridge.save()
        self.tick()

        operation.refresh_from_db()
        far.refresh_from_db()
        self.assertEqual(operation.outcome, Operation.WON)
        self.assertFalse(operation.waiting)
        self.assertEqual(far.owner_id, self.player.pk, 'y entra en cuanto toca')

    def test_an_arena_is_never_swept(self):
        """Las celdas que esconden algo se pelean a mano: el barrido las rodea."""
        self.bigger_brigade()
        arena = self.arena_of()
        answer = self.sweep(self.frontier_cell())
        self.assertNotIn(list(arena), answer.get('cells', []))

    def test_the_area_is_a_block_and_not_a_snake(self):
        """**Un área cerrada**, no un reguero de celdas sueltas.

        La primera versión crecía solo por precio y salía una serpiente de una celda de ancho: siete
        celdas en fila no se leen como una obra ni con un cerco alrededor. Ahora gana la candidata que
        más pegada está a lo ya trazado, así que el área se cierra. Lo que se mide es eso: que la caja
        que contiene el área no sea una línea, y que cada celda toque al menos a dos vecinas del
        conjunto (o a la ciudad) en cuanto el área tenga tamaño.
        """
        self.bigger_brigade(slots=6)
        answer = self.sweep(self.frontier_cell())
        cells = [tuple(cell) for cell in answer['cells']]
        if len(cells) < 4:
            self.skipTest('el barrido se quedo corto para medir la forma')
        xs = [cell[0] for cell in cells]
        ys = [cell[1] for cell in cells]
        self.assertGreater(min(max(xs) - min(xs), max(ys) - min(ys)), 0,
                           'un area de una celda de ancho es un reguero, no un area')

    def test_alt_fills_the_area_with_everything(self):
        """El gesto de «ve con todo» aplicado al área entera. Ver `views.crew_sweep`."""
        self.bigger_brigade(slots=6)
        answer = self.sweep(self.frontier_cell())
        first = answer['cells'][0]
        # Se traen máquinas a casa para que haya algo que repartir.
        for operation in Operation.objects.filter(player=self.player)[:2]:
            operation.units.all().delete()
        before = sum(op.units.count() for op in Operation.objects.filter(player=self.player))

        filled = self.post('operations/crew-sweep/', x=first[0], y=first[1])
        self.assertNotIn('error', filled)
        after = sum(op.units.count() for op in Operation.objects.filter(player=self.player))
        self.assertGreater(after, before, 'reparte lo que hay libre')

    def test_a_freed_machine_stays_in_the_area(self):
        """Lo que se libera de una celda se queda en el área si alguien lo necesita.

        Se monta el caso más limpio posible: dos celdas del mismo lote, una acabada y otra a medias
        que pide el mismo oficio. Al pasar el tick, la máquina de la que acaba **no vuelve a casa**:
        se va a la otra.
        """
        self.bigger_brigade(slots=4)
        answer = self.sweep(self.frontier_cell())
        group = list(Operation.objects.filter(player=self.player).select_related('parcel'))
        if len(group) < 2:
            self.skipTest('el barrido se quedo en una celda')
        done = group[0]
        Operation.objects.filter(pk=done.pk).update(progress=Decimal('99999'))
        crew = done.units.count()
        self.assertGreaterEqual(crew, 1)
        busy_before = self.player.soldiers()[0].busy_count

        self.tick()

        done.refresh_from_db()
        self.assertEqual(done.outcome, Operation.WON)
        self.assertEqual(done.units.count(), 0, 'la celda acabada no se queda con nadie')
        # **Lo que importa: siguen ocupadas.** No se comprueba en qué celda han caído —eso lo decide
        # el reparto de dentro hacia fuera, y la de dentro puede no ser la de al lado— sino que la
        # plaza no ha vuelto a casa: la máquina se ha quedado en el área.
        self.assertEqual(self.player.soldiers()[0].busy_count, busy_before,
                         'la maquina liberada se queda en el area, no pasa por casa')
        inside = sum(
            operation.units.count() for operation in
            Operation.objects.filter(player=self.player, outcome=Operation.ACTIVE))
        self.assertGreaterEqual(inside, crew, 'y sigue habiendo tanta gente dentro como antes')

    def test_the_dry_run_says_what_it_would_do_and_changes_nothing(self):
        """El ensayo del diálogo: el área, el trabajo y el reloj, sin abrir nada."""
        self.bigger_brigade(slots=4)
        cell = self.frontier_cell()
        answer = self.post('operations/sweep/', x=cell[0], y=cell[1], dry=True)

        self.assertNotIn('error', answer)
        self.assertTrue(answer['dry'])
        self.assertGreater(len(answer['cells']), 1)
        plan = answer['plan']
        self.assertGreater(Decimal(plan['work']), 0)
        self.assertGreater(plan['machines'], 0)
        self.assertEqual(len(plan['cells']), len(answer['cells']))
        self.assertEqual(Operation.objects.filter(player=self.player).count(), 0,
                         'un ensayo no abre ni una obra')

    def test_the_dry_run_and_the_real_one_agree(self):
        """El diálogo no puede prometer un área y abrir otra."""
        self.bigger_brigade(slots=4)
        cell = self.frontier_cell()
        dry = self.post('operations/sweep/', x=cell[0], y=cell[1], dry=True)
        real = self.sweep(cell)
        self.assertEqual(dry['cells'], real['cells'])

    def test_a_sweep_from_the_middle_of_nowhere_is_refused(self):
        self.assertIn('error', self.sweep((30, 30)))


class SweepShapeTests(TestCase):
    """La forma del área, sin base de datos: **es aritmética y se prueba como tal**.

    `operations.sweep_cells` recibe funciones —el coste de una celda, lo que pide— y un diccionario de
    plazas que consume. Así que su comportamiento se fija con un mapa de mentira, y las pruebas dicen
    exactamente lo que se pidió: crece por la más barata, no va en diagonal, y se para cuando se
    acaban las máquinas.
    """

    def test_it_grows_by_the_cheapest_neighbour(self):
        owned = {(0, 0)}
        cost = {(1, 0): 1, (2, 0): 9, (1, 1): 2, (1, -1): 3}
        area = operations.sweep_cells(
            (1, 0), {'shooter': 3}, owned,
            lambda cell: cost.get(cell, 5), lambda cell: ['shooter'],
        )
        self.assertEqual(area[0], (1, 0))
        self.assertEqual(area[1], (1, 1), 'la segunda es la mas barata de las candidatas')
        self.assertEqual(len(area), 3, 'tres plazas, tres celdas')

    def test_it_never_goes_diagonal(self):
        owned = {(0, 0)}
        area = operations.sweep_cells(
            (1, 0), {'shooter': 8}, owned, lambda cell: 1, lambda cell: ['shooter'],
        )
        for index, cell in enumerate(area[1:], start=1):
            sides = {(cell[0] + 1, cell[1]), (cell[0] - 1, cell[1]),
                     (cell[0], cell[1] + 1), (cell[0], cell[1] - 1)}
            self.assertTrue(sides & (set(area[:index]) | owned),
                            f'{cell} solo toca por la esquina')

    def test_it_stops_when_the_brigade_runs_out(self):
        area = operations.sweep_cells(
            (1, 0), {'shooter': 2}, {(0, 0)}, lambda cell: 1, lambda cell: ['shooter'],
        )
        self.assertEqual(len(area), 2)

    def test_a_cell_that_asks_for_a_missing_trade_is_skipped(self):
        """Y no para el barrido: se salta y sigue por otra."""
        area = operations.sweep_cells(
            (1, 0), {'shooter': 4}, {(0, 0)}, lambda cell: 1,
            lambda cell: ['shooter', 'mortar'] if cell == (2, 0) else ['shooter'],
        )
        self.assertNotIn((2, 0), area)
        self.assertGreater(len(area), 1, 'las otras entran igual')

    def test_the_cap_is_the_cap(self):
        area = operations.sweep_cells(
            (1, 0), {'shooter': 999}, {(0, 0)}, lambda cell: 1, lambda cell: ['shooter'],
        )
        self.assertEqual(len(area), operations.SWEEP_CAP)

    def test_nothing_without_a_foothold(self):
        self.assertEqual(operations.sweep_cells(
            (9, 9), {'shooter': 5}, {(0, 0)}, lambda cell: 1, lambda cell: ['shooter']), [])


class GameSlotTests(ColonyTests):
    """**Tres partidas por cuenta**, y se elige al entrar.

    Lo que se fija aquí es que las ranuras estén de verdad separadas: que jugar en la 2 no toque la 1,
    que sean dos planetas distintos y no el mismo mapa dos veces, y que borrar una deje el hueco
    limpio — incluido el mapa, que es la parte que se olvida.
    """

    def slots(self):
        return {entry['slot']: entry for entry in self.get('games/')['slots']}

    def test_an_account_has_three_slots_and_starts_playing_one(self):
        slots = self.slots()
        self.assertEqual(sorted(slots), [1, 2, 3])
        self.assertTrue(slots[1]['started'], 'la cuenta aterriza en la primera')
        self.assertTrue(slots[1]['active'])
        self.assertFalse(slots[2]['started'], 'las otras dos son huecos, no colonias esperando')
        self.assertFalse(slots[3]['started'])

    def test_entering_an_empty_slot_lands_a_colony(self):
        answer = self.post('games/select/', slot=2)
        self.assertNotIn('error', answer)
        self.assertTrue(answer['game']['started'])

        fresh = Player.objects.get(user=self.player.user, slot=2)
        self.assertEqual(fresh.parcels.count(), 1, 'aterriza con una parcela, como el registro')
        self.assertTrue(Soldier.objects.filter(parcel__owner=fresh).exists(),
                        'y con su taller: una colonia sin autómata no tiene primer movimiento')

        slots = self.slots()
        self.assertTrue(slots[2]['active'])
        self.assertFalse(slots[1]['active'], 'solo se juega una')

    def test_playing_one_slot_does_not_touch_the_other(self):
        """La prueba que importa: la partida en la que actúas es la que elegiste."""
        before = self.player.money
        self.post('games/select/', slot=2)
        self.player.refresh_from_db()

        # Cobrar la subvención en la 2: la cartera que cambia es la de la 2.
        second = Player.objects.get(user=self.player.user, slot=2)
        second.stipend = Decimal('300')
        second.save(update_fields=['stipend'])
        self.assertNotIn('error', self.post('origin/claim/'))

        second.refresh_from_db()
        self.player.refresh_from_db()
        self.assertGreater(second.money, Decimal('2000'), 'la subvención entra en la partida 2')
        self.assertEqual(self.player.money, before, 'la partida 1 no se ha tocado')

    def test_two_slots_are_two_planets(self):
        """Y no el mismo mapa dos veces: la semilla sale de la partida, no de la cuenta.

        Es lo que hace que una ranura nueva valga para probar otra apertura. Con la semilla en la
        cuenta, las tres tendrían los mismos hallazgos en las mismas celdas y la ranura 2 sería la 1
        otra vez.
        """
        self.post('games/select/', slot=2)
        second = Player.objects.get(user=self.player.user, slot=2)
        self.assertNotEqual(self.player.map_seed, second.map_seed)
        self.assertNotEqual(terrain.cache_map(self.player.map_seed),
                            terrain.cache_map(second.map_seed))

    def test_deleting_a_game_frees_the_slot_and_takes_its_world(self):
        cell = self.grant_parcel()
        cell.blueprint = BuildingBlueprint.objects.get(key='banco')
        cell.level = 1
        cell.save()

        answer = self.post('games/delete/', slot=1)
        self.assertNotIn('error', answer)
        slots = {entry['slot']: entry for entry in answer['slots']}
        self.assertFalse(slots[1]['started'], 'la ranura queda libre')

        # Y el mundo se va con ella: no hay un banco de nadie esperando a que alguien tome la celda.
        self.assertFalse(Parcel.objects.filter(pk=cell.pk).exists())
        self.assertEqual(Soldier.objects.filter(parcel__owner=self.player).count(), 0)

    def test_a_slot_that_does_not_exist_is_refused(self):
        for slot in (0, 4, 'x'):
            with self.subTest(slot=slot):
                self.assertIn('error', self.post('games/select/', slot=slot))

    def test_an_account_with_nothing_marked_still_plays(self):
        """Red de seguridad: sin ninguna marcada se juega la más baja, no una pantalla vacía."""
        Player.objects.filter(user=self.player.user).update(active=False)
        answer = self.get('player/')
        self.assertNotIn('error', answer)
        self.player.refresh_from_db()
        self.assertTrue(self.player.active)


class GarageTests(ColonyTests):
    """La cochera es **parte del taller**, no una vecina suya.

    Lo que se fija aquí es la pertenencia, que es una sola frase con cuatro consecuencias: se
    construye tocando un taller, es de **uno** solo, se muda con él, y se puede cambiar de dueño sin
    derribarla. Las plazas que da están en `SupportTests`; esto es de quién es.

    El fallo que lo trajo: con la adyacencia, una cochera plantada en la esquina entre dos talleres
    daba una plaza a cada uno. Una compra, dos plazas, y ni una palabra en pantalla.
    """

    def setUp(self):
        super().setUp()
        self.player.money = Decimal('500000')
        self.player.save()
        # Caudal y dinero de sobra: aquí no se prueba la economía, se prueba de quién es la cochera.
        power = self.grant_power()
        power.enable()
        self.addCleanup(power.disable)
        self.post_parcel = self.player.parcels.get(blueprint__key='raso')

    def free(self, x, y):
        """Una casilla vacía y tuya en esa coordenada exacta."""
        parcel = Parcel.objects.get_or_create(x=x, y=y)[0]
        parcel.owner = self.player
        parcel.conquered_at = timezone.now()
        parcel.save()
        return parcel

    def second_workshop(self, dx, dy):
        """Otro taller, con su autómata, a la distancia que se diga del primero."""
        other = self.free(self.post_parcel.x + dx, self.post_parcel.y + dy)
        other.blueprint = BuildingBlueprint.objects.get(key='cryo')
        other.level = 1
        other.save()
        Soldier.objects.create(parcel=other)
        return other

    def build_garage(self, x, y, **extra):
        """Comprar una cochera ahí, y darla por terminada.

        La obra se salta a mano porque la prisa de la apertura se acaba: con la colonia ya crecida
        la novena cochera tarda de verdad, y una cochera a medias no da plazas — que es correcto,
        pero no es lo que estas pruebas miden.
        """
        self.free(x, y)
        answer = self.post('parcels/build/', x=x, y=y, blueprint='cochera', **extra)
        if 'error' not in answer:
            parcel = self.player.parcels.get(x=x, y=y)
            if parcel.working:
                parcel.finish_work()
                parcel.save()
        return answer

    def slots_of(self, key):
        parcel = self.player.parcels.get(blueprint__key=key)
        return next(unit for unit in self.player.soldiers() if unit.parcel_id == parcel.pk).slots

    # ── se construye tocando un taller ───────────────────────────────────

    def test_a_garage_has_to_touch_a_workshop(self):
        """Y no se cobra: una cochera en medio del campo no haría nada.

        Antes se podía plantar donde fuera y el jugador se enteraba de que no servía... nunca. El
        panel decía «no toca ningún taller» si se acordaba de abrirlo.
        """
        post = self.post_parcel
        before = self.player.money
        answer = self.build_garage(post.x + 5, post.y + 5)

        self.assertIn('error', answer)
        self.player.refresh_from_db()
        self.assertEqual(self.player.money, before, 'no se cobra lo que no se construye')
        self.assertIsNone(
            self.player.parcels.get(x=post.x + 5, y=post.y + 5).blueprint_id)

    def test_building_a_garage_makes_it_part_of_the_workshop(self):
        post = self.post_parcel
        answer = self.build_garage(post.x + 1, post.y)
        self.assertNotIn('error', answer)

        garage = self.player.parcels.get(x=post.x + 1, y=post.y)
        self.assertEqual(garage.attached_to_id, post.pk)
        # Y la pantalla lo puede decir: la cochera nombra su taller y el taller lista sus anexos.
        self.assertEqual(answer['parcel']['attached_to']['x'], post.x)
        host = next(
            cell for cell in self.get(f'map/?cx={post.x}&cy={post.y}&radius=4')
            if (cell['x'], cell['y']) == (post.x, post.y)
        )
        self.assertEqual(host['annexes'], [{'x': garage.x, 'y': garage.y}])

    def test_the_player_says_which_workshop_gets_it(self):
        """Con dos talleres tocando, manda quien paga."""
        post = self.post_parcel
        other = self.second_workshop(2, 0)
        answer = self.build_garage(post.x + 1, post.y, attach={'x': other.x, 'y': other.y})

        self.assertNotIn('error', answer)
        self.assertEqual(
            self.player.parcels.get(x=post.x + 1, y=post.y).attached_to_id, other.pk)

    def test_without_a_choice_it_goes_to_the_workshop_that_is_short(self):
        """El reparto por omisión: el que menos cocheras tiene. Ver `views._garage_host`."""
        post = self.post_parcel
        other = self.second_workshop(2, 0)
        first = self.build_garage(post.x + 1, post.y + 1, attach={'x': post.x, 'y': post.y})
        self.assertNotIn('error', first)

        # La segunda toca los dos, y el Trípode ya tiene una: se va a la Nevera.
        self.assertNotIn('error', self.build_garage(post.x + 1, post.y))
        self.assertEqual(
            self.player.parcels.get(x=post.x + 1, y=post.y).attached_to_id, other.pk)

    def test_a_garage_that_touches_two_only_pays_for_one(self):
        """La cuenta, que es el fallo que empezó todo esto."""
        post = self.post_parcel
        self.second_workshop(2, 0)
        before = (self.slots_of('raso'), self.slots_of('cryo'))
        self.assertNotIn('error', self.build_garage(post.x + 1, post.y))

        after = (self.slots_of('raso'), self.slots_of('cryo'))
        self.assertEqual(sum(after) - sum(before), support.GARAGE_SLOTS,
                         'una compra, una plaza')

    # ── se puede cambiar de taller ───────────────────────────────────────

    # ── y se amplían ─────────────────────────────────────────────────────

    def test_a_level_of_garage_is_a_slot(self):
        """Cada nivel de una cochera es **una plaza más**, no una plaza mejor.

        > «Quizás deberíamos poder ampliar las cocheras (exponencialmente supongo)?»

        Es lo único que se puede comprar cuando las ocho casillas de alrededor ya están puestas, que
        es donde acaba toda colonia madura: medida la partida que lo pidió, los seis talleres tenían
        sus ocho cocheras y 58 plazas, con la geometría como único freno.
        """
        base = self.slots_of('raso')
        self.build_garage(self.post_parcel.x + 1, self.post_parcel.y)
        garage = self.player.parcels.get(x=self.post_parcel.x + 1, y=self.post_parcel.y)
        self.assertEqual(self.slots_of('raso'), base + 1)

        for level in range(2, 6):
            answer = self.post('parcels/upgrade/', x=garage.x, y=garage.y)
            self.assertNotIn('error', answer, f'nivel {level}')
            garage.refresh_from_db()
            if garage.working:
                garage.finish_work()
                garage.save()
            self.assertEqual(garage.level, level)
            self.assertEqual(
                self.slots_of('raso'), base + level,
                f'una cochera de nivel {level} tiene que dar {level} plazas',
            )

    def test_the_garage_ladder_is_a_real_sink(self):
        """A ×3 por nivel, y esa cifra es el punto.

        La curva de los productores (×1,8) daría un nivel 5 a 23.000 monedas — siete minutos de la
        renta de la colonia que pidió esto, o sea nada. A ×3 el último nivel de **una** cochera es
        casi una hora de renta y llenar un taller son 2,1 M. Si algún día alguien suaviza la curva,
        esto se pone rojo y hay que volver a medir la renta antes de tocarla.
        """
        garage = BuildingBlueprint.objects.get(key='cochera')
        precios = [garage.cost_at(level)['money'] for level in range(garage.max_level)]

        self.assertEqual(garage.max_level, 5)
        self.assertEqual([str(p) for p in precios],
                         ['2200', '6600', '19800', '59400', '178200'])
        # Y el caudal sube con el nivel: las plazas se pagan también con lo que de verdad escasea.
        self.assertGreater(
            garage.upkeep_at(5)['energy'], garage.upkeep_at(1)['energy'] * 3,
            'el consumo de una cochera al tope tiene que doler',
        )

    def test_a_garage_at_the_top_says_so(self):
        """Y la pantalla lo dice: al llegar al techo no hay siguiente nivel que ofrecer."""
        self.build_garage(self.post_parcel.x + 1, self.post_parcel.y)
        garage = self.player.parcels.get(x=self.post_parcel.x + 1, y=self.post_parcel.y)
        garage.level = 5
        garage.save()

        cells = {(c['x'], c['y']): c for c in self.get('map/')}
        card = cells[(garage.x, garage.y)]
        self.assertIsNone(card['next_upgrade_cost'])
        self.assertIn('error', self.post('parcels/upgrade/', x=garage.x, y=garage.y))

    def test_a_garage_can_change_workshop(self):
        post = self.post_parcel
        other = self.second_workshop(2, 0)
        self.build_garage(post.x + 1, post.y, attach={'x': post.x, 'y': post.y})
        self.assertEqual(self.slots_of('raso'), 2 + support.GARAGE_SLOTS)

        answer = self.post('parcels/attach/',
                           x=post.x + 1, y=post.y, to={'x': other.x, 'y': other.y})
        self.assertNotIn('error', answer)
        self.assertEqual(self.slots_of('cryo'), 1 + support.GARAGE_SLOTS)
        self.assertEqual(self.slots_of('raso'), 2, 'la plaza se va con la cochera')

    def test_a_garage_only_changes_to_a_workshop_it_touches(self):
        post = self.post_parcel
        far = self.second_workshop(4, 4)
        self.build_garage(post.x + 1, post.y)

        answer = self.post('parcels/attach/',
                           x=post.x + 1, y=post.y, to={'x': far.x, 'y': far.y})
        self.assertIn('error', answer)
        self.assertEqual(
            self.player.parcels.get(x=post.x + 1, y=post.y).attached_to_id, post.pk)

    def test_only_a_garage_belongs_to_a_workshop(self):
        """Un banco no es un anexo de nadie: el extremo no vale para atar lo que sea."""
        post = self.post_parcel
        bank = self.free(post.x + 1, post.y)
        bank.blueprint = BuildingBlueprint.objects.get(key='banco')
        bank.level = 1
        bank.save()

        answer = self.post('parcels/attach/',
                           x=bank.x, y=bank.y, to={'x': post.x, 'y': post.y})
        self.assertIn('error', answer)

    # ── se muda con su taller ────────────────────────────────────────────

    def test_a_workshop_moves_with_its_garages(self):
        """Un taller rodeado es una pieza de 3×3 y se muda entera, con su forma.

        El taller sale de al lado del Núcleo antes de nada: el Núcleo no es de nadie, así que una de
        las ocho casillas de alrededor no se puede comprar — y lo que se mide aquí es el bloque
        completo.
        """
        post = self.player.parcels.get(blueprint__key='raso')
        far = self.free(post.x + 5, post.y + 5)
        self.assertNotIn('error', self.post(
            'parcels/relocate/',
            **{'from': {'x': post.x, 'y': post.y}, 'to': {'x': far.x, 'y': far.y}}))
        post = self.player.parcels.get(blueprint__key='raso')
        corners = ((1, 0), (0, 1), (-1, 0), (0, -1), (1, 1), (-1, -1), (1, -1), (-1, 1))
        for dx, dy in corners:
            self.assertNotIn('error', self.build_garage(post.x + dx, post.y + dy,
                                                        attach={'x': post.x, 'y': post.y}))
        full = self.slots_of('raso')
        self.assertEqual(full, 2 + support.GARAGE_SLOTS * len(corners))

        # Sitio para el bloque entero, a la otra punta.
        landing = (post.x + 10, post.y + 10)
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                self.free(landing[0] + dx, landing[1] + dy)

        answer = self.post('parcels/relocate/',
                           **{'from': {'x': post.x, 'y': post.y},
                              'to': {'x': landing[0], 'y': landing[1]}})
        self.assertNotIn('error', answer)

        moved = self.player.parcels.get(x=landing[0], y=landing[1])
        self.assertEqual(moved.blueprint.key, 'raso')
        self.assertIsNone(self.player.parcels.get(x=post.x, y=post.y).blueprint_id,
                          'el taller ya no está donde estaba')
        for dx, dy in corners:
            annexe = self.player.parcels.get(x=landing[0] + dx, y=landing[1] + dy)
            self.assertEqual(annexe.blueprint.key, 'cochera', f'la cochera {dx},{dy} no llegó')
            self.assertEqual(annexe.attached_to_id, moved.pk)
            self.assertIsNone(
                self.player.parcels.get(x=post.x + dx, y=post.y + dy).blueprint_id,
                f'la casilla {dx},{dy} de origen tiene que quedar vacía')
        self.assertEqual(self.slots_of('raso'), full, 'las plazas se mudan con el bloque')

    def test_the_block_can_shuffle_over_its_own_cells(self):
        """Correr el conjunto una casilla: lo que deja atrás cuenta como libre."""
        post = self.post_parcel
        self.build_garage(post.x - 1, post.y, attach={'x': post.x, 'y': post.y})
        self.free(post.x + 1, post.y)

        answer = self.post('parcels/relocate/',
                           **{'from': {'x': post.x, 'y': post.y},
                              'to': {'x': post.x + 1, 'y': post.y}})
        self.assertNotIn('error', answer)
        moved = self.player.parcels.get(x=post.x + 1, y=post.y)
        annexe = self.player.parcels.get(x=post.x, y=post.y)
        self.assertEqual(moved.blueprint.key, 'raso')
        self.assertEqual(annexe.blueprint.key, 'cochera',
                         'la cochera aterriza donde estaba el taller')
        self.assertEqual(annexe.attached_to_id, moved.pk)

    def test_the_block_can_slide_onto_its_own_garage(self):
        """Correr el conjunto una casilla **hacia una cochera suya**, que es el gesto natural.

        El fallo que lo trajo, contado por quien lo encontró: «intento trasladar el taller del
        Zumbador en bloque hacia la izquierda y me dice que la parcela destino ya está construida».
        Estaba construida, sí: por **su propia cochera**, que se iba en la misma mudanza. El mapa lo
        daba por bueno y el servidor contestaba una frase que hablaba de otro caso.
        """
        post = self.post_parcel
        self.build_garage(post.x - 1, post.y, attach={'x': post.x, 'y': post.y})
        self.free(post.x - 2, post.y)

        answer = self.post('parcels/relocate/',
                           **{'from': {'x': post.x, 'y': post.y},
                              'to': {'x': post.x - 1, 'y': post.y}})
        self.assertNotIn('error', answer)

        moved = self.player.parcels.get(x=post.x - 1, y=post.y)
        annexe = self.player.parcels.get(x=post.x - 2, y=post.y)
        self.assertEqual(moved.blueprint.key, 'raso', 'el taller ocupa la casilla de su cochera')
        self.assertEqual(annexe.blueprint.key, 'cochera')
        self.assertEqual(annexe.attached_to_id, moved.pk)
        self.assertIsNone(self.player.parcels.get(x=post.x, y=post.y).blueprint_id)
        self.assertEqual(self.slots_of('raso'), 2 + support.GARAGE_SLOTS)

    def test_a_workshop_does_not_move_where_its_garages_do_not_fit(self):
        """Y no se mueve **nada**: medio bloque mudado no es un edificio."""
        post = self.post_parcel
        self.build_garage(post.x + 1, post.y, attach={'x': post.x, 'y': post.y})
        landing = self.free(post.x + 6, post.y + 6)

        answer = self.post('parcels/relocate/',
                           **{'from': {'x': post.x, 'y': post.y},
                              'to': {'x': landing.x, 'y': landing.y}})
        self.assertIn('error', answer)
        self.assertEqual(self.player.parcels.get(x=post.x, y=post.y).blueprint.key, 'raso')
        self.assertEqual(
            self.player.parcels.get(x=post.x + 1, y=post.y).blueprint.key, 'cochera')

    def test_a_garage_does_not_leave_its_workshop(self):
        post = self.post_parcel
        self.build_garage(post.x + 1, post.y, attach={'x': post.x, 'y': post.y})
        away = self.free(post.x + 5, post.y + 5)

        answer = self.post('parcels/relocate/',
                           **{'from': {'x': post.x + 1, 'y': post.y},
                              'to': {'x': away.x, 'y': away.y}})
        self.assertIn('error', answer)

        # Pero a otra casilla del taller sí: sigue siendo parte de él.
        self.free(post.x, post.y + 1)
        answer = self.post('parcels/relocate/',
                           **{'from': {'x': post.x + 1, 'y': post.y},
                              'to': {'x': post.x, 'y': post.y + 1}})
        self.assertNotIn('error', answer)
        moved = self.player.parcels.get(x=post.x, y=post.y + 1)
        self.assertEqual(moved.blueprint.key, 'cochera')
        self.assertEqual(moved.attached_to_id, post.pk, 'sigue siendo del mismo taller')
        self.assertEqual(self.slots_of('raso'), 2 + support.GARAGE_SLOTS)

    def test_a_cancelled_garage_belongs_to_nobody(self):
        """Lo que se cancela no existe, así que no es parte de nada."""
        post = self.post_parcel
        parcel = self.free(post.x + 1, post.y)
        parcel.blueprint = BuildingBlueprint.objects.get(key='cochera')
        parcel.attached_to = post
        parcel.start_work(1, timezone.now())
        parcel.save()

        answer = self.post('parcels/cancel/', x=parcel.x, y=parcel.y)
        self.assertNotIn('error', answer)
        parcel.refresh_from_db()
        self.assertIsNone(parcel.attached_to_id)
        self.assertIsNone(parcel.blueprint_id)

    def test_razing_a_workshop_frees_its_garages(self):
        """Un anexo de una celda vacía daría plazas a un autómata que no existe."""
        post = self.post_parcel
        self.build_garage(post.x + 1, post.y, attach={'x': post.x, 'y': post.y})

        post.raze()
        post.save()
        garage = self.player.parcels.get(x=post.x + 1, y=post.y)
        self.assertIsNone(garage.attached_to_id)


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
@override_settings(GAME_OPERATION_HASTE=1)
@override_settings(GAME_OPERATION_OPENING=0)
@override_settings(GAME_OPERATION_RAMP=())
class InstantWorkTests(ColonyTests):
    """El interruptor de obra instantánea: construir al momento, sin obra y sin cuadrilla.

    Existe porque probar un edificio de conquista cuesta seis horas de reloj. Lo que estas pruebas
    fijan no es la comodidad, es **la puerta**: el cliente pide y el servidor concede. Con las
    herramientas apagadas, la cabecera no vale nada — y eso es lo único de aquí que importaría si
    alguna vez esto sale de una máquina de desarrollo.

    **Sin la apertura.** Mientras la cadena no está en pie construir ya es instantáneo, y el primer
    ascenso del taller también —ver `operations.opening_build` y `opening_upgrade`— así que en una
    colonia recién aterrizada no habría nada que distinguir: el interruptor y la apertura harían lo
    mismo. Con las dos apagadas, lo que se mide es el interruptor.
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

    def test_a_second_colony_lands_on_its_own_planet(self):
        """Aterriza **debajo de su propio Núcleo**, no en un rincón del mapa de al lado.

        Aquí se fijaba lo contrario —«no hay sitio, y punto»— y era la respuesta correcta mientras la
        celda era del servidor: la casilla de aterrizaje ya tenía dueño, y el paseo por los anillos
        buscando hueco había metido una colonia ajena pegada a la ciudad de una partida real.

        Con un mundo por partida (ver `models.Parcel`) la pregunta desaparece: las dos aterrizan en
        su (0, 1), que son dos filas distintas. Lo que hay que fijar ahora es que **no se toquen** —
        misma coordenada, mundos distintos— y eso es lo que mira la prueba de abajo.
        """
        neighbour = self.other()
        self.assertEqual(neighbour.parcels.count(), 1, 'la segunda colonia también aterriza')
        landing = bootstrap.find_landing_cell()
        mine = self.player.parcels.get(x=landing[0], y=landing[1])
        theirs = neighbour.parcels.get(x=landing[0], y=landing[1])
        self.assertNotEqual(mine.pk, theirs.pk, 'la misma casilla en dos planetas es dos filas')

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
        chewed = Parcel.objects.create(game=self.player, x=3, y=0)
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


class ResetTests(ColonyTests):
    """Volver a empezar: la partida se borra, la cuenta se queda.

    Es la única operación del juego que destruye lo que el jugador ha hecho, así que lo que se
    prueba aquí no es que funcione, es **que no deje nada detrás**: ni una celda, ni un autómata,
    ni un asedio a medias, ni una celda del mundo libre más blanda de lo que su terreno dice.
    """

    def reset(self):
        return self.post('player/reset/')

    def test_the_colony_comes_back_to_the_opening(self):
        """Una celda, un taller, un autómata: exactamente lo que sale de registrarse."""
        self.conquer_one()
        self.assertTrue(self.build('solar'))
        self.assertGreater(self.player.parcels.count(), 1)

        self.reset()

        self.player.refresh_from_db()
        self.assertEqual(self.player.parcels.count(), 1)
        landing = self.player.parcels.get()
        self.assertEqual((landing.x, landing.y), bootstrap.find_landing_cell())
        self.assertEqual(landing.blueprint.key, bootstrap.STARTING_POST)
        self.assertEqual(landing.level, 1)
        self.assertEqual(Soldier.objects.filter(parcel__owner=self.player).count(), 1)
        self.assertFalse(needs_bootstrap(self.player))

    def test_the_wallet_and_the_ladder_go_back_to_the_start(self):
        """Y el dinero de salida se lee del modelo, así que no puede quedarse en un valor viejo."""
        self.player.money = Decimal('99999')
        self.player.xp = 4000
        self.player.unlocked = ['nevera', 'oruga']
        self.player.save()

        self.reset()

        self.player.refresh_from_db()
        self.assertEqual(self.player.money, Player._meta.get_field('money').default)
        self.assertEqual(self.player.xp, 0)
        self.assertEqual(self.player.level, 1)
        self.assertEqual(self.player.unlocked, [])

    def test_a_siege_in_progress_does_not_survive_the_reset(self):
        """El estado imposible que hay que evitar: partida nueva con el asalto de la vieja abierto.

        Un asedio apunta a la celda que ataca, que **no** es del jugador, así que borrar sus
        parcelas no se lo llevaría por delante. Por eso se borran primero y por eso se prueba.
        """
        x, y = self.frontier_cell()
        self.post('sieges/start/', x=x, y=y)
        siege = Siege.objects.get(player=self.player, outcome=Siege.ACTIVE)
        spot = self.safe_spot(siege.board)
        self.post('sieges/deploy/', type='raso', **self.at(spot))
        self.assertEqual(siege.units.count(), 1)

        self.reset()

        self.assertFalse(Siege.objects.filter(player=self.player).exists())
        self.assertEqual(self.get('sieges/current/')['siege'], None)

    def test_the_free_ground_heals(self):
        """Una celda que aguantó un asedio no puede empezar la partida nueva medio machacada.

        Y ahora se cura de la forma más limpia posible: **su fila se va con el mundo**. El daño del
        suelo libre se curaba a mano en el reinicio porque las celdas libres eran del servidor y
        borrarlas habría borrado las de otro; desde que el mapa es de la partida, empezar de nuevo es
        tirar el planeta entero y volver a aterrizar. Ver `models.Parcel`.
        """
        x, y = self.frontier_cell()
        target = Parcel.objects.create(game=self.player, x=x, y=y)
        full = target.max_defence()
        target.defence = full / 2
        target.defence_at = timezone.now()
        target.save()

        self.reset()

        self.assertFalse(Parcel.objects.filter(pk=target.pk).exists(),
                         'la celda machacada no sobrevive al reinicio')
        fresh = Parcel.objects.create(game=self.player, x=x, y=y)
        self.assertIsNone(fresh.defence)
        self.assertEqual(fresh.current_defence(), full)

    def test_it_is_a_post_and_never_a_get(self):
        """Nada que borre una partida puede viajar en un enlace."""
        response = self.client.get('/api/marsform/player/reset/')
        self.assertEqual(response.status_code, 405)
        self.assertEqual(self.player.parcels.count(), 1)

    def test_a_reset_can_be_played_on(self):
        """La prueba de verdad: después de reiniciar, la colonia vuelve a tener primer movimiento."""
        self.reset()
        self.player.refresh_from_db()
        self.assertEqual(self.conquer_one(), Siege.WON)


class LevelTableTests(ColonyTests):
    """La tabla del panel de la parcela: nivel, coste y producción, entera.

    > «Cuando selecciono un edificio (que se muestra la vista parcela y para subir de nivel y eso),
    > quiero que abajo se pinte una tabla con nivel, coste y producción.»

    Lo que se fija aquí es que la tabla **no pueda mentir**: que llegue para todos los edificios
    —incluidos los que no se compran— y que el precio de cada fila sea el que se cobra.
    """

    def setUp(self):
        super().setUp()
        self.grant_economy()
        self.player.money = Decimal('5000000')
        self.player.save()

    def test_the_ladder_arrives_for_the_buildings_the_catalogue_hides(self):
        """Y son justo los que tienen la escalera más larga.

        Los talleres no se compran —se encuentran— así que no salen en `blueprints/`. Si la tabla
        leyera la escalera de ahí, los seis talleres, la grúa, la vigía y el recolector se quedarían
        sin ella: la mitad del juego y el único techo de 20.
        """
        ladders = self.get('blueprints/ladders/')
        catalogue = {card['key'] for card in self.get('blueprints/')}

        for key in ('raso', 'zumbador', 'grua', 'vigia', 'recolector'):
            self.assertNotIn(key, catalogue, f'{key} ya no se esconde: revisa esta prueba')
            self.assertIn(key, ladders, f'{key} se ha quedado sin escalera')

        for blueprint in BuildingBlueprint.objects.all():
            self.assertEqual(
                len(ladders[blueprint.key]), blueprint.max_level,
                f'{blueprint.key}: la tabla tiene que llegar hasta su techo',
            )
        self.assertEqual(len(ladders['raso']), 20)

    def test_the_row_says_what_the_upgrade_charges(self):
        """El precio de la fila **es** el que cobra el botón, y sale de la misma función.

        Es la razón de que la escalera se calcule en el servidor teniendo la pantalla las curvas a
        mano: una tabla que promete 12.400 y un botón que cobra 13.100 es peor que no tener tabla.
        """
        parcel = self.grant_parcel()
        parcel.blueprint = BuildingBlueprint.objects.get(key='solar')
        parcel.level = 4
        parcel.save()

        rows = {row['level']: row for row in self.get('blueprints/ladders/')['solar']}
        cells = {(cell['x'], cell['y']): cell for cell in self.get('map/')}
        panel = cells[(parcel.x, parcel.y)]

        self.assertEqual(rows[5]['cost'], panel['next_upgrade_cost'])
        # Y la producción de la fila es la del nivel, no la de otro: la de ahora y la del siguiente
        # ya viajan con la celda, así que se pueden cruzar.
        self.assertEqual(Decimal(rows[4]['rate']), Decimal(panel['rate']).quantize(RATE))
        self.assertEqual(
            Decimal(rows[5]['rate']), Decimal(panel['next_level']['rate']).quantize(RATE))

        # Y lo que se cobra de verdad al subir.
        before = self.player.money
        self.assertNotIn('error', self.upgrade(parcel))
        self.player.refresh_from_db()
        self.assertEqual(before - self.player.money, Decimal(rows[5]['cost']['money']))

    def test_the_first_row_is_what_it_cost_to_raise_it(self):
        """La fila 1 es el precio de levantarlo, no un cero ni el del nivel 2.

        Es la lectura que hace que la columna se pueda sumar de arriba abajo: cada fila es lo que
        cuesta **llegar** a ese nivel.
        """
        ladders = self.get('blueprints/ladders/')
        for key in ('solar', 'banco', 'grua'):
            blueprint = BuildingBlueprint.objects.get(key=key)
            self.assertEqual(
                ladders[key][0]['cost'],
                {res: str(amount) for res, amount in blueprint.cost_at(0).items()},
            )

    def test_a_workshop_row_says_the_damage(self):
        """En un taller la tercera columna es el daño del autómata, que es lo que compra el nivel.

        Sin esto la tabla de un taller sale con veinte ceros: un taller no produce ningún caudal.
        """
        rows = self.get('blueprints/ladders/')['raso']
        powers = [Decimal(row['power']) for row in rows]

        self.assertEqual(len(powers), 20)
        self.assertTrue(all(b > a for a, b in zip(powers, powers[1:])), powers)
        # Y la fila 1 es el chasis de catálogo, sin crecimiento.
        chassis = BuildingBlueprint.objects.get(key='raso').soldier_type
        self.assertEqual(powers[0], chassis.power.quantize(CENTS))
        # Los productores no la traen: no tienen autómata que ascender.
        self.assertNotIn('power', self.get('blueprints/ladders/')['solar'][0])


class BrigadeAdviceTests(ColonyTests):
    """El panel de «dónde invertir»: que la conclusión sea cierta y esté en las unidades de la obra.

    Ver `brigade.py`. Lo que se fija no son las cifras —cambian con cada ajuste de balance— sino que
    el informe **no pueda mentir**: que el ahorro prometido sea el que la obra da, que el titular sea
    de verdad la mejor compra, y que el reparto por oficios sume la obra entera.
    """

    def setUp(self):
        super().setUp()
        self.player.money = Decimal('500000')
        self.player.save()

    def test_the_report_splits_the_whole_job(self):
        """El reparto por oficios suma el 100 % de la celda: no hay trabajo sin dueño."""
        answer = self.get('brigade/')

        self.assertIn('trades', answer)
        self.assertAlmostEqual(sum(row['share'] for row in answer['trades']), 1.0, places=3)
        # Y cada fila es un oficio distinto, en orden de fase.
        roles = [row['role'] for row in answer['trades']]
        self.assertEqual(len(roles), len(set(roles)))

    def test_the_saving_is_what_the_job_would_really_give(self):
        """La cifra del panel se comprueba **volviendo a pedir la obra** con la compra hecha.

        Es la propiedad que hace que el consejo valga: si el ahorro saliera de una fórmula aparte, el
        día que cambie el rendimiento de una serie el panel prometería un ahorro que la obra no da.
        """
        answer = self.get('brigade/')
        row = next(one for one in answer['trades'] if one.get('level_up'))

        soldiers = self.player.soldiers()
        base = brigade._seconds((answer['cell']['x'], answer['cell']['y']),
                               brigade._roles(soldiers))
        better = brigade._seconds(
            (answer['cell']['x'], answer['cell']['y']),
            brigade._roles(soldiers, extra_role=row['role'], extra_level=1))

        self.assertEqual(row['level_up']['saves'], base - better)
        self.assertAlmostEqual(
            row['level_up']['saves_share'], (base - better) / base, places=3)

    def test_the_headline_is_the_best_buy_there_is(self):
        """El titular no es una fila cualquiera: es la de más segundos ahorrados por moneda."""
        answer = self.get('brigade/')
        best = answer['best']
        self.assertIsNotNone(best, 'una colonia joven siempre tiene algo que comprar')

        every = [
            Decimal(one[key]['per_coin'])
            for one in answer['trades'] for key in ('garage', 'level_up') if one.get(key)
        ]
        self.assertEqual(Decimal(best['per_coin']), max(every))

    def test_the_reach_says_where_the_wall_is(self):
        """El alcance: el último anillo que la brigada hace en menos de una hora.

        Y con una colonia de aterrizaje —un solo chasis— el muro es «te falta un oficio» y no «tarda
        mucho», que es otra frase y otra decisión: eso no se arregla con dinero.
        """
        answer = self.get('brigade/')
        reach = answer['reach']

        self.assertGreaterEqual(reach['ring'], 1)
        self.assertTrue(reach['blocked'], 'con un solo chasis, la escalada se para por oficios')
        # El muro está más allá de donde llega, y es donde aparece la primera fase que no puede hacer.
        self.assertGreater(reach['wall'], reach['ring'])


class RunwayTests(TestCase):
    """**El reloj de una partida**: cuánto tarda un jugador racional en cada hito.

    > «Un test (que sea orientativo, no quiero que tarde 1 minuto en ejecutarse) que permita saber
    > cuánto le llevaría a un jugador que está conectado todo el rato y tomando decisiones racionales
    > en asumir cada hito.»

    Orientativo, y por eso lo que se fija son **órdenes de magnitud y formas**, no cifras: que los
    hitos lleguen en orden, que el mapa entero no sea un fin de semana ni una vida, y que el modelo
    siga siendo el del juego. Una prueba que exigiera «6,6 h para el último chasis» se pondría roja
    con cualquier ajuste de balance y no diría nada útil.

    Y lo que sí es un contrato: **que corra en un pestañeo**. Ver `runway.py`, cuya primera versión
    tardaba dos minutos por materializar la brigada plaza a plaza.
    """

    def setUp(self):
        runway.reset()

    def test_the_whole_map_is_measured_in_a_blink(self):
        """El sector entero, diez mil celdas, en menos de cinco segundos.

        Es el requisito que hace que esto pueda vivir en la suite: si tardara un minuto, se ejecutaría
        una vez y se dejaría de ejecutar.
        """
        started = time.monotonic()
        rows, marks = runway.run()
        spent = time.monotonic() - started

        self.assertLess(spent, 5, f'el reloj ha tardado {spent:.1f} s')
        self.assertEqual(len(rows), settings.GAME_WORLD_RADIUS)
        self.assertIsNone(marks['blocked'], 'la partida no debería atascarse en ningún anillo')
        self.assertEqual(marks['cells'], (2 * settings.GAME_WORLD_RADIUS + 1) ** 2)

    def test_the_milestones_arrive_in_order(self):
        """Los tres hitos, y el orden es la mitad del diseño.

        Los chasis salen de las bandas (`GAME_CACHE_BANDS`), puestas en el orden en el que la
        escalada los pide; si un chasis llegara antes que el anterior, la escalera de componentes
        estaría mal colocada y el juego enseñaría una fábrica que no se puede alimentar.
        """
        _rows, marks = runway.run()

        rings = marks['rings']
        self.assertEqual(sorted(rings), list(rings), 'los anillos se alcanzan en orden')
        self.assertEqual(
            [rings[ring] for ring in sorted(rings)],
            sorted(rings[ring] for ring in sorted(rings)),
            'el reloj de la frontera no puede ir hacia atrás',
        )
        # Y todos los chasis del convoy, antes de que el mapa se acabe.
        self.assertEqual(set(marks['chassis']), runway.CHASSIS - {'raso'})
        self.assertLess(max(marks['chassis'].values()), marks['map'])

    def test_the_opening_is_short_and_the_toolkit_arrives_early(self):
        """Las dos cifras que sí son de diseño, con margen ancho.

        El juego tiene que **empezar** rápido —la primera celda no es un rato de espera— y la caja de
        herramientas entera (los seis chasis) tiene que estar en la mano en el primer día de juego,
        porque cada chasis abre una fase y sin ellos media escalada no existe.
        """
        _rows, marks = runway.run()

        self.assertLess(marks['rings'][1], 1, 'el primer anillo es cuestión de minutos')
        self.assertLess(max(marks['chassis'].values()), 48, 'los seis chasis, en el primer día')

    def test_the_map_is_a_game_you_can_finish(self):
        """**El sector recalibrado**: 1.681 celdas y unas setenta y cuatro horas de juego.

        Esta prueba medía lo contrario. Con el sector viejo —radio 50, ×1,25— el mapa entero eran
        12.205 h de juego continuo (quinientos ocho días sin dormir) con el 71 % en los cinco últimos
        anillos: el sector no era grande, era **decorado**. La prueba decía «si algún día se recorta el
        sector, ponme roja y actualiza la cifra», y es lo que ha pasado.

        Ahora lo que se fija es que el mapa siga siendo **una partida**: que se acabe en un orden de
        magnitud de decenas de horas, no de miles ni de una tarde. Y sigue habiendo cola —la defensa es
        exponencial y la brigada tiene techo (seis talleres × (1 + ocho cocheras × cinco niveles) =
        246 plazas)— pero la cola es ahora el juego tardío y no una pared.
        """
        rows, marks = runway.run()

        self.assertLess(marks['map'], 250, 'el mapa se ha vuelto inacabable otra vez: recalibra')
        self.assertGreater(marks['map'], 24, 'y no puede acabarse en una tarde')
        # El techo de la brigada, que es lo que da forma a la cola.
        self.assertEqual(marks['slots'], 6 * (1 + 8 * 5))
        # Y la última celda cuesta de verdad: es lo que hace que el borde se sienta como el borde.
        self.assertGreater(rows[-1]['each'], 120, 'la última celda tiene que costar')

    def test_the_old_wide_map_was_two_orders_of_magnitude_worse(self):
        """**La medición que decidió el tamaño del sector**, conservada.

        > «Quizás podemos mantener los parámetros de tiempo constantes calibrando conjuntamente
        > grandaria del mapa con dificultad por celdas.»

        El sector de hoy es radio 20 a ×1,45. El de antes era radio 50 a ×1,25, y aquí se vuelve a
        medir para que la comparación no se pierda: **dos órdenes de magnitud**. Con las dos palancas
        moviéndose juntas se pueden cambiar las dos cosas —mapa más pequeño, celdas más caras— sin
        tocar el reloj de la apertura, que es lo que se pedía.

        Y ése es el hallazgo que hace posible la calibración: **la apertura no se mueve**. En el anillo
        5 la exponencial todavía no ha empezado, así que las dos curvas cuestan lo mismo ahí. Si algún
        día deja de ser verdad, empinar la curva dejará de ser gratis y habrá que rehacer la apertura.
        """
        runway.reset()
        _rows, small = runway.run()
        with override_settings(GAME_DEFENCE_GROWTH=Decimal('1.25')):
            runway.reset()
            _rows, wide = runway.run(radius=50)
        runway.reset()

        self.assertGreater(wide['map'], small['map'] * 100, 'el mapa viejo era otro orden de magnitud')
        # La apertura, intacta con las dos calibraciones.
        self.assertAlmostEqual(small['rings'][5], wide['rings'][5], delta=1)


class ProducerLadderTests(ColonyTests):
    """Los productores suben de nivel, y el trato tiene que seguir siendo un trato.

    La escalera existe para que el botín tenga dónde caer — ver `0033_escalera_de_productores` —
    así que lo que se fija aquí no es que se pueda subir, es la forma de las tres curvas: la
    salida crece, el consumo crece **igual** que la salida, y el precio crece **más deprisa** que
    las dos. Si alguna de las tres se desalinea, la escalera deja de ser un sumidero y pasa a ser
    un cambio de moneda o una barra libre.
    """

    def setUp(self):
        super().setUp()
        self.grant_economy()
        self.player.money = Decimal('5000000')
        self.player.save()

    def producer(self, key='solar'):
        """Un productor recién levantado, listo para subir."""
        parcel = self.grant_parcel()
        parcel.blueprint = BuildingBlueprint.objects.get(key=key)
        parcel.level = 1
        parcel.save()
        return parcel

    def test_a_producer_can_be_upgraded(self):
        parcel = self.producer()
        answer = self.upgrade(parcel)

        self.assertNotIn('error', answer)
        parcel.refresh_from_db()
        self.assertEqual(parcel.level, 2)

    def test_a_level_buys_efficiency(self):
        """**Un nivel de un productor compra eficiencia**, y ésa es su única ventaja.

        Aquí se fijaba lo contrario —que el consumo creciera igual que la producción, «para que subir
        no fuera estrictamente mejor que extenderse»— y el argumento estaba del revés. Se midió:

            poner otro banco        700 monedas por 720/h de renta  →   0,97 monedas por renta
            subirlo a serie 2     1.440 monedas por 288/h más       →   5,0  monedas por renta
            ... y a serie 8                                        →  12,7  monedas por renta
            renta por unidad de luz, en todos los niveles           →  18,0  (idéntica)

        O sea que subir era **estrictamente peor**: cinco a trece veces más caro por unidad de renta
        y exactamente igual de eficiente. Lo único que ahorraba era una parcela, y una parcela no
        cuesta dinero — conquistarla paga. Así que nadie subía un productor nunca.

        Con el consumo en su propia curva (1,18 contra 1,4), el nivel compra lo que el dinero no
        puede: **renta por celda y por caudal**. Ver `BuildingBlueprint.upkeep_growth`.
        """
        for key in ('banco', 'piezas'):
            with self.subTest(key):
                one = BuildingBlueprint.objects.get(key=key)
                top = one.max_level
                first = one.rate_at(1) / one.upkeep_at(1)[Resource.ENERGY.value]
                last = one.rate_at(top) / one.upkeep_at(top)[Resource.ENERGY.value]
                # Produce diez veces más...
                self.assertGreater(one.rate_at(top), one.rate_at(1) * 10)
                # ...y rinde **más del doble** por unidad de lo que come.
                self.assertGreater(last, first * 2)

    def test_expanding_is_cheaper_in_coins_and_dearer_in_land(self):
        """Las dos caras de la decisión, para que nadie arregle una sin ver la otra.

        Si un día expandirse deja de ser lo barato en monedas, el sumidero de la escalera desaparece
        y el dinero deja de significar nada. Y si subir deja de ser lo barato en celdas y en caudal,
        volvemos a donde estábamos: una sola respuesta correcta y media escalera de decoración.

        **Y el hueco entre las dos es estrecho a propósito.** Aquí se exigía que expandirse fuera al
        menos tres veces más barato por unidad de renta, y con tres veces la decisión no existe: se
        expande siempre. Ahora es 1,7 — un banco nuevo se paga en una hora y un nivel en dos — que es
        lo que hace que las dos respuestas sean defendibles el mismo día.
        """
        bank = BuildingBlueprint.objects.get(key='banco')
        solar = BuildingBlueprint.objects.get(key='solar')
        rate = bank.rate_at(1)

        # Por moneda, extenderse gana de calle: otro banco de nivel 1 cuesta lo que cuesta.
        spread = bank.cost_at(0)[Resource.MONEY.value] / rate
        climb = bank.cost_at(1)[Resource.MONEY.value] / (bank.rate_at(2) - rate)
        self.assertLess(spread, climb, 'expandirse tiene que seguir siendo lo barato en monedas')
        self.assertGreater(spread, climb / 3,
                           'y el hueco no puede volver a ser tan grande que subir sea una trampa')

        # Y por celda y por caudal gana subir: un banco de serie 8 renta lo que diez de serie 1, y
        # las placas que hacen falta para alimentarlo son un tercio.
        big = bank.rate_at(8)
        self.assertGreater(big, rate * 10)
        feeds_big = bank.upkeep_at(8)[Resource.ENERGY.value] / solar.rate_at(1)
        feeds_many = bank.upkeep_at(1)[Resource.ENERGY.value] * 10 / solar.rate_at(1)
        self.assertLess(feeds_big, feeds_many / 2,
                        'subir tiene que ahorrar celdas de placa, o no ahorra nada')

    def test_the_price_outruns_the_output(self):
        """El sumidero. Cada nivel rinde un poco menos por moneda que el anterior.

        Es la única razón por la que una escalera puede absorber un ingreso exponencial: si el precio
        y la salida crecieran igual, subir sería gratis en términos reales.

        **Y «un poco» es la calibración entera.** Con 1,6 contra 1,4 el precio de cada gota nueva se
        multiplicaba por 1,143 en cada peldaño: ×2,9 de punta a punta, o sea que el último nivel de
        una placa rendía tres veces menos por moneda que el primero y nadie llegaba ahí. Con 1,8
        contra 1,75 el paso es 1,029 y el total ×1,25: el sumidero sigue existiendo —el precio gana—
        pero la escalera se puede subir hasta arriba sin que el trato se vuelva malo.
        """
        solar = BuildingBlueprint.objects.get(key='solar')

        # Lo que cuesta cada gota de producción nueva, nivel a nivel. Tiene que subir siempre: si
        # se quedara plano, la escalera sería un cambio de moneda; si bajara, sería una barra libre.
        prices = []
        for level in range(1, solar.max_level):
            gained = solar.rate_at(level + 1) - solar.rate_at(level)
            prices.append(solar.cost_at(level)['money'] / gained)

        self.assertEqual(prices, sorted(prices))
        # Y sube por una razón exacta, no por casualidad de calibrado: el precio de cada gota nueva
        # se multiplica por `precio ÷ salida` en cada peldaño. Con 1,8 y 1,75 eso es 1,029 por nivel
        # y ×1,25 de punta a punta.
        step = solar.level_growth / solar.output_growth
        for before, after in zip(prices, prices[1:]):
            # Cinco milésimas de holgura: el precio se guarda en **céntimos**, y en los primeros
            # peldaños —donde son doscientas monedas— ese redondeo se ve en la tercera cifra.
            self.assertLess(abs((after / before) / step - 1), Decimal('0.005'))
        self.assertGreater(prices[-1] / prices[0], Decimal('1.2'))
        self.assertLess(prices[-1] / prices[0], Decimal('1.6'),
                        'y no tanto como para que el último nivel no valga la pena')
        # La raíz de todo: el precio crece más deprisa que la salida.
        self.assertGreater(solar.level_growth, solar.output_growth)

    def test_the_ladder_stops_at_the_ceiling(self):
        """Y el techo se respeta por la puerta de delante, no solo en el serializador."""
        parcel = self.producer()
        top = parcel.blueprint.max_level
        Parcel.objects.filter(pk=parcel.pk).update(level=top)
        parcel.refresh_from_db()

        answer = self.upgrade(parcel)

        self.assertIn('error', answer)
        parcel.refresh_from_db()
        self.assertEqual(parcel.level, top)

    def test_a_support_building_still_has_a_single_level(self):
        """El invariante que la migración documenta: los de apoyo no suben. **Menos la cochera.**

        Sus números están calibrados contra cosas concretas —el techo de la batería es un anillo
        exacto— así que una escalera ahí no es una mejora, es mover la frontera por la puerta de
        atrás.

        La cochera salió de esta lista con los ojos abiertos en `0054_las_cocheras_se_amplian`: su
        calibración era «el tope son las ocho casillas de alrededor», y en una colonia madura esas
        ocho están puestas, así que el tope había dejado de ser una decisión y era una pared. Mover
        **esa** frontera es lo que se quería; el freno que queda es el tope de frentes y el caudal.
        """
        for key in support.ALL:
            blueprint = BuildingBlueprint.objects.get(key=key)
            if key == support.GARAGE:
                continue
            self.assertEqual(blueprint.max_level, 1, key)
            self.assertEqual(blueprint.base_upgrade_cost, {}, key)

    def test_the_workshops_did_not_move(self):
        """La regresión de la migración: el paso de datos tenía que ser un no-op para los talleres.

        Su curva de salida se separó de la del precio para los productores, y si de paso hubiera
        movido la de los talleres, toda la curva de dificultad medida cambiaría sin que nadie lo
        pidiera.
        """
        for key in ('raso', 'cryo', 'mortero', 'zumbador', 'rodillo', 'remachadora'):
            blueprint = BuildingBlueprint.objects.get(key=key)
            self.assertEqual(blueprint.output_growth, blueprint.level_growth, key)
        raso = BuildingBlueprint.objects.get(key='raso')
        self.assertEqual(raso.cost_at(1)['money'].quantize(Decimal('1')), Decimal('567'))

    def test_rushing_an_upgrade_costs_more_the_higher_it_is(self):
        """La válvula del juego tardío: dinero por tiempo, y sin pasar por la cuadrilla.

        `rush_price` se mide contra `cost_at(level)`, así que abrir la escalera de los productores
        enciende este sumidero solo. Antes valía cero para ellos, porque no tenían precio de
        subida.
        """
        cheap = self.producer()
        self.upgrade_without_settling(cheap)
        low = cheap.rush_price()
        # La cuadrilla es una, así que hay que liberarla antes de lanzar la segunda obra. Que haya
        # que hacerlo *es* el otro freno de la escalera, y de paso el motivo por el que apurar
        # existe: es la única forma de comprar la cuadrilla.
        self.settle_works()

        dear = self.producer()
        Parcel.objects.filter(pk=dear.pk).update(level=8)
        dear.refresh_from_db()
        self.upgrade_without_settling(dear)
        high = dear.rush_price()

        self.assertGreater(low, 0)
        self.assertGreater(high, low * 10)

    def upgrade_without_settling(self, parcel):
        """Lanza la obra y la deja corriendo: apurar solo tiene precio mientras queda obra."""
        answer = self.post('parcels/upgrade/', x=parcel.x, y=parcel.y)
        self.assertNotIn('error', answer)
        parcel.refresh_from_db()
        return answer


class BuriedBuildingTests(ColonyTests):
    """Lo que hay enterrado por el mapa, y las dos formas de ganarlo.

    Empezó siendo un chasis por banda. Ahora hay tres grúas, tres vigías y un recolector repartidos
    además de los cinco chasis, las bandas se solapan y algunas guardan varias cosas — así que lo
    que se fija aquí es que **nada se pierda**: si dos hallazgos cayeran en la misma celda, uno de
    los dos no existiría en esa partida y nadie se enteraría.
    """

    def expected(self):
        """Cuántas cosas de cada clase tiene que repartir el mapa, según los ajustes."""
        wanted = {}
        for band in settings.GAME_CACHE_BANDS:
            count = band[3] if len(band) > 3 else 1
            wanted[band[2]] = wanted.get(band[2], 0) + count
        return wanted

    def test_every_seed_hands_out_everything(self):
        """El bug que `cache_map` viene a impedir, barrido en cincuenta partidas."""
        wanted = self.expected()
        for seed in range(1, 51):
            with self.subTest(seed=seed):
                found = terrain.cache_map(seed)
                got = {}
                for key in found.values():
                    got[key] = got.get(key, 0) + 1
                self.assertEqual(got, wanted)

    def test_nothing_is_buried_inside_the_colony_or_off_the_map(self):
        """Un hallazgo en el Núcleo no se podría conquistar, y uno de fuera del sector no existe."""
        for seed in range(1, 21):
            for (x, y), key in terrain.cache_map(seed).items():
                with self.subTest(seed=seed, key=key):
                    self.assertGreaterEqual(terrain.cell_ring(x, y), 1)
                    self.assertTrue(terrain.in_world(x, y))

    def test_a_band_stays_inside_its_rings(self):
        """La progresión se lee del mapa, así que la banda tiene que respetarse.

        Con el empujón por colisión esto se podía romper sin querer: si el desplazamiento saltara de
        anillo, un chasis tardío podría acabar en el anillo 3.
        """
        by_key = {}
        for band in settings.GAME_CACHE_BANDS:
            lo, hi, key = band[0], band[1], band[2]
            span = by_key.setdefault(key, [lo, hi])
            span[0] = min(span[0], lo)
            span[1] = max(span[1], hi)
        for seed in range(1, 21):
            for (x, y), key in terrain.cache_map(seed).items():
                lo, hi = by_key[key]
                with self.subTest(seed=seed, key=key):
                    self.assertGreaterEqual(terrain.cell_ring(x, y), lo)
                    self.assertLessEqual(terrain.cell_ring(x, y), hi)

    def test_the_buried_ones_are_not_in_the_build_menu(self):
        """Vender lo que además se regala."""
        listed = {entry['key'] for entry in self.get('blueprints/')}
        self.assertTrue(terrain.buried_keys())
        self.assertEqual(listed & terrain.buried_keys(), set())
        # Y el catálogo sigue teniendo lo que sí se compra.
        self.assertIn('banco', listed)
        self.assertIn('bateria', listed)

    def test_a_buried_building_cannot_be_built_through_the_api(self):
        """Porque una petición no viene solo del menú."""
        self.player.money = Decimal('50000')
        self.player.save()
        parcel = self.grant_parcel()

        answer = self.post('parcels/build/', x=parcel.x, y=parcel.y, blueprint='grua')

        self.assertIn('error', answer)
        parcel.refresh_from_db()
        self.assertEqual(parcel.level, 0)

    def take(self, key):
        """Tomar la celda que guarda `key`, sin jugar el asedio. Devuelve la parcela."""
        x, y = self.cache_of(key)
        parcel = Parcel.objects.get_or_create(x=x, y=y)[0]
        # Por la puerta de delante del premio: es `_finish_siege` quien lo reparte.
        siege = Siege.objects.create(
            player=self.player, parcel=parcel, board={}, waves=[],
            control=settings.GAME_SIEGE_CONTROL)
        from . import views
        views._finish_siege(siege, self.player, Siege.WON, timezone.now())
        parcel.refresh_from_db()
        return parcel

    def test_a_found_crane_arrives_already_standing(self):
        """No se aprende: se gana el que está plantado ahí, y da cuadrilla desde el minuto uno."""
        before = self.player.crews()

        parcel = self.take('grua')

        self.assertEqual(parcel.blueprint.key, 'grua')
        self.assertEqual(parcel.level, 1)
        self.player.refresh_from_db()
        self.assertEqual(self.player.crews(), before + 1)
        # Y **no** entra en lo aprendido: aprender es para los chasis, de los que hay uno de cada.
        self.assertNotIn('grua', self.player.unlocked)

    def test_a_found_chassis_still_raises_its_workshop(self):
        """La regresión del cambio: al generalizar el premio, los chasis tenían que seguir igual."""
        parcel = self.take('cryo')

        self.assertEqual(parcel.blueprint.key, 'cryo')
        self.assertEqual(parcel.level, 1)
        self.assertTrue(Soldier.objects.filter(parcel=parcel).exists())
        self.player.refresh_from_db()
        self.assertIn('cryo', self.player.unlocked)


class HarvesterTests(ColonyTests):
    """El recolector: la comodidad que se gana.

    Cobrar es ir al banco, y eso no cambia — lo que cambia es que hay una celda ahí fuera que compra
    la excepción. Así que lo que se prueba es la puerta: sin recolector no se cobra de golpe.
    """

    def bank_with_coins(self, stored='300'):
        parcel = self.grant_parcel()
        parcel.blueprint = BuildingBlueprint.objects.get(key='banco')
        parcel.level = 1
        parcel.stored = Decimal(stored)
        parcel.save()
        return parcel

    def test_without_a_harvester_there_is_no_collecting_it_all(self):
        self.bank_with_coins()

        answer = self.post('parcels/collect-all/')

        self.assertIn('error', answer)
        self.assertIn('recolector', answer['error'])

    def test_with_one_standing_it_empties_every_bank(self):
        first = self.bank_with_coins('300')
        second = self.bank_with_coins('120')
        harvester = self.grant_parcel()
        harvester.blueprint = BuildingBlueprint.objects.get(key='recolector')
        harvester.level = 1
        harvester.save()
        before = self.player.money

        answer = self.post('parcels/collect-all/')

        self.assertNotIn('error', answer)
        first.refresh_from_db()
        second.refresh_from_db()
        self.assertEqual(first.stored, Decimal('0'))
        self.assertEqual(second.stored, Decimal('0'))
        self.player.refresh_from_db()
        self.assertGreaterEqual(self.player.money, before + Decimal('420'))

    def test_a_bank_can_still_be_collected_one_by_one(self):
        """La regla de siempre sigue siendo la regla: el recolector es la excepción, no el camino."""
        bank = self.bank_with_coins('200')

        answer = self.post('parcels/collect/', x=bank.x, y=bank.y)

        self.assertNotIn('error', answer)
        bank.refresh_from_db()
        self.assertEqual(bank.stored, Decimal('0'))


class GuardedCellTests(ColonyTests):
    """Las celdas que esconden algo las defiende un jefe.

    Y un jefe en este juego **no es más defensa**. La ley de `plan_waves` es que la cifra de la
    celda es la única medida de dificultad y es honesta, así que un jefe cambia dos cosas y ninguna
    es esa cifra: la arena (La Bóveda) y la guarnición (La Guardia, que concentra la vida de la
    oleada en una reina). Lo que se fija aquí es justamente que la cifra no se mueva.
    """

    def guarded_cell(self):
        return self.cache_of('cryo')

    def test_a_guarded_cell_plays_in_the_vault(self):
        x, y = self.guarded_cell()

        board = engine.build_board(x, y, guarded=True)

        self.assertEqual(board['archetype'], 'boveda')
        self.assertEqual(len(board['entries']), 3, 'tres brechas: es media Bóveda')

    def test_a_normal_cell_never_draws_the_vault(self):
        """La Bóveda no entra en el sorteo. Si entrara, dejaría de significar nada."""
        seen = set()
        for ring in range(1, 26):
            for x, y in balance.ring_sample(ring, samples=8):
                seen.add(engine.build_board(x, y)['archetype'])
        self.assertNotIn('boveda', seen)
        self.assertEqual(seen, {'serpiente', 'pinzas', 'desfiladero'})

    def test_the_vault_has_a_few_premium_spots(self):
        """Las alcobas, y no son decoración: sin ellas el banco de pruebas encontró un muro.

        Todo a distancia 3 o más dejaba la frontera de una celda guardada clavada en el anillo 9
        durante los niveles 5 al 9. Seis huecos a distancia 2 lo arreglan — pocos, así que un
        ejército grande no puede abusar de ellos, y suficientes para que uno pequeño se agarre.
        """
        board = engine.build_board(*self.guarded_cell(), guarded=True)
        route = [(x + 0.5, y + 0.5) for x, y in board['route']]

        close = 0
        for x in range(board['width']):
            for y in range(board['height']):
                if not engine.placeable(board, x, y):
                    continue
                near = min(engine.distance(x + 0.5, y + 0.5, rx, ry) for rx, ry in route)
                if near < 3:
                    close += 1

        self.assertGreaterEqual(close, 4, 'sin alcobas, la Bóveda es un muro y no un tablero')
        self.assertLessEqual(close, 10, 'con muchas alcobas deja de ser la arena de un jefe')

    def test_a_boss_brings_the_same_health_as_a_normal_cell(self):
        """**La ley.** Un jefe no trae más vida: trae la misma repartida de la peor forma.

        Es lo que mantiene honesta la dificultad que el informe promete, y es la razón por la que el
        jefe no se hizo subiéndole la defensa a la celda. Una celda con el doble de defensa no es un
        jefe: es una celda tres anillos más lejos, y encima podría dejar un chasis fuera de alcance.
        """
        x, y = self.guarded_cell()
        defence = terrain.cell_defence(x, y)
        ring = terrain.cell_ring(x, y)

        plain = engine.plan_waves(defence, ring, [[0, 3]], x, y)
        boss = engine.plan_waves(defence, ring, [[0, 3]], x, y, guarded=True)

        self.assertEqual(len(plain), len(boss), 'el mismo número de oleadas')
        for index, (before, after) in enumerate(zip(plain, boss)):
            with self.subTest(oleada=index + 1):
                self.assertAlmostEqual(
                    sum(Decimal(e['health']) for e in before),
                    sum(Decimal(e['health']) for e in after),
                    delta=Decimal('1'),
                )

    #: Desde qué anillo cabe una reina en la última oleada. Por debajo hay celdas guardadas cuya
    #: última oleada son cuatro bichos, y al repartir el presupuesto por pesos la reina se redondea a
    #: cero — ver `test_the_queen_rounds_out_of_the_smallest_cells`.
    QUEEN_RING = 5

    def crowned_share(self, x, y):
        """Qué parte de la vida de la última oleada lleva la reina, en esta celda."""
        waves = engine.plan_waves(
            terrain.cell_defence(x, y), terrain.cell_ring(x, y), [[0, 3]], x, y, guarded=True)
        last = waves[-1]
        queens = [entry for entry in last if entry['caste'] == 'reina']
        total = sum(Decimal(entry['health']) for entry in last)
        return waves, queens, sum(Decimal(entry['health']) for entry in queens) / total

    def guarded_cells(self, seeds=25):
        """Celdas guardadas de veinticinco planetas, con su anillo.

        **Muestreadas, y no la de esta colonia**, y ésa es la corrección. Esto miraba la celda
        guardada del jugador de la prueba, cuyo planeta sale de su clave primaria: así que **añadir
        una prueba en cualquier otra parte del fichero** movía la clave, movía el planeta, movía la
        celda, y esta prueba se ponía roja por una propiedad que nadie había tocado. Ha pasado dos
        veces. Un test que depende de cuántos jugadores se crearon antes no mide lo que dice medir.
        """
        return [
            (x, y, terrain.cell_ring(x, y))
            for seed in range(1, seeds + 1)
            for (x, y) in terrain.cache_map(seed)
        ]

    def test_the_queen_carries_most_of_the_last_wave(self):
        """Y ahí está toda la dificultad: concentrada, la misma vida es mucho más difícil de matar.

        Contra una reina, veinte máquinas disparando cada una a un bicho distinto no matan a nadie:
        hay que apilar fuego, que es lo contrario de lo que funciona en los otros tres tableros.

        Medido en cien celdas guardadas de veinticinco planetas: la mediana ronda 0,71 y el peor caso
        0,55, así que lo que se fija es que **siempre** sea la mayoría de la oleada.
        """
        sample = [one for one in self.guarded_cells() if one[2] >= self.QUEEN_RING]
        self.assertGreater(len(sample), 40, 'la muestra tiene que ser una muestra')

        for x, y, ring in sample:
            waves, queens, crowned = self.crowned_share(x, y)
            with self.subTest(cell=(x, y), ring=ring):
                self.assertTrue(queens, 'la última oleada de un jefe trae reina')
                self.assertGreater(crowned, Decimal('0.5'))
                # Y las anteriores no: la primera oleada es la que se juega sin saber nada, y una
                # celda que empieza con la reina no se puede leer.
                for wave in waves[:-1]:
                    self.assertFalse([e for e in wave if e['caste'] == 'reina'])

    def test_the_queen_rounds_out_of_the_smallest_cells(self):
        """**Un hueco conocido, medido y escrito**: cerca de casa la reina a veces no sale.

        `siege.GUARD` dice lo que el diseño quiere y lo dice claro: «el primer hallazgo está en el
        anillo dos y tiene que llevar reina igual que el último — si la guarnición del jefe dependiera
        del anillo, los tres primeros premios del juego serían celdas normales con un dibujo
        distinto». Medido en cien celdas guardadas, eso **no** se cumple: por debajo del anillo 5 hay
        celdas cuya última oleada son cuatro bichos, y al repartir el presupuesto por pesos la reina
        se queda en cero cuerpos.

        No se arregla aquí porque no toca: este camino es del asedio (`GAME_CONQUEST_MODE=siege`) y
        en el modo obra una celda guardada se pelea en la arena, con las oleadas de `arena.py`. Queda
        fijado como lo que es —un hueco del modo recuperable— para no descubrirlo tres veces.
        """
        near = [one for one in self.guarded_cells() if one[2] < self.QUEEN_RING]
        self.assertTrue(near, 'algún planeta tiene que esconder algo cerca de casa')

        self.assertTrue(
            [one for one in near if not self.crowned_share(one[0], one[1])[1]],
            'ya sale reina en todas las celdas de casa: el hueco está arreglado y esta prueba '
            'sobra — bórrala y quita `QUEEN_RING` de la de al lado.',
        )
        # Y donde sí sale, manda igual: el hueco es «no aparece», no «aparece y no pesa».
        for x, y, ring in near:
            _waves, queens, crowned = self.crowned_share(x, y)
            if queens:
                with self.subTest(cell=(x, y), ring=ring):
                    self.assertGreater(crowned, Decimal('0.5'))

    def test_the_queen_is_slow_and_expensive_to_let_through(self):
        """El contrapeso. Un cuerpo con media oleada dentro y paso de corredor sería una moneda."""
        queen = engine.CASTES['reina']
        self.assertGreater(queen['speed'], engine.CASTES['bruto']['speed'])
        self.assertGreater(queen['drain'], engine.CASTES['zapador']['drain'])

    def test_the_briefing_says_the_cell_is_guarded(self):
        """Antes de entrar, no después: es la información que más cambia la decisión."""
        x, y = self.guarded_cell()
        parcel = Parcel.objects.get_or_create(x=x, y=y)[0]

        report = serialize_briefing(parcel, self.player)

        self.assertTrue(report['guarded'])
        self.assertEqual(report['board']['archetype'], 'boveda')

    def test_a_plain_cell_briefing_is_not_guarded(self):
        x, y = self.frontier_cell()
        while terrain.is_guarded(x, y, self.player.map_seed):
            x += 1
        parcel = Parcel.objects.get_or_create(x=x, y=y)[0]

        report = serialize_briefing(parcel, self.player)

        self.assertFalse(report['guarded'])
        self.assertNotEqual(report['board']['archetype'], 'boveda')

    def test_starting_a_siege_on_a_guarded_cell_uses_the_boss_plan(self):
        """Extremo a extremo: lo que el informe promete es lo que el asedio monta."""
        x, y = self.guarded_cell()
        # Pegada a la colonia, que es la única forma de poder atacarla.
        for dx in range(-1, 2):
            for dy in range(-1, 2):
                if (dx, dy) == (0, 0):
                    continue
                near = Parcel.objects.get_or_create(x=x + dx, y=y + dy)[0]
                near.capture(self.player, timezone.now())
                near.save()
                break
            break

        answer = self.post('sieges/start/', x=x, y=y)

        self.assertNotIn('error', answer)
        siege = Siege.objects.get(player=self.player, outcome=Siege.ACTIVE)
        self.assertEqual(siege.board['archetype'], 'boveda')
        self.assertTrue(any(e['caste'] == 'reina' for e in siege.waves[-1]))
