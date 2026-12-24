"""La niebla (`docs/diseno.md` §13).

El radio visible de estas pruebas es de mentira: cuántas celdas se ven al empezar está sin decidir,
y `GAME_NIEBLA_RADIO` viene apagado.
"""
from django.conf import settings
from django.contrib.auth.models import User
from django.db import connection
from django.db.migrations.executor import MigrationExecutor
from django.test import SimpleTestCase, TestCase, TransactionTestCase, override_settings
from django.utils import timezone
from rest_framework_simplejwt.tokens import RefreshToken

from . import simulador
from .models import Operation, Parcel, Player
from .motor import apertura, niebla

API = '/api/marsform/'


@override_settings(GAME_NIEBLA_RADIO=2)
class MotorTests(SimpleTestCase):

    def test_se_ve_hasta_el_radio_contando_las_diagonales(self):
        self.assertFalse(niebla.en_la_niebla(2, -2, reconocidas=set(), ajustes=settings))
        self.assertTrue(niebla.en_la_niebla(3, 0, reconocidas=set(), ajustes=settings))

    def test_lo_reconocido_sale_de_la_niebla(self):
        self.assertFalse(niebla.en_la_niebla(7, 7, reconocidas={(7, 7)}, ajustes=settings))

    def test_solo_se_reconoce_lo_que_esta_junto_a_algo_conocido(self):
        self.assertTrue(niebla.se_puede_reconocer(3, 3, reconocidas=set(), ajustes=settings))
        self.assertFalse(niebla.se_puede_reconocer(4, 0, reconocidas=set(), ajustes=settings))
        self.assertTrue(niebla.se_puede_reconocer(4, 0, reconocidas={(3, 0)}, ajustes=settings))
        self.assertFalse(niebla.se_puede_reconocer(1, 0, reconocidas=set(), ajustes=settings))

    @override_settings(GAME_NIEBLA_RADIO=None)
    def test_sin_radio_no_hay_niebla(self):
        self.assertFalse(niebla.en_la_niebla(19, 19, reconocidas=set(), ajustes=settings))

    def test_no_se_conquista_una_celda_en_la_niebla(self):
        def mirar_celda():
            self.fail('Una celda en la niebla no se mira')

        resultado = apertura.abrir(
            3, 0, maquinas=[object()], frentes=0, colonia={(2, 0)}, parcelas=[], semilla=1,
            mirar_celda=mirar_celda, now=timezone.now(), ajustes=settings, en_niebla=True)

        self.assertEqual(resultado, apertura.Rechazo(apertura.EN_LA_NIEBLA))

    def test_el_simulador_reconoce_antes_de_conquistar(self):
        con_niebla = simulador.Partida(semilla=1, radio=4)
        con_niebla.jugar()
        with override_settings(GAME_NIEBLA_RADIO=None):
            sin_niebla = simulador.Partida(semilla=1, radio=4)
            sin_niebla.jugar()

        self.assertEqual(set(con_niebla.parcelas), set(sin_niebla.parcelas))
        self.assertLessEqual(set(con_niebla.parcelas), con_niebla.reconocidas)
        self.assertTrue(any(max(abs(x), abs(y)) > 2 for x, y in con_niebla.parcelas))


# Con radio 1 la celda (0, 2) toca la colonia, que aterriza en (0, 1), y está en la niebla.
@override_settings(GAME_NIEBLA_RADIO=1)
class ApiTests(TestCase):

    def setUp(self):
        user = User.objects.create_user(username='niebla', password='niebla123')
        self.client.defaults['HTTP_AUTHORIZATION'] = (
            f'Bearer {RefreshToken.for_user(user).access_token}')
        response = self.client.post(API + 'games/select/', {'slot': 1})
        self.assertEqual(response.status_code, 200, response.content)
        self.player = Player.objects.get(user=user)

    def abrir(self, ruta='operations/start/'):
        return self.client.post(API + ruta, {'x': 0, 'y': 2})

    def test_una_partida_nueva_tiene_niebla(self):
        self.assertTrue(self.player.con_niebla)

    def test_no_se_abre_una_obra_en_la_niebla(self):
        for ruta in ('operations/start/', 'operations/sweep/'):
            response = self.abrir(ruta)
            self.assertEqual(response.status_code, 400, response.content)
            self.assertIn('niebla', response.json()['error'])
        self.assertFalse(Operation.objects.exists())

    def test_reconocida_si_se_abre(self):
        Parcel.objects.create(game=self.player, x=0, y=2, reconocida=True)
        response = self.abrir()
        self.assertEqual(response.status_code, 201, response.content)

    def test_el_mapa_solo_dice_que_existe(self):
        Parcel.objects.create(game=self.player, x=5, y=5)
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

    def test_reiniciar_vuelve_a_la_niebla(self):
        Parcel.objects.create(game=self.player, x=5, y=5, reconocida=True)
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

        with override_settings(GAME_NIEBLA_RADIO=1):
            partida = Player.objects.get(user_id=user.pk)
            self.assertFalse(partida.niebla()(19, 19))
