"""La niebla y el explorador (`docs/diseno.md` §13)."""
from datetime import timedelta
from types import SimpleNamespace

from django.conf import settings
from django.contrib.auth.models import User
from django.db import connection
from django.db.migrations.executor import MigrationExecutor
from django.test import SimpleTestCase, TestCase, TransactionTestCase, override_settings
from django.utils import timezone
from rest_framework_simplejwt.tokens import RefreshToken

from . import simulador
from .models import BuildingBlueprint, Exploracion, Operation, OperationUnit, Parcel, Planeta, Player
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

    def reconocer(self, x, y, **cambios):
        datos = dict(
            reconocidas=set(), en_camino=set(), plazas=settings.GAME_SCOUT_SLOTS, colonia={(0, 1)},
            now=timezone.now(), ajustes=settings)
        datos.update(cambios)
        return niebla.reconocer(x, y, **datos)

    def test_tarda_mas_cuanto_mas_lejos_y_lo_cercano_menos_de_un_minuto(self):
        tiempos = [
            niebla.segundos_de_reconocimiento(x, 0, colonia={(x - 1, 0)}, ajustes=settings)
            for x in range(1, 26)]
        self.assertEqual(tiempos[0], 20)
        self.assertLess(tiempos[1], 60)
        self.assertEqual(tiempos, sorted(tiempos))
        self.assertEqual(tiempos[-1], 15 * 60)

    def test_en_el_anillo_20_explorar_no_pasa_de_un_cuarto_de_hora(self):
        # Desde la muralla, que es lo más lejos que puede quedar.
        for x, y in ((20, 0), (-20, 20), (7, -20)):
            self.assertLessEqual(
                niebla.segundos_de_reconocimiento(x, y, colonia={(0, 1)}, ajustes=settings),
                15 * 60)

    def test_tarda_mas_cuanto_mas_lejos_de_la_muralla(self):
        def segundos(colonia):
            return niebla.segundos_de_reconocimiento(9, 0, colonia=colonia, ajustes=settings)

        self.assertGreater(segundos({(0, 1)}), segundos({(8, 0)}))

    def test_cuando_vuelve(self):
        ahora = timezone.now()

        salida = self.reconocer(2, 0, now=ahora)

        self.assertEqual(salida, niebla.Salida(ahora + timedelta(seconds=56)))

    def test_cuando_no_sale(self):
        sondas_fuera = {(-2, y) for y in range(settings.GAME_SCOUT_SLOTS)}
        for motivo, celda, cambios in (
                (niebla.YA_CONOCIDA, (1, 0), {}),
                (niebla.YA_EN_CAMINO, (2, 0), {'en_camino': {(2, 0)}}),
                (niebla.LEJOS, (5, 0), {}),
                (niebla.SIN_PLAZA, (2, 0), {'en_camino': sondas_fuera})):
            self.assertEqual(self.reconocer(*celda, **cambios), niebla.Rechazo(motivo))

    def test_el_simulador_mide_las_horas_de_explorador(self):
        partida = simulador.Partida(semilla=1, radio=4)
        resultado = partida.jugar()

        self.assertTrue(resultado.completada)
        self.assertGreater(resultado.exploraciones, 0)
        # Un radio 4 queda cerca: cada salida, entre el mínimo y un par de minutos.
        self.assertGreaterEqual(resultado.segundos_reconociendo, resultado.exploraciones * 20)
        self.assertLessEqual(resultado.segundos_reconociendo, resultado.exploraciones * 180)
        resumen = simulador.resumir([resultado])
        self.assertAlmostEqual(
            resumen['reconocer']['horas']['mediana'], resultado.segundos_reconociendo / 3600,
            places=4)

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
        response = self.client.get(API + 'player/')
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
        Parcel.objects.create(planeta=Planeta.de(self.player), x=0, y=2, reconocida=True)
        response = self.abrir()
        self.assertEqual(response.status_code, 201, response.content)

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

    def test_reiniciar_vuelve_a_la_niebla(self):
        Parcel.objects.create(planeta=Planeta.de(self.player), x=5, y=5, reconocida=True)
        response = self.client.post(API + 'player/reset/')
        self.assertEqual(response.status_code, 200, response.content)
        self.player.refresh_from_db()
        self.assertTrue(self.player.niebla()(5, 5))


@override_settings(GAME_NIEBLA=True, GAME_NIEBLA_VECINAS=0)
class ExploradorApiTests(TestCase):

    setUp = ApiTests.setUp

    def mandar(self, x=0, y=2):
        return self.client.post(API + 'parcels/scout/', {'x': x, 'y': y})

    def jugador(self):
        response = self.client.get(API + 'player/')
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()

    def adelantar(self, delta):
        for viaje in Exploracion.objects.all():
            Exploracion.objects.filter(pk=viaje.pk).update(ready_at=viaje.ready_at - delta)

    def plazas_fuera(self):
        return sum(maquina['out'] for maquina in self.jugador()['soldiers'])

    def un_solo_tripode(self):
        """Comprueba que la colonia solo tiene el Trípode y deja (1, 1) reconocida."""
        maquinas = self.jugador()['soldiers']
        self.assertEqual(len(maquinas), 1)
        Parcel.objects.create(planeta=Planeta.de(self.player), x=1, y=1, reconocida=True)
        return maquinas[0]

    def conquistar_con_todo(self, tripode):
        response = self.client.post(API + 'operations/start/', {'x': 1, 'y': 1})
        self.assertEqual(response.status_code, 201, response.content)
        response = self.client.post(
            API + 'operations/assign/',
            {'x': 1, 'y': 1, 'soldier': tripode['id'], 'all': True},
            content_type='application/json')
        self.assertEqual(response.status_code, 200, response.content)

    def las_dos_cosas_a_la_vez(self, tripode):
        estado = self.jugador()
        self.assertEqual(len(estado['niebla']['exploradores']), 1)
        # La obra se lleva todas las plazas: explorar no le quita ninguna.
        self.assertEqual(estado['soldiers'][0]['out'], tripode['slots'])
        self.assertEqual(OperationUnit.objects.count(), tripode['slots'])

    def test_explorar_y_despues_conquistar(self):
        tripode = self.un_solo_tripode()
        self.assertEqual(self.mandar().status_code, 201)
        self.conquistar_con_todo(tripode)
        self.las_dos_cosas_a_la_vez(tripode)

    def test_conquistar_y_despues_explorar(self):
        tripode = self.un_solo_tripode()
        self.conquistar_con_todo(tripode)
        response = self.mandar()
        self.assertEqual(response.status_code, 201, response.content)
        self.las_dos_cosas_a_la_vez(tripode)

    def test_mientras_dura_no_ocupa_ninguna_maquina(self):
        response = self.mandar()
        self.assertEqual(response.status_code, 201, response.content)

        niebla_ = response.json()['player']['niebla']
        fuera = niebla_['exploradores']
        self.assertEqual([(v['x'], v['y']) for v in fuera], [(0, 2)])
        self.assertAlmostEqual(fuera[0]['left'], 28, delta=5)
        self.assertEqual(fuera[0]['total'], 28)
        self.assertEqual(niebla_['plazas'], 2)
        self.assertEqual(self.plazas_fuera(), 0)
        self.assertNotIn([0, 2], self.jugador()['niebla']['conocidas'])

    def test_sin_sonda_libre_no_sale_otro(self):
        for x in (-1, 0):
            self.assertEqual(self.mandar(x, 2).status_code, 201)

        response = self.mandar(1, 0)

        self.assertEqual(response.status_code, 400, response.content)
        self.assertIn('sonda', response.json()['error'])
        self.assertEqual(Exploracion.objects.count(), 2)

    def torre(self, x, y, level=1):
        obra = {} if level else {'ready_at': timezone.now() + timedelta(hours=1), 'pending_level': 1}
        Parcel.objects.create(
            planeta=Planeta.de(self.player), x=x, y=y, owner=self.player, level=level,
            blueprint=BuildingBlueprint.objects.get(key='vigia'), **obra)

    def llenar_las_plazas_de_base(self):
        for x in (-1, 0):
            self.assertEqual(self.mandar(x, 2).status_code, 201)

    def test_una_torre_en_pie_da_una_sonda_mas(self):
        self.torre(-1, 1)
        self.assertEqual(self.jugador()['niebla']['plazas'], 3)
        self.llenar_las_plazas_de_base()
        self.assertIn('reconocer', [o['tipo'] for o in self.jugador()['ahora']['opciones']])

        response = self.mandar(1, 2)

        self.assertEqual(response.status_code, 201, response.content)
        estado = response.json()['player']
        self.assertEqual(len(estado['niebla']['exploradores']), 3)
        self.assertNotIn('reconocer', [o['tipo'] for o in estado['ahora']['opciones']])
        self.assertEqual(self.mandar(1, 0).status_code, 400)

    def test_una_torre_en_obra_no_da_sonda(self):
        self.torre(-1, 1, level=0)
        self.assertEqual(self.jugador()['niebla']['plazas'], 2)
        self.llenar_las_plazas_de_base()

        response = self.mandar(1, 2)

        self.assertEqual(response.status_code, 400, response.content)
        self.assertIn('sonda', response.json()['error'])

    def test_dos_torres_dan_dos_sondas_mas(self):
        self.torre(-1, 1)
        self.torre(1, 1)

        self.assertEqual(self.jugador()['niebla']['plazas'], 4)
        for x, y in ((-1, 2), (0, 2), (1, 2), (1, 0)):
            self.assertEqual(self.mandar(x, y).status_code, 201, (x, y))
        self.assertEqual(self.mandar(-1, 0).status_code, 400)

    def test_al_volver_la_celda_queda_reconocida_y_se_cuenta(self):
        self.mandar()
        self.adelantar(timedelta(hours=1, seconds=1))

        estado = self.jugador()['niebla']

        self.assertIn([0, 2], estado['conocidas'])
        self.assertEqual(estado['exploradores'], [])
        self.assertEqual([(v['x'], v['y']) for v in estado['vueltas']], [(0, 2)])
        self.assertEqual(self.plazas_fuera(), 0)
        response = self.client.post(API + 'operations/start/', {'x': 0, 'y': 2})
        self.assertEqual(response.status_code, 201, response.content)

        response = self.client.post(
            API + 'parcels/scout/seen/', {'ids': [estado['vueltas'][0]['id']]},
            content_type='application/json')
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()['player']['niebla']['vueltas'], [])

    def test_antes_de_volver_sigue_en_la_niebla(self):
        self.mandar()
        self.adelantar(timedelta(seconds=20))
        self.assertTrue(Player.objects.get(pk=self.player.pk).niebla()(0, 2))
        self.assertEqual(len(self.jugador()['niebla']['exploradores']), 1)

    def test_no_sale_a_donde_no_puede(self):
        self.mandar()
        for celda in ((0, 2), (0, 1), (6, 6), (0, 0), (99, 0)):
            response = self.mandar(*celda)
            self.assertEqual(response.status_code, 400, (celda, response.content))
        self.assertEqual(Exploracion.objects.count(), 1)

    def test_reiniciar_olvida_a_los_exploradores(self):
        self.mandar()
        self.client.post(API + 'player/reset/')
        self.assertFalse(Exploracion.objects.exists())


@override_settings(GAME_NIEBLA=True, GAME_NIEBLA_VECINAS=0, GAME_SCOUT_FOOT_SECONDS=180)
class ReconocerAPieTests(TestCase):

    setUp = ApiTests.setUp
    jugador = ExploradorApiTests.jugador
    plazas_fuera = ExploradorApiTests.plazas_fuera
    adelantar = ExploradorApiTests.adelantar

    def automata(self):
        return self.client.get(API + 'planeta/').json()['maquinas'][0]['automata']

    def reconocer(self, x=0, y=2, automata=None):
        return self.client.post(
            API + 'planeta/reconocer/',
            {'x': x, 'y': y, 'automata': automata or self.automata()},
            content_type='application/json')

    def celda(self, x=0, y=2):
        datos = self.client.get(API + 'planeta/').json()
        return next(c for c in datos['celdas'] if (c['x'], c['y']) == (x, y))

    def test_dura_poco_y_no_ocupa_la_maquina_conectada(self):
        automata = self.automata()
        self.assertEqual(self.celda(), {'x': 0, 'y': 2, 'estado': 'niebla', 'reconocible': True})

        response = self.reconocer(automata=automata)

        self.assertEqual(response.status_code, 201, response.content)
        self.assertEqual(response.json(), {'segundos': 180})
        viaje = Exploracion.objects.get()
        self.assertEqual(self.plazas_fuera(), 0)
        self.assertEqual(viaje.ready_at - viaje.started_at, timedelta(seconds=180))
        explorando = self.celda()['explorando']
        self.assertAlmostEqual(explorando['segundos'], 180, delta=5)
        self.assertNotIn('reconocible', self.celda())

    def test_al_acabar_la_celda_queda_reconocida(self):
        self.reconocer()
        self.adelantar(timedelta(seconds=170))
        self.assertEqual(self.celda()['estado'], 'niebla')

        self.adelantar(timedelta(seconds=11))

        self.assertEqual(self.celda()['estado'], 'reconocida')

    def test_no_reconoce_una_celda_lejana_ni_una_conocida(self):
        for celda, motivo in (((6, 6), 'tocan'), ((0, 1), 'ya está reconocida')):
            response = self.reconocer(*celda)
            self.assertEqual(response.status_code, 400, response.content)
            self.assertIn(motivo, response.json()['error'])
        self.assertFalse(Exploracion.objects.exists())

    def test_no_va_donde_ya_va_un_explorador(self):
        self.client.post(API + 'parcels/scout/', {'x': 0, 'y': 2})

        response = self.reconocer()

        self.assertEqual(response.status_code, 400, response.content)
        self.assertEqual(Exploracion.objects.count(), 1)

    def test_a_pie_tambien_gasta_sonda(self):
        automata = self.automata()
        for x in (-1, 0):
            self.assertEqual(self.reconocer(x, 2, automata).status_code, 201)

        response = self.reconocer(1, 0, automata)

        self.assertEqual(response.status_code, 400, response.content)
        self.assertIn('sonda', response.json()['error'])
        self.assertEqual(Exploracion.objects.count(), 2)

    def test_solo_va_un_automata_de_la_colonia(self):
        for automata in (999999, 'x'):
            response = self.reconocer(automata=automata)
            self.assertEqual(response.status_code, 400, response.content)
        self.assertFalse(Exploracion.objects.exists())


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

    def test_las_exploraciones_en_marcha_siguen(self):
        ultima = MigrationExecutor(connection).loader.graph.leaf_nodes('marsform')[0][1]
        self.addCleanup(self.migrar, ultima)
        antes = self.migrar('0022_planeta_obras')
        user = antes.get_model('auth', 'User').objects.create(username='explorando')
        player = antes.get_model('marsform', 'Player').objects.create(user_id=user.pk)
        planeta = antes.get_model('marsform', 'Planeta').objects.create(
            partida=player, semilla=1, temperatura=0, presion=0, oxigeno=0, agua=0)
        parcel = antes.get_model('marsform', 'Parcel').objects.create(planeta=planeta, x=0, y=2)
        ahora = timezone.now()
        antes.get_model('marsform', 'Exploracion').objects.create(
            player=player, parcel=parcel, started_at=ahora, ready_at=ahora)

        despues = self.migrar('0023_remove_exploracion_soldier')

        viaje = despues.get_model('marsform', 'Exploracion').objects.get()
        self.assertEqual((viaje.parcel_id, viaje.returned_at), (parcel.pk, None))
