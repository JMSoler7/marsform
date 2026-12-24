"""El simulador: partidas pequeñas enteras, sin base de datos (`SimpleTestCase`)."""
import json
from decimal import Decimal
from io import StringIO

from django.core.management import call_command
from django.test import SimpleTestCase, override_settings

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


class PlazasTests(SimpleTestCase):

    def test_las_plazas_suben_con_el_nivel_del_taller(self):
        tripode = simulador.Partida(semilla=1, radio=2).maquinas[0]
        self.assertEqual((tripode.parcela.level, tripode.slots), (1, 2))
        tripode.parcela.level = 3
        self.assertEqual(tripode.slots, 3)


class SinDecisionesTests(SimpleTestCase):

    def test_la_cuenta_de_los_tramos(self):
        cuenta = simulador.Silencios()
        cuenta.pasa(100, None)   # 100 sin nada
        cuenta.pasa(100, 250)    # y otros 100: la decisión llegaría después
        cuenta.pasa(100, 30)     # 30 más, y a partir de ahí ya se puede
        self.assertEqual((cuenta.total, cuenta.mas_largo), (230, 230))
        cuenta.pasa(50, None)    # empieza otro tramo
        cuenta.pasa(80, 0)       # aquí se puede desde el principio
        self.assertEqual((cuenta.total, cuenta.mas_largo), (280, 230))
        cuenta.pasa(200, None)
        cuenta.decision()        # acaba una obra y hay algo que elegir
        cuenta.pasa(200, None)
        self.assertEqual((cuenta.total, cuenta.mas_largo), (680, 230))

    @override_settings(GAME_STIPEND_RATE=Decimal('0.5'), GAME_OPERATION_FRONTS=0)
    def test_la_espera_es_la_de_juntar_lo_mas_barato(self):
        # Recién aterrizada: sin celdas libres ni frentes, solo cabe subir el taller.
        partida = simulador.Partida(semilla=1, radio=2)
        taller = partida.maquinas[0].parcela
        coste = taller.blueprint.cost_at(1)['money']
        # Con caudal de sobra, para que lo único que falte sea el dinero.
        sobrado = dict.fromkeys(partida.margen(), Decimal('100'))
        partida._margen = sobrado

        partida.cartera.money = coste - 60
        self.assertEqual(partida.espera_de_decision(), 120)   # 60 monedas a 0,5 por segundo
        partida.cartera.money = coste
        self.assertEqual(partida.espera_de_decision(), 0)

        # Con la única cuadrilla ocupada, esperar no basta.
        taller.ready_at, taller.pending_level = partida.now, 2
        partida._cambio()
        partida._margen = sobrado
        self.assertIsNone(partida.espera_de_decision())

    def test_poder_abrir_una_obra_es_una_decision(self):
        partida = simulador.Partida(semilla=1, radio=2)
        partida.cartera.money = Decimal('0')
        self.assertEqual(partida.espera_de_decision(), 0)


class ResumenTests(SimpleTestCase):

    def test_la_forma_del_json(self):
        salida = StringIO()
        call_command('simular', partidas=3, radio=3, json=True, stdout=salida)
        resumen = json.loads(salida.getvalue())

        self.assertEqual(
            set(resumen),
            {'radio', 'partidas', 'semillas', 'anillos', 'chasis', 'sin_decisiones',
             'atascadas'})
        self.assertEqual((resumen['radio'], resumen['partidas']), (3, 3))
        self.assertEqual(resumen['semillas'], [1, 2, 3])
        self.assertEqual(list(resumen['anillos']), ['1', '2', '3'])
        self.assertIn('cryo', resumen['chasis'])
        self.assertNotIn('raso', resumen['chasis'])
        self.assertEqual(
            set(resumen['sin_decisiones']),
            {'tramo_mas_largo_horas', 'porcentaje_del_tiempo'})
        for cifras in [*resumen['anillos'].values(), *resumen['chasis'].values(),
                       *resumen['sin_decisiones'].values()]:
            self.assertEqual(set(cifras), {'partidas', 'mediana', 'minimo', 'maximo'})
        self.assertEqual(set(resumen['atascadas']), {'total', 'por_anillo', 'semillas'})

    def test_las_atascadas_dicen_en_que_anillo(self):
        entera = simulador.Resultado(1, 3, anillos={1: 60, 2: 120, 3: 180}, completada=True,
                                     segundos=180)
        atascada = simulador.Resultado(2, 3, anillos={1: 60}, segundos=100,
                                       sin_decisiones=25, tramo_sin_decisiones=25)
        resumen = simulador.resumir([entera, atascada])
        self.assertEqual(
            resumen['atascadas'], {'total': 1, 'por_anillo': {'2': 1}, 'semillas': [2]})
        self.assertEqual(resumen['anillos']['2']['partidas'], 1)
        self.assertEqual(resumen['sin_decisiones']['porcentaje_del_tiempo']['maximo'], 25)
