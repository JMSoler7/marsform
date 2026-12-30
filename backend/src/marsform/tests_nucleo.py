"""Cuándo entra el Núcleo en el recinto de la muralla: la función del cliente, ejecutada con Node."""
import json
import shutil
import subprocess
from pathlib import Path
from unittest import skipUnless

from django.test import SimpleTestCase

CLIENTE = Path(__file__).resolve().parents[3] / 'frontend' / 'src' / 'game' / 'city.js'

VECINAS = [(x, y) for x in (-1, 0, 1) for y in (-1, 0, 1) if (x, y) != (0, 0)]


@skipUnless(shutil.which('node'), 'hace falta node para ejecutar el cliente')
class NucleoEncerradoTests(SimpleTestCase):
    def encerrado(self, propias, origen=(0, 0)):
        claves = [f'{x},{y}' for x, y in propias]
        guion = f"""
            import {{ nucleoEncerrado }} from {json.dumps(CLIENTE.as_uri())}
            const owned = new Set({json.dumps(claves)})
            const origin = {{ x: {origen[0]}, y: {origen[1]} }}
            process.stdout.write(JSON.stringify(nucleoEncerrado(owned, origin)))
        """
        hecho = subprocess.run(
            ['node', '--input-type=module'], input=guion, capture_output=True, text=True,
            timeout=60)
        self.assertEqual(hecho.returncode, 0, hecho.stderr)
        return json.loads(hecho.stdout)

    def test_recien_aterrizado_queda_fuera(self):
        self.assertFalse(self.encerrado([(0, 1)]))

    def test_con_un_solo_lado_ganado_sigue_fuera(self):
        # La diagonal de arriba a la derecha aún tiene candado.
        self.assertFalse(self.encerrado([(0, 1), (-1, 0)]))

    def test_con_las_ocho_vecinas_propias_queda_dentro(self):
        self.assertTrue(self.encerrado(VECINAS))

    def test_con_las_vecinas_tocando_la_colonia_queda_dentro(self):
        self.assertTrue(self.encerrado([(0, 1), (-1, 0), (1, 0)]))

    def test_cuenta_desde_el_origen_que_se_le_da(self):
        self.assertTrue(self.encerrado([(5, 4), (4, 3), (6, 3)], origen=(5, 3)))
        self.assertFalse(self.encerrado([(0, 1), (-1, 0), (1, 0)], origen=(5, 3)))
