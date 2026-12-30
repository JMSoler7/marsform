"""El simulador: partidas pequeñas enteras, sin base de datos (`SimpleTestCase`)."""
import json
from datetime import timedelta
from decimal import Decimal
from io import StringIO
from unittest.mock import patch
from statistics import median

from django.conf import settings
from django.core.management import CommandError, call_command
from django.test import SimpleTestCase

from . import ritmo, simulador, terrain
from .equilibrio import equilibrio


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
        tripode.parcela.level = 2
        self.assertEqual(tripode.slots, 3)
        tripode.parcela.level = 3
        self.assertEqual(tripode.slots, 4)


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

    @patch.object(simulador.Partida, '_puede_jugar', return_value=False)
    def test_sin_monedas_esperar_no_basta(self, _):
        # Recién aterrizada: sin celdas libres ni partidas, solo cabe subir el taller.
        partida = simulador.Partida(semilla=1, radio=2)
        taller = partida.maquinas[0].parcela
        coste = taller.blueprint.cost_at(1)['money']
        # Con caudal de sobra, para que lo único que falte sea el dinero.
        sobrado = dict.fromkeys(partida.margen(), Decimal('100'))
        partida._margen = sobrado

        partida.cartera.money = coste - 60
        self.assertIsNone(partida.espera_de_decision())   # las monedas no entran solas
        partida.cartera.money = coste
        self.assertEqual(partida.espera_de_decision(), 0)

        # Con la única cuadrilla ocupada, esperar no basta.
        taller.ready_at, taller.pending_level = partida.now, 2
        partida._cambio()
        partida._margen = sobrado
        self.assertIsNone(partida.espera_de_decision())

    def test_poder_jugar_una_celda_es_una_decision(self):
        partida = simulador.Partida(semilla=1, radio=2)
        partida.cartera.money = Decimal('0')
        self.assertEqual(partida.espera_de_decision(), 0)


class SesionesTests(SimpleTestCase):

    def test_la_misma_semilla_y_el_mismo_intervalo_dan_el_mismo_resultado(self):
        self.assertEqual(
            simulador.simular(semilla=7, radio=4, cada=2),
            simulador.simular(semilla=7, radio=4, cada=2))

    def test_una_partida_pequena_por_sesiones_se_completa(self):
        partida = simulador.simular(semilla=1, radio=4, cada=2)
        self.assertTrue(partida.completada)
        self.assertEqual(partida.celdas, 9 * 9 - 1)
        self.assertEqual(sorted(partida.anillos), [1, 2, 3, 4])
        # La del aterrizaje y una cada dos horas, hasta que cae la última celda.
        self.assertEqual(partida.sesiones, -(-partida.segundos // 7200))

    @patch.object(simulador.Partida, '_puede_jugar', return_value=False)
    @patch.object(simulador.Partida, 'empezar_partida', return_value=False)
    def test_sin_nada_que_empezar_ni_en_marcha_la_partida_se_atasca(self, *_):
        # Sin partidas no se conquista, y sin celdas libres solo cabe subir el taller. Cuando ya no
        # sube más, esperar no arregla nada.
        partida = simulador.Partida(semilla=1, radio=2, cada=8)
        taller = partida.maquinas[0].parcela
        taller.level = taller.blueprint.max_level
        partida._cambio()

        resultado = partida.jugar()

        self.assertFalse(resultado.completada)
        self.assertEqual((resultado.sesiones, resultado.sesiones_sin_decision), (1, 1))

    def test_la_forma_del_json_por_sesiones(self):
        salida = StringIO()
        call_command('simular', partidas=2, radio=3, cada=2.0, json=True, stdout=salida)
        resumen = json.loads(salida.getvalue())

        self.assertEqual(
            set(resumen),
            {'radio', 'partidas', 'semillas', 'anillos', 'chasis', 'atascadas', 'cada_horas',
             'reservas', 'sesiones', 'poblacion', 'tramos', 'conquista'})
        self.assertEqual(resumen['cada_horas'], 2)
        self.assertEqual(
            set(resumen['tramos']['2']),
            {'horas', 'horas_sin_tomar_celda', 'sesiones', 'sesiones_sin_decisiones'})
        self.assertEqual(
            set(resumen['sesiones']),
            {'numero', 'porcentaje_sin_decisiones', 'con_almacen_lleno',
             'primer_almacen_lleno_horas'})
        for cifras in resumen['sesiones'].values():
            self.assertEqual(set(cifras), {'partidas', 'mediana', 'minimo', 'maximo'})

    def test_la_salida_de_texto_por_sesiones(self):
        for opciones in ({}, {'partidas': 2}):
            salida = StringIO()
            call_command('simular', radio=3, cada=2.0, stdout=salida, **opciones)
            self.assertIn('sesiones', salida.getvalue())
            self.assertNotIn('rato sin decisiones', salida.getvalue())

    def test_un_intervalo_que_no_avanza_se_rechaza(self):
        for cada in (0, -1, float('nan'), float('inf')):
            with self.assertRaises(CommandError):
                call_command('simular', radio=3, cada=cada, stdout=StringIO())


class ReservasTests(SimpleTestCase):

    def con_perforadora(self, cada=None):
        """Una colonia recién aterrizada con una perforadora y luz para moverla."""
        partida = simulador.Partida(semilla=1, radio=6, cada=cada)
        solar = partida._anexionar(1, 1)
        solar.blueprint, solar.level = partida.planos['solar'], 5
        celda = next(
            (x, y) for x in range(-6, 7) for y in range(-6, 7)
            if (x, y) not in partida.parcelas and (x, y) != tuple(settings.GAME_ORIGIN)
            and terrain.yacimiento(x, y, 1) is not None)
        perforadora = partida._anexionar(*celda)
        perforadora.blueprint, perforadora.level = partida.planos[simulador.PERFORADORA], 1
        partida._cambio()
        return partida, terrain.yacimiento(*celda, 1)

    def test_una_partida_con_perforadora_registra_reservas(self):
        partida, clase = self.con_perforadora()

        partida._correr_hasta(simulador.INICIO + timedelta(hours=25))

        self.assertEqual(list(partida.resultado.reservas), [24])
        self.assertGreater(partida.resultado.reservas[24][clase], 0)

    def test_la_marca_se_apunta_a_su_hora_y_no_al_final_del_paso(self):
        partida, clase = self.con_perforadora()
        # Con el techo base se llenaría antes de las 24 h: hacen falta naves.
        for celda in ((2, 2), (-2, 2), (2, -2), (-2, -2)):
            nave = partida._anexionar(*celda)
            nave.blueprint, nave.level = partida.planos[simulador.ACOPIO], 1
        partida._cambio()
        por_hora = partida.situacion()[1][clase]

        partida.avanzar(23 * 3600)
        partida.avanzar(2 * 3600)

        self.assertEqual(partida.resultado.reservas[24][clase], float(24 * por_hora))
        self.assertEqual(getattr(partida.planeta, clase), 25 * por_hora)

    @patch.object(simulador.Partida, 'empezar_partida', return_value=False)
    def test_una_reserva_en_el_techo_cuenta_como_sesion_con_almacen_lleno(self, _):
        # Sin partidas, que cortarían los pasos del reloj en cualquier segundo. A 300 por hora, los 300 del techo se llenan en una hora, mucho antes de que vuelva.
        partida, _ = self.con_perforadora(cada=8)

        resultado = partida.jugar()

        self.assertGreater(resultado.sesiones_almacen_lleno, 0)
        self.assertLess(resultado.sesiones_almacen_lleno, resultado.sesiones)
        self.assertAlmostEqual(resultado.primer_almacen_lleno, 3600, delta=60)

    def test_una_partida_mas_corta_que_una_marca_no_aparece_en_ella(self):
        partida = simulador.simular(semilla=1, radio=1)
        self.assertLess(partida.segundos, 24 * 3600)
        self.assertEqual(partida.reservas, {})

        cifras = simulador.resumir([partida])['reservas']['24']['hielo']

        self.assertEqual((cifras['partidas'], cifras['mediana']), (0, None))


class MonedasTests(SimpleTestCase):

    def cartera(self, horas):
        """La mediana de las monedas en cartera a esa hora, semillas 1 a 3."""
        return median(p.cartera.money for p in ritmo.jugar(range(1, 4), 20, horas=horas))

    @equilibrio
    def test_a_la_hora_1_y_a_la_5_no_se_acumulan_las_monedas(self):
        # Decisión #439: que sobren menos, para que gastar vuelva a ser elegir. Los techos son la
        # mitad de lo que había (unas 67.000 y 434.000; `docs/ritmo.md`).
        self.assertLessEqual(self.cartera(1), 33500)
        self.assertLessEqual(self.cartera(5), 216000)


class DiasTests(SimpleTestCase):

    def test_sin_dias_la_partida_acaba_con_el_mapa_y_con_ellos_sigue_hasta_ese_dia(self):
        for cada in (None, 8):
            corta = simulador.simular(semilla=1, radio=1, cada=cada)
            larga = simulador.simular(semilla=1, radio=1, cada=cada, dias=5)
            self.assertLess(corta.segundos, 5 * 86400)
            # Acaba en el primer paso del reloj que llega al día pedido.
            self.assertGreaterEqual(larga.segundos, 5 * 86400)
            self.assertLess(larga.segundos, 5 * 86400 + simulador.PASO_MAXIMO)

class TramosTests(SimpleTestCase):

    def anillo(self, numero):
        return [(x, y) for x in range(-numero, numero + 1) for y in range(-numero, numero + 1)
                if terrain.cell_ring(x, y) == numero]

    def tomar(self, partida, celdas, horas):
        """Tomar estas celdas una a una, cada `horas`."""
        for celda in celdas:
            if celda not in partida.parcelas:
                partida.now += timedelta(hours=horas)
                partida._anexionar(*celda)

    def test_cada_tramo_va_desde_que_se_completa_el_anterior(self):
        partida = simulador.Partida(semilla=1, radio=2)
        self.tomar(partida, self.anillo(1), horas=1)
        primero = partida.resultado.tramos[1]
        self.assertEqual(primero.segundos, partida.resultado.anillos[1])
        self.assertEqual(primero.sin_celda, 3600)

        partida.now += timedelta(hours=5)
        self.tomar(partida, self.anillo(2), horas=2)

        segundo = partida.resultado.tramos[2]
        self.assertEqual(
            segundo.segundos, partida.resultado.anillos[2] - partida.resultado.anillos[1])
        # La primera celda del segundo anillo cae a las 5 h de espera más las 2 h de siempre.
        self.assertEqual(segundo.sin_celda, 7 * 3600)

    def test_un_anillo_entero_antes_que_el_anterior_dura_cero(self):
        partida = simulador.Partida(semilla=1, radio=2)
        self.tomar(partida, self.anillo(2), horas=1)
        self.assertEqual(partida.resultado.tramos, {})

        self.tomar(partida, self.anillo(1), horas=1)

        self.assertEqual(partida.resultado.tramos[1].segundos, partida.resultado.anillos[1])
        self.assertEqual(partida.resultado.tramos[2].segundos, 0)

    def test_conectado_el_silencio_no_pasa_de_su_tramo(self):
        partida = simulador.simular(semilla=1, radio=4)
        self.assertEqual(sorted(partida.tramos), [1, 2, 3])
        self.assertEqual(
            sum(t.segundos for t in partida.tramos.values()), partida.anillos[3])
        for tramo in partida.tramos.values():
            self.assertLessEqual(tramo.sin_celda, tramo.segundos)
            self.assertLessEqual(tramo.sin_decisiones, tramo.segundos)
            self.assertLessEqual(tramo.sin_decisiones, partida.tramo_sin_decisiones)
            self.assertIsNone(tramo.sesiones)

    def test_por_sesiones_se_cuentan_las_de_cada_tramo(self):
        partida = simulador.simular(semilla=1, radio=4, cada=2)
        self.assertEqual(sorted(partida.tramos), [1, 2, 3])
        anterior = 0
        for anillo, tramo in sorted(partida.tramos.items()):
            fin = partida.anillos[anillo]
            # Las sesiones son a las horas pares; la que coincide con el cierre es del siguiente.
            dentro = sum(1 for s in range(0, fin + 1, 7200) if anterior <= s < fin)
            self.assertIn(tramo.sesiones, (dentro, dentro + 1) if fin % 7200 == 0 else (dentro,))
            self.assertLessEqual(tramo.sesiones_sin_decision, tramo.sesiones)
            self.assertIsNone(tramo.sin_decisiones)
            anterior = fin

    def test_la_salida_de_texto_dice_los_tramos(self):
        for cada in (None, 2.0):
            for opciones, frase in (({}, 'tramo del anillo 2:'), ({'partidas': 2}, 'h sin tomar')):
                salida = StringIO()
                call_command('simular', radio=3, cada=cada, stdout=salida, **opciones)
                self.assertIn(frase, salida.getvalue())


class ResumenTests(SimpleTestCase):

    def test_la_forma_del_json(self):
        salida = StringIO()
        call_command('simular', partidas=3, radio=3, json=True, stdout=salida)
        resumen = json.loads(salida.getvalue())

        self.assertEqual(
            set(resumen),
            {'radio', 'partidas', 'semillas', 'anillos', 'chasis', 'sin_decisiones',
             'atascadas', 'reservas', 'poblacion', 'tramos', 'conquista'})
        self.assertEqual(list(resumen['tramos']), ['1', '2', '3'])
        self.assertEqual(
            set(resumen['tramos']['2']),
            {'horas', 'horas_sin_tomar_celda', 'horas_sin_decisiones'})
        self.assertEqual(list(resumen['reservas']), ['24', '72', '168'])
        self.assertEqual(list(resumen['reservas']['24']), ['hielo', 'metales', 'minerales'])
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


class RitmoTests(SimpleTestCase):

    def test_la_misma_semilla_da_las_mismas_esperas(self):
        una, otra = ritmo.jugar([1, 1], radio=3)
        self.assertEqual(una.esperas, otra.esperas)
        self.assertEqual(una.decisiones, otra.decisiones)

    @equilibrio
    def test_las_esperas_van_seguidas_y_dentro_de_la_partida(self):
        # Un mapa que dé para horas: en los pequeños se juega de seguido y no se espera nunca.
        (partida,) = ritmo.jugar([1], radio=8)
        self.assertTrue(partida.esperas['util'])
        for esperas in partida.esperas.values():
            fin = 0
            for espera in esperas:
                self.assertGreater(espera.duracion, 0)
                self.assertGreaterEqual(espera.inicio, fin)
                fin = espera.inicio + espera.duracion
            self.assertLessEqual(fin, partida._segundos())

    def test_cada_espera_cuenta_en_el_tramo_en_el_que_empieza(self):
        partida = ritmo.PartidaRitmo(1, radio=2)
        partida.now += timedelta(hours=10)

        def espera(inicio, duracion):
            return ritmo.Espera(inicio, duracion, None, [])

        partida.esperas['util'] = [espera(0, 60), espera(600, 120), espera(3000, 7200),
                                   espera(4 * 3600, 30)]
        partida.decisiones = [0, 3700]

        cifras = ritmo.medir(partida)

        self.assertEqual(cifras['primera hora']['util'], {'mediana': 120, 'maxima': 7200})
        self.assertEqual(cifras['horas 1–5']['util'], {'mediana': 30, 'maxima': 30})
        self.assertEqual(cifras['horas 5–24']['util'], {'mediana': 0, 'maxima': 0})
        self.assertEqual(cifras['primera hora']['decisiones_por_hora'], 1)

    def test_larga_es_mas_de_dos_minutos_la_primera_hora_y_de_diez_despues(self):
        self.assertFalse(ritmo.Espera(0, 120, None, []).larga)
        self.assertTrue(ritmo.Espera(0, 121, None, []).larga)
        self.assertFalse(ritmo.Espera(3600, 600, None, []).larga)
        self.assertTrue(ritmo.Espera(3600, 601, None, []).larga)

    @equilibrio
    def test_en_la_primera_hora_no_se_espera_mas_de_dos_minutos(self):
        # `docs/diseno.md` §9. Se juega un poco más de la hora: si se cortara justo ahí, una espera
        # que empieza al final saldría recortada y pasaría sin serlo.
        margen = ritmo.LARGA_PRIMERA_HORA + ritmo.PASO
        (partida,) = ritmo.jugar([1], radio=20, horas=1 + margen / 3600)
        self.assertGreaterEqual(partida._segundos(), 3600 + margen)
        # Jugando no se espera (§9, §18): puede no haber ninguna, pero la hora tiene que jugarse.
        self.assertGreater(partida.resultado.segundos_jugando, 0)
        primera_hora = [e for e in partida.esperas['util'] if e.inicio < 3600]
        self.assertLessEqual(
            max((e.duracion for e in primera_hora), default=0), ritmo.LARGA_PRIMERA_HORA,
            '\n' + ritmo.detalle(partida, 'util', horas=1))

    @equilibrio
    def test_en_las_primeras_5_horas_no_se_espera_mas_de_diez_minutos(self):
        # `docs/diseno.md` §9. Con el mismo margen que en la primera hora: se juega un poco más de
        # las 5 horas para que una espera que empieza al final no salga recortada.
        margen = ritmo.LARGA + ritmo.PASO
        (partida,) = ritmo.jugar([1], radio=20, horas=5 + margen / 3600)
        self.assertGreaterEqual(partida._segundos(), 5 * 3600 + margen)
        self.assertTrue([e for e in partida.esperas['util'] if e.inicio < 5 * 3600])

        cifras = ritmo.medir(partida)['primeras 5 horas']['util']

        detalle = '\n' + ritmo.detalle(partida, 'util', horas=5)
        self.assertLessEqual(cifras['maxima'], ritmo.LARGA, detalle)
        self.assertLess(cifras['mediana'], 60, detalle)

    def test_la_orden_saca_las_tablas_y_el_detalle(self):
        salida = StringIO()
        call_command('simular', ritmo=True, radio=3, stdout=salida)
        texto = salida.getvalue()
        for nombre in ritmo.LECTURAS.values():
            self.assertIn(f'### {nombre}: esperas largas', texto)
        self.assertIn('| primera hora |', texto)

    def test_el_ritmo_es_solo_del_jugador_conectado(self):
        with self.assertRaises(CommandError):
            call_command('simular', ritmo=True, radio=2, cada=8.0, stdout=StringIO())
