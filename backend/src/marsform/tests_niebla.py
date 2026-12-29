"""La niebla (`docs/diseno.md` §13) con las incursiones apagadas: ganar terreno despeja. Las
incursiones y el interruptor, en `tests_incursion`."""
from django.conf import settings
from django.contrib.auth.models import User
from django.db import connection
from django.db.migrations.executor import MigrationExecutor
from django.test import SimpleTestCase, TestCase, TransactionTestCase, override_settings
from django.utils import timezone
from rest_framework_simplejwt.tokens import RefreshToken

from . import terrain
from .models import BuildingBlueprint, ConquistaJugada, Parcel, Planeta, Player
from .motor import niebla

API = '/api/marsform/'


def cuadrado(x, y, pasos):
    return {(x + dx, y + dy) for dx in range(-pasos, pasos + 1) for dy in range(-pasos, pasos + 1)}


class MotorTests(SimpleTestCase):

    def conocidas(self, propias=(), vistas=(), vigias=()):
        return niebla.conocidas(
            propias=propias, vistas=vistas, vigias=vigias, casa=(), incursiones=False,
            ajustes=settings)

    def test_al_empezar_se_ven_la_muralla_y_sus_vecinas(self):
        self.assertEqual(
            self.conocidas(), {(x, y) for x in (-1, 0, 1) for y in (-1, 0, 1, 2)})

    def test_una_celda_propia_despeja_sus_vecinas_con_las_diagonales(self):
        self.assertEqual(self.conocidas(propias=[(5, 5)]) - self.conocidas(), cuadrado(5, 5, 1))

    def test_la_vigia_ve_a_tres_pasos(self):
        self.assertEqual(self.conocidas(vigias=[(9, 9)]) - self.conocidas(), cuadrado(9, 9, 3))

    def test_lo_ya_visto_sigue_visto(self):
        self.assertIn((7, 7), self.conocidas(vistas=[(7, 7)]))

    def test_las_pistas_solo_salen_pegadas_a_lo_conocido(self):
        self.assertEqual(
            niebla.junto_a_lo_conocido({(0, 0)}), cuadrado(0, 0, 1) - {(0, 0)})


@override_settings(GAME_NIEBLA=True)
class ApiTests(TestCase):

    def setUp(self):
        user = User.objects.create_user(username='niebla', password='niebla123')
        self.client.defaults['HTTP_AUTHORIZATION'] = (
            f'Bearer {RefreshToken.for_user(user).access_token}')
        response = self.client.get(API + 'player/')
        self.assertEqual(response.status_code, 200, response.content)
        self.player = Player.objects.get(user=user)
        self.player.con_incursiones = False
        self.player.save(update_fields=['con_incursiones'])

    def jugador(self):
        response = self.client.get(API + 'player/')
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()

    def conocidas(self):
        return {tuple(c) for c in self.jugador()['niebla']['conocidas']}

    def abrir(self, x, y):
        return self.client.post(
            API + 'conquista/empezar/', {'x': x, 'y': y}, content_type='application/json')

    def propia(self, x, y, **campos):
        parcel, _ = Parcel.objects.update_or_create(
            planeta=Planeta.de(self.player), x=x, y=y,
            defaults={'owner': self.player, **campos})
        return parcel

    def torre(self, x, y, level=1):
        return self.propia(x, y, level=level, blueprint=BuildingBlueprint.objects.get(key='vigia'))

    def test_una_partida_nueva_tiene_niebla(self):
        self.assertTrue(self.player.con_niebla)

    def test_ganar_una_celda_despeja_sus_vecinas(self):
        self.assertNotIn((0, 3), self.conocidas())
        self.assertEqual(self.abrir(1, 2).status_code, 201)
        partida = ConquistaJugada.objects.get()
        ConquistaJugada.objects.filter(pk=partida.pk).update(
            iniciada_en=timezone.now() - timezone.timedelta(minutes=5))

        response = self.client.post(
            API + 'conquista/terminar/',
            {'partida': partida.pk, 'ganada': True, 'duracion': 200, 'caidos': [],
             'alturas': [1] * 7},
            content_type='application/json')

        self.assertEqual(response.status_code, 200, response.content)
        self.assertLessEqual(cuadrado(1, 2, 1), self.conocidas())
        self.assertIn((2, 3), self.conocidas())

    def test_no_se_conquista_en_la_niebla(self):
        response = self.abrir(5, 5)

        self.assertEqual(response.status_code, 400, response.content)
        self.assertIn('niebla', response.json()['error'])
        self.assertFalse(ConquistaJugada.objects.exists())

    def test_una_partida_empezada_se_pone_al_dia_sola(self):
        # Una celda ganada antes de que ganar despejara, sin ninguna marca.
        self.propia(4, 4)

        self.assertLessEqual(cuadrado(4, 4, 1), self.conocidas())

    def test_el_mapa_solo_dice_que_existe(self):
        Parcel.objects.create(planeta=Planeta.de(self.player), x=5, y=5)
        response = self.client.get(API + 'map/')
        self.assertEqual(response.status_code, 200, response.content)
        celdas = {(c['x'], c['y']): c for c in response.json()}
        self.assertEqual(celdas[(5, 5)], {'x': 5, 'y': 5, 'estado': 'niebla'})
        self.assertEqual(celdas[(0, 1)]['owner'], 'niebla')

    def test_el_informe_no_cuenta_nada(self):
        response = self.client.get(API + 'parcels/briefing/', {'x': 5, 'y': 5})
        self.assertEqual(response.status_code, 400, response.content)
        self.assertEqual(set(response.json()), {'error'})

    def test_el_visor_solo_dice_que_existe(self):
        response = self.client.get(API + 'planeta/')
        celdas = {(c['x'], c['y']): c for c in response.json()['celdas']}
        self.assertEqual(celdas[(5, 5)], {'x': 5, 'y': 5, 'estado': 'niebla'})
        self.assertEqual(celdas[(0, 1)]['estado'], 'conquistada')

    def test_las_pistas_no_dan_cifras_ni_tipo(self):
        # Semilla fija: con algunas, al azar, no hay ninguna pista alrededor y no habría qué mirar.
        # La 3 da brillo y veta.
        Planeta.objects.filter(pk=Planeta.de(self.player).pk).update(semilla=3)
        niebla_ = self.jugador()['niebla']
        conocidas = {tuple(c) for c in niebla_['conocidas']}
        seed = self.player.map_seed

        esperadas = {}
        for x, y in niebla.junto_a_lo_conocido(conocidas):
            brillo = terrain.cell_ring(x, y) > 1 and (
                terrain.is_boss(x, y) or terrain.is_guarded(x, y, seed))
            veta = terrain.yacimiento(x, y, seed) is not None
            if brillo or veta:
                esperadas[(x, y)] = {'x': x, 'y': y, 'brillo': brillo, 'veta': veta}

        self.assertTrue(esperadas)
        self.assertEqual({(p['x'], p['y']): p for p in niebla_['pistas']}, esperadas)

    def test_la_vigia_despeja_a_tres_pasos(self):
        self.torre(5, 0)

        self.assertLessEqual(cuadrado(5, 0, 3), self.conocidas())
        self.assertNotIn((9, 0), self.conocidas())

    def test_una_vigia_en_obra_no_ve(self):
        self.torre(5, 0, level=0)

        self.assertNotIn((8, 0), self.conocidas())

    def test_sin_la_torre_lo_visto_se_queda(self):
        torre = self.torre(5, 0)
        self.jugador()
        Parcel.objects.filter(pk=torre.pk).update(blueprint=None, level=0, owner=None)

        self.assertLessEqual(cuadrado(5, 0, 3), self.conocidas())

    def test_reiniciar_vuelve_a_la_niebla(self):
        Parcel.objects.create(planeta=Planeta.de(self.player), x=5, y=5, reconocida=True)
        response = self.client.post(API + 'player/reset/')
        self.assertEqual(response.status_code, 200, response.content)
        self.player.refresh_from_db()
        self.assertTrue(self.player.niebla()(5, 5))


class MigracionTests(TransactionTestCase):

    def migrar(self, destino):
        executor = MigrationExecutor(connection)
        executor.migrate([('marsform', destino)])
        executor.loader.build_graph()
        return executor.loader.project_state([('marsform', destino)]).apps

    def test_una_partida_que_ya_existia_lo_conoce_todo(self):
        ultima = MigrationExecutor(connection).loader.graph.leaf_nodes('marsform')[0][1]
        self.addCleanup(self.migrar, ultima)
        antes = self.migrar('0006_operation_trabajo')
        user = antes.get_model('auth', 'User').objects.create(username='veterana')
        antes.get_model('marsform', 'Player').objects.create(user_id=user.pk)

        self.migrar('0007_niebla')

        with override_settings(GAME_NIEBLA=True):
            # Solo el campo que se mira: la base está en la 0007 y no tiene las columnas posteriores.
            partida = Player.objects.only('con_niebla').get(user_id=user.pk)
            self.assertFalse(partida.niebla()(19, 19))

    def test_una_exploracion_en_marcha_se_da_por_terminada(self):
        ultima = MigrationExecutor(connection).loader.graph.leaf_nodes('marsform')[0][1]
        self.addCleanup(self.migrar, ultima)
        antes = self.migrar('0029_fuera_la_conquista_por_espera')
        user = antes.get_model('auth', 'User').objects.create(username='explorando')
        player = antes.get_model('marsform', 'Player').objects.create(
            user_id=user.pk, con_niebla=True)
        planeta = antes.get_model('marsform', 'Planeta').objects.create(
            partida=player, semilla=1, temperatura=0, presion=0, oxigeno=0, agua=0)
        parcel = antes.get_model('marsform', 'Parcel').objects.create(planeta=planeta, x=0, y=3)
        ahora = timezone.now()
        antes.get_model('marsform', 'Exploracion').objects.create(
            player=player, parcel=parcel, started_at=ahora,
            ready_at=ahora + timezone.timedelta(hours=1))

        despues = self.migrar('0031_delete_exploracion')

        self.assertTrue(despues.get_model('marsform', 'Parcel').objects.get(pk=parcel.pk).reconocida)
