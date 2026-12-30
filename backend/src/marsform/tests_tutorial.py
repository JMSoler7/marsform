"""El tutorial es opcional y la respuesta es de la cuenta (`docs/diseno.md` §17.6)."""
from datetime import timedelta
from importlib import import_module

from django.apps import apps
from django.conf import settings
from django.contrib.auth.models import User
from django.test import TestCase

from . import terrain
from .catalogo import MURALLA
from .models import Averia, ConquistaJugada, Cuenta, Parcel, Planeta, Player
from .motor import muralla

API = '/api/marsform/'

# Lo que el tour manda levantar, en orden (`CHAIN` en `game/tutorial.js`).
CADENA = ('solar', 'banco', 'piezas')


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


class AperturaTests(TestCase):
    """La apertura que recorre el tour (`game/tutorial.js`), con la conquista jugada."""

    def setUp(self):
        response = self.client.post(
            '/api/auth/register/', {'username': 'nueva', 'password': 'contrasena-larga'},
            content_type='application/json')
        self.auth = {'HTTP_AUTHORIZATION': f'Bearer {response.json()["access"]}'}
        self.estado()
        self.player = Player.objects.get(user__username='nueva')

    def estado(self):
        return self.client.get(API + 'player/', **self.auth).json()

    def post(self, path, data=None):
        return self.client.post(API + path, data or {}, content_type='application/json', **self.auth)

    def celda_marcada(self):
        """La que señalaría `suggestedCell`: la más blanda pegada a la colonia y sin nada enterrado."""
        planeta = Planeta.de(self.player)
        vecinas = {
            (mia.x + dx, mia.y + dy)
            for mia in self.player.parcels.all() for dx in (-1, 0, 1) for dy in (-1, 0, 1)}
        ocupadas = set(Parcel.objects.filter(
            planeta=planeta, owner__isnull=False).values_list('x', 'y'))
        libres = [
            (x, y) for x, y in vecinas - ocupadas - {tuple(settings.GAME_ORIGIN)}
            if not terrain.is_guarded(x, y, self.player.map_seed) and not self.player.niebla()(x, y)]
        return min(libres, key=lambda c: (Parcel(x=c[0], y=c[1]).max_defence(), c[1], c[0]))

    def pasar(self, segundos):
        for game in ConquistaJugada.objects.all():
            ConquistaJugada.objects.filter(pk=game.pk).update(
                iniciada_en=game.iniciada_en - timedelta(seconds=segundos))
        for averia in Averia.objects.all():
            Averia.objects.filter(pk=averia.pk).update(
                hasta=averia.hasta - timedelta(seconds=segundos))

    def jugar(self, x, y, ganada):
        partida = self.post('conquista/empezar/', {'x': x, 'y': y})
        self.assertEqual(partida.status_code, 201, partida.content)
        partida = partida.json()
        self.pasar(90)
        # La primera es la muralla; las siguientes pueden ser a pie (§21).
        if partida['tipo'] == 'nido':
            final = {'pilones': partida['dificultad']['pilones'] if ganada else 0}
        elif partida['tipo'] == 'oruga':
            final = {'tramos': partida['dificultad']['tramos'] if ganada else 0}
        else:
            final = {'alturas': [1] * 7 if ganada else partida['alturas']}
        response = self.post('conquista/terminar/', {
            'partida': partida['partida'], 'ganada': ganada, 'duracion': 90, **final,
            'caidos': [] if ganada else [one['id'] for one in partida['automatas']]})
        self.assertEqual(response.status_code, 200, response.content)

    def test_de_la_primera_celda_al_taller_subido(self):
        for plano in CADENA:
            x, y = self.celda_marcada()
            self.jugar(x, y, ganada=True)
            obra = self.post('parcels/build/', {'x': x, 'y': y, 'blueprint': plano})
            self.assertLess(obra.status_code, 300, obra.content)
            self.assertEqual(Parcel.objects.get(
                planeta=Planeta.de(self.player), x=x, y=y).level, 1, plano)

        taller = self.player.parcels.get(blueprint__key='raso')
        subida = self.post('parcels/upgrade/', {'x': taller.x, 'y': taller.y})

        self.assertLess(subida.status_code, 300, subida.content)
        taller.refresh_from_db()
        self.assertEqual(taller.level, 2)

    def test_perder_la_primera_deja_sin_automatas_solo_un_rato(self):
        x, y = self.celda_marcada()
        self.jugar(x, y, ganada=False)

        # Con todas las plazas fuera, el tour enseña la tarjeta que manda al saqueo.
        taller = self.estado()['soldiers'][0]
        self.assertEqual(taller['out'], taller['slots'])
        self.assertEqual(self.post('conquista/empezar/', {'x': x, 'y': y}).status_code, 400)

        self.pasar(muralla.segundos_de_averia(1, reglas=MURALLA))

        self.assertEqual(self.estado()['soldiers'][0]['out'], 0)
        self.jugar(x, y, ganada=True)
