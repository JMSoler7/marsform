"""La niebla (`docs/diseno.md` §13).

`GAME_NIEBLA` viene apagada hasta que haya explorador: las pruebas de partida la encienden.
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


class MotorTests(SimpleTestCase):

    def test_al_empezar_se_ven_la_muralla_y_sus_vecinas(self):
        visibles = {
            (x, y) for x in range(-5, 6) for y in range(-5, 6)
            if not niebla.en_la_niebla(x, y, reconocidas=set(), ajustes=settings)}

        self.assertEqual(visibles, {(x, y) for x in (-1, 0, 1) for y in (-1, 0, 1, 2)})

    def test_lo_reconocido_sale_de_la_niebla(self):
        self.assertFalse(niebla.en_la_niebla(7, 7, reconocidas={(7, 7)}, ajustes=settings))

    def test_solo_se_reconoce_lo_que_esta_junto_a_algo_conocido(self):
        self.assertTrue(niebla.se_puede_reconocer(2, 3, reconocidas=set(), ajustes=settings))
        self.assertFalse(niebla.se_puede_reconocer(3, 0, reconocidas=set(), ajustes=settings))
        self.assertTrue(niebla.se_puede_reconocer(3, 0, reconocidas={(2, 0)}, ajustes=settings))
        self.assertFalse(niebla.se_puede_reconocer(1, 0, reconocidas=set(), ajustes=settings))

    def test_no_se_conquista_una_celda_en_la_niebla(self):
        def mirar_celda():
            self.fail('Una celda en la niebla no se mira')

        resultado = apertura.abrir(
            3, 0, maquinas=[object()], frentes=0, colonia={(2, 0)}, parcelas=[], semilla=1,
            mirar_celda=mirar_celda, now=timezone.now(), ajustes=settings, en_niebla=True)

        self.assertEqual(resultado, apertura.Rechazo(apertura.EN_LA_NIEBLA))

    def test_el_simulador_reconoce_antes_de_conquistar(self):
        partida = simulador.Partida(semilla=1, radio=4)
        partida.jugar()

        self.assertLessEqual(set(partida.parcelas), partida.reconocidas)
        self.assertTrue(any(
            not niebla.visible_al_empezar(x, y, ajustes=settings) for x, y in partida.parcelas))


# Sin vecinas a la vista, la celda (0, 2) toca la colonia, que aterriza en (0, 1), y está en la
# niebla: con las de la decisión, nada de lo que toca la colonia recién aterrizada lo está.
@override_settings(GAME_NIEBLA=True, GAME_NIEBLA_VECINAS=0)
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

        with override_settings(GAME_NIEBLA=True):
            partida = Player.objects.get(user_id=user.pk)
            self.assertFalse(partida.niebla()(19, 19))
