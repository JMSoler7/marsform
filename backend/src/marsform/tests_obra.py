"""El motor: obras montadas en memoria, sin base de datos (`SimpleTestCase`)."""
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from types import SimpleNamespace

from django.test import SimpleTestCase

from . import operations
from .motor import obra

AHORA = datetime(2027, 1, 1, tzinfo=timezone.utc)

AJUSTES = SimpleNamespace(
    GAME_OPERATION_WORK=Decimal('60'),
    GAME_OPERATION_YIELD_STEP=Decimal('0.4'),
    GAME_OPERATION_VERB_FACTOR=Decimal('2'),
    GAME_OPERATION_SETBACK=Decimal('0.25'),
)


@dataclass
class Obra:
    """Una celda de anillo 8: enfriado, brecha y limpieza como poco."""

    setbacks: list
    defence: Decimal = Decimal('100')
    haste: Decimal = Decimal('1')
    trabajo: Decimal = None
    progress: Decimal = Decimal('0')
    lost: Decimal = Decimal('0')
    advanced_at: datetime = AHORA

    def needs(self):
        return operations.requirements(8, 0)

    def phase_list(self):
        return operations.phases_for(8, 0)


def nueva(**campos):
    campos.setdefault('setbacks', operations.setbacks(8, 0, ajustes=AJUSTES))
    return Obra(**campos)


def brigada_completa(nivel=1):
    return [(role, nivel) for role in operations.roles_needed(8, 0)]


def avanzar(una, brigada, segundos):
    return obra.advance(
        una, brigada, una.advanced_at + timedelta(seconds=segundos), ajustes=AJUSTES)


class ObraTests(SimpleTestCase):

    def test_con_la_brigada_correcta_termina(self):
        una = nueva()
        brigada = brigada_completa()
        eta = obra.eta(una, brigada, ajustes=AJUSTES)
        # 6000 máquina-segundos a 2 por segundo, sin contratiempos que cobrar.
        self.assertEqual(eta, 3000)
        self.assertFalse(avanzar(una, brigada, eta - 10))
        self.assertTrue(avanzar(una, brigada, 10))
        self.assertEqual(una.progress, Decimal('6000'))
        self.assertEqual(una.lost, Decimal('0'))

    def test_sin_el_oficio_de_la_fase_se_para(self):
        primera = operations.phases_for(8, 0)[0]
        brigada = [one for one in brigada_completa() if one[0] != primera['role']]
        una = nueva()
        self.assertEqual(obra.blocked_by(una, brigada, ajustes=AJUSTES), [primera['role']])
        self.assertEqual(obra.rate(una, brigada, ajustes=AJUSTES), Decimal('0'))
        self.assertIsNone(obra.eta(una, brigada, ajustes=AJUSTES))
        self.assertFalse(avanzar(una, brigada, 3600))
        self.assertEqual(una.progress, Decimal('0'))
        # El tiempo parado no se guarda para luego.
        self.assertEqual(una.advanced_at, AHORA + timedelta(hours=1))

    def test_en_cien_pasos_o_en_uno_da_lo_mismo(self):
        # Un contratiempo por fase que nadie atiende, para que todos cuesten. Nivel 2 y pasos que no
        # son redondos, para que el redondeo tenga dónde notarse; y sin llegar al final.
        brigada = brigada_completa(nivel=2)

        def con_averias():
            return nueva(setbacks=[
                {'phase': fase['key'], 'needs': 'mender', 'at': '0.5', 'extra': '0.25',
                 'done': False, 'paid': False}
                for fase in operations.phases_for(8, 0)
            ])

        entera, a_trozos = con_averias(), con_averias()
        avanzar(entera, brigada, 1234.567)
        for _ in range(100):
            avanzar(a_trozos, brigada, 12.34567)
        # Cada avance trunca a céntimos: como mucho se pierde uno por paso.
        self.assertAlmostEqual(entera.progress, a_trozos.progress, delta=Decimal('1'))
        self.assertAlmostEqual(entera.lost, a_trozos.lost, delta=Decimal('1'))
        self.assertGreater(entera.lost, Decimal('0'))
        self.assertLess(entera.progress, Decimal('6000'))

    def test_un_contratiempo_sin_su_maquina_resta_progreso(self):
        fases = operations.phases_for(8, 0)
        contratiempo = {
            'phase': fases[0]['key'], 'needs': 'mender', 'at': '0.5', 'extra': '0.25',
            'done': False, 'paid': False,
        }
        _, inicio, fin = operations.bands(Decimal('6000'), fases)[0]
        marca = inicio + (fin - inicio) / 2
        segundos = float(marca / 2)  # La brigada rinde 2 por segundo: justo hasta la marca.

        sin, con = nueva(setbacks=[dict(contratiempo)]), nueva(setbacks=[dict(contratiempo)])
        avanzar(sin, brigada_completa(), segundos)
        avanzar(con, brigada_completa() + [('mender', 1)], segundos)

        coste = (fin - inicio) * Decimal('0.25')
        self.assertAlmostEqual(con.progress, marca, delta=Decimal('0.01'))
        self.assertAlmostEqual(sin.progress, marca - coste, delta=Decimal('0.01'))
        self.assertEqual(sin.lost, coste)
        self.assertTrue(sin.setbacks[0]['paid'])
        self.assertFalse(con.setbacks[0]['paid'])

    def test_sobran_las_maquinas_cuyo_oficio_ya_ha_terminado(self):
        fases = operations.phases_for(8, 0)
        primera = fases[0]['role']
        brigada = brigada_completa()
        una = nueva(setbacks=[])
        self.assertEqual(obra.sobran(una, brigada, ajustes=AJUSTES), [])
        # Una que la celda no pide sobra desde el principio.
        self.assertEqual(
            obra.sobran(una, brigada + [('mender', 1)], ajustes=AJUSTES), [len(brigada)])
        _, _, una.progress = operations.bands(Decimal('6000'), fases)[0]
        self.assertNotIn(primera, obra.roles_left(una, ajustes=AJUSTES))
        self.assertEqual(
            obra.sobran(una, brigada, ajustes=AJUSTES),
            [i for i, (role, _) in enumerate(brigada) if role == primera])
