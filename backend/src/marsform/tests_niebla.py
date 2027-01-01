"""La niebla (`docs/diseno.md` §13): qué se conoce y qué no. Las incursiones, que son lo que la
despeja, en `tests_incursion`."""
from django.conf import settings
from django.contrib.auth.models import User
from django.test import SimpleTestCase, TestCase, override_settings
from django.utils import timezone
from rest_framework_simplejwt.tokens import RefreshToken

from . import terrain
from .models import ConquistaJugada, Parcel, Planeta, Player
from .motor import niebla, zonas

API = '/api/marsform/'


def cuadrado(x, y, pasos):
    return {(x + dx, y + dy) for dx in range(-pasos, pasos + 1) for dy in range(-pasos, pasos + 1)}


class MotorTests(SimpleTestCase):

    def conocidas(self, propias=(), vistas=(), casa=()):
        return niebla.conocidas(propias=propias, vistas=vistas, casa=casa, ajustes=settings)

    def test_al_empezar_se_ven_la_muralla_y_la_casa(self):
        self.assertEqual(self.conocidas(casa=[(1, 1)]), {(0, 0), (0, 2), (1, 1)})

    def test_una_celda_propia_se_ve_sin_despejar_sus_vecinas(self):
        self.assertEqual(self.conocidas(propias=[(5, 5)]) - self.conocidas(), {(5, 5)})

    def test_la_vigia_informa_a_tres_pasos(self):
        self.assertTrue(niebla.informa_la_vigia([(9, 9)], [(12, 6)]))
        self.assertFalse(niebla.informa_la_vigia([(9, 9)], [(13, 9)]))

    def test_lo_ya_visto_sigue_visto(self):
        self.assertIn((7, 7), self.conocidas(vistas=[(7, 7)]))

    def test_las_pistas_solo_salen_pegadas_a_lo_conocido(self):
        self.assertEqual(
            niebla.junto_a_lo_conocido({(0, 0)}), cuadrado(0, 0, 1) - {(0, 0)})


@override_settings(GAME_NIEBLA=True)
class ApiTests(TestCase):

    def setUp(self):
        user = User.objects.create_user(username='niebla', password='niebla123')
        self.client.defaults['HTTP_AUTHORIZATION'] = (
            f'Bearer {RefreshToken.for_user(user).access_token}')
        response = self.client.get(API + 'player/')
        self.assertEqual(response.status_code, 200, response.content)
        self.player = Player.objects.get(user=user)

    def jugador(self):
        response = self.client.get(API + 'player/')
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()

    def conocidas(self):
        return {tuple(c) for c in self.jugador()['niebla']['conocidas']}

    def abrir(self, x, y):
        return self.client.post(
            API + 'conquista/empezar/', {'x': x, 'y': y}, content_type='application/json')

    def propia(self, x, y, **campos):
        parcel, _ = Parcel.objects.update_or_create(
            planeta=Planeta.de(self.player), x=x, y=y,
            defaults={'owner': self.player, **campos})
        return parcel

    def test_una_partida_nueva_tiene_niebla(self):
        self.assertTrue(self.player.con_niebla)

    def test_ganar_una_celda_no_despeja_sus_vecinas(self):
        casa = self.player.reparto().zonas[zonas.CASA].celdas
        x, y = min(
            c for c in casa - {(0, 0), (0, 2)} if abs(c[0]) <= 1 and abs(c[1] - 2) <= 1)
        antes = self.conocidas()
        self.assertEqual(self.abrir(x, y).status_code, 201)
        partida = ConquistaJugada.objects.get()
        ConquistaJugada.objects.filter(pk=partida.pk).update(
            iniciada_en=timezone.now() - timezone.timedelta(minutes=5))

        response = self.client.post(
            API + 'conquista/terminar/',
            {'partida': partida.pk, 'ganada': True, 'duracion': 200, 'caidos': [],
             'alturas': [1] * 7},
            content_type='application/json')

        self.assertEqual(response.status_code, 200, response.content)
        self.assertTrue(Parcel.objects.filter(owner=self.player, x=x, y=y).exists())
        self.assertEqual(self.conocidas(), antes)

    def test_no_se_conquista_en_la_niebla(self):
        response = self.abrir(5, 5)

        self.assertEqual(response.status_code, 400, response.content)
        self.assertIn('niebla', response.json()['error'])
        self.assertFalse(ConquistaJugada.objects.exists())

    def test_una_celda_propia_nunca_esta_en_la_niebla(self):
        self.propia(4, 4)

        self.assertIn((4, 4), self.conocidas())

    def test_el_mapa_solo_dice_que_existe(self):
        Parcel.objects.create(planeta=Planeta.de(self.player), x=5, y=5)
        response = self.client.get(API + 'map/')
        self.assertEqual(response.status_code, 200, response.content)
        celdas = {(c['x'], c['y']): c for c in response.json()}
        self.assertEqual(celdas[(5, 5)], {'x': 5, 'y': 5, 'estado': 'niebla'})
        self.assertEqual(celdas[(0, 2)]['owner'], 'niebla')

    def test_el_informe_no_cuenta_nada(self):
        response = self.client.get(API + 'parcels/briefing/', {'x': 5, 'y': 5})
        self.assertEqual(response.status_code, 400, response.content)
        self.assertEqual(set(response.json()), {'error'})

    def test_las_pistas_no_dan_cifras_ni_tipo(self):
        # Ningún taller queda pegado a la zona de casa (§24): se pone una celda propia junto a uno
        # para que haya un brillo que mirar.
        tx, ty = next(c for c, k in terrain.cache_map(self.player.map_seed).items() if k == 'raso')
        self.propia(tx + 1, ty)
        niebla_ = self.jugador()['niebla']
        conocidas = {tuple(c) for c in niebla_['conocidas']}
        seed = self.player.map_seed

        esperadas = {}
        for x, y in niebla.junto_a_lo_conocido(conocidas):
            brillo = terrain.cell_ring(x, y) > 1 and (
                terrain.is_boss(x, y) or terrain.is_guarded(x, y, seed))
            if brillo:
                esperadas[(x, y)] = {'x': x, 'y': y, 'brillo': True}

        self.assertTrue(esperadas)
        self.assertEqual({(p['x'], p['y']): p for p in niebla_['pistas']}, esperadas)

    def test_reiniciar_vuelve_a_la_niebla(self):
        Parcel.objects.create(planeta=Planeta.de(self.player), x=5, y=5, reconocida=True)
        response = self.client.post(API + 'player/reset/')
        self.assertEqual(response.status_code, 200, response.content)
        self.player.refresh_from_db()
        self.assertTrue(self.player.niebla()(5, 5))

