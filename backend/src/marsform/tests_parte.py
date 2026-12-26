"""El parte de la colonia al volver (`docs/diseno.md` §9)."""
from datetime import timedelta
from decimal import Decimal

from django.conf import settings
from django.contrib.auth.models import User
from django.test import SimpleTestCase, TestCase, override_settings
from rest_framework_simplejwt.tokens import RefreshToken

from .models import BuildingBlueprint, Exploracion, Parcel, Planeta, Player, Visita
from .motor import parte

API = '/api/marsform/'


def foto(celdas=(), edificios=(), reservas=None, planeta=None):
    return parte.foto(
        celdas=celdas, edificios=edificios, reservas=reservas or {}, planeta=planeta or {})


def comparar(antes, ahora, segundos=3600, **cambios):
    return parte.parte(antes, ahora, segundos=segundos, minimo_segundos=1800, cuerpo='marte', **cambios)


class MotorTests(SimpleTestCase):

    def test_sin_cambios_no_hay_parte(self):
        igual = foto([(0, 1)], [(0, 1, 'raso', 1)], {'hielo': Decimal('5')})
        self.assertIsNone(comparar(igual, igual))

    def test_antes_del_rato_no_hay_parte(self):
        self.assertIsNone(comparar(foto(), foto([(0, 1)]), segundos=1799))

    def test_obras_celdas_y_subidas(self):
        antes = foto(
            [(0, 1)], [(0, 1, 'raso', 1)], {'hielo': Decimal('10'), 'metales': Decimal('50')},
            {'presion': Decimal('1')})
        ahora = foto(
            [(0, 1), (1, 1)], [(0, 1, 'raso', 2), (1, 1, 'solar', 1)],
            {'hielo': Decimal('35.5'), 'metales': Decimal('20')}, {'presion': Decimal('1.5')})

        cambios = comparar(antes, ahora)

        self.assertEqual(cambios['obras'], [
            {'x': 0, 'y': 1, 'plano': 'raso', 'nivel': 2},
            {'x': 1, 'y': 1, 'plano': 'solar', 'nivel': 1}])
        self.assertEqual(cambios['celdas'], [{'x': 1, 'y': 1}])
        # Lo que ha bajado no se cuenta.
        self.assertEqual(cambios['reservas'], {'hielo': Decimal('25.5')})
        self.assertEqual(cambios['planeta'], {'presion': Decimal('0.5')})

    def test_una_mudanza_no_es_una_obra(self):
        celdas = [(0, 1), (1, 1)]
        self.assertIsNone(comparar(
            foto(celdas, [(0, 1, 'solar', 2)]), foto(celdas, [(1, 1, 'solar', 2)])))

    def test_lo_que_estaba_enterrado_no_es_una_obra(self):
        cambios = comparar(
            foto(), foto([(2, 2)], [(2, 2, 'grua', 1)]), enterrados={'grua'})
        self.assertEqual(cambios['obras'], [])
        self.assertEqual(cambios['celdas'], [{'x': 2, 'y': 2}])

    def test_una_subida_que_se_leeria_como_cero_no_cuenta(self):
        self.assertIsNone(comparar(
            foto(reservas={'hielo': Decimal('1')}, planeta={'agua': Decimal('1')}),
            foto(reservas={'hielo': Decimal('1.9')}, planeta={'agua': Decimal('1.009')})))


@override_settings(GAME_PARTE_SEGUNDOS=1800)
class ApiTests(TestCase):

    def setUp(self):
        user = User.objects.create_user(username='parte', password='parte123')
        self.client.defaults['HTTP_AUTHORIZATION'] = (
            f'Bearer {RefreshToken.for_user(user).access_token}')
        response = self.client.get(API + 'player/')
        self.assertEqual(response.status_code, 200, response.content)
        self.player = Player.objects.get(user=user)

    def pedir(self):
        response = self.client.get(API + 'parte/')
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()['parte']

    def cerrar(self):
        response = self.client.post(API + 'parte/cerrar/')
        self.assertEqual(response.status_code, 200, response.content)

    def pasar(self, **delta):
        """Que la última visita quede así de lejos."""
        visit = Visita.objects.get(partida=self.player)
        visit.tomada_en -= timedelta(**delta)
        visit.save()

    def obra_terminada(self):
        """Una placa levantada sobre una celda nueva, con la obra ya vencida."""
        now = Player.objects.get(pk=self.player.pk).last_tick_at
        Parcel.objects.create(
            planeta=Planeta.de(self.player), owner=self.player, x=1, y=1, level=0, pending_level=1,
            blueprint=BuildingBlueprint.objects.get(key='solar'),
            ready_at=now - timedelta(seconds=1))

    def test_una_partida_nueva_no_tiene_parte(self):
        self.assertIsNone(self.pedir())
        self.assertIsNone(self.pedir())

    def test_la_obra_terminada_entre_dos_visitas_sale_y_al_cerrar_no_vuelve(self):
        self.pedir()
        self.obra_terminada()
        self.pasar(hours=1)

        report = self.pedir()

        self.assertEqual(
            [(o['x'], o['y'], o['nivel']) for o in report['obras']], [(1, 1, 1)])
        self.assertEqual(report['obras'][0]['nombre'],
                         BuildingBlueprint.objects.get(key='solar').name)
        self.assertEqual(report['celdas'], [{'x': 1, 'y': 1}])
        self.assertEqual(report['cuadrillas_libres'], settings.GAME_CREWS)
        # Pedirlo no renueva la foto: sigue ahí hasta que se cierra.
        self.assertEqual(self.pedir()['obras'], report['obras'])

        self.cerrar()

        self.assertIsNone(self.pedir())
        self.pasar(hours=1)
        self.assertIsNone(self.pedir())

    def test_las_reservas_y_el_almacen_lleno(self):
        self.pedir()
        world = Planeta.de(self.player)
        world.hielo = Decimal('100000')
        world.save()
        self.pasar(hours=1)

        report = self.pedir()

        self.assertEqual([r['key'] for r in report['reservas']], ['hielo'])
        self.assertEqual(report['llenos'], ['Hielo'])

    def test_antes_del_rato_no_sale(self):
        self.pedir()
        self.obra_terminada()
        self.pasar(minutes=29)
        self.assertIsNone(self.pedir())

    def explorador_de_vuelta(self):
        """Un explorador que ha vuelto y el jugador aún no ha visto."""
        now = Player.objects.get(pk=self.player.pk).last_tick_at
        parcel = Parcel.objects.create(planeta=Planeta.de(self.player), x=0, y=3)
        Exploracion.objects.create(
            player=self.player, parcel=parcel, started_at=now - timedelta(minutes=5),
            ready_at=now - timedelta(seconds=1), returned_at=now - timedelta(seconds=1))

    def vueltas(self):
        return [(v['x'], v['y']) for v in self.client.get(API + 'parte/').json()['vueltas']]

    def test_jugando_un_explorador_de_vuelta_no_es_de_la_ventana(self):
        self.pedir()
        self.pasar(hours=1)
        self.cerrar()  # la señal de que se sigue jugando
        self.explorador_de_vuelta()

        self.assertIsNone(self.pedir())
        self.assertEqual(self.vueltas(), [])

    def test_al_volver_tras_un_rato_fuera_van_los_exploradores(self):
        self.pedir()
        self.explorador_de_vuelta()
        self.pasar(minutes=31)

        self.assertEqual(self.vueltas(), [(0, 3)])

    def test_reiniciar_olvida_la_visita(self):
        self.pedir()
        self.obra_terminada()
        self.pasar(hours=1)
        self.client.post(API + 'player/reset/')
        self.assertIsNone(self.pedir())
