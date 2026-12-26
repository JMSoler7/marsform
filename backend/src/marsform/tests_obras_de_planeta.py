"""Las obras de planeta: las reglas, la API y el reinicio."""
from decimal import Decimal
from types import SimpleNamespace

from django.contrib.auth.models import User
from django.test import SimpleTestCase, TestCase
from rest_framework_simplejwt.tokens import RefreshToken

from .bootstrap import bootstrap_colony
from .models import Planeta, Player
from .motor import obras_de_planeta, planeta
from .serializers import serialize_planet


def estado(cuerpo=planeta.MARTE):
    return SimpleNamespace(**planeta.iniciales(cuerpo), cuerpo=cuerpo, obras={})


class ReglasTests(SimpleTestCase):

    def test_el_precio_crece_con_cada_compra(self):
        for key in planeta.PARAMETROS:
            precios = [obras_de_planeta.precio(key, veces) for veces in range(5)]
            self.assertEqual(precios[0], obras_de_planeta.OBRAS[key]['coste'])
            self.assertTrue(all(a < b for a, b in zip(precios, precios[1:])), precios)

    def test_sin_monedas_se_rechaza(self):
        cuesta = obras_de_planeta.precio('agua', 0)

        rechazo = obras_de_planeta.comprar(estado(), 'agua', cuesta - Decimal('0.01'))

        self.assertEqual(rechazo, obras_de_planeta.Rechazo(obras_de_planeta.SIN_MONEDAS))
        self.assertIsInstance(
            obras_de_planeta.comprar(estado(), 'agua', cuesta), obras_de_planeta.Compra)

    def test_en_otro_cuerpo_se_rechaza(self):
        rechazo = obras_de_planeta.comprar(estado('ceniza'), 'agua', Decimal('1000000'))

        self.assertEqual(rechazo, obras_de_planeta.Rechazo(obras_de_planeta.OTRO_CUERPO))


class ApiTests(TestCase):

    def setUp(self):
        user = User.objects.create_user(username='ada', password='contrasena123')
        self.player = Player.objects.create(user=user)
        bootstrap_colony(self.player)
        self.auth = {'HTTP_AUTHORIZATION': f'Bearer {RefreshToken.for_user(user).access_token}'}
        self.monedas(Decimal('100000'))

    def monedas(self, cuantas):
        self.player.refresh_from_db()
        self.player.money = cuantas
        self.player.save()

    def comprar(self, parametro):
        return self.client.post(
            '/api/marsform/planeta/obra/', {'parametro': parametro},
            content_type='application/json', **self.auth)

    def test_se_paga_y_el_parametro_sube_lo_que_dice_el_catalogo(self):
        antes = Planeta.de(self.player).temperatura
        obra = obras_de_planeta.OBRAS['temperatura']

        respuesta = self.comprar('temperatura')

        self.assertEqual(respuesta.status_code, 200, respuesta.content)
        mundo = Planeta.de(self.player)
        self.assertEqual(mundo.temperatura, antes + obra['sube'])
        self.assertEqual(mundo.obras, {'temperatura': 1})
        self.player.refresh_from_db()
        # La subvención que entra entre medias es de céntimos.
        self.assertAlmostEqual(self.player.money, Decimal('100000') - obra['coste'], delta=5)
        siguiente = next(
            uno for uno in respuesta.json()['player']['planeta']['parametros']
            if uno['key'] == 'temperatura')['obra']
        self.assertEqual(
            Decimal(siguiente['precio']), obras_de_planeta.precio('temperatura', 1))

    def test_sin_monedas_no_cambia_nada(self):
        self.monedas(Decimal('10'))
        antes = Planeta.de(self.player).oxigeno

        respuesta = self.comprar('oxigeno')

        self.assertEqual(respuesta.status_code, 400)
        mundo = Planeta.de(self.player)
        self.assertEqual((mundo.oxigeno, mundo.obras), (antes, {}))

    def test_fuera_de_marte_se_rechaza(self):
        self.player.mirando = 'ceniza'
        self.player.save()

        respuesta = self.comprar('agua')

        self.assertEqual(respuesta.status_code, 400)
        self.assertEqual(Planeta.de(self.player).obras, {})
        self.assertNotIn('obra', serialize_planet(Planeta.de(self.player))['parametros'][0])

    def test_un_parametro_que_no_existe_se_rechaza(self):
        self.assertEqual(self.comprar('gravedad').status_code, 400)

    def test_reiniciar_pone_el_contador_a_cero(self):
        self.comprar('presion')

        respuesta = self.client.post('/api/marsform/player/reset/', **self.auth)

        self.assertEqual(respuesta.status_code, 200)
        self.player.refresh_from_db()
        self.assertEqual(Planeta.de(self.player).obras, {})
