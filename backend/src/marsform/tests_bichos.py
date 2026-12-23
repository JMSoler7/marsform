"""Las castas y las guarniciones en fichero de datos: ver `bichos.py`."""
import json
import tempfile
from pathlib import Path

from django.test import SimpleTestCase

from . import bichos, catalogo, operations

# Anotado con las guarniciones escritas en Python, antes de pasarlas al fichero.
CELDAS = ((0, 0), (1, 0), (0, -1), (3, 2), (-4, 5), (7, -7), (-12, -3), (20, 11), (-19, -20),
          (2, 13))
MUESTRA = {
    0: 'horda horda horda horda horda horda horda horda horda horda',
    2: 'horda horda horda horda horda horda horda horda horda horda',
    3: 'avanzada horda horda horda horda avanzada horda horda horda horda',
    5: 'horda horda avanzada horda enjambre enjambre horda enjambre avanzada enjambre',
    7: 'avanzada enjambre enjambre enjambre horda falange horda enjambre enjambre enjambre',
    9: 'falange falange horda falange zapa horda enjambre avanzada falange enjambre',
    10: 'falange horda zapa horda enjambre velo horda enjambre zapa enjambre',
    12: 'ariete enjambre enjambre enjambre horda falange horda enjambre enjambre velo',
    14: 'horda horda zapa velo enjambre enjambre velo prole avanzada enjambre',
    20: 'horda horda zapa velo enjambre enjambre velo prole avanzada enjambre',
    30: 'horda horda zapa velo enjambre enjambre velo prole avanzada enjambre',
}


class SorteoTests(SimpleTestCase):

    def test_la_muestra_de_celdas_sigue_igual(self):
        for ring, esperadas in MUESTRA.items():
            with self.subTest(ring=ring):
                salen = ' '.join(bichos.pick_roster(x, y, ring)['key'] for x, y in CELDAS)
                self.assertEqual(salen, esperadas)

    def test_una_celda_guardada_lleva_la_guardia_en_cualquier_anillo(self):
        for ring in MUESTRA:
            for x, y in CELDAS:
                self.assertEqual(bichos.pick_roster(x, y, ring, guarded=True)['key'], 'guardia')


class ValidacionTests(SimpleTestCase):

    def falla(self, mensaje, cambio):
        """Cargar el fichero con ese cambio falla diciendo `mensaje`."""
        datos = json.loads(bichos.FICHERO.read_text(encoding='utf-8'))
        cambio(datos)
        with tempfile.TemporaryDirectory() as temporal:
            ruta = Path(temporal) / bichos.FICHERO.name
            ruta.write_text(json.dumps(datos), encoding='utf-8')
            with self.assertRaisesMessage(catalogo.CatalogoError, mensaje):
                castes, rosters, guard = bichos.cargar(ruta)
                bichos.comprobar_cerraduras(
                    castes, rosters + (guard,), operations.LOCKS, operations.TRADES)

    def test_casta_desconocida_en_una_oleada(self):
        self.falla('«horda»: la casta «fantasma» no existe',
                   lambda datos: datos['guarniciones'][0]['waves'][1].append('fantasma'))
        self.falla('«guardia»: la casta «fantasma» no existe',
                   lambda datos: datos['guardia']['waves'][2].append('fantasma'))

    def test_rasgo_sin_cerradura(self):
        self.falla('«milicia»: el rasgo «alas» no tiene cerradura',
                   lambda datos: datos['castas'][0]['traits'].append('alas'))

    def test_needs_que_no_es_un_oficio(self):
        self.falla('«horda»: «cocina» no es un oficio',
                   lambda datos: datos['guarniciones'][0].update(needs='cocina'))
        self.falla('«guardia»: «cocina» no es un oficio',
                   lambda datos: datos['guardia'].update(needs='cocina'))

    def test_clave_repetida(self):
        self.falla('«milicia»: la key está repetida',
                   lambda datos: datos['castas'].append(datos['castas'][0]))
        self.falla('«horda»: la key está repetida',
                   lambda datos: datos['guarniciones'].append(datos['guarniciones'][0]))
        self.falla('«horda»: la key está repetida',
                   lambda datos: datos['guardia'].update(key='horda'))

    def test_campo_que_falta(self):
        self.falla('«horda»: falta el campo: min_ring',
                   lambda datos: datos['guarniciones'][0].pop('min_ring'))
