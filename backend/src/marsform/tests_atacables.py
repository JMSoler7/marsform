"""Las marcas de lo atacable: las funciones del cliente, ejecutadas con Node."""
import json
import shutil
import subprocess
from pathlib import Path
from unittest import skipUnless

from django.test import SimpleTestCase

CLIENTE = Path(__file__).resolve().parents[3] / 'frontend' / 'src' / 'game' / 'city.js'

# El Núcleo en (0, 0) y dos celdas propias debajo. Se conoce de -3 a 3, salvo la columna x = 2.
PROPIAS = [(0, 1), (1, 1)]
CONOCIDAS = [(x, y) for x in range(-3, 4) for y in range(-3, 4) if x != 2]


@skipUnless(shutil.which('node'), 'hace falta node para ejecutar el cliente')
class AtacablesTests(SimpleTestCase):
    def cliente(self, expresion):
        guion = f"""
            import {{ atacables, cellKey, cercaDeLaMuralla }} from {json.dumps(CLIENTE.as_uri())}
            const claves = (celdas) => new Set(celdas.map(([x, y]) => cellKey(x, y)))
            const propias = claves({json.dumps(PROPIAS)})
            const conocidas = claves({json.dumps(CONOCIDAS)})
            const lista = atacables(propias, {{ x: 0, y: 0 }}, conocidas)
            const dianas = new Set(lista.map(({{ x, y }}) => cellKey(x, y)))
            process.stdout.write(JSON.stringify({expresion}))
        """
        hecho = subprocess.run(
            ['node', '--input-type=module'], input=guion, capture_output=True, text=True,
            timeout=60)
        self.assertEqual(hecho.returncode, 0, hecho.stderr)
        return json.loads(hecho.stdout)

    def test_atacables_sin_niebla_nucleo_ni_propias(self):
        lista = {(c['x'], c['y']) for c in self.cliente('lista')}
        # Lo que toca las dos propias o el Núcleo, que está dentro, menos él, ellas mismas y la columna en la niebla.
        self.assertEqual(lista, {
            (-1, -1), (0, -1), (1, -1), (-1, 0), (1, 0), (-1, 1), (-1, 2), (0, 2), (1, 2)})

    def test_cerca_de_la_muralla(self):
        casos = {
            'atacable': (-1, 1),
            'propia junto a lo de fuera': (0, 1),
            'lejos': (-3, -3),
            'en la niebla': (2, 1),
            'Núcleo fuera del recinto': (0, 0),
        }
        salida = self.cliente(
            f'{json.dumps(list(casos.values()))}.map(([x, y]) => '
            'cercaDeLaMuralla({ x, y }, dianas, propias))')
        self.assertEqual(dict(zip(casos, salida)), {
            'atacable': True,
            'propia junto a lo de fuera': True,
            'lejos': False,
            'en la niebla': False,
            'Núcleo fuera del recinto': False,
        })

    def test_dentro_del_recinto_no_es_cerca_y_fuera_del_mapa_tampoco(self):
        # Un recinto de 3×3: su centro no está pegado a nada de fuera; su borde, sí.
        salida = self.cliente(
            '((recinto) => [cercaDeLaMuralla({ x: 0, y: 0 }, new Set(), recinto), '
            'cercaDeLaMuralla({ x: 1, y: 0 }, new Set(), recinto), '
            'cercaDeLaMuralla(null, dianas, propias)])'
            '(claves([-1, 0, 1].flatMap((x) => [-1, 0, 1].map((y) => [x, y]))))')
        self.assertEqual(salida, [False, True, False])
