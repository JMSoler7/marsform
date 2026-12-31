"""Cada partida guarda al cerrarse lo cerca que estuvo, para medir la dificultad más adelante."""
from django.test import override_settings

from .models import ConquistaJugada, Incursion, Saqueo
from .tests_incursion import API, ApiBase

ABIERTO = [1, 0.5, 0, 0, 0, 0.2, 0.4]


@override_settings(GAME_NIEBLA=True)
class DetalleDePartidaTests(ApiBase):

    def post(self, ruta, **datos):
        return self.client.post(API + ruta, datos, content_type='application/json')

    def conquista(self):
        celda = self.jugador()['celdas_libres'][0]
        response = self.post('conquista/empezar/', x=celda['x'], y=celda['y'], escuadra=['raso'])
        self.assertEqual(response.status_code, 201, response.content)
        return response.json()['partida']

    def pierde(self, partida, **mas):
        return self.post(
            'conquista/terminar/', partida=partida, ganada=False, alturas=ABIERTO, caidos=[], **mas)

    def test_la_derrota_guarda_lo_cerca_que_estuvo(self):
        partida = self.conquista()
        response = self.pierde(
            partida, duracion=1, detalle={'muro': 0.3, 'muertos': 41, 'vida': [0, 0.25]})
        self.assertEqual(response.status_code, 200, response.content)
        game = ConquistaJugada.objects.get()
        self.assertEqual(game.duracion, 1)
        self.assertEqual(game.detalle['muro'], 0.3)
        self.assertEqual(game.detalle['vida'], [0, 0.25])
        self.assertIn('reloj', game.detalle)

    def test_abandonada_a_cero_no_dice_que_duro_cero(self):
        partida = self.conquista()
        response = self.pierde(partida, duracion=0, detalle={'abandonada': True})
        self.assertEqual(response.status_code, 200, response.content)
        game = ConquistaJugada.objects.get()
        self.assertIsNone(game.duracion)
        self.assertTrue(game.detalle['abandonada'])

    def test_abandonada_con_lo_guardado_conserva_su_duracion(self):
        partida = self.conquista()
        self.pierde(partida, duracion=1, detalle={'abandonada': True, 'muro': 0.2})
        self.assertEqual(ConquistaJugada.objects.get().duracion, 1)

    def test_un_detalle_raro_no_rechaza_la_partida(self):
        partida = self.conquista()
        response = self.pierde(partida, duracion=1, detalle={
            'muro': 0.3, 'reloj': 99999, 'largo': 'x' * 200, 'hondo': {'a': {'b': 1}},
            'lista': list(range(50))})
        self.assertEqual(response.status_code, 200, response.content)
        detalle = ConquistaJugada.objects.get().detalle
        self.assertEqual(set(detalle), {'muro', 'reloj'})
        self.assertLess(detalle['reloj'], 60)

    def test_sin_detalle_se_guarda_el_reloj(self):
        partida = self.conquista()
        self.assertEqual(self.pierde(partida, duracion=1).status_code, 200)
        self.assertEqual(set(ConquistaJugada.objects.get().detalle), {'reloj'})

    def test_un_cierre_rechazado_queda_apuntado(self):
        partida = self.conquista()
        response = self.pierde(partida, duracion=99999)
        self.assertEqual(response.status_code, 400, response.content)
        game = ConquistaJugada.objects.get()
        self.assertEqual(game.resultado, ConquistaJugada.ABIERTA)
        rechazo, = game.detalle['rechazos']
        self.assertEqual(rechazo['motivo'], 'duracion')
        self.assertEqual(rechazo['enviado']['duracion'], '99999')
        # Y al cerrarse bien, el rechazo sigue ahí.
        self.assertEqual(self.pierde(partida, duracion=1).status_code, 200)
        self.assertEqual(len(ConquistaJugada.objects.get().detalle['rechazos']), 1)

    def test_incursion(self):
        nido = self.nidos()[0]
        response = self.post('incursion/empezar/', x=nido['x'], y=nido['y'], escolta=[])
        self.assertEqual(response.status_code, 201, response.content)
        response = self.post(
            'incursion/terminar/', incursion=response.json()['incursion'], ganada=False,
            sellados=[], caidos=[], duracion=1, detalle={'coraza': 0.4, 'fase': 'ida'})
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(Incursion.objects.get().detalle['coraza'], 0.4)

    def test_saqueo(self):
        response = self.post('saqueo/empezar/', destino=0, escolta=[])
        self.assertEqual(response.status_code, 201, response.content)
        response = self.post(
            'saqueo/terminar/', saqueo=response.json()['saqueo'], fin='retirada',
            picado=[0] * 6, monedas=0, material=0, caidos=[], duracion=0,
            detalle={'abandonada': True})
        self.assertEqual(response.status_code, 200, response.content)
        run = Saqueo.objects.get()
        self.assertIsNone(run.duracion)
        self.assertTrue(run.detalle['abandonada'])
