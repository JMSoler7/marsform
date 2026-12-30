"""El nido que señala el tutorial: la función del cliente, ejecutada con Node."""
import json
import shutil
import subprocess
from pathlib import Path
from unittest import skipUnless

from django.test import SimpleTestCase

CLIENTE = Path(__file__).resolve().parents[3] / 'frontend' / 'src' / 'game' / 'niebla.js'


@skipUnless(shutil.which('node'), 'hace falta node para ejecutar el cliente')
class NidoCercanoTests(SimpleTestCase):
    def cercano(self, nidos, colonia=((0, 0), (0, 1))):
        def celdas(lista):
            return json.dumps([{'x': x, 'y': y} for x, y in lista])

        guion = f"""
            import {{ nearestNest }} from {json.dumps(CLIENTE.as_uri())}
            const salida = nearestNest({celdas(nidos)}, {celdas(colonia)})
            process.stdout.write(JSON.stringify(salida))
        """
        hecho = subprocess.run(
            ['node', '--input-type=module'], input=guion, capture_output=True, text=True,
            timeout=60)
        self.assertEqual(hecho.returncode, 0, hecho.stderr)
        salida = json.loads(hecho.stdout)
        return salida and (salida['x'], salida['y'])

    def test_el_mas_cercano_a_cualquier_celda_de_la_colonia(self):
        self.assertEqual(self.cercano([(0, -4), (6, 0), (0, 3)]), (0, 3))
        self.assertEqual(self.cercano([(0, -4), (8, 0)], colonia=((0, 0), (6, 0))), (8, 0))

    def test_el_desempate_va_por_coordenada_venga_como_venga_la_lista(self):
        empatados = [(3, 0), (-3, 0), (0, -3)]
        self.assertEqual(self.cercano(empatados, colonia=((0, 0),)), (0, -3))
        self.assertEqual(self.cercano(empatados[::-1], colonia=((0, 0),)), (0, -3))
        self.assertEqual(self.cercano([(3, 0), (-3, 0)], colonia=((0, 0),)), (-3, 0))

    def test_sin_nidos_no_devuelve_nada(self):
        self.assertIsNone(self.cercano([]))
