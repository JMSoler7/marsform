"""El motor: tomar una celda y cerrar obras, sin base de datos (`SimpleTestCase`)."""
from decimal import Decimal
from types import SimpleNamespace

from django.test import SimpleTestCase

from .motor import toma

AJUSTES = SimpleNamespace(
    GAME_CONQUEST_LOOT=Decimal('40'),
    GAME_CONQUEST_LOOT_CAP=Decimal('400'),
    GAME_BOSS_LOOT=Decimal('3'),
    GAME_CHEST_LOOT=Decimal('2'),
    GAME_CHEST_TIER_RING=4,
    GAME_CHEST_TIER_CAP=6,
    GAME_XP_PER_DEFENCE=Decimal('4'),
)


def tomar(**cambios):
    datos = {'anillo': 2, 'jefe': False, 'hay_cofre': False, 'enterrado': None, 'conocidos': []}
    datos.update(cambios)
    return toma.tomar(Decimal('2.56'), ajustes=AJUSTES, **datos)


class PremioTests(SimpleTestCase):

    def test_el_botin_sin_cofre(self):
        premio = tomar()
        # 2,56 × 40 = 102,4, redondeado hacia abajo.
        self.assertEqual(premio.botin, Decimal('102'))
        self.assertEqual(premio.cofre, Decimal('0'))
        self.assertEqual(premio.experiencia, Decimal('10.24'))
        self.assertEqual((premio.levanta, premio.aprende), (False, None))

    def test_el_cofre_crece_con_el_tramo_y_tiene_techo(self):
        self.assertEqual(tomar(hay_cofre=True).cofre, Decimal('204'))
        self.assertEqual(tomar(hay_cofre=True, anillo=8).cofre, Decimal('612'))
        self.assertEqual(tomar(hay_cofre=True, anillo=40).cofre, Decimal('1224'))

    def test_un_jefe_multiplica_el_botin(self):
        self.assertEqual(tomar(jefe=True).botin, Decimal('307'))

    def test_el_botin_tiene_tope_y_el_cofre_sale_de_lo_pagado(self):
        premio = toma.tomar(
            Decimal('50'), anillo=2, jefe=False, hay_cofre=True, enterrado=None, conocidos=[],
            ajustes=AJUSTES)

        self.assertEqual((premio.botin, premio.cofre), (Decimal('400'), Decimal('800')))

    def test_un_chasis_nuevo_se_aprende_y_se_levanta(self):
        premio = tomar(enterrado=toma.Enterrado('cryo', True), conocidos=['mortero'])
        self.assertEqual((premio.levanta, premio.aprende), (True, 'cryo'))

    def test_un_chasis_ya_conocido_no_trae_nada(self):
        premio = tomar(enterrado=toma.Enterrado('cryo', True), conocidos=['cryo'])
        self.assertEqual((premio.levanta, premio.aprende), (False, None))
        self.assertEqual(premio.botin, Decimal('102'))

    def test_un_edificio_enterrado_se_levanta_sin_aprender(self):
        premio = tomar(enterrado=toma.Enterrado('grua', False), conocidos=['grua'])
        self.assertEqual((premio.levanta, premio.aprende), (True, None))


class RecintoTests(SimpleTestCase):

    def test_la_vecindad_cuenta_las_diagonales(self):
        self.assertTrue(toma.toca_colonia(1, 1, {(0, 0)}))
        self.assertFalse(toma.toca_colonia(2, 0, {(0, 0)}))
        self.assertFalse(toma.toca_colonia(0, 0, {(0, 0)}))

    def test_una_colonia_vacia_puede_empezar_en_cualquier_sitio(self):
        self.assertTrue(toma.toca_colonia(7, -3, set()))

    def test_una_fila_en_espera_se_anexiona_en_cascada(self):
        # Desordenada a propósito: la punta va primero y tiene que entrar la última.
        esperando = [(4, 0), (3, 0), (9, 9), (2, 0), (1, 0)]
        colonia = {(0, 0)}
        self.assertEqual(toma.anexionables(esperando, colonia), [4, 3, 1, 0])
        self.assertEqual(colonia, {(0, 0)}, 'no toca lo que le pasan')


class ReciclarTests(SimpleTestCase):

    def test_la_maquina_pasa_a_la_obra_mas_cercana_que_la_pide(self):
        frentes = [
            toma.Frente(3, 0, 3, False, ('escolta',)),
            toma.Frente(1, 0, 1, True, ('escolta',)),
            toma.Frente(2, 0, 2, False, ('escolta', 'brecha')),
        ]
        # La de en medio espera: no cuenta. Y las dos máquinas pueden ir a la misma.
        self.assertEqual(
            toma.reciclar(['escolta', 'brecha'], frentes), [(0, 2), (1, 2)])

    def test_la_que_no_hace_falta_queda_libre(self):
        frentes = [toma.Frente(1, 0, 1, False, ('brecha',))]
        self.assertEqual(toma.reciclar(['enfriado', None, 'brecha'], frentes), [(2, 0)])
        self.assertEqual(toma.reciclar(['brecha'], []), [])
