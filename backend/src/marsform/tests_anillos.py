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
ANILLO_2 = {(x, y) for x in range(-2, 3) for y in range(-2, 3) if max(abs(x), abs(y)) == 2}
TODO = ('conquistar', 'construir', 'subir', 'reconocer')
CADA = timedelta(hours=8)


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
        if opcion['tipo'] == 'faena':
            return self.orden('parcels/faena/', **celda)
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

    def cobrar(self):
        """Los silos, banco a banco (`collect-all` pide un recolector), y la subvención."""
        self.que()   # Pone la partida al día.
        for x, y in sorted(self.player.parcels.filter(
                level__gte=1, blueprint__produces='money').values_list('x', 'y')):
            self.orden('parcels/collect/', x=x, y=y)
        # Sin nada acumulado la rechaza.
        self.client.post(f'{API}origin/claim/')

    def cerrar_el_primer_anillo(self):
        for _ in range(100):
            self.cobrar()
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
        # La obra.
        opcion = self.siguiente('conquistar')
        celda = (opcion['x'], opcion['y'])
        self.assertEqual(terrain.cell_ring(*celda), 2)

        obra = self.hacer(opcion)['operation']

        # «Ahora» ofrece antes lo que no se tiene (#276), así que quien le hace caso levanta la
        # cadena entera (placa, banco y piezas) y sale de la prisa del tutorial (`learning`): la
        # celda va ya con la rampa. Sigue por debajo de la espera máxima de la primera hora (§9).
        self.assertGreater(obra['eta'], 0)
        self.assertLess(obra['eta'], 120)
        # Mientras tanto, con las plazas ocupadas, no hay otra celda que abrir ni que reconocer:
        # solo obra de construcción, cada vez que la cuadrilla se libera, y la tierra ya tomada.
        self.hacerlo_todo('conquistar', 'construir', 'subir', 'reconocer')
        # Con todo lo demás ocupado queda la faena (#221), y al darla la cuadrilla descansa.
        self.assertEqual([una['tipo'] for una in self.que()['opciones']], ['faena'])
        self.hacerlo_todo('faena')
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
        self.assertLess(self.ahora - abierta_en, timedelta(minutes=2))
        # La espera da para que vuelva un explorador y quede una sonda libre antes de que caiga la
        # celda: además de obra, hay otra celda que reconocer. Abrirla no: explorar no libera
        # ninguna máquina, y las del Trípode siguen en sus obras.
        self.assertEqual(ofrecido, {'construir', 'subir', 'reconocer'})

    def test_el_segundo_anillo_volviendo_cada_ocho_horas(self):
        """Las cuatro medidas de `simulador.Tramo`, del cierre del primer anillo al del segundo.

        Las órdenes solo se dan en las sesiones. Entre ellas se consulta la partida cada vez que
        acaba algo, sin tocar nada, para saber cuándo cae cada celda: la `eta` de una obra no
        cuenta los contratiempos.
        """
        self.que()   # El aterrizaje.
        self.cerrar_el_primer_anillo()
        inicio = ultima_toma = sesion = self.ahora
        tomadas = len(self.mias())
        sin_celda = timedelta()
        sesiones = sin_decision = 0

        for _ in range(100):
            # La sesión: cobrar, mirar si hay algo que decidir y hacerlo todo.
            self.cobrar()
            sesiones += 1
            if not any(una['tipo'] in TODO for una in self.que()['opciones']):
                sin_decision += 1
            self.hacerlo_todo(*TODO)

            sesion += CADA
            while self.ahora < sesion and not ANILLO_1 | ANILLO_2 <= self.mias():
                proximo = self.que()['proximo']
                self.ahora = sesion if proximo is None else min(
                    sesion, self.ahora + timedelta(seconds=proximo['segundos'] + 1))
                self.que()
                if len(self.mias()) > tomadas:
                    tomadas = len(self.mias())
                    sin_celda = max(sin_celda, self.ahora - ultima_toma)
                    ultima_toma = self.ahora
            if ANILLO_1 | ANILLO_2 <= self.mias():
                break
        self.assertLessEqual(ANILLO_1 | ANILLO_2, self.mias())

        def horas(rato):
            return round(rato.total_seconds() / 3600, 2)

        # Los valores de hoy: si cambian los tiempos o la obra, cambian estos.
        self.assertEqual(
            {'primer_anillo': horas(inicio - self.inicio), 'horas': horas(ultima_toma - inicio),
             'sin_celda': horas(sin_celda), 'sesiones': sesiones,
             'sesiones_sin_decision': sin_decision, 'celdas': tomadas},
            {'primer_anillo': 0.02, 'horas': 56.03, 'sin_celda': 8.01, 'sesiones': 8,
             'sesiones_sin_decision': 0, 'celdas': 24})
