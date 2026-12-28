"""Los invariantes de la apertura y las reglas del juego.

La apertura es la parte frágil: una colonia aterriza con un autómata y nada más, y todo lo que
pueda llegar a hacer tiene que alcanzarse desde ahí.
"""

import json
import time
import uuid
from unittest import mock
from datetime import timedelta
from decimal import Decimal

from django.conf import settings
from django.contrib.auth.models import User
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework_simplejwt.tokens import RefreshToken

from . import levels
from . import support
from . import terrain
from . import bootstrap
from . import views
from .bootstrap import bootstrap_colony, needs_bootstrap
from .serializers import serialize_briefing
from .models import (
    CENTS, RATE, BuildingBlueprint, BuildingKind, ConquistaJugada, Parcel, Planeta, Player,
    Resource, Soldier, SoldierType, Visita,
)
from .motor import construccion, economia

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


# La subvención entra sola en la cartera: parada, para comparar monedas al céntimo.
@override_settings(GAME_STIPEND_RATE=Decimal('0'))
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
        answer = self.post(
            'conquista/terminar/', partida=row.pk, ganada=True,
            alturas=[1] * 7, duracion=300, caidos=[])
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


class ViableOpeningTests(ColonyTests):
    """Can a colony that lands with one soldier actually get going?

    This is the question the whole design turns on, so it is answered by playing it rather
    than by arithmetic: one raso, the real cell defences, the real prices.
    """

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

        # La mitad que se abre: el hito del 5 da una plaza más.
        soldier = self.player.soldiers()[0]
        # Tres, no dos: el Trípode ya sale con dos plazas, así que lo que el nivel 5 añade es la
        # tercera. Lo que esta prueba fija no es la cifra sino de **dónde** sale la máquina nueva:
        # de un nivel del taller y no de una segunda parcela, que es lo que se rechaza arriba.
        self.assertEqual(soldier.slots, 3)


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
    """Los chasis existen y se pueden construir."""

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
    """Los tres roles que trajo `docs/automatas.md`."""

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
        el catálogo — pero lo que el jugador lee ya no habla de personas."""
        self.assertEqual(SoldierType.objects.get(key='raso').name, 'Trípode')
        self.assertEqual(SoldierType.objects.get(key='cryo').name, 'Nevera')
        self.assertEqual(SoldierType.objects.get(key='mortero').name, 'Oruga')
        for key in ('raso', 'cryo', 'mortero'):
            with self.subTest(key):
                self.assertTrue(
                    BuildingBlueprint.objects.get(key=key).name.startswith('Taller'))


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

        **Solo los chasis.** Los edificios enterrados van de varios a propósito —hay cuatro grúas y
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
        se prueba es el desbloqueo y no la conquista.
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
        for key in construccion.CHAIN:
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

        Eso es justo lo que hizo la escalera de productores, a la vista y con la cuenta hecha:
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
        una trampa.
        """
        solar = BuildingBlueprint.objects.get(key='solar')
        top = solar.max_level
        self.assertGreater(top, 1, 'los productores tienen escalera')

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

    def test_only_money_is_earned(self):
        """Los demás edificios producen un caudal que se consume en el momento: no guardan nada."""
        self.player.money = Decimal('50000')
        self.player.save()
        for key in ('solar', 'pozo', 'huerto', 'banco'):
            self.grant_parcel()
            self.build(key)

        player = Player.objects.get(pk=self.player.pk)
        player.last_tick_at = timezone.now() - timedelta(hours=2)
        player.save(update_fields=['last_tick_at'])
        self.get('player/')

        for parcel in self.player.active_parcels():
            with self.subTest(parcel.blueprint.key):
                self.assertEqual(parcel.stored, Decimal('0'))


# Sin niebla: estas pruebas montan celdas lejos de la colonia. La niebla se prueba en `tests_niebla`.
@override_settings(GAME_NIEBLA=False)
class ConqueredGroundTests(ColonyTests):
    """Lo que da ganar una celda, la apertura que se apoya en ello y los atajos de depuración."""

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
            real(taken, player, now)
            paid.append(player.money - before)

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

    def test_the_opening_builds_are_instant(self):
        """Y los edificios de la apertura no tardan nada, que era el poste largo.

        El tour pide cuatro celdas y cuatro edificios, y los edificios eran una hora larga en fila
        con una sola cuadrilla. Primero se dividieron por la prisa y se les puso un tope de dos
        minutos; ocho minutos de barra en la única parte del juego que hay que aprender siguen siendo
        demasiados. Ver `construccion.opening_build`.
        """
        fresh = self.player.active_parcels()
        self.assertEqual(construccion.opening_build(3600, fresh, 1, settings), 0)
        self.assertEqual(construccion.opening_build(60, fresh, 1, settings), 0)

        # Con la cadena en pie, los relojes de verdad.
        for key in construccion.CHAIN:
            parcel = self.grant_parcel()
            parcel.blueprint = BuildingBlueprint.objects.get(key=key)
            parcel.level = 1
            parcel.save()
        done = self.player.active_parcels()
        self.assertEqual(construccion.opening_build(3600, done, 5, settings), 3600)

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

    def test_el_tour_se_termina_sin_el_paso_de_cobrar(self):
        """Lo que haya hecho el banco ya está en la cartera al subir el taller (#457)."""
        post = self.play_the_tour()
        bank = self.player.parcels.get(blueprint__key='banco')
        self.player.refresh_from_db()
        before = self.player.money
        upgrade = post.blueprint.cost_at(post.level)[Resource.MONEY.value]
        self.wait(3600)

        self.assertNotIn('error', self.post('parcels/upgrade/', x=post.x, y=post.y))

        self.player.refresh_from_db()
        bank.refresh_from_db()
        self.assertEqual(bank.stored, Decimal('0'))
        self.assertGreater(self.player.money, before - upgrade + bank.blueprint.rate_at(1) * 3500)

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

    def test_a_workshop_can_move_house_with_its_machine_playing(self):
        """Un taller se muda aunque su máquina esté en una partida: la partida guarda la máquina,
        no la celda de su taller."""
        x, y = self.frontier_cell()
        game = self.post('conquista/empezar/', x=x, y=y)
        self.assertNotIn('error', game)
        soldier = self.player.soldiers()[0]
        post = soldier.parcel
        self.assertTrue(soldier.at_front)

        target = self.grant_parcel()
        answer = self.post(
            'parcels/relocate/',
            **{'from': {'x': post.x, 'y': post.y}, 'to': {'x': target.x, 'y': target.y}},
        )
        self.assertNotIn('error', answer)

        target.refresh_from_db()
        self.assertEqual(target.blueprint.key, 'raso')
        moved = Soldier.objects.get(pk=soldier.pk)
        self.assertEqual(moved.parcel_id, target.pk)
        self.assertEqual(moved.playing_count, len(game['automatas']))

    def test_the_catalogue_hides_what_would_do_nothing(self):
        """**El catálogo no vende lo retirado.**

        No se ofrecen (ver `support.RETIRED`). Y la prueba comprueba las dos mitades, porque una
        tienda que esconde algo y lo vende por la puerta de atrás es peor que la tienda de antes.
        """
        listed = {b['key'] for b in self.get('blueprints/')}
        for key in support.RETIRED:
            self.assertNotIn(key, listed, f'{key} está retirado')
        # Y lo que sí sirve sigue en el menú. La grúa y la vigía no salen, pero
        # por otra razón —están enterradas, se encuentran— y eso lo cubre `buried_keys`.
        self.assertIn(support.PURIFIER, listed)

        # La puerta también cierra.
        self.player.money = Decimal('20000')
        self.player.save()
        cell = self.grant_parcel()
        with self.grant_power():
            answer = self.post(
                'parcels/build/', x=cell.x, y=cell.y, blueprint=support.RETIRED[0])
        self.assertEqual(answer.get('error'), views.RETIRED_BUILDING)
        cell.refresh_from_db()
        self.assertIsNone(cell.blueprint_id)

    def test_el_silo_de_banco_no_se_ofrece_ni_se_puede_pedir(self):
        """Retirado desde el principio, también sin Recolector (#439)."""
        self.assertNotIn(support.STORE, {b['key'] for b in self.get('blueprints/')})
        self.player.money = Decimal('20000')
        self.player.save()
        cell = self.grant_parcel()
        with self.grant_power():
            answer = self.post('parcels/build/', x=cell.x, y=cell.y, blueprint=support.STORE)
        self.assertEqual(answer.get('error'), views.RETIRED_BUILDING)
        cell.refresh_from_db()
        self.assertIsNone(cell.blueprint_id)

    @override_settings(GAME_DEBUG_TOOLS=True)
    def test_the_shortcut_leaves_the_colony_where_the_tour_would(self):
        """El atajo del tutorial deja **el estado que deja el tour**, no uno parecido.

        Es una herramienta para poder mirar el paso once veinte veces seguidas, y sirve para eso
        solo si lo que deja es lo que el jugador se habría encontrado: la cadena en pie sobre celdas
        conquistadas de verdad, el taller en serie 2 y ninguna partida abierta.
        """
        before = self.player.parcels.count()
        answer = self.post('player/skip-tutorial/')
        self.assertNotIn('error', answer)

        self.player.refresh_from_db()
        standing = {
            parcel.blueprint.key for parcel in self.player.parcels.filter(level__gte=1)
            if parcel.blueprint_id
        }
        for key in construccion.CHAIN:
            self.assertIn(key, standing, f'el atajo no ha dejado {key} en pie')
        self.assertEqual(self.player.parcels.count(), before + len(construccion.CHAIN))
        post = self.player.parcels.get(blueprint__kind=BuildingKind.SOLDIER)
        self.assertEqual(post.level, 2)
        self.assertIsNone(post.ready_at, 'el atajo ha dejado el ascenso en obra')
        self.assertFalse(ConquistaJugada.objects.filter(player=self.player).exists())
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

    @override_settings(GAME_DEBUG_TOOLS=True, GAME_STIPEND_RATE=Decimal('0.1'))
    def test_the_clock_can_be_pushed_a_minute_and_everything_moves(self):
        """Adelantar el reloj mueve **todo** el minuto: la subvención y la partida abierta.

        No hay proceso de fondo: todo se calcula al leer, comparando el reloj con una marca
        guardada. El atajo mueve las marcas y deja que el juego cuente.
        """
        x, y = self.frontier_cell()
        game = self.post('conquista/empezar/', x=x, y=y)
        self.assertNotIn('error', game)
        started = ConquistaJugada.objects.get(pk=game['partida']).iniciada_en
        self.player.refresh_from_db()
        monedas = self.player.money

        answer = self.post('player/skip-clock/')
        self.assertNotIn('error', answer)
        self.assertEqual(answer['seconds'], 60)

        self.player.refresh_from_db()
        self.assertEqual(
            ConquistaJugada.objects.get(pk=game['partida']).iniciada_en,
            started - timedelta(seconds=60))
        self.assertGreater(self.player.money, monedas, 'la subvención no ha corrido')

    @override_settings(GAME_DEBUG_TOOLS=True)
    def test_the_clock_jump_finishes_a_building(self):
        """Y una obra de construcción que faltaba menos de un minuto, termina.

        Es el caso por el que existe el botón: mirar lo que pasa **después** de una obra sin
        esperarla. Con la prisa de la apertura apagada, para medir el reloj de verdad.
        """
        with override_settings(GAME_APERTURA_CELDAS=0):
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


@override_settings(GAME_APERTURA_CELDAS=0)
class WorksTests(ColonyTests):
    """La obra: el reloj de la colonia, y la cuadrilla que lo lleva.

    Lo que estas pruebas fijan es la parte del diseño que se rompería sin darse cuenta. Los tiempos
    concretos no: ésos se tocan. Que **una obra no produzca hasta terminar**, que **ya consuma**, y
    que **la cuadrilla sea un cuello de botella real**, sí.

    **Sin la apertura.** Con la cadena a medias construir es instantáneo y el primer ascenso del
    taller también —ver `construccion.opening_build` y `opening_upgrade`— así que estas pruebas no
    tendrían obra que medir: lo que fijan es el reloj de una partida en marcha. Se apaga con
    `GAME_APERTURA_CELDAS=0`. La apertura tiene sus propias pruebas en `ConqueredGroundTests`.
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
        # Se marca único aquí: el que lo era de serie, el arsenal, está retirado.
        BuildingBlueprint.objects.filter(key='banco').update(unique=True)
        _, answer = self.order('banco')
        self.assertNotIn('error', answer)
        _, second = self.order('banco')
        self.assertEqual(second.get('error'), views.ONLY_ONE)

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

    def test_la_bateria_no_se_ofrece_ni_se_puede_construir(self):
        """Retirada (#530)."""
        self.assertNotIn(support.BATTERY, {b['key'] for b in self.get('blueprints/')})
        self.player.money = Decimal('20000')
        self.player.save()
        cell = self.grant_parcel()
        with self.grant_power():
            answer = self.post('parcels/build/', x=cell.x, y=cell.y, blueprint=support.BATTERY)
        self.assertEqual(answer.get('error'), views.RETIRED_BUILDING)
        cell.refresh_from_db()
        self.assertIsNone(cell.blueprint_id)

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
        bancos ni fábricas. Así que apilan, y lo que había que arreglar era que se contaran — y que el mapa lo enseñe.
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

    def test_the_extra_slot_can_actually_be_sent_out(self):
        """La prueba que importa: la plaza de más sirve para mandar una máquina de más."""
        post = self.player.parcels.get(blueprint__key='raso')
        before = self.player.soldiers()[0].slots
        self.garage(post, 1, 0)
        soldier = self.player.soldiers()[0]
        self.assertEqual(soldier.slots, before + support.GARAGE_SLOTS)

        x, y = self.frontier_cell()
        game = self.post('conquista/empezar/', x=x, y=y)
        self.assertNotIn('error', game)
        self.assertEqual(len(game['automatas']), soldier.slots)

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

class FootprintTests(ColonyTests):
    """Los edificios que no caben en una celda. Hoy no hay ninguno en el catálogo, así que se
    prueban con un plano de mentira."""

    def setUp(self):
        super().setUp()
        BuildingBlueprint.objects.create(
            key='nave', name='La Nave', kind=BuildingKind.SUPPORT, produces=None, footprint=2, unique=True,
            max_level=1, build_seconds=240, base_build_cost={'money': '3200'}, base_capacity=0, base_rate=0)
        self.player.money = Decimal('500000')
        self.player.save()
        power = self.grant_power()
        power.enable()
        self.addCleanup(power.disable)

    def free(self, x, y):
        parcel = Parcel.objects.get_or_create(planeta=Planeta.de(self.player), x=x, y=y)[0]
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

    def build_big(self, x, y):
        answer = self.post('parcels/build/', x=x, y=y, blueprint='nave')
        if 'error' not in answer:
            parcel = self.player.parcels.get(x=x, y=y)
            if parcel.working:
                parcel.finish_work()
                parcel.save()
        return answer

    def test_a_two_by_two_building_takes_its_square(self):
        x, y = self.square(4, 4)
        self.assertNotIn('error', self.build_big(x, y))

        big = self.player.parcels.get(x=x, y=y)
        self.assertEqual(big.blueprint.key, 'nave')
        # Las otras tres son **patio**: ocupadas, sin plano propio, apuntando al edificio.
        for dx, dy in ((1, 0), (0, 1), (1, 1)):
            yard = self.player.parcels.get(x=x + dx, y=y + dy)
            self.assertTrue(yard.covered, f'({dx},{dy}) tiene que ser patio')
            self.assertEqual(yard.attached_to_id, big.pk)
            self.assertIsNone(yard.blueprint_id)

    def test_the_yard_arrives_at_the_map_knowing_whose_it_is(self):
        """Y cada casilla del patio llega a la pantalla **diciendo de quién es**.

        > «Ojo, que sólo me encuadra bien si clico en la celda de arriba a la izquierda. Cualquier
        > clic debería encuadrármelo todo.»

        De este dato viven dos cosas que se ven: pulsar el patio es pulsar el edificio, y lo elegido
        se ilumina entero (ver `MapCanvas.footprintOf`). El patio **no tiene plano** —es la huella de
        la nave, no un edificio— así que iba dentro del «si tienes plano» y nunca salía: la esquina
        del plano se encuadraba bien y las otras tres no.
        """
        x, y = self.square(4, 4)
        self.build_big(x, y)

        cells = {(cell['x'], cell['y']): cell for cell in self.get('map/')}
        for dx, dy in ((1, 0), (0, 1), (1, 1)):
            yard = cells[(x + dx, y + dy)]
            self.assertTrue(yard['covered'])
            self.assertEqual(
                yard.get('attached_to'), {'x': x, 'y': y, 'name': 'La Nave'},
                f'el patio ({dx},{dy}) no sabe de quién es',
            )
        # Y el edificio dice su huella, que es lo que el mapa ilumina.
        self.assertEqual(cells[(x, y)]['footprint'], 2)

    def test_the_square_has_to_fit(self):
        """Y si no cabe, no se cobra: una nave a medias no es media nave."""
        alone = self.free(9, 9)
        before = self.player.money
        answer = self.build_big(alone.x, alone.y)

        self.assertIn('error', answer)
        self.player.refresh_from_db()
        self.assertEqual(self.player.money, before)
        self.assertIsNone(self.player.parcels.get(x=9, y=9).blueprint_id)

    def test_nothing_else_fits_in_the_yard(self):
        x, y = self.square(4, 4)
        self.build_big(x, y)

        answer = self.post('parcels/build/', x=x + 1, y=y, blueprint='solar')
        self.assertIn('error', answer)
        self.assertIsNone(self.player.parcels.get(x=x + 1, y=y).blueprint_id)

    def test_it_moves_with_its_yard(self):
        """Mudarla mueve el cuadrado entero: es el mismo bloque que un taller con cocheras."""
        x, y = self.square(4, 4)
        self.build_big(x, y)
        for dx in (0, 1):
            for dy in (0, 1):
                self.free(10 + dx, 10 + dy)

        answer = self.post('parcels/relocate/',
                           **{'from': {'x': x, 'y': y}, 'to': {'x': 10, 'y': 10}})
        self.assertNotIn('error', answer)
        moved = self.player.parcels.get(x=10, y=10)
        self.assertEqual(moved.blueprint.key, 'nave')
        self.assertTrue(self.player.parcels.get(x=11, y=11).covered)
        self.assertFalse(self.player.parcels.get(x=x + 1, y=y + 1).covered,
                         'el patio de antes queda libre')

    def test_only_one_of_them(self):
        self.build_big(*self.square(4, 4))
        self.assertIn('error', self.build_big(*self.square(8, 8)))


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
        self.assertEqual(fresh.parcels.count(), 1)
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

        self.assertEqual(Parcel.objects.filter(owner=second).count(), 1)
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
        cell.blueprint = BuildingBlueprint.objects.get(key='banco')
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
        self.player.earn('metales', Decimal('5000'))
        # Caudal, dinero y reservas de sobra: aquí no se prueba la economía, se prueba de quién es la
        # cochera.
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
    """El silo de cargas. Está retirado (ver `support.RETIRED`), pero el que ya lo tiene lo llena."""

    def setUp(self):
        super().setUp()
        self.silo = self.grant_parcel()
        self.silo.blueprint = BuildingBlueprint.objects.get(key='cargas')
        self.silo.level = 1
        self.silo.stored = Decimal(support.MAGAZINE_STOCK)
        self.silo.save()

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
@override_settings(GAME_APERTURA_CELDAS=0)
class InstantWorkTests(ColonyTests):
    """El interruptor de obra instantánea: construir al momento, sin obra y sin cuadrilla.

    Existe porque probar un edificio de conquista cuesta seis horas de reloj. Lo que estas pruebas
    fijan no es la comodidad, es **la puerta**: el cliente pide y el servidor concede. Con las
    herramientas apagadas, la cabecera no vale nada — y eso es lo único de aquí que importaría si
    alguna vez esto sale de una máquina de desarrollo.

    **Sin la apertura.** Mientras la cadena no está en pie construir ya es instantáneo, y el primer
    ascenso del taller también —ver `construccion.opening_build` y `opening_upgrade`— así que en una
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
        self.assertEqual(self.player.parcels.count(), 1)

    def test_a_reset_can_be_played_on(self):
        """La prueba de verdad: después de reiniciar, la colonia vuelve a tener primer movimiento."""
        self.reset()
        self.player.refresh_from_db()
        self.assertEqual(self.conquer_one().owner_id, self.player.pk)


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


class ProducerInvariantTests(ColonyTests):
    """Invariantes del catálogo: quién tiene escalera y cuánto cuesta apurarla."""

    def setUp(self):
        super().setUp()
        self.player.money = Decimal('500000')
        self.player.save()

class ProducerLadderTests(ColonyTests):
    """Los productores suben de nivel, y el trato tiene que seguir siendo un trato.

    La escalera existe para que el botín tenga dónde caer —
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
        self.player.earn('minerales', Decimal('5000'))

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
        """El invariante del catálogo: los de apoyo no suben. **Menos la cochera.**

        Sus números están calibrados contra cosas concretas —el techo de la batería es un anillo
        exacto— así que una escalera ahí no es una mejora, es mover la frontera por la puerta de
        atrás.

        La cochera salió de esta lista con los ojos abiertos al hacerse ampliable: su
        calibración era «el tope son las ocho casillas de alrededor», y en una colonia madura esas
        ocho están puestas, así que el tope había dejado de ser una decisión y era una pared. Mover
        **esa** frontera es lo que se quería; el freno que queda es el caudal.
        """
        for key in support.ALL:
            blueprint = BuildingBlueprint.objects.get(key=key)
            if key == support.GARAGE:
                continue
            self.assertEqual(blueprint.max_level, 1, key)
            self.assertEqual(blueprint.base_upgrade_cost, {}, key)

    def test_the_workshops_did_not_move(self):
        """La regresión de separar las curvas: tenía que ser un no-op para los talleres.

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

    Empezó siendo un chasis por banda. Ahora hay cuatro grúas y tres vigías repartidas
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
        """Tomar la celda que guarda `key`, sin jugar la obra. Devuelve la parcela."""
        parcel = self.take_cell(*self.cache_of(key))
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

    def test_hay_cuatro_gruas_y_ningun_recolector(self):
        for seed in range(1, 51):
            with self.subTest(seed=seed):
                claves = list(terrain.cache_map(seed).values())
                self.assertEqual(claves.count(support.CREW), 4)
                self.assertNotIn(support.HARVESTER, claves)

    def test_la_cuarta_grua_no_mueve_los_demas_hallazgos(self):
        """Está en las celdas del reparto que tenía el Recolector (#474), y es lo único que cambia."""
        bandas = list(settings.GAME_CACHE_BANDS)
        sitio = bandas.index((4, 6, 'grua', 1))
        self.assertEqual(sitio, 1)
        bandas[sitio] = (4, 6, support.HARVESTER, 1)
        semillas = range(1, 201)
        ahora = {seed: terrain.cache_map(seed) for seed in semillas}
        # `cache_map` se acuerda por semilla, no por bandas.
        self.addCleanup(terrain.cache_map.cache_clear)
        with override_settings(GAME_CACHE_BANDS=tuple(bandas)):
            terrain.cache_map.cache_clear()
            for seed in semillas:
                with self.subTest(seed=seed):
                    antes = {
                        celda: support.CREW if clave == support.HARVESTER else clave
                        for celda, clave in terrain.cache_map(seed).items()}
                    self.assertEqual(ahora[seed], antes)

    def test_una_colonia_con_un_recolector_en_pie_sigue_cargando(self):
        parcel = self.grant_building(support.HARVESTER)

        for path in ('player/', 'config/', 'map/', 'stock/', 'blueprints/ladders/', 'blueprints/'):
            with self.subTest(path=path):
                response = self.client.get(f'/api/marsform/{path}')
                self.assertEqual(response.status_code, 200)

        parcel.refresh_from_db()
        self.assertEqual((parcel.blueprint.key, parcel.level), (support.HARVESTER, 1))


@override_settings(GAME_STIPEND_RATE=Decimal('0.1'))
class CobroSoloTests(ColonyTests):
    """Las monedas de los bancos y la subvención van solas a la cartera, sin tope (#451, #457)."""

    def bank_with_coins(self, stored='0'):
        parcel = self.grant_parcel()
        parcel.blueprint = BuildingBlueprint.objects.get(key='banco')
        parcel.level = 1
        parcel.stored = Decimal(stored)
        parcel.save()
        return parcel

    def test_tras_ocho_horas_fuera_todo_lo_producido_esta_en_la_cartera(self):
        # Con 300 en el banco y 150 de subvención guardados de cuando se cobraba a mano.
        bank = self.bank_with_coins('300')
        Player.objects.filter(pk=self.player.pk).update(stipend=Decimal('150'))
        self.player.refresh_from_db()
        before = self.player.money
        ausencia = 8 * 3600
        self.wait(ausencia)

        answer = self.client.get('/api/marsform/player/').json()

        self.player.refresh_from_db()
        bank.refresh_from_db()
        self.assertEqual(bank.stored, Decimal('0'))
        self.assertEqual(self.player.stipend, Decimal('0'))
        ritmo = bank.blueprint.rate_at(1) + settings.GAME_STIPEND_RATE
        # Con margen para lo que tarda la propia prueba.
        self.assertAlmostEqual(
            float(self.player.money - before), float(450 + ritmo * ausencia), delta=5)
        self.assertAlmostEqual(float(answer['ingreso_monedas']), float(ritmo), places=4)

    def test_un_banco_sin_energia_no_produce(self):
        bank = self.bank_with_coins('300')
        self.player.refresh_from_db()
        before = self.player.money
        ahora = self.player.last_tick_at + timedelta(hours=1)

        economia.advance(
            self.player, [bank], ahora, stipend_rate=Decimal('0'),
            trabajado={(bank.x, bank.y): Decimal('0')})

        # Solo pasa lo que ya tenía guardado.
        self.assertEqual(self.player.money, before + Decimal('300'))
        self.assertEqual(bank.stored, Decimal('0'))

    def test_el_cobro_solo_no_abre_el_parte(self):
        self.bank_with_coins()
        self.client.get('/api/marsform/parte/')
        Visita.objects.filter(partida=self.player).update(
            tomada_en=timezone.now() - timedelta(days=1))
        self.wait(86400)

        answer = self.client.get('/api/marsform/parte/').json()

        self.assertIsNone(answer['parte'])

    def test_ningun_hallazgo_nuevo_da_un_recolector(self):
        self.assertIn(support.HARVESTER, support.RETIRED)
        self.assertNotIn(support.HARVESTER, {band[2] for band in settings.GAME_CACHE_BANDS})
        for seed in range(1, 51):
            with self.subTest(seed=seed):
                self.assertNotIn(support.HARVESTER, terrain.cache_map(seed).values())
        # Y al no estar enterrado, tampoco sale en el catálogo de construir.
        self.assertNotIn(support.HARVESTER, {b['key'] for b in self.get('blueprints/')})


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
