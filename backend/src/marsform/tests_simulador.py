"""El simulador: partidas pequeñas enteras, sin base de datos (`SimpleTestCase`)."""
import json
from datetime import timedelta
from decimal import Decimal
from io import StringIO
from unittest.mock import patch
from statistics import median

from django.conf import settings
from django.core.management import CommandError, call_command
from django.test import SimpleTestCase, override_settings

from . import ritmo, simulador, terrain
from .equilibrio import equilibrio
from .motor import planeta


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

    @override_settings(GAME_STIPEND_RATE=Decimal('0.5'))
    @patch.object(simulador.Partida, '_puede_jugar', return_value=False)
    def test_la_espera_es_la_de_juntar_lo_mas_barato(self, _):
        # Recién aterrizada: sin celdas libres ni partidas, solo cabe subir el taller.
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

    def test_entre_sesiones_los_bancos_y_la_subvencion_van_a_la_cartera(self):
        partida = simulador.Partida(semilla=1, radio=2, cada=8)
        banco = partida._anexionar(1, 1)
        banco.blueprint, banco.level = partida.planos[simulador.BANCO], 1
        partida._cambio()
        monedas = partida.cartera.money

        partida._correr_hasta(partida.now + timedelta(hours=8))

        ritmo = banco.blueprint.rate_at(1) + settings.GAME_STIPEND_RATE
        self.assertAlmostEqual(partida.cartera.money, monedas + ritmo * 8 * 3600, delta=1)
        self.assertEqual((banco.stored, partida.cartera.stipend), (0, 0))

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
            {'radio', 'partidas', 'semillas', 'umbrales', 'anillos', 'chasis', 'atascadas', 'cada_horas',
             'reservas', 'sesiones', 'poblacion', 'tramos', 'puerto',
             'conquista', 'obras_de_planeta'})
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


class AguaLiquidaTests(SimpleTestCase):

    @equilibrio
    def test_llega_entre_los_minutos_45_y_90_al_jugador_conectado(self):
        # El objetivo del dueño (decisión #350): el primer cambio de Marte, en la primera sesión y
        # hacia la hora. La partida se corta a los 90 minutos.
        partidas = ritmo.jugar(range(1, 6), 20, horas=1.5)

        llegadas = [p.resultado.umbrales.get('agua_liquida') for p in partidas]
        self.assertNotIn(None, llegadas)
        self.assertGreaterEqual(median(llegadas), 45 * 60)
        self.assertLessEqual(median(llegadas), 90 * 60)

    def test_la_salida_de_texto_dice_el_hito(self):
        for opciones in ({}, {'partidas': 2}):
            salida = StringIO()
            call_command('simular', radio=3, cada=8.0, stdout=salida, **opciones)
            self.assertIn('agua líquida', salida.getvalue())


class PrimeraEscarchaTests(SimpleTestCase):

    @equilibrio
    def test_llega_entre_las_4_y_las_6_horas_al_jugador_conectado(self):
        # El hito intermedio (decisión #393): una segunda meta para la primera sesión larga. La
        # partida se corta a las 6 horas.
        partidas = ritmo.jugar(range(1, 4), 20, horas=6)

        llegadas = [p.resultado.umbrales.get('primera_escarcha') for p in partidas]
        self.assertNotIn(None, llegadas)
        self.assertGreaterEqual(median(llegadas), 4 * 3600)
        self.assertLessEqual(median(llegadas), 6 * 3600)


class ViviendaMasCaraTests(SimpleTestCase):

    def test_lo_mas_caro_cuenta_el_precio_del_siguiente_modulo(self):
        partida = simulador.Partida(semilla=1, radio=4)
        celdas = [(x, y) for x in range(-2, 3) for y in range(-2, 3)
                  if (x, y) not in partida.parcelas and (x, y) != tuple(settings.GAME_ORIGIN)]
        for celda in celdas[:8]:
            modulo = partida._anexionar(*celda)
            modulo.blueprint, modulo.level = partida.planos['vivienda'], 1
        partida._cambio()

        siguiente = simulador.poblacion.precio_de_modulo(
            partida.planos['vivienda'].cost_at(0), 8)['money']

        self.assertEqual(partida._precio_mas_caro(), siguiente)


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


class PrimerasPlantasTests(SimpleTestCase):

    @equilibrio
    def test_llegan_entre_el_dia_5_y_el_8_al_que_vuelve_cada_8_horas(self):
        # El objetivo del dueño (issue #116), y después, los primeros colonos. Con radio 3 el mapa
        # se acaba antes, así que hay que pedir que la partida siga.
        partidas = [
            simulador.simular(semilla, radio=3, cada=8, dias=10) for semilla in range(1, 10)]

        resumen = simulador.resumir(partidas)

        cifras = resumen['umbrales']['primeras_plantas']
        self.assertEqual(cifras['partidas'], len(partidas))
        self.assertGreaterEqual(cifras['mediana'], 120)
        self.assertLessEqual(cifras['mediana'], 192)
        self.assertGreater(resumen['poblacion']['colonos_al_final']['maximo'], 0)


class AireRespirableTests(SimpleTestCase):

    @equilibrio
    def test_llega_entre_el_dia_15_y_el_28_al_que_vuelve_cada_8_horas(self):
        # El objetivo del dueño (issue #118): entre la tercera y la cuarta semana. Con radio 3 el
        # mapa se acaba hacia el día 10, así que hay que pedir que la partida siga.
        partida = simulador.simular(semilla=1, radio=3, cada=8, dias=28)

        dia = partida.umbrales['aire_respirable'] / 86400
        self.assertGreaterEqual(dia, 15)
        self.assertLessEqual(dia, 28)

    def test_sin_dias_la_partida_acaba_con_el_mapa_y_con_ellos_sigue_hasta_ese_dia(self):
        for cada in (None, 8):
            corta = simulador.simular(semilla=1, radio=1, cada=cada)
            larga = simulador.simular(semilla=1, radio=1, cada=cada, dias=5)
            self.assertLess(corta.segundos, 5 * 86400)
            # Acaba en el primer paso del reloj que llega al día pedido.
            self.assertGreaterEqual(larga.segundos, 5 * 86400)
            self.assertLess(larga.segundos, 5 * 86400 + simulador.PASO_MAXIMO)

    def test_el_informe_dice_en_que_dia_se_cruza(self):
        for opciones in ({}, {'partidas': 2}):
            salida = StringIO()
            call_command('simular', radio=3, cada=8.0, dias=28.0, stdout=salida, **opciones)
            self.assertRegex(salida.getvalue(), r'aire respirable.*día +\d')


class InvernaderoTests(SimpleTestCase):

    def invernaderos(self, partida):
        return [
            p for p in partida.parcelas.values()
            if p.blueprint is not None and p.blueprint.key == 'invernadero']

    def test_lo_construye_solo_despues_de_cruzar_el_umbral(self):
        partida = simulador.Partida(semilla=1, radio=2)
        for celda in ((1, 1), (-1, 1), (1, -1), (-1, -1), (0, 2), (2, 0)):
            partida._anexionar(*celda)
        solar = partida._anexionar(2, 2)
        solar.blueprint, solar.level = partida.planos['solar'], 1
        partida._cambio()

        def terraformar():
            # Con dinero de sobra y la cuadrilla libre cada vez.
            for _ in range(20):
                partida.cartera.money = Decimal('100000')
                if not partida._terraformar():
                    return
                for parcela in list(partida.obras()):
                    simulador.construccion.terminar(parcela)
                partida._cambio()

        terraformar()
        self.assertEqual(self.invernaderos(partida), [])

        partida.planeta.presion = Decimal('6')
        terraformar()
        self.assertEqual(len(self.invernaderos(partida)), 1)


class PuertoTests(SimpleTestCase):

    def preparada(self, plantas):
        """Una colonia con luz, renta y sitio, con el umbral de las primeras plantas o sin él."""
        partida = simulador.Partida(semilla=1, radio=6, cada=8)
        celdas = [(x, y) for x in range(-3, 4) for y in range(-3, 4)
                  if (x, y) not in partida.parcelas and (x, y) != tuple(settings.GAME_ORIGIN)]
        for celda in celdas:
            partida._anexionar(*celda)
        libres = [p for p in partida.libres() if partida.yacimiento(p) is None]
        for parcela, clave, nivel in zip(libres, ('solar', 'banco', 'piezas'), (5, 1, 1)):
            parcela.blueprint, parcela.level = partida.planos[clave], nivel
        if plantas:
            minimos = planeta.todos_los_umbrales()['primeras_plantas']['minimos']
            for parametro, valor in minimos.items():
                setattr(partida.planeta, parametro, Decimal(valor))
        partida.cartera.money = Decimal('100000')
        partida._cambio()
        return partida

    def puertos(self, partida):
        return [p for p in partida.parcelas.values() if p.blueprint_id == simulador.PUERTO]

    def jugar(self, partida, sesiones=30):
        """Comprar cada ocho horas, sin conquistar ni terraformar: solo el Puerto."""
        for _ in range(sesiones):
            partida.cartera.money = Decimal('100000')
            while partida._puerto():
                pass
            partida._correr_hasta(partida.now + timedelta(hours=8))

    def test_con_las_primeras_plantas_lo_termina_y_apunta_su_hora(self):
        partida = self.preparada(plantas=True)

        self.jugar(partida)

        (puerto,) = self.puertos(partida)
        self.assertEqual(puerto.level, 1)
        # Antes hay que juntar las reservas: perforadoras y, como no caben, una nave de acopio.
        claves = [p.blueprint_id for p in partida.parcelas.values()]
        self.assertEqual(claves.count(simulador.PERFORADORA), len(simulador.reservas.CLASES))
        self.assertEqual(claves.count(simulador.ACOPIO), 1)
        self.assertGreater(partida.resultado.puerto, 8 * 3600)
        self.assertLessEqual(partida.resultado.puerto, partida._segundos())

    def test_la_hora_es_la_de_terminar_la_obra_y_no_la_de_empezarla(self):
        partida = self.preparada(plantas=True)
        coste = partida.planos[simulador.PUERTO].cost_at(0)
        for clase in simulador.reservas.CLASES:
            setattr(partida.planeta, clase, Decimal(coste[clase]))

        self.assertTrue(partida._puerto())
        (puerto,) = self.puertos(partida)
        termina = int((puerto.ready_at - simulador.INICIO).total_seconds())
        self.assertIsNone(partida.resultado.puerto)
        partida._correr_hasta(partida.now + timedelta(days=2))

        self.assertEqual(partida.resultado.puerto, termina)

    def test_sin_las_primeras_plantas_no_lo_construye(self):
        partida = self.preparada(plantas=False)

        self.jugar(partida)

        self.assertEqual(self.puertos(partida), [])
        self.assertIsNone(partida.resultado.puerto)

    def test_el_resumen_solo_cuenta_las_partidas_que_lo_terminan(self):
        con = simulador.Resultado(1, 3, puerto=7200, completada=True)
        sin = simulador.Resultado(2, 3, completada=True)

        self.assertEqual(
            simulador.resumir([con, sin])['puerto'],
            {'partidas': 1, 'mediana': 2, 'minimo': 2, 'maximo': 2})

    def test_la_salida_de_texto_dice_el_puerto(self):
        for opciones in ({}, {'partidas': 2}):
            salida = StringIO()
            call_command('simular', radio=1, stdout=salida, **opciones)
            self.assertIn('puerto', salida.getvalue())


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
            {'radio', 'partidas', 'semillas', 'umbrales', 'anillos', 'chasis', 'sin_decisiones',
             'atascadas', 'reservas', 'poblacion', 'tramos', 'puerto',
             'conquista', 'obras_de_planeta'})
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
