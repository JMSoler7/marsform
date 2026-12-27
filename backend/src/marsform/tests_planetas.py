"""Una partida con varios planetas (`docs/diseno.md` §8) y las migraciones que lo trajeron."""
from datetime import timedelta
from decimal import Decimal

from django.conf import settings
from django.contrib.auth.models import User
from django.db import connection
from django.db.migrations.executor import MigrationExecutor
from django.test import TestCase, TransactionTestCase
from django.utils import timezone
from rest_framework_simplejwt.tokens import RefreshToken

from . import terrain
from .bootstrap import bootstrap_colony
from .models import BuildingBlueprint, Parcel, Planeta, Player
from .motor import planeta

API = '/api/marsform/'
HORA = timedelta(hours=1)


class DosPlanetasTests(TestCase):
    """El segundo planeta se crea a mano: todavía no se puede ir desde la interfaz."""

    def setUp(self):
        user = User.objects.create_user(username='viajera', password='viajera123')
        self.player = Player.objects.create(user=user)
        bootstrap_colony(self.player)
        self.marte = Planeta.de(self.player)
        self.ceniza = Planeta.objects.create(
            partida=self.player, cuerpo='ceniza', **planeta.iniciales('ceniza'))
        token = RefreshToken.for_user(user).access_token
        self.client.defaults['HTTP_AUTHORIZATION'] = f'Bearer {token}'

    def get(self, path):
        response = self.client.get(API + path)
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()

    def mirar(self, cuerpo):
        self.player.mirando = cuerpo
        self.player.save(update_fields=['mirando'])

    def celda(self, mundo, key, x=5, y=5):
        return Parcel.objects.create(
            planeta=mundo, owner=self.player, x=x, y=y, level=1,
            blueprint=BuildingBlueprint.objects.get(key=key))

    def test_no_comparten_celdas_ni_reservas(self):
        self.assertNotEqual(self.marte.semilla, self.ceniza.semilla)
        # La misma casilla en dos planetas son dos celdas.
        en_marte = self.celda(self.marte, 'solar')
        en_ceniza = self.celda(self.ceniza, 'banco')
        self.assertNotEqual(en_marte.pk, en_ceniza.pk)

        Planeta.objects.filter(pk=self.marte.pk).update(hielo=70)
        with self.player.en('ceniza'):
            self.assertEqual(self.player.cells_held(), {(5, 5)})
            self.assertEqual([p.pk for p in self.player.active_parcels()], [en_ceniza.pk])
            self.assertEqual(self.player.reserves()['hielo'], 0)
            self.player.earn('hielo', Decimal('5'))
        self.assertIn(en_marte.pk, [p.pk for p in self.player.active_parcels()])
        self.assertNotIn(en_ceniza.pk, [p.pk for p in self.player.active_parcels()])
        self.assertEqual(self.player.reserves()['hielo'], 70)
        self.assertEqual(Planeta.objects.get(pk=self.ceniza.pk).hielo, 5)

    def test_cada_uno_con_su_radio(self):
        self.assertEqual(terrain.world_radius(self.ceniza.cuerpo), 10)
        self.assertEqual(self.get('overview/')['radius'], terrain.world_radius())

        self.mirar('ceniza')

        self.assertEqual(self.get('overview/')['radius'], 10)
        visor = self.get('planeta/')
        self.assertEqual(visor['radio'], 10)
        self.assertEqual(len(visor['celdas']), 21 * 21)
        conocidas = self.get('player/')['niebla']['conocidas']
        self.assertTrue(all(max(abs(x), abs(y)) <= 10 for x, y in conocidas))
        fuera = self.client.get(API + 'parcels/briefing/', {'x': 11, 'y': 0})
        self.assertEqual(fuera.status_code, 400)

    def test_avanzan_los_dos_aunque_se_mire_uno(self):
        BuildingBlueprint.objects.filter(key='solar').update(aporte_planeta={'presion': '10'})
        self.celda(self.marte, 'solar')
        self.celda(self.ceniza, 'solar')
        banco = self.celda(self.ceniza, 'banco', x=2, y=2)
        antes = timezone.now() - HORA
        Planeta.objects.filter(partida=self.player).update(avanzado_en=antes)
        Player.objects.filter(pk=self.player.pk).update(last_tick_at=antes)
        monedas = Player.objects.get(pk=self.player.pk).money

        self.get('player/')

        for mundo in (self.marte, self.ceniza):
            inicial = planeta.iniciales(mundo.cuerpo)['presion']
            mundo.refresh_from_db()
            self.assertAlmostEqual(float(mundo.presion - inicial), 10, delta=0.1)
        self.player.refresh_from_db()
        # El banco del planeta que no se mira ingresa, además de la subvención.
        subvencion = settings.GAME_STIPEND_RATE * Decimal(HORA.total_seconds())
        self.assertGreater(
            self.player.money - monedas - subvencion, banco.blueprint.rate_at(1) * 1800)
        self.assertEqual(self.player.mirando, 'marte')

    def test_reiniciar_se_lleva_los_dos(self):
        self.celda(self.ceniza, 'solar')
        self.mirar('ceniza')

        response = self.client.post(API + 'player/reset/')

        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(
            list(Planeta.objects.filter(partida=self.player).values_list('cuerpo', flat=True)),
            ['marte'])


class MigracionesDePlanetasTests(TransactionTestCase):

    def setUp(self):
        ultima = MigrationExecutor(connection).loader.graph.leaf_nodes('marsform')[0][1]
        self.addCleanup(self.migrar, ultima)

    def migrar(self, destino):
        executor = MigrationExecutor(connection)
        executor.migrate([('marsform', destino)])
        executor.loader.build_graph()
        return executor.loader.project_state([('marsform', destino)]).apps

    def usuario(self, apps, nombre):
        return apps.get_model('auth', 'User').objects.create(username=nombre).pk

    def test_una_partida_sin_planeta_lo_recibe(self):
        antes = self.migrar('0001_initial')
        partida = antes.get_model('marsform', 'Player').objects.create(
            user_id=self.usuario(antes, 'primera'))

        despues = self.migrar('0002_buildingblueprint_aporte_planeta_planeta')

        mundo = despues.get_model('marsform', 'Planeta').objects.get(partida_id=partida.pk)
        for key, inicial in planeta.iniciales().items():
            self.assertEqual(getattr(mundo, key), inicial)

    def test_cada_partida_conserva_celdas_reservas_y_semilla(self):
        antes = self.migrar('0013_operation_con_plantas')
        Jugador = antes.get_model('marsform', 'Player')
        Mundo = antes.get_model('marsform', 'Planeta')
        Celda = antes.get_model('marsform', 'Parcel')
        viva = Jugador.objects.create(user_id=self.usuario(antes, 'veterana'))
        # Una archivada, y que todavía no tenía su fila de planeta.
        archivada = Jugador.objects.create(
            user_id=viva.user_id, slot=2, archivada=True)
        Mundo.objects.create(partida=viva, hielo=123, metales=45, **planeta.iniciales())
        celdas = {
            partida.pk: {
                Celda.objects.create(game=partida, owner=partida, x=0, y=1, level=1).pk,
                Celda.objects.create(game=partida, x=3, y=3, reconocida=True).pk,
            }
            for partida in (viva, archivada)
        }

        despues = self.migrar('0016_celda_unica_por_planeta')

        Mundo = despues.get_model('marsform', 'Planeta')
        Celda = despues.get_model('marsform', 'Parcel')
        for partida_id, suyas in celdas.items():
            mundo = Mundo.objects.get(partida_id=partida_id)
            self.assertEqual((mundo.cuerpo, mundo.semilla), ('marte', partida_id))
            self.assertEqual(
                set(Celda.objects.filter(planeta_id=mundo.pk).values_list('pk', flat=True)), suyas)
        mundo = Mundo.objects.get(partida_id=viva.pk)
        self.assertEqual((mundo.hielo, mundo.metales, mundo.minerales), (123, 45, 0))
