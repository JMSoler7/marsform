"""Los invariantes de la apertura y las reglas del juego.

La apertura es la parte frágil: una colonia aterriza con un autómata y nada más, y todo lo que
pueda llegar a hacer tiene que alcanzarse desde ahí.
"""

import json
from unittest import mock
from datetime import timedelta
from decimal import Decimal

from django.conf import settings
from django.contrib.auth.models import User
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework_simplejwt.tokens import RefreshToken

from . import levels
from . import terrain
from . import bootstrap
from . import views
from .bootstrap import bootstrap_colony, needs_bootstrap
from .serializers import serialize_briefing
from .models import (
    BuildingBlueprint, BuildingKind, ConquistaJugada, Parcel, Planeta, Player, Soldier,
    SoldierType,
)
from .motor import construccion

class OpeningTests(TestCase):
    """What a colony lands with: one conquered cell, one soldier, however often it runs."""

    def setUp(self):
        user = User.objects.create_user(username='colonist', password='colonist123')
        self.player = Player.objects.create(user=user)

    def test_landing_gives_the_post_the_cell_to_the_core_and_one_soldier(self):
        bootstrap_colony(self.player)

        # El taller, dos celdas debajo del Núcleo, y la que los une, vacía.
        self.assertEqual(
            set(self.player.parcels.values_list('x', 'y', 'level')), {(0, 2, 1), (0, 1, 0)})
        parcels = list(self.player.parcels.filter(level=1))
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

        self.assertEqual(self.player.parcels.count(), 2)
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
            x=4, y=4, blueprint=BuildingBlueprint.objects.get(key='cryo'), level=1,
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
        parcel = self.player.parcels.get(level=1)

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
    """La fontanería común: una colonia recién aterrizada y un cliente autenticado."""

    username = 'colona'

    def setUp(self):
        user = User.objects.create_user(username=self.username, password='colona123')
        self.player = Player.objects.create(user=user)
        bootstrap_colony(self.player)
        token = RefreshToken.for_user(user).access_token
        self.client.defaults['HTTP_AUTHORIZATION'] = f'Bearer {token}'

    def post(self, path, **data):
        response = self.client.post(
            f'/api/marsform/{path}', data=json.dumps(data), content_type='application/json')
        return response.json()

    def get(self, path):
        return self.client.get(f'/api/marsform/{path}').json()

    def grant_parcel(self):
        """Una parcela vacía más, tomada sin jugar la obra.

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
        construir primero la cadena entera para poder llegar a lo que le interesa. Se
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

        Hace falta desde que la grúa y la vigía **no se pueden construir**: están
        enterrados por el mapa. Conseguirlos de verdad es tomar su celda —eso se prueba en
        `BuriedBuildingTests`— y una prueba que solo necesita el *efecto* del edificio no tiene por
        qué jugar una obra para llegar a él.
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

        ### Y sin cofres

        Un cofre paga de más al terminar la obra, y eso descuadraría las pruebas que miden dinero.
        Se piden por `chest_of`.
        """
        seed = self.player.map_seed
        return next(
            (x, y)
            for parcel in self.player.parcels.order_by('id')
            for x in range(parcel.x - 1, parcel.x + 2)
            for y in range(parcel.y - 1, parcel.y + 2)
            if not Parcel.objects.filter(planeta__partida=self.player, x=x, y=y)
            .exclude(owner__isnull=True).exists()
            and (x, y) != tuple(settings.GAME_ORIGIN)
            and not terrain.is_guarded(x, y, seed)
            and not terrain.has_chest(x, y, seed)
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
                    # El Núcleo es terreno neutral y no se conquista. Salía en la lista porque es
                    # vecino de la celda de aterrizaje, y una prueba que pidiera conquistarlo
                    # fallaba con un error del servidor que era correcto.
                    if (cell[0], cell[1]) == tuple(settings.GAME_ORIGIN):
                        continue
                    # Ni cofres: pagan de más y descuadrarían las cuentas. Van por `chest_of`.
                    if terrain.has_chest(cell[0], cell[1], self.player.map_seed):
                        continue
                    cells.append(cell)
        return cells[:count]

    def tick(self):
        """Una petición cualquiera: es lo que pone las obras al día."""
        return self.get('player/')

    def chest_of(self):
        """Una celda con cofre **pegada a la ciudad**.

        Se busca el cofre más cercano por anillos y se le **regala la vecindad** —una celda de al
        lado pasa a ser tuya— para que toque la colonia.
        """
        seed = self.player.map_seed
        origin = tuple(settings.GAME_ORIGIN)
        for ring in range(2, 12):
            for step in range(8 * ring):
                x, y = terrain.ring_cell(ring, step)
                if (x, y) == origin or not terrain.has_chest(x, y, seed):
                    continue
                if Parcel.objects.filter(planeta__partida=self.player, x=x, y=y).exclude(
                        owner__isnull=True).exists():
                    continue
                neighbour = Parcel.objects.get_or_create(
                    planeta=Planeta.de(self.player), x=x + 1, y=y)[0]
                if neighbour.owner_id is None and (x + 1, y) != origin:
                    neighbour.capture(self.player, timezone.now())
                    neighbour.save()
                return x, y
        raise AssertionError('no hay ningún cofre en los primeros anillos')

    def take_cell(self, x, y):
        """La celda (x, y) pasa a ser de la colonia, sin jugar la obra. Devuelve la parcela.

        Entra por `views._take_cell`, que es por donde pagan las obras: botín,
        experiencia y lo que hubiera enterrado.
        """
        parcel = Parcel.objects.get_or_create(planeta=Planeta.de(self.player), x=x, y=y)[0]
        self.player.refresh_from_db()
        views._take_cell(parcel, self.player, timezone.now())
        parcel.save()
        return parcel

    def win_cell(self, x, y):
        """Jugar la conquista de (x, y) por la API y ganarla."""
        game = self.post('conquista/empezar/', x=x, y=y)
        self.assertNotIn('error', game)
        row = ConquistaJugada.objects.get(pk=game['partida'])
        ConquistaJugada.objects.filter(pk=row.pk).update(
            iniciada_en=row.iniciada_en - timedelta(minutes=10))
        # La primera es la muralla; las siguientes pueden ser a pie (§21).
        final = {'alturas': [1] * 7}
        if game['tipo'] == 'nido':
            final = {'pilones': game['dificultad']['pilones']}
        elif game['tipo'] == 'oruga':
            final = {'tramos': game['dificultad']['tramos']}
        answer = self.post(
            'conquista/terminar/', partida=row.pk, ganada=True, duracion=300, caidos=[], **final)
        self.assertNotIn('error', answer)
        self.player.refresh_from_db()

    def conquer_one(self):
        """Tomar la siguiente celda de la frontera. Devuelve la parcela."""
        return self.take_cell(*self.frontier_cell())

    def wait(self, seconds):
        """Let the colony run for `seconds` without playing them out in real time.

        Only moves the clock back; the next request through the API does the actual tick,
        so what is being tested is the real one and not a second implementation of it.
        """
        Player.objects.filter(pk=self.player.pk).update(
            last_tick_at=timezone.now() - timezone.timedelta(seconds=seconds))
        self.player.refresh_from_db()

    def patch_up(self):
        """No queda nada que reponer entre conquistas: los autómatas vuelven enteros.

        Se conserva como no-op a propósito. Las pruebas de apertura conquistan celda tras
        celda y llamaban a esto entre una y otra; que siga existiendo deja claro en el
        historial que ya no hace falta esperar, en vez de esconderlo borrando las llamadas.
        """

    def build(self, key):
        """Put `key` on an empty cell of the colony, and say whether it went up.

        Y **se da la obra por terminada**, porque casi ninguna de estas pruebas va del reloj: van
        de la economía, de la conquista o de la escalera de los talleres, y esperar una hora simulada en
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


class RoleTests(TestCase):
    """Los chasis existen y se pueden construir."""


class AutomataTests(TestCase):
    """Los tres roles que trajo `docs/automatas.md`."""

    def test_the_old_units_answer_to_their_new_names(self):
        """El renombrado de la fase 1. La clave no se toca — `raso` está en el bootstrap y en
        el catálogo — pero lo que el jugador lee ya no habla de personas."""
        self.assertEqual(SoldierType.objects.get(key='raso').name, 'Trípode')
        self.assertEqual(SoldierType.objects.get(key='cryo').name, 'Nevera')
        self.assertEqual(SoldierType.objects.get(key='mortero').name, 'Oruga')
        for key in ('raso', 'cryo', 'mortero'):
            with self.subTest(key):
                self.assertTrue(
                    BuildingBlueprint.objects.get(key=key).name.startswith('Taller'))


@override_settings(GAME_NIEBLA=False)
class ConqueredGroundTests(ColonyTests):
    """Lo que da ganar una celda, la apertura que se apoya en ello y los atajos de depuración."""

    def setUp(self):
        super().setUp()
        # Con un plano ya en la mano: la primera celda con plano paga además lo que cuesta
        # levantarlo (§23), y aquí se mide lo que paga una celda corriente.
        self.player.planos = [{'chasis': 'raso', 'modulo': 'blindaje'}]
        self.player.save(update_fields=['planos'])

    def test_finishing_takes_the_cell_and_pays_for_it(self):
        """Una partida ganada da la celda, el botín y la experiencia, por `views._take_cell`."""
        x, y = self.frontier_cell()
        parcel = Parcel.objects.get_or_create(planeta=Planeta.de(self.player), x=x, y=y)[0]
        expected = parcel.loot()
        before = self.player.money

        self.win_cell(x, y)

        parcel.refresh_from_db()
        self.player.refresh_from_db()
        self.assertEqual(parcel.owner_id, self.player.pk)
        self.assertEqual(self.player.money - before, expected)
        self.assertGreater(self.player.xp, 0)
        # Y la máquina ha vuelto a casa.
        self.assertEqual(self.player.soldiers()[0].busy_count, 0)

    def win_next_to(self, cell):
        """Ganar `cell`, pegada a la ciudad."""
        neighbour = Parcel.objects.get_or_create(planeta=Planeta.de(self.player), x=cell[0] + 1, y=cell[1])[0]
        neighbour.capture(self.player, timezone.now())
        neighbour.save()
        self.win_cell(*cell)
        return self.player.parcels.get(x=cell[0], y=cell[1])

    def test_a_former_arena_cell_hands_over_its_find_when_the_game_is_won(self):
        """El hallazgo enterrado llega al ganar la celda."""
        cell = self.cache_of('cryo')
        self.assertNotIn('cryo', self.player.unlocked or [])

        taken = self.win_next_to(cell)

        self.assertIn('cryo', self.player.unlocked)
        self.assertEqual(taken.blueprint.key, 'cryo', 'la Nevera se levanta en su celda')
        self.assertEqual(taken.level, 1)

    def test_a_chest_is_paid_when_the_game_is_won(self):
        x, y = self.chest_of()
        parcel = Parcel(x=x, y=y)
        chest = parcel.chest_value(self.player.map_seed)
        tier = min(6, 1 + parcel.ring // 4)
        self.assertEqual(chest, (parcel.loot() * 2 * tier).quantize(Decimal('1')))
        self.assertGreater(chest, 0)
        briefing = self.get(f'parcels/briefing/?x={x}&y={y}')
        self.assertEqual(Decimal(briefing['chest']), chest)

        paid = []
        real = views._take_cell

        def spy(taken, player, now):
            before = player.money
            out = real(taken, player, now)
            paid.append(player.money - before)
            return out

        with mock.patch.object(views, '_take_cell', spy):
            self.win_next_to((x, y))
        self.assertEqual(paid, [parcel.loot() + chest])

    def test_the_chests_are_spread_and_deterministic(self):
        """Uno de cada `GAME_CHEST_ODDS`, y siempre los mismos para esta partida."""
        seed = self.player.map_seed
        cells = [(x, y) for x in range(-12, 13) for y in range(-12, 13)]
        chests = [cell for cell in cells if terrain.has_chest(cell[0], cell[1], seed)]
        share = len(chests) / len(cells)
        self.assertGreater(share, 0.02, 'tiene que haber cofres a mano')
        self.assertLess(share, 0.2, 'y no puede ser medio mapa')
        again = [cell for cell in cells if terrain.has_chest(cell[0], cell[1], seed)]
        self.assertEqual(chests, again)
        # Y nunca en el patio de casa ni encima de un hallazgo.
        for x, y in chests:
            self.assertGreaterEqual(max(abs(x), abs(y)), 2)
            self.assertIsNone(terrain.cache_key(x, y, seed))

    def play_the_tour(self):
        """Jugar el tour del arranque: la cadena, cada edificio en una celda recién ganada. Devuelve el taller.

        Es el tutorial hecho a mano, y por eso vale para medir: las mismas celdas que el tour
        señala, las mismas máquinas y los mismos precios. Lo que se mire al final —la cartera, el
        reloj del ascenso— es lo que el jugador se encuentra.
        """
        for key in construccion.CHAIN:
            cell = self.softest_free_cell()
            self.assertIsNotNone(cell, 'el tour se queda sin celdas que señalar')
            x, y = cell
            self.win_cell(x, y)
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

        payload = serialize_briefing(parcel, player)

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


class ExperienceTests(ColonyTests):
    """De dónde sale la experiencia. Medido por la API, que es donde se gana."""

    def test_taking_ground_is_the_main_source(self):
        """Y paga por punto de defensa: la frontera dura sube más rápido que la blanda."""
        before = self.player.xp
        taken = self.conquer_one()

        self.player.refresh_from_db()
        gained = self.player.xp - before
        # Muy por encima de lo que paga levantar un edificio: conquistar es de lo que va el juego.
        self.assertGreater(gained, settings.GAME_XP_BUILD)
        self.assertEqual(
            gained, int(taken.max_defence() * settings.GAME_XP_PER_DEFENCE))

    def test_the_payload_carries_the_level_and_the_bar(self):
        self.player.xp = levels.total_for(4) + 25
        self.player.save()
        # Por `player/`, que es de donde el cliente lee esto de verdad. Antes se pedía por
        # `collect-all/` — servía cualquier respuesta que llevara al jugador dentro — y se rompió el
        # día que cambió la regla de cobrar. Una prueba que usa un extremo del
        # que no habla se rompe por cosas que no está probando.
        player = self.get('player/')

        self.assertEqual(player['level'], 4)
        self.assertEqual(player['xp_into'], 25)
        self.assertEqual(player['xp_next'], levels.step_cost(4))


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

    def test_a_cell_outside_the_sector_cannot_be_worked(self):
        """Y no deja rastro: pedir el imposible no puede sembrar una fila.

        Es la mitad que importa. `Parcel` no sabe dónde está el borde — cualquier par de enteros
        es una fila válida para él — así que la única cosa que impide que el mapa crezca por fuera
        es que nadie le pida una celda de fuera.
        """
        x, y = self.edge_cell()
        answer = self.post('conquista/empezar/', x=x, y=y)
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


class OneGameTests(ColonyTests):
    """**Una sola partida por cuenta**: quien tiene varias colonias elige una y las demás se archivan.

    Lo que se fija aquí es que archivar no borre nada, que una archivada no se pueda tocar desde la
    API y que nada se archive sin que el jugador elija.
    """

    def another_colony(self, slot):
        game = Player.objects.create(user=self.player.user, slot=slot, active=False)
        bootstrap_colony(game)
        return game

    def rows(self, game):
        """Las filas de una colonia, para comprobar que siguen como estaban."""
        return (
            list(Parcel.objects.filter(planeta__partida=game).order_by('pk').values()),
            list(Soldier.objects.filter(parcel__planeta__partida=game).order_by('pk').values()),
            list(Planeta.objects.filter(partida=game).values()),
        )

    def games(self):
        return [entry['slot'] for entry in self.get('games/')['slots']]

    def archived(self):
        return sorted(Player.objects.filter(
            user=self.player.user, archivada=True).values_list('slot', flat=True))

    def test_choosing_one_of_three_archives_the_other_two_intact(self):
        second, third = self.another_colony(2), self.another_colony(3)
        for game in (self.player, second, third):
            Planeta.de(game).save()
        self.assertTrue(self.get('player/')['por_elegir'])
        before = [self.rows(game) for game in (self.player, third)]
        self.assertTrue(all(all(rows) for rows in before), 'hay filas que conservar')

        answer = self.post('games/select/', slot=2)

        self.assertFalse(answer['player']['por_elegir'])
        self.assertEqual(self.archived(), [1, 3])
        self.assertEqual(self.games(), [2])
        self.assertEqual([self.rows(game) for game in (self.player, third)], before)

        # Y lo que se juega a partir de ahora es la elegida: las archivadas no avanzan.
        stopped = Player.objects.get(pk=third.pk).last_tick_at
        self.assertEqual(self.get('player/')['map_seed'], second.map_seed)
        self.assertEqual(Player.objects.get(pk=third.pk).last_tick_at, stopped)

    def test_nothing_is_archived_until_the_player_chooses(self):
        self.another_colony(2)
        self.another_colony(3)
        Player.objects.filter(user=self.player.user).update(active=False)

        self.assertTrue(self.get('player/')['por_elegir'])
        self.assertEqual(self.games(), [1, 2, 3])
        self.assertEqual(self.archived(), [])

    def test_an_account_with_one_colony_has_nothing_to_choose(self):
        self.assertFalse(self.get('player/')['por_elegir'])
        self.assertEqual(self.games(), [1])
        self.assertEqual(self.archived(), [])

    def test_a_new_account_lands_and_goes_straight_in(self):
        answer = self.client.post(
            '/api/auth/register/', {'username': 'recien', 'password': 'contrasena-larga'}).json()
        self.assertFalse(answer['player']['por_elegir'])
        fresh = Player.objects.get(user__username='recien')
        self.assertEqual(fresh.parcels.count(), 2)
        self.assertFalse(fresh.archivada)

    def test_an_archived_game_cannot_be_selected_or_deleted(self):
        second = self.another_colony(2)
        self.post('games/select/', slot=1)
        before = self.rows(second)

        for url in ('games/select/', 'games/delete/'):
            with self.subTest(url=url):
                self.assertIn('error', self.post(url, slot=2))

        self.assertEqual(self.rows(second), before)
        self.assertEqual(self.archived(), [2])
        self.assertFalse(Player.objects.get(pk=self.player.pk).archivada)

    def test_no_new_slots_are_created(self):
        for slot in (0, 2, 4, 'x'):
            with self.subTest(slot=slot):
                self.assertIn('error', self.post('games/select/', slot=slot))
        self.assertEqual(Player.objects.filter(user=self.player.user).count(), 1)

    def test_resetting_works_on_the_only_game(self):
        second = self.another_colony(2)
        self.post('games/select/', slot=2)
        archived = self.rows(self.player)

        self.assertNotIn('error', self.post('player/reset/'))

        self.assertEqual(Parcel.objects.filter(owner=second).count(), 2)
        self.assertEqual(self.rows(self.player), archived)
        self.assertEqual(self.archived(), [1])

    def test_two_colonies_are_two_planets(self):
        """La semilla sale de la partida, no de la cuenta."""
        second = self.another_colony(2)
        self.assertNotEqual(self.player.map_seed, second.map_seed)
        self.assertNotEqual(terrain.cache_map(self.player.map_seed),
                            terrain.cache_map(second.map_seed))

    def test_deleting_a_colony_before_choosing_takes_its_world(self):
        self.another_colony(2)
        cell = self.grant_parcel()
        cell.blueprint = BuildingBlueprint.objects.get(key='cryo')
        cell.level = 1
        cell.save()

        answer = self.post('games/delete/', slot=1)

        self.assertEqual([entry['slot'] for entry in answer['slots']], [2])
        self.assertFalse(Parcel.objects.filter(pk=cell.pk).exists())
        self.assertEqual(Soldier.objects.filter(parcel__owner=self.player).count(), 0)

    def test_the_only_game_cannot_be_deleted(self):
        self.assertIn('error', self.post('games/delete/', slot=1))
        self.assertTrue(Player.objects.filter(pk=self.player.pk).exists())

    def test_an_account_with_nothing_marked_still_plays(self):
        """Red de seguridad: sin ninguna marcada se juega la más baja, no una pantalla vacía."""
        Player.objects.filter(user=self.player.user).update(active=False)
        answer = self.get('player/')
        self.assertNotIn('error', answer)
        self.player.refresh_from_db()
        self.assertTrue(self.player.active)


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
        self.assertEqual(bootstrap.find_landing_cell(), (origin_x, origin_y + 2))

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
        self.assertEqual(neighbour.parcels.count(), 2, 'la segunda colonia también aterriza')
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
        chewed = Parcel.objects.create(planeta=Planeta.de(self.player), x=3, y=0)
        chewed.muralla = [1, 0, 0, 0, 0, 0, 0]
        chewed.save()

        cells = self.client.get('/api/marsform/map/?cx=0&cy=0&radius=6').json()
        self.assertIn((3, 0), [(cell['x'], cell['y']) for cell in cells])


class ResetTests(ColonyTests):
    """Volver a empezar: la partida se borra, la cuenta se queda.

    Es la única operación del juego que destruye lo que el jugador ha hecho, así que lo que se
    prueba aquí no es que funcione, es **que no deje nada detrás**: ni una celda, ni un autómata,
    ni una obra a medias, ni un tramo de muralla levantado en una celda libre.
    """

    def reset(self):
        return self.post('player/reset/')

    def test_the_colony_comes_back_to_the_opening(self):
        """Dos celdas, un taller, un autómata: exactamente lo que sale de registrarse."""
        self.conquer_one()
        self.assertGreater(self.player.parcels.count(), 1)

        self.reset()

        self.player.refresh_from_db()
        self.assertEqual(self.player.parcels.count(), 2)
        landing = self.player.parcels.get(level=1)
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

    def test_the_free_ground_forgets(self):
        """La muralla a medias de una celda se va con el mundo: la partida nueva no la hereda."""
        x, y = self.frontier_cell()
        target = Parcel.objects.create(
            planeta=Planeta.de(self.player), x=x, y=y, muralla=[1, 1, 0, 0, 0, 0, 0])

        self.reset()

        self.assertFalse(Parcel.objects.filter(pk=target.pk).exists())

    def test_it_is_a_post_and_never_a_get(self):
        """Nada que borre una partida puede viajar en un enlace."""
        response = self.client.get('/api/marsform/player/reset/')
        self.assertEqual(response.status_code, 405)
        self.assertEqual(self.player.parcels.count(), 2)

    def test_a_reset_can_be_played_on(self):
        """La prueba de verdad: después de reiniciar, la colonia vuelve a tener primer movimiento."""
        self.reset()
        self.player.refresh_from_db()
        self.assertEqual(self.conquer_one().owner_id, self.player.pk)


class GuardedCellTests(ColonyTests):
    """Las celdas que esconden algo: la guarnición es otra, y el informe lo dice."""

    def guarded_cell(self):
        return self.cache_of('cryo')

    def test_the_briefing_says_the_cell_is_guarded(self):
        """Antes de entrar, no después: es la información que más cambia la decisión."""
        x, y = self.guarded_cell()
        parcel = Parcel.objects.get_or_create(x=x, y=y)[0]

        report = serialize_briefing(parcel, self.player)

        self.assertTrue(report['guarded'])

    def test_a_plain_cell_briefing_is_not_guarded(self):
        x, y = self.frontier_cell()
        while terrain.is_guarded(x, y, self.player.map_seed):
            x += 1
        parcel = Parcel.objects.get_or_create(x=x, y=y)[0]

        report = serialize_briefing(parcel, self.player)

        self.assertFalse(report['guarded'])
