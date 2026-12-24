"""El simulador: partidas pequeñas enteras, sin base de datos (`SimpleTestCase`)."""
from django.test import SimpleTestCase

from . import simulador


class SimuladorTests(SimpleTestCase):

    def test_una_partida_pequena_se_completa(self):
        partida = simulador.simular(semilla=1, radio=6)
        self.assertTrue(partida.completada)
        self.assertEqual(partida.celdas, 13 * 13 - 1)
        self.assertEqual(sorted(partida.anillos), [1, 2, 3, 4, 5, 6])
        self.assertIn('cryo', partida.chasis)

    def test_la_misma_semilla_da_el_mismo_resultado(self):
        self.assertEqual(
            simulador.simular(semilla=7, radio=5), simulador.simular(semilla=7, radio=5))
