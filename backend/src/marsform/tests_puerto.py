"""El Puerto: se paga con reservas, y de momento no se levanta (#830)."""
import json

from django.contrib.auth.models import User
from django.test import SimpleTestCase, TestCase
from rest_framework_simplejwt.tokens import RefreshToken

from .bootstrap import bootstrap_colony
from .models import Parcel, Planeta, Player
from .motor import economia, planos, reservas


class PrecioDelPuertoTests(SimpleTestCase):

    def test_pide_ampliar_el_almacen_y_cabe_con_una_nave_de_acopio(self):
        catalogo = planos.leer()
        coste = catalogo['puerto'].cost_at(0)
        base = reservas.CATALOGO['techo_base']

        self.assertEqual(set(coste), {economia.MONEY, *reservas.CLASES})
        for clase in reservas.CLASES:
            with self.subTest(clase=clase):
                self.assertGreater(coste[clase], base)
                self.assertLessEqual(coste[clase], base + catalogo['acopio'].sube_techo)


class PuertoRetiradoTests(TestCase):
    """Pedía las primeras plantas. Hasta que se decida cómo se abre Ceniza, no se ofrece."""

    def setUp(self):
        user = User.objects.create_user(username='portuaria', password='portuaria123')
        self.player = Player.objects.create(user=user, money=50000)
        bootstrap_colony(self.player)
        self.vacia = Parcel.objects.create(
            planeta=Planeta.de(self.player), owner=self.player, x=1, y=1)
        Planeta.objects.filter(partida=self.player).update(
            **{clase: 5000 for clase in reservas.CLASES})
        token = RefreshToken.for_user(user).access_token
        self.client.defaults['HTTP_AUTHORIZATION'] = f'Bearer {token}'

    def test_no_sale_en_el_catalogo(self):
        fichas = self.client.get('/api/marsform/blueprints/').json()
        self.assertNotIn('puerto', [ficha['key'] for ficha in fichas])

    def test_no_se_puede_levantar_aunque_haya_con_que(self):
        respuesta = self.client.post(
            '/api/marsform/parcels/build/',
            data=json.dumps({'x': 1, 'y': 1, 'blueprint': 'puerto'}),
            content_type='application/json')

        self.assertEqual(respuesta.status_code, 400, respuesta.content)
        self.assertEqual(respuesta.json()['error'], 'Este edificio está retirado.')
        self.player.refresh_from_db()
        self.assertEqual(self.player.money, 50000)
