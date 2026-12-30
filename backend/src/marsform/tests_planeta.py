"""Los cuerpos, sus tormentas y el planeta de una partida (`motor.planeta`)."""
import json
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest import mock

from django.contrib.auth.models import User
from django.test import SimpleTestCase, TestCase, override_settings
from rest_framework_simplejwt.tokens import RefreshToken

from . import terrain
from .bootstrap import bootstrap_colony
from .models import Planeta, Player
from .motor import planeta
from .serializers import serialize_planet

AHORA = datetime(2027, 1, 1, tzinfo=timezone.utc)
HORA = timedelta(hours=1)


class TormentasTests(SimpleTestCase):
    SEMILLA = 7
    MES = AHORA + timedelta(days=30)

    def test_con_la_misma_semilla_salen_las_mismas_tormentas(self):
        unas = planeta.tormentas(self.SEMILLA, AHORA, self.MES)
        self.assertEqual(unas, planeta.tormentas(self.SEMILLA, AHORA, self.MES))
        self.assertNotEqual(unas, planeta.tormentas(self.SEMILLA + 1, AHORA, self.MES))
        # Pedidas por trozos son las mismas.
        medio = AHORA + timedelta(days=13, hours=5)
        a_trozos = (planeta.tormentas(self.SEMILLA, AHORA, medio)
                    + planeta.tormentas(self.SEMILLA, medio, self.MES))
        self.assertEqual(sorted(set(a_trozos)), unas)

    def test_hay_una_de_seis_horas_cada_setenta_y_dos(self):
        ventana = 72 * HORA
        desde = planeta.EPOCA + 1000 * ventana
        for numero in range(50):
            principio = desde + numero * ventana
            (empieza, acaba), = planeta.tormentas(self.SEMILLA, principio, principio + ventana)
            self.assertEqual(acaba - empieza, 6 * HORA)
            self.assertTrue(principio <= empieza and acaba <= principio + ventana)

    def test_ceniza_no_tiene_tormentas(self):
        self.assertEqual(planeta.tormentas(self.SEMILLA, AHORA, self.MES, 'ceniza'), [])


def leer_cuerpos(*cuerpos):
    with tempfile.TemporaryDirectory() as directorio:
        ruta = Path(directorio) / 'planeta.json'
        ruta.write_text(json.dumps(cuerpos), encoding='utf-8')
        return planeta.leer(ruta)


UNO = {'key': 'uno', 'name': 'Uno', 'radio': 5}


class CuerposTests(SimpleTestCase):

    def test_no_se_admite_un_cuerpo_sin_un_radio_entero_desde_1(self):
        sin_radio = {clave: valor for clave, valor in UNO.items() if clave != 'radio'}
        for cojo in (sin_radio, *({**UNO, 'radio': radio} for radio in (0, '10', 2.5))):
            with self.subTest(cojo.get('radio')), self.assertRaisesMessage(ValueError, 'radio'):
                leer_cuerpos(cojo)

    def test_no_se_admiten_tormentas_sin_sentido(self):
        buena = {'cada_horas': 72, 'duran_horas': 6}
        for cambio in ({'duran_horas': 72}, {'cada_horas': '72'}):
            with self.subTest(cambio), self.assertRaisesMessage(ValueError, 'tormentas'):
                leer_cuerpos({**UNO, 'tormentas': {**buena, **cambio}})

    def test_no_se_admiten_dos_cuerpos_con_la_misma_key(self):
        with self.assertRaisesMessage(ValueError, 'repetida'):
            leer_cuerpos(UNO, UNO)


class CatalogoDeCuerposTests(SimpleTestCase):
    """Los cuerpos tal como vienen en `catalogo/planeta.json`."""

    def test_estan_marte_y_la_luna(self):
        self.assertEqual(list(planeta.CUERPOS), ['marte', 'ceniza'])

    def test_marte_conserva_su_radio(self):
        self.assertEqual(planeta.CUERPOS[planeta.MARTE]['radio'], 20)
        self.assertEqual(terrain.world_radius(), 20)

    def test_los_limites_de_la_luna_son_los_de_su_radio(self):
        self.assertEqual(terrain.world_radius('ceniza'), 10)
        self.assertEqual(terrain.world_cells('ceniza'), 21 * 21)
        self.assertTrue(terrain.in_world(10, -10, 'ceniza'))
        self.assertFalse(terrain.in_world(11, 0, 'ceniza'))
        self.assertFalse(terrain.in_world(0, -11, 'ceniza'))
        # Sin decir el cuerpo, es Marte.
        self.assertTrue(terrain.in_world(11, 0))

    @override_settings(GAME_WORLD_RADIUS=7)
    def test_el_ajuste_del_radio_manda_en_marte_y_no_en_la_luna(self):
        self.assertEqual((terrain.world_radius(), terrain.world_radius('ceniza')), (7, 10))
        self.assertFalse(terrain.in_world(8, 0))
        self.assertTrue(terrain.in_world(8, 0, 'ceniza'))


class CuerpoDeLaPartidaTests(TestCase):

    def test_una_partida_empieza_en_marte(self):
        partida = Player.objects.create(user=User.objects.create_user('nueva'))
        self.assertEqual(Planeta.de(partida).cuerpo, 'marte')


class PlanetaDeLaPartidaTests(TestCase):

    def setUp(self):
        user = User.objects.create_user(username='geologa', password='geologa123')
        self.player = Player.objects.create(user=user)
        bootstrap_colony(self.player)
        token = RefreshToken.for_user(user).access_token
        self.client.defaults['HTTP_AUTHORIZATION'] = f'Bearer {token}'

    def post(self, path, **data):
        response = self.client.post(
            f'/api/marsform/{path}', data=json.dumps(data), content_type='application/json')
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()

    def test_la_api_dice_si_hay_tormenta_y_cuanto_le_queda(self):
        # Seis días: en ellos cabe siempre una ventana entera (72 h), sea cual sea la semilla, que
        # es la clave de la partida y depende de los tests que hayan corrido antes.
        empieza, acaba = planeta.tormentas(
            Planeta.de(self.player).semilla, AHORA, AHORA + timedelta(days=6))[0]

        def tormenta(cuando):
            with mock.patch('django.utils.timezone.now', return_value=cuando):
                return serialize_planet(Planeta.de(self.player))['tormenta']

        self.assertIsNone(tormenta(empieza - HORA))
        self.assertEqual(
            tormenta(acaba - HORA), {'hasta': acaba.isoformat(), 'segundos': 3600})

    def test_la_api_ya_no_habla_de_terraformar(self):
        respuesta = self.client.get('/api/marsform/player/').json()
        self.assertEqual(
            set(respuesta['planeta']), {'cuerpo', 'historia', 'tormenta', 'turno'})
        self.assertNotIn('etapas', respuesta)
