"""El parte de partidas (`manage.py partidas`) resume lo jugado sin tocar nada."""
import json
from io import StringIO
from pathlib import Path
from tempfile import TemporaryDirectory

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

    def test_las_simuladas_van_aparte(self):
        """Lo que sale de `casos_simulados` es lo que lee `--simuladas`, sin mezclarse con el parte."""
        casos = StringIO()
        call_command('casos_simulados', '--partidas', '5', '--semilla', '1', stdout=casos)
        casos = [json.loads(line) for line in casos.getvalue().splitlines()]
        self.assertEqual(
            [one['meta']['modo'] for one in casos],
            ['muralla', 'nido', 'oruga', 'incursion', 'saqueo'])
        with TemporaryDirectory() as carpeta:
            Path(carpeta, 'una.jsonl').write_text(''.join(
                json.dumps({**one['meta'], 'ganada': True, 'duracion': 50, 'caidas': 0}) + '\n'
                for one in casos), encoding='utf-8')
            texto = self.parte('--simuladas', '--carpeta', carpeta)
        self.assertIn('SIMULADAS', texto)
        self.assertIn('saqueo', texto)
        self.assertNotIn('saqueo', self.parte())
