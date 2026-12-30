"""La noche de Ceniza: las placas fallan por turnos (`docs/diseno.md` §8, decisiones #293 y #298)."""
import json
import tempfile
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from pathlib import Path
from unittest import mock

from django.contrib.auth.models import User
from django.test import SimpleTestCase, TestCase
from django.utils import timezone as reloj
from rest_framework_simplejwt.tokens import RefreshToken

from .bootstrap import bootstrap_colony
from .models import Planeta, Player
from .motor import planeta

API = '/api/marsform/'
AHORA = datetime(2027, 1, 1, tzinfo=timezone.utc)
SEMILLA = 1
MINUTO = timedelta(minutes=1)
DIA, NOCHE = 20 * MINUTO, 8 * MINUTO
CICLO = planeta.ciclo(SEMILLA, 'ceniza')


def amanecer(ciclo, desde):
    """El primer amanecer después de `desde`."""
    borde = ciclo.cambio(desde)
    return ciclo.cambio(borde) if ciclo.es_de_noche(borde) else borde


AMANECE = amanecer(CICLO, AHORA)


class CicloTests(SimpleTestCase):

    def test_ceniza_alterna_veinte_de_dia_y_ocho_de_noche(self):
        self.assertFalse(CICLO.es_de_noche(AMANECE))
        self.assertFalse(CICLO.es_de_noche(AMANECE + DIA - timedelta(seconds=1)))
        self.assertTrue(CICLO.es_de_noche(AMANECE + DIA))
        self.assertTrue(CICLO.es_de_noche(AMANECE + DIA + NOCHE - timedelta(seconds=1)))
        self.assertFalse(CICLO.es_de_noche(AMANECE + DIA + NOCHE))
        self.assertEqual(CICLO.cambio(AMANECE), AMANECE + DIA)
        self.assertEqual(CICLO.cambio(AMANECE + DIA), AMANECE + DIA + NOCHE)
        # Lo mismo cada vez que se pregunta, y antes de la época también.
        self.assertEqual(CICLO, planeta.ciclo(SEMILLA, 'ceniza'))
        antes = datetime(1990, 1, 1, tzinfo=timezone.utc)
        self.assertLessEqual(CICLO.cambio(antes) - antes, DIA)

    def test_marte_no_tiene_noche(self):
        self.assertIsNone(planeta.ciclo(SEMILLA, 'marte'))
        self.assertIsNone(planeta.ciclo(None, 'ceniza'))

    def test_una_noche_sin_sentido_no_se_lee(self):
        for noche in ({'dia_minutos': 20, 'noche_minutos': 0, 'rinde': {'solar': '0'}},
                      {'dia_minutos': 20, 'noche_minutos': 8, 'rinde': {}},
                      {'dia_minutos': 20, 'noche_minutos': 8, 'rinde': {'solar': '2'}}):
            cuerpos = json.loads(planeta.FICHERO.read_text(encoding='utf-8'))
            cuerpos[1]['noche'] = noche
            with tempfile.TemporaryDirectory() as carpeta:
                ruta = Path(carpeta) / 'planeta.json'
                ruta.write_text(json.dumps(cuerpos), encoding='utf-8')
                with self.assertRaises(ValueError):
                    planeta.leer(ruta)


class PartidaDeNocheTests(TestCase):

    def setUp(self):
        user = User.objects.create_user(username='noctambula', password='noctambula123')
        self.player = Player.objects.create(user=user)
        bootstrap_colony(self.player)
        self.ceniza = Planeta.objects.create(
            partida=self.player, cuerpo='ceniza')
        self.player.mirando = 'ceniza'
        self.player.money = Decimal('100000')
        self.player.save(update_fields=['mirando', 'money'])
        self.dia = amanecer(self.ceniza.ciclo(), reloj.now()) + MINUTO
        self.noche = self.dia + DIA
        token = RefreshToken.for_user(user).access_token
        self.client.defaults['HTTP_AUTHORIZATION'] = f'Bearer {token}'

    def a_las(self, cuando, desde=None):
        """El reloj parado en `cuando`, con la partida contada hasta `desde` (o hasta `cuando`)."""
        desde = desde or cuando
        Planeta.objects.filter(partida=self.player).update(avanzado_en=desde)
        Player.objects.filter(pk=self.player.pk).update(last_tick_at=desde)
        return mock.patch('django.utils.timezone.now', return_value=cuando)

    def partida(self):
        response = self.client.get(API + 'player/')
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()

    def test_el_planeta_dice_el_turno_y_cuanto_falta(self):
        for cuando, de_noche, faltan in ((self.dia, False, 19), (self.noche, True, 7)):
            with self.a_las(cuando):
                turno = self.partida()['planeta']['turno']

            self.assertEqual((turno['de_noche'], turno['segundos']), (de_noche, faltan * 60))

        self.player.mirando = 'marte'
        self.player.save(update_fields=['mirando'])
        self.assertIsNone(self.partida()['planeta']['turno'])
