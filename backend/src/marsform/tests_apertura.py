"""El motor: abrir obras de conquista, sin base de datos (`SimpleTestCase`)."""
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from types import SimpleNamespace

from django.test import SimpleTestCase

from . import operations
from .motor import apertura, obra, toma

AHORA = datetime(2027, 1, 1, tzinfo=timezone.utc)

AJUSTES = SimpleNamespace(
    GAME_OPERATION_FRONTS=2,
    GAME_OPERATION_WORK=Decimal('60'),
    GAME_OPERATION_YIELD_STEP=Decimal('0.4'),
    GAME_OPERATION_VERB_FACTOR=Decimal('2'),
    GAME_OPERATION_SETBACK=Decimal('0.25'),
    GAME_OPERATION_HASTE=Decimal('12'),
    GAME_OPERATION_OPENING=4,
    GAME_OPERATION_RAMP=(),
    GAME_CONQUEST_LOOT=Decimal('40'),
    GAME_BOSS_LOOT=Decimal('3'),
    GAME_CHEST_LOOT=Decimal('2'),
    GAME_CHEST_TIER_RING=4,
    GAME_CHEST_TIER_CAP=6,
    GAME_XP_PER_DEFENCE=Decimal('4'),
)

# Una celda de anillo 8, que pide varios oficios, pegada a la colonia.
CELDA = (8, 0)
COLONIA = {(7, 0)}


@dataclass
class Maquina:
    pk: int
    role: str
    slots: int = 1
    busy_count: int = 0
    level: int = 1

    @property
    def soldier_type(self):
        return SimpleNamespace(role=self.role)


def una_de_cada():
    return [Maquina(pk, role) for pk, role in enumerate(operations.roles_needed(*CELDA), 1)]


def mirar(tomada=False, con_obra=False, defensa=Decimal('100')):
    return lambda: apertura.Celda(tomada, con_obra, defensa)


def no_mirar():
    raise AssertionError('No había que mirar la celda')


def abrir(**cambios):
    datos = {
        'maquinas': una_de_cada(), 'frentes': 0, 'colonia': COLONIA, 'parcelas': [], 'semilla': 0,
        'mirar_celda': mirar(), 'now': AHORA, 'ajustes': AJUSTES,
    }
    datos.update(cambios)
    return apertura.abrir(*CELDA, **datos)


class RechazoTests(SimpleTestCase):

    def rechazo(self, motivo, **cambios):
        self.assertEqual(abrir(**cambios), apertura.Rechazo(motivo))

    def test_sin_maquinas(self):
        # Gana a todo lo demás.
        self.rechazo(
            apertura.SIN_MAQUINAS, maquinas=[], frentes=9, colonia={(0, 0)}, mirar_celda=no_mirar)

    def test_el_tope_de_frentes(self):
        self.rechazo(
            apertura.DEMASIADOS_FRENTES, frentes=2, colonia={(0, 0)}, mirar_celda=no_mirar)

    def test_un_barrido_no_gasta_el_tope(self):
        self.assertIsInstance(abrir(frentes=2, barrido=True), apertura.Apertura)

    def test_una_celda_que_no_toca_la_colonia(self):
        self.rechazo(apertura.NO_ADYACENTE, colonia={(0, 0)}, mirar_celda=no_mirar)

    def test_el_area_de_un_barrido_hace_de_camino_solo_por_un_lado(self):
        lejos = {(0, 0)}
        self.assertIsInstance(
            abrir(colonia=lejos, barrido=True, area={(7, 0)}), apertura.Apertura)
        self.rechazo(
            apertura.NO_ADYACENTE, colonia=lejos, barrido=True, area={(7, 1)},
            mirar_celda=no_mirar)

    def test_una_celda_ya_tomada(self):
        # Antes que la obra abierta y que la cuadrilla.
        self.rechazo(
            apertura.CELDA_TOMADA, mirar_celda=mirar(tomada=True, con_obra=True),
            maquinas=[Maquina(1, 'ninguno')])

    def test_una_obra_ya_abierta(self):
        self.rechazo(
            apertura.OBRA_ABIERTA, mirar_celda=mirar(con_obra=True),
            maquinas=[Maquina(1, 'ninguno')])

    def test_los_oficios_que_faltan_salen_en_orden_de_fase(self):
        oficios = operations.roles_needed(*CELDA)
        self.assertEqual(
            abrir(maquinas=[Maquina(1, 'ninguno')]),
            apertura.Rechazo(apertura.SIN_CUADRILLA, tuple(oficios)))


class CuadrillaTests(SimpleTestCase):

    def test_dos_oficios_del_mismo_taller_sin_plazas_para_los_dos(self):
        # Hoy ninguna celda pide dos veces el mismo oficio, así que la regla se prueba directa.
        taller = Maquina(1, 'shooter', slots=2, busy_count=1)
        self.assertEqual(
            apertura.cuadrilla(['shooter', 'shooter'], [taller]), ([taller], ['shooter']))

    def test_con_dos_plazas_libres_el_taller_va_dos_veces(self):
        taller = Maquina(1, 'shooter', slots=2)
        self.assertEqual(
            apertura.cuadrilla(['shooter', 'shooter'], [taller]), ([taller, taller], []))

    def test_salta_el_taller_lleno_y_coge_el_siguiente(self):
        lleno, libre = Maquina(1, 'shooter', busy_count=1), Maquina(2, 'shooter')
        self.assertEqual(apertura.cuadrilla(['shooter'], [lleno, libre]), ([libre], []))


class AperturaTests(SimpleTestCase):

    def test_lo_que_se_congela_al_abrir(self):
        maquinas = una_de_cada()
        # Una batería a medio bombardeo sobre la celda.
        bateria = SimpleNamespace(
            blueprint_id=1, blueprint=SimpleNamespace(key='bateria'), level=1,
            target_x=8, target_y=0, suppression=lambda now: Decimal('0.2'))

        abierta = abrir(maquinas=maquinas, parcelas=[bateria])

        self.assertEqual(abierta.cuadrilla, maquinas)
        self.assertEqual(abierta.obra.defence, Decimal('80'))
        # Sin la cadena en pie, la colonia está en la apertura.
        self.assertEqual(abierta.obra.haste, Decimal('12'))
        self.assertEqual(
            abierta.obra.setbacks, operations.setbacks(*CELDA, ajustes=AJUSTES))
        self.assertEqual(abierta.obra.progress, Decimal('0'))
        self.assertEqual(abierta.obra.advanced_at, AHORA)

    def test_abrir_avanzar_y_cerrar_en_memoria(self):
        abierta = abrir()
        brigada = [(maquina.role, maquina.level) for maquina in abierta.cuadrilla]
        segundos = obra.eta(abierta.obra, brigada, ajustes=AJUSTES)

        # Una hora de margen por si algún contratiempo hace rehacer un tramo.
        terminada = obra.advance(
            abierta.obra, brigada, AHORA + timedelta(seconds=segundos + 3600), ajustes=AJUSTES)

        self.assertTrue(terminada)
        self.assertEqual(toma.anexionables([CELDA], COLONIA), [0])
        premio = toma.tomar(
            Decimal('100'), anillo=8, jefe=False, hay_cofre=False, enterrado=None,
            conocidos=[], ajustes=AJUSTES)
        self.assertEqual(premio.botin, Decimal('4000'))
