"""El motor: abrir obras de conquista, sin base de datos (`SimpleTestCase`)."""
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from types import SimpleNamespace

from django.conf import settings
from django.test import SimpleTestCase

from . import operations, terrain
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
    GAME_OPERATION_SHORT_CELLS=12,
    GAME_CONQUEST_LOOT=Decimal('40'),
    # Sin tope que moleste: aquí no se prueba (ver `tests_toma`).
    GAME_CONQUEST_LOOT_CAP=Decimal('10000'),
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


class DuracionesTests(SimpleTestCase):
    """Cuánto tarda una máquina de nivel 1 de cada oficio, con los ajustes del juego."""

    HORA = 3600

    def abierta(self, x, y, celdas, defensa=None):
        """Abrir (x, y) desde una colonia de `celdas` celdas que la toca."""
        colonia = {(x - 1, y)} | {(-100, i) for i in range(celdas - 1)}
        maquinas = [Maquina(pk, rol) for pk, rol in enumerate(operations.roles_needed(x, y), 1)]
        defensa = terrain.cell_defence(x, y) if defensa is None else defensa
        return apertura.abrir(
            x, y, maquinas=maquinas, frentes=0, colonia=colonia, parcelas=[], semilla=0,
            mirar_celda=mirar(defensa=defensa), now=AHORA, ajustes=settings).obra

    def segundos(self, una):
        brigada = [(rol, 1) for rol in operations.roles_needed(una.x, una.y)]
        return obra.eta(una, brigada, ajustes=settings)

    def anillo(self, anillo, celdas):
        return [
            self.segundos(self.abierta(*terrain.ring_cell(anillo, paso), celdas))
            for paso in range(8 * anillo)]

    def test_con_13_celdas_la_mas_cercana_son_un_par_de_minutos(self):
        # Con trece celdas, el anillo 1 está lleno y lo más cercano es el 2.
        for segundos in self.anillo(2, 13):
            self.assertGreaterEqual(segundos, 60)
            self.assertLessEqual(segundos, 3 * 60)

    def test_en_el_anillo_20_son_media_hora(self):
        # El tope (decisión #450): antes eran ocho horas.
        tiempos = self.anillo(20, 13)
        self.assertEqual(max(tiempos), self.HORA / 2)
        self.assertEqual(min(tiempos), self.HORA / 2)

    def test_crece_con_la_distancia_hasta_la_media_hora(self):
        medias = []
        for anillo in range(1, 21):
            tiempos = self.anillo(anillo, 13)
            self.assertGreaterEqual(min(tiempos), 60)
            self.assertLessEqual(max(tiempos), self.HORA / 2)
            medias.append(sum(tiempos) / len(tiempos))
        self.assertEqual(medias, sorted(medias))
        # Poco a poco: ningún anillo dura el doble que el anterior.
        for antes, despues in zip(medias, medias[1:]):
            self.assertLess(despues, antes * 2)

    def test_subir_el_taller_la_acorta(self):
        una = self.abierta(5, 0, 13)
        brigada = [(rol, 2) for rol in operations.roles_needed(5, 0)]
        self.assertLess(obra.eta(una, brigada, ajustes=settings), self.segundos(una))

    def test_lo_ya_derribado_se_descuenta(self):
        entera = self.abierta(5, 0, 13)
        media = self.abierta(5, 0, 13, defensa=terrain.cell_defence(5, 0) / 2)
        self.assertAlmostEqual(self.segundos(media), self.segundos(entera) / 2, delta=1)

    def test_hasta_12_celdas_como_siempre(self):
        for celdas in (1, 12):
            una = self.abierta(2, 0, celdas)
            self.assertIsNone(una.trabajo)
            self.assertEqual(
                obra.total(una, ajustes=settings),
                (operations.work_total(una.defence) / una.haste).quantize(Decimal('0.01')))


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
