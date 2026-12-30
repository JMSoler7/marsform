"""El jugador tipo del medidor de equilibrio (`marsform.jugador_tipo`, #844)."""

from django.test import SimpleTestCase

from . import jugador_tipo, terrain
from .catalogo import MURALLA
from .motor import modulos

HASTA = 10


class JugadorTipoTests(SimpleTestCase):

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.fotos = {semilla: jugador_tipo.recorrer(semilla, HASTA) for semilla in (1, 2, 3)}

    def test_la_misma_semilla_da_lo_mismo(self):
        self.assertEqual(jugador_tipo.recorrer(2, HASTA), self.fotos[2])

    def test_llega_al_primer_anillo_con_un_tripode_pelado(self):
        primera = self.fotos[1][1]
        self.assertEqual(primera['maquinas'], [{'chasis': 'raso', 'modulos': {}}])
        self.assertEqual((primera['tirador'], primera['monedas']), ({}, 0))

    def test_a_mas_anillo_no_llega_con_menos_fuerza(self):
        for semilla, fotos in self.fotos.items():
            for anillo in range(2, HASTA + 1):
                antes, despues = fotos[anillo - 1], fotos[anillo]
                with self.subTest(semilla=semilla, anillo=anillo):
                    # Ni menos máquinas ni menos módulos en cada una.
                    self.assertGreaterEqual(len(despues['maquinas']), len(antes['maquinas']))
                    for vieja, nueva in zip(antes['maquinas'], despues['maquinas']):
                        self.assertEqual(vieja['chasis'], nueva['chasis'])
                        for modulo, nivel in vieja['modulos'].items():
                            self.assertGreaterEqual(nueva['modulos'].get(modulo, 0), nivel)
                    for barra, nivel in antes['tirador'].items():
                        self.assertGreaterEqual(despues['tirador'].get(barra, 0), nivel)
                    self.assertGreaterEqual(
                        sum(one['fuerza'] for one in jugador_tipo.escuadra(despues)),
                        sum(one['fuerza'] for one in jugador_tipo.escuadra(antes)))

    def test_se_queda_con_todos_los_talleres_de_los_anillos_tomados(self):
        talleres = [
            chasis for (x, y), chasis in terrain.cache_map(1).items()
            if terrain.cell_ring(x, y) < HASTA]
        suyas = [one['chasis'] for one in self.fotos[1][HASTA]['maquinas']]
        # Y el Trípode del aterrizaje.
        self.assertEqual(sorted(suyas), sorted([*talleres, 'raso']))

    def test_no_le_sobra_para_la_mejora_mas_barata(self):
        for anillo, foto in self.fotos[1].items():
            precio, clave = jugador_tipo.barra_mas_barata(foto['tirador'])
            with self.subTest(anillo=anillo):
                self.assertEqual(foto['siguiente'], precio)
                self.assertEqual(
                    precio,
                    modulos.precio(clave, foto['tirador'].get(clave, 0), reglas=MURALLA))
                self.assertLess(foto['monedas'], precio)
