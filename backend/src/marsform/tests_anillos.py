"""El paso al segundo anillo en una partida de verdad, por la API (`docs/diseno.md` §16)."""
from datetime import timedelta
from unittest import mock

from django.contrib.auth.models import User
from django.test import TestCase
from django.utils import timezone
from rest_framework_simplejwt.tokens import RefreshToken

from . import terrain
from .models import Player

API = '/api/marsform/'
ANILLO_1 = {(x, y) for x in (-1, 0, 1) for y in (-1, 0, 1) if x or y}


class SegundoAnilloTests(TestCase):
    """El jugador hace todo lo que «ahora» le ofrece, y primero las obras, como el del simulador."""

    def setUp(self):
        self.ahora = self.inicio = timezone.now()
        reloj = mock.patch('django.utils.timezone.now', side_effect=lambda: self.ahora)
        reloj.start()
        self.addCleanup(reloj.stop)

        user = User.objects.create_user(username='anillos', password='anillos123')
        # El mapa sale del `pk`: clavado, para medir siempre el mismo mundo. Ver `tests_hour`.
        self.player = Player.objects.create(pk=7, user=user)
        self.client.defaults['HTTP_AUTHORIZATION'] = (
            f'Bearer {RefreshToken.for_user(user).access_token}')

    def que(self):
        return self.client.get(f'{API}player/').json()['ahora']

    def mias(self):
        return set(self.player.parcels.values_list('x', 'y'))

    def orden(self, ruta, **datos):
        response = self.client.post(API + ruta, datos, content_type='application/json')
        self.assertLess(response.status_code, 300, response.content)
        return response.json()

    def hacer(self, opcion):
        celda = {'x': opcion['x'], 'y': opcion['y']}
        if opcion['tipo'] == 'conquistar':
            return self.orden('operations/start/', **celda)
        if opcion['tipo'] == 'construir':
            return self.orden('parcels/build/', blueprint=opcion['plano'], **celda)
        if opcion['tipo'] == 'subir':
            return self.orden('parcels/upgrade/', **celda)
        return self.orden('parcels/scout/', **celda)

    def siguiente(self, *tipos):
        """La primera opción de estos tipos, por orden, o `None`."""
        opciones = {una['tipo']: una for una in self.que()['opciones']}
        return next((opciones[tipo] for tipo in tipos if tipo in opciones), None)

    def hacerlo_todo(self, *tipos):
        for _ in range(40):
            opcion = self.siguiente(*tipos)
            if opcion is None:
                return
            self.hacer(opcion)
        self.fail('«ahora» no deja de ofrecer cosas')

    def pasar_a_lo_proximo(self):
        self.ahora += timedelta(seconds=self.que()['proximo']['segundos'] + 1)

    def cerrar_el_primer_anillo(self):
        for _ in range(100):
            self.client.post(f'{API}parcels/collect-all/')
            self.client.post(f'{API}origin/claim/')
            if ANILLO_1 <= self.mias():
                return
            for x, y in sorted(ANILLO_1 - self.mias()):
                # Las que no caben ahora las rechaza el juego, y se vuelven a pedir.
                self.client.post(f'{API}operations/start/', {'x': x, 'y': y})
            self.hacerlo_todo('construir', 'subir', 'reconocer')
            self.pasar_a_lo_proximo()
        self.fail('No se cierra el primer anillo')

    def test_la_primera_obra_del_segundo_anillo(self):
        self.que()   # El aterrizaje.
        self.cerrar_el_primer_anillo()
        # Antes de gastar plazas en exploradores: la obra.
        opcion = self.siguiente('conquistar')
        celda = (opcion['x'], opcion['y'])
        self.assertEqual(terrain.cell_ring(*celda), 2)

        obra = self.hacer(opcion)['operation']

        # Todavía es la apertura acelerada: con nueve celdas, la obra dura segundos.
        self.assertGreater(obra['eta'], 0)
        self.assertLess(obra['eta'], 60)
        # Mientras tanto, con las plazas ocupadas, no hay otra celda que abrir ni que reconocer:
        # solo obra de construcción, cada vez que la cuadrilla se libera.
        self.hacerlo_todo('conquistar', 'construir', 'subir', 'reconocer')
        self.assertEqual(self.que()['opciones'], [])
        abierta_en, ofrecido = self.ahora, set()
        for _ in range(10):
            self.pasar_a_lo_proximo()
            # La consulta es la que pone la partida al día: después se mira si la celda ya cayó.
            opciones = self.que()['opciones']
            if celda in self.mias():
                break
            ofrecido.update(una['tipo'] for una in opciones)
            self.hacerlo_todo('construir', 'subir')
        self.assertIn(celda, self.mias())
        self.assertLess(self.ahora - abierta_en, timedelta(minutes=1))
        self.assertEqual(ofrecido, {'construir', 'subir'})
