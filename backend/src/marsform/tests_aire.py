"""El segundo umbral, aire denso: con él cruzado, las averías duran menos."""
from decimal import Decimal
from types import SimpleNamespace

from django.contrib.auth.models import User
from django.test import SimpleTestCase, TestCase
from rest_framework_simplejwt.tokens import RefreshToken

from . import simulador
from .bootstrap import bootstrap_colony
from .equilibrio import equilibrio
from .models import BuildingBlueprint, Player
from .motor import planeta


def aire(presion):
    return SimpleNamespace(
        **{**planeta.iniciales(), 'cuerpo': planeta.MARTE, 'presion': Decimal(presion)})


DENSO = aire('18')
SIN_DENSIDAD = (None, aire('0.6'), aire('1.4999'))
# Con «Primera escarcha» y sin llegar a «Aire denso».
CON_ESCARCHA = (aire('1.5'), aire('17.9999'))


class MotorTests(SimpleTestCase):

    def test_las_averias_duran_menos(self):
        for estado in SIN_DENSIDAD:
            self.assertEqual(planeta.factor_averias(estado), 1)
        for estado in CON_ESCARCHA:
            self.assertEqual(planeta.factor_averias(estado), Decimal('0.9'))
        # Los dos efectos se multiplican.
        self.assertEqual(planeta.factor_averias(DENSO), Decimal('0.72'))


class PartidaTests(TestCase):

    def setUp(self):
        user = User.objects.create_user(username='geologa', password='geologa123')
        self.player = Player.objects.create(user=user)
        bootstrap_colony(self.player)
        token = RefreshToken.for_user(user).access_token
        self.client.defaults['HTTP_AUTHORIZATION'] = f'Bearer {token}'

    def pedir(self, path):
        respuesta = self.client.get(f'/api/marsform/{path}')
        self.assertEqual(respuesta.status_code, 200, respuesta.content)
        return respuesta.json()

    def test_la_api_dice_lo_que_da_el_aire_denso(self):
        meta = next(
            m for m in self.pedir('player/')['planeta']['metas'] if m['key'] == 'aire_denso')

        self.assertEqual(meta, {
            'key': 'aire_denso', 'name': 'Aire denso', 'conseguido': False,
            'minimos': {'presion': '18'}, 'desbloquea': [], 'tope_de_etapa': 1,
            'efecto': {'duracion_averias': '0.8'}, 'colonos': 6,
        })
        self.assertTrue(BuildingBlueprint.objects.exists())


class SimuladorTests(SimpleTestCase):

    @equilibrio
    def test_llega_entre_el_dia_3_y_el_5_al_que_vuelve_cada_8_horas(self):
        # El objetivo de la issue #76, medido como el del agua líquida (ver `tests_planeta.py`).
        # Con `dias`: jugando, este mapa se toma entero en el primer día y la partida acabaría antes
        # de que Marte llegue al umbral.
        partidas = [
            simulador.simular(semilla, radio=3, cada=8, dias=6) for semilla in range(1, 10)]

        cifras = simulador.resumir(partidas)['umbrales']['aire_denso']

        self.assertEqual(cifras['partidas'], len(partidas))
        self.assertGreaterEqual(cifras['mediana'], 72)
        self.assertLessEqual(cifras['mediana'], 120)
