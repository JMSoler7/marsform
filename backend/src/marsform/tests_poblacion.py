"""La comida que dan las celdas verdes (`docs/diseno.md` §6)."""
from decimal import Decimal

from django.contrib.auth.models import User
from django.test import SimpleTestCase, TestCase
from rest_framework_simplejwt.tokens import RefreshToken

from .models import Parcel, Planeta, Player
from .motor import poblacion
from .tests_verde import con_umbral_verde

RACIONES = poblacion.RACIONES_POR_CELDA_VERDE


def bloque(ancho, alto, nivel=3):
    return {(x, y): nivel for x in range(ancho) for y in range(alto)}


class MotorComidaTests(SimpleTestCase):

    def test_sin_celdas_verdes_no_hay_comida(self):
        self.assertEqual(poblacion.comida_producida({}, 4), 0)
        # Una celda sola no llega a verde.
        self.assertEqual(poblacion.comida_producida(bloque(1, 1), 4), 0)

    def test_cada_celda_verde_suma_lo_del_catalogo(self):
        # En un 3×3 son verdes el centro y las cuatro de los lados (cinco vecinas); en un 3×2,
        # las dos del medio.
        self.assertEqual(poblacion.comida_producida(bloque(3, 2), 4), 2 * RACIONES)
        self.assertEqual(poblacion.comida_producida(bloque(3, 3), 4), 5 * RACIONES)

    def test_lo_que_el_tope_del_planeta_deja_sin_verde_no_suma(self):
        self.assertEqual(poblacion.comida_producida(bloque(3, 3), 3), 0)


class ApiComidaTests(TestCase):

    def setUp(self):
        user = User.objects.create_user(username='comida', password='comida123')
        self.player = Player.objects.create(user=user, slot=1, active=True)
        for x, y in bloque(3, 3):
            Parcel.objects.create(x=x + 4, y=y + 4, level=3, game=self.player, owner=self.player)
        Planeta.objects.filter(pk=Planeta.de(self.player).pk).update(presion=Decimal('30'))
        self.auth = {'HTTP_AUTHORIZATION': f'Bearer {RefreshToken.for_user(user).access_token}'}

    def comida(self):
        response = self.client.get('/api/marsform/player/', **self.auth)
        self.assertEqual(response.status_code, 200)
        return response.json()['comida']

    def test_sin_verde_no_hay_produccion(self):
        self.assertEqual(
            self.comida(), {'produccion': 0, 'consumo': 0, 'por_celda_verde': RACIONES})

    def test_con_celdas_verdes_la_api_da_produccion_y_consumo(self):
        with con_umbral_verde():
            comida = self.comida()
        self.assertEqual(comida['produccion'], 5 * RACIONES)
        self.assertEqual(comida['consumo'], 0)
