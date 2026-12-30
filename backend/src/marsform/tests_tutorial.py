"""El tutorial es opcional y la respuesta es de la cuenta (`docs/diseno.md` §17.6)."""
from importlib import import_module

from django.apps import apps
from django.contrib.auth.models import User
from django.test import TestCase

from .models import Cuenta, Player

API = '/api/marsform/'

# Lo que el tour manda levantar, en orden (`CHAIN` en `game/tutorial.js`).
CADENA = ('solar', 'piezas')


class TutorialTests(TestCase):

    def setUp(self):
        response = self.client.post(
            '/api/auth/register/', {'username': 'nueva', 'password': 'contrasena-larga'},
            content_type='application/json')
        self.registered = response.json()['player']
        self.auth = {'HTTP_AUTHORIZATION': f'Bearer {response.json()["access"]}'}

    def post(self, path, data=None):
        return self.client.post(API + path, data or {}, content_type='application/json', **self.auth)

    def tutorial(self):
        return self.client.get(API + 'player/', **self.auth).json()['tutorial']

    def test_una_cuenta_nueva_no_ha_contestado(self):
        self.assertEqual(self.registered['tutorial'], '')
        self.assertEqual(self.tutorial(), '')

    def test_la_respuesta_se_guarda(self):
        response = self.post('player/tutorial/', {'activo': True})
        self.assertEqual(response.json()['player']['tutorial'], 'si')
        self.assertEqual(self.tutorial(), 'si')

        self.post('player/tutorial/', {'activo': False})
        self.assertEqual(self.tutorial(), 'no')

    def test_rechazado_no_se_vuelve_a_preguntar_en_la_partida_siguiente(self):
        self.post('player/tutorial/', {'activo': False})

        self.assertEqual(self.post('player/reset/').json()['player']['tutorial'], 'no')

    def test_aceptado_no_vuelve_solo_en_la_partida_siguiente(self):
        self.post('player/tutorial/', {'activo': True})

        self.assertEqual(self.post('player/reset/').json()['player']['tutorial'], 'no')

    def test_sin_contestar_se_sigue_preguntando_al_reiniciar(self):
        self.assertEqual(self.post('player/reset/').json()['player']['tutorial'], '')

    def test_sobrevive_a_quedarse_sin_la_partida(self):
        self.post('player/tutorial/', {'activo': False})
        Player.objects.filter(user__username='nueva').delete()

        self.assertEqual(self.tutorial(), 'no')

    def test_es_de_cada_cuenta(self):
        other = User.objects.create_user(username='otra', password='contrasena-larga')
        self.post('player/tutorial/', {'activo': False})

        self.assertEqual(Cuenta.tutorial_de(other.pk), '')

    def test_pide_un_si_o_un_no(self):
        for data in ({}, {'activo': 'si'}, {'activo': 1}):
            self.assertEqual(self.post('player/tutorial/', data).status_code, 400, data)
        self.assertEqual(self.tutorial(), '')

    def test_pide_sesion(self):
        response = self.client.post(API + 'player/tutorial/', {'activo': True},
                                    content_type='application/json')

        self.assertEqual(response.status_code, 401)

    def test_las_cuentas_de_antes_quedan_como_que_ya_lo_han_visto(self):
        import_module('marsform.migrations.0019_cuenta').ya_lo_han_visto(apps, None)

        self.assertEqual(self.tutorial(), 'no')

