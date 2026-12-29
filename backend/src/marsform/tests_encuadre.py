"""El encuadre del mapa del sector (▦): la función del cliente, ejecutada con Node."""
import json
import shutil
import subprocess
from pathlib import Path
from unittest import skipUnless

from django.test import SimpleTestCase

CLIENTE = Path(__file__).resolve().parents[3] / 'frontend' / 'src' / 'game' / 'encuadre.js'


@skipUnless(shutil.which('node'), 'hace falta node para ejecutar el cliente')
class EncuadreTests(SimpleTestCase):
    def encuadre(self, conocidas, celdas):
        claves = None if conocidas is None else [f'{x},{y}' for x, y in conocidas]
        guion = f"""
            import {{ encuadre }} from {json.dumps(CLIENTE.as_uri())}
            const claves = {json.dumps(claves)}
            const salida = encuadre(claves && new Set(claves), {json.dumps(celdas)})
            process.stdout.write(JSON.stringify(salida))
        """
        hecho = subprocess.run(
            ['node', '--input-type=module'], input=guion, capture_output=True, text=True,
            timeout=60)
        self.assertEqual(hecho.returncode, 0, hecho.stderr)
        return json.loads(hecho.stdout)

    def test_es_cuadrado_con_dos_celdas_de_margen(self):
        conocidas = [(x, y) for x in (-1, 0, 1) for y in (-1, 0, 1, 2)]
        # Con una máquina en (-3, 3): de ancho, de -3 a 1; de alto, de -1 a 3.
        self.assertEqual(
            self.encuadre(conocidas, [(0, 0), (-3, 3)]), {'x': -5, 'y': -3, 'side': 9})

    def test_el_lado_corto_queda_centrado_y_no_se_corta_nada(self):
        conocidas = [(x, 0) for x in range(-6, 15)]
        cuadro = self.encuadre(conocidas, [(0, 0)])
        self.assertEqual(cuadro, {'x': -8, 'y': -12, 'side': 25})

    def test_sin_niebla_encuadra_lo_propio_y_las_maquinas(self):
        self.assertEqual(
            self.encuadre(None, [(0, 0), (4, 0), (0, -2)]), {'x': -2, 'y': -5, 'side': 9})
