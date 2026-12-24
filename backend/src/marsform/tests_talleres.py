"""El motor: las reglas de los talleres, sin base de datos (`SimpleTestCase`)."""
from dataclasses import dataclass
from decimal import Decimal
from types import SimpleNamespace

from django.test import SimpleTestCase

from . import support
from .motor import talleres

AJUSTES = SimpleNamespace(
    GAME_COMPONENT_LADDER=(('raso', 'parts', 'piezas'), ('cryo', 'coolant', 'refrigerante')),
    GAME_STARTING_CHASSIS='raso',
)

TALLER = SimpleNamespace(key='cryo', kind='soldier')
COCHERA = SimpleNamespace(key=support.GARAGE, kind='producer')


def plano(key, kind='producer'):
    return SimpleNamespace(key=key, kind=kind)


@dataclass
class Parcela:
    pk: int
    x: int
    y: int
    blueprint: object = None
    level: int = 1
    attached_to_id: int = None

    @property
    def blueprint_id(self):
        return None if self.blueprint is None else self.blueprint.key


class HabilidadesTests(SimpleTestCase):

    chasis = SimpleNamespace(
        reach=Decimal('3'), cadence=0, splash=Decimal('0'),
        # Desordenados y como texto, que es como salen del JSON.
        milestones={'12': {'slots': 4}, '3': {'slots': 3, 'reach': '4'}, '1': {'slots': 2}})

    def test_los_hitos_pisan_el_punto_de_partida_en_orden_de_nivel(self):
        plazas = [talleres.abilities_at(self.chasis, n)['slots'] for n in (0, 1, 2, 3, 11, 12, 20)]
        self.assertEqual(plazas, [1, 2, 2, 3, 3, 4, 4])

    def test_las_cifras_se_normalizan(self):
        habilidades = talleres.abilities_at(self.chasis, 3)
        self.assertEqual(habilidades['reach'], Decimal('4'))
        self.assertIsInstance(habilidades['reach'], Decimal)
        self.assertEqual((habilidades['cadence'], habilidades['targets']), (1, 1))


class SaberConstruirTests(SimpleTestCase):

    def sabe(self, cual, desbloqueados=None):
        return talleres.sabe(cual, desbloqueados, ajustes=AJUSTES)

    def test_lo_que_nace_desbloqueado(self):
        self.assertTrue(self.sabe(plano('solar')))
        self.assertTrue(self.sabe(plano('raso', 'soldier')))
        self.assertTrue(self.sabe(plano('piezas')))

    def test_un_taller_y_su_fabrica_llegan_con_el_chasis(self):
        for cual in (TALLER, plano('refrigerante')):
            self.assertFalse(self.sabe(cual))
            self.assertFalse(self.sabe(cual, []))
            self.assertTrue(self.sabe(cual, ['cryo']))


class CocheraTests(SimpleTestCase):

    def setUp(self):
        self.solar = Parcela(1, 1, 1)
        self.izquierda = Parcela(2, 0, 1, TALLER)
        self.derecha = Parcela(3, 2, 1, TALLER)

    def anfitrion(self, *parcelas, elegido=None):
        return talleres.anfitrion_de_cochera(self.solar, parcelas, elegido)

    def cochera(self, pk, de, level=1):
        return Parcela(pk, 9, 9, COCHERA, level=level, attached_to_id=de.pk)

    def test_sin_taller_al_lado(self):
        lejos = Parcela(4, 5, 5, TALLER)
        a_medias = Parcela(5, 0, 0, TALLER, level=0)
        for parcelas in ((), (lejos, a_medias)):
            self.assertEqual(self.anfitrion(*parcelas).motivo, talleres.SIN_TALLER)
        self.assertEqual(self.anfitrion(lejos, elegido=(5, 5)).motivo, talleres.SIN_TALLER)

    def test_manda_el_que_se_pide_si_toca(self):
        lejos = Parcela(4, 5, 5, TALLER)
        parcelas = (self.izquierda, self.derecha, lejos)
        self.assertIs(self.anfitrion(*parcelas, elegido=(2, 1)), self.derecha)
        self.assertEqual(self.anfitrion(*parcelas, elegido=(5, 5)).motivo, talleres.NO_TOCA)

    def test_sin_pedirlo_el_que_menos_cocheras_tiene(self):
        parcelas = (self.derecha, self.izquierda)
        # Empatados, decide la coordenada.
        self.assertIs(self.anfitrion(*parcelas), self.izquierda)
        # Se cuentan cocheras, no sus niveles, y las que están a medias no cuentan.
        self.assertIs(
            self.anfitrion(
                *parcelas, self.cochera(6, self.izquierda), self.cochera(7, self.derecha, level=3),
                self.cochera(8, self.derecha, level=0)),
            self.izquierda)
        self.assertIs(
            self.anfitrion(*parcelas, self.cochera(6, self.izquierda)), self.derecha)
