"""El parte de partidas (`manage.py partidas`) resume lo jugado sin tocar nada."""
import json
from io import StringIO

from django.core.management import call_command
from django.test import override_settings

from .models import ConquistaJugada
from .tests_incursion import API, ApiBase


@override_settings(GAME_NIEBLA=True)
class ParteDePartidasTests(ApiBase):

    def post(self, ruta, **datos):
        return self.client.post(API + ruta, datos, content_type='application/json')

    def juega(self, **final):
        celda = self.jugador()['celdas_libres'][0]
        partida = self.post(
            'conquista/empezar/', x=celda['x'], y=celda['y'], escuadra=['raso']).json()['partida']
        response = self.post(
            'conquista/terminar/', partida=partida, ganada=False,
            alturas=[1, 0.5, 0, 0, 0, 0.2, 0.4], caidos=[], **final)
        self.assertEqual(response.status_code, 200, response.content)

    def parte(self, *args):
        salida = StringIO()
        call_command('partidas', *args, stdout=salida)
        return salida.getvalue()

    def test_json_partida_a_partida(self):
        self.juega(duracion=1, detalle={'muro': 0.3, 'vida': [0.5, 0.2]})
        self.juega(duracion=0, detalle={'abandonada': True})
        jugada, dejada = json.loads(self.parte('--json'))
        self.assertEqual(
            (jugada['modo'], jugada['resultado'], jugada['vida_minima'], jugada['detalle']),
            ('muralla', 'perdida', 0.2, {'muro': 0.3}))
        self.assertTrue(dejada['abandonada'])
        self.assertIsNone(dejada['duracion'])

    def test_la_tabla_no_cuenta_las_abandonadas(self):
        self.juega(duracion=1)
        self.juega(duracion=0, detalle={'abandonada': True})
        texto = self.parte()
        fila = next(line.split() for line in texto.splitlines() if line.startswith('muralla'))
        # modo, nivel, anillo, jugadas, ganadas, perdidas, abandonadas.
        self.assertEqual(fila[3:7], ['1', '0', '1', '1'], texto)
        self.assertEqual(ConquistaJugada.objects.count(), 2)

    def test_sin_partidas(self):
        self.assertIn('0', self.parte())
