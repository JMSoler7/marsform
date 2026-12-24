"""El reparto de la brigada, sin base de datos (`SimpleTestCase`). Ver `motor/reparto.py`."""
from dataclasses import dataclass
from datetime import datetime, timezone
from decimal import Decimal
from types import SimpleNamespace

from django.conf import settings
from django.test import SimpleTestCase

from . import operations, terrain
from .motor import apertura, reparto

AHORA = datetime(2027, 1, 1, tzinfo=timezone.utc)


@dataclass
class Maquina:
    pk: int
    role: str
    slots: int
    busy_count: int = 0
    level: int = 1

    @property
    def soldier_type(self):
        return SimpleNamespace(role=self.role) if self.role else None


class MandarTests(SimpleTestCase):

    def test_una(self):
        self.assertEqual(reparto.mandar(0, 3), reparto.Cambio(poner=1))

    def test_todas_las_libres(self):
        self.assertEqual(reparto.mandar(1, 3, todas=True), reparto.Cambio(poner=3))

    def test_sin_plazas(self):
        for todas in (False, True):
            self.assertEqual(
                reparto.mandar(2, 0, todas=todas), reparto.Rechazo(reparto.SIN_PLAZAS))

    def test_traer_una_aunque_no_queden_libres(self):
        self.assertEqual(reparto.mandar(2, 0, quitar=True), reparto.Cambio(quitar=1))
        self.assertEqual(reparto.mandar(0, 3, quitar=True), reparto.Rechazo(reparto.NO_ESTA))

    def test_dejar_una_sola(self):
        self.assertEqual(reparto.mandar(4, 0, minimo=True), reparto.Cambio(quitar=3))
        self.assertEqual(reparto.mandar(1, 3, minimo=True), reparto.Rechazo(reparto.YA_SOLO_UNA))
        self.assertEqual(reparto.mandar(0, 3, minimo=True), reparto.Rechazo(reparto.NO_ESTA))

    def test_minimo_manda_sobre_quitar(self):
        self.assertEqual(
            reparto.mandar(3, 0, minimo=True, quitar=True), reparto.Cambio(quitar=2))


class ConTodoTests(SimpleTestCase):

    def test_solo_los_oficios_que_la_obra_todavia_necesita(self):
        tiradora = Maquina(1, 'shooter', slots=3, busy_count=1)
        nevera = Maquina(2, 'freezer', slots=2)
        mortero = Maquina(3, 'mortar', slots=2)
        huerfana = Maquina(4, None, slots=2)

        elegidas = reparto.con_todo(
            ['mortar', 'shooter'], [tiradora, nevera, mortero, huerfana])

        self.assertEqual(elegidas, [mortero, mortero, tiradora, tiradora])

    def test_sin_plazas_no_manda_nada(self):
        self.assertEqual(
            reparto.con_todo(['shooter'], [Maquina(1, 'shooter', slots=1, busy_count=1)]), [])


class SobrantesTests(SimpleTestCase):

    def test_de_dentro_hacia_fuera_y_a_vueltas(self):
        tiradora = Maquina(1, 'shooter', slots=5)
        tajos = [
            reparto.Tajo(3, 0, ['shooter']),
            reparto.Tajo(1, 0, ['shooter']),
            reparto.Tajo(2, 0, ['shooter']),
        ]
        dadas = reparto.repartir_sobrantes(tajos, [tiradora])
        self.assertEqual([i for i, _ in dadas], [1, 2, 0, 1, 2])

    def test_cada_obra_recibe_solo_lo_que_pide(self):
        tiradora = Maquina(1, 'shooter', slots=2)
        nevera = Maquina(2, 'freezer', slots=2)
        tajos = [
            reparto.Tajo(1, 0, ['shooter']),
            reparto.Tajo(2, 0, ['shooter', 'freezer']),
        ]
        dadas = reparto.repartir_sobrantes(tajos, [tiradora, nevera])
        self.assertEqual(
            [(i, m.pk) for i, m in dadas], [(0, 1), (1, 1), (1, 2), (1, 2)])


class PlanDeBarridoTests(SimpleTestCase):
    """El ensayo tiene que dar la misma brigada que la creación."""

    SEMILLA = 7

    def crear(self, area, maquinas):
        """Lo que hace la vista al crear: abrir celda a celda y repartir lo que sobra."""
        colonia = {(0, 0)}
        abiertas = set()
        brigada = []
        for x, y in area:
            abierta = apertura.abrir(
                x, y, maquinas=maquinas, frentes=0, colonia=colonia, parcelas=[],
                semilla=self.SEMILLA,
                mirar_celda=lambda: apertura.Celda(False, False, Decimal('100')),
                now=AHORA, ajustes=settings, barrido=True, area=abiertas)
            self.assertIsInstance(abierta, apertura.Apertura)
            for maquina in abierta.cuadrilla:
                maquina.busy_count += 1
            abiertas.add((x, y))
            brigada.append(list(abierta.cuadrilla))
        for i, maquina in reparto.repartir_sobrantes(self.tajos(area), maquinas):
            maquina.busy_count += 1
            brigada[i].append(maquina)
        return brigada

    def tajos(self, area):
        return [
            reparto.Tajo(x, y, operations.roles_needed(
                x, y, terrain.is_guarded(x, y, self.SEMILLA)))
            for x, y in area
        ]

    def comparar(self, parque):
        # Un área con celdas de varios anillos y en un orden que no es el del reparto.
        area = [(1, 0), (2, 0), (3, 0), (4, 0), (4, 1), (3, 1), (2, 1), (1, 1)]
        roles = {role for tajo in self.tajos(area) for role in tajo.oficios}
        maquinas = [
            Maquina(pk, role, slots=slots, busy_count=ocupadas)
            for pk, (role, slots, ocupadas) in enumerate(parque(sorted(roles)), start=1)
        ]
        ensayo = reparto.plan_de_barrido(self.tajos(area), maquinas)
        ocupadas = [m.busy_count for m in maquinas]
        self.assertEqual(ocupadas, [m.busy_count for m in maquinas], 'el ensayo no gasta plazas')

        creadas = self.crear(area, maquinas)

        def por_maquina(brigada):
            return [sorted(m.pk for m in cuadrilla) for cuadrilla in brigada]

        self.assertEqual(por_maquina(ensayo), por_maquina(creadas))
        self.assertGreater(
            sum(map(len, ensayo)), sum(len(t.oficios) for t in self.tajos(area)),
            'tiene que haber sobrantes que repartir')

    def test_con_un_taller_por_oficio(self):
        self.comparar(lambda roles: [(role, 11, 1) for role in roles])

    def test_con_dos_talleres_del_mismo_oficio(self):
        self.comparar(lambda roles: [(role, 9, 0) for role in roles * 2])


class FrentesTests(SimpleTestCase):

    def test_un_barrido_cuenta_como_uno(self):
        self.assertEqual(reparto.frentes([]), 0)
        self.assertEqual(reparto.frentes([None, 'a', 'a', 'a', None, 'b']), 4)
