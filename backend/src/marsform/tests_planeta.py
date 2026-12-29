"""Los parámetros del planeta: el motor, la partida y la API."""
import json
import tempfile
from dataclasses import dataclass, replace
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from django.contrib.auth.models import User
from django.test import SimpleTestCase, TestCase, override_settings
from django.utils import timezone as reloj
from rest_framework_simplejwt.tokens import RefreshToken

from . import catalogo, terrain
from .bootstrap import bootstrap_colony
from .models import BuildingBlueprint, Parcel, Planeta, Player
from .motor import construccion, planeta, planos
from .serializers import serialize_planet

AHORA = datetime(2027, 1, 1, tzinfo=timezone.utc)
HORA = timedelta(hours=1)


def estado(**valores):
    return SimpleNamespace(**{
        **planeta.iniciales(), 'cuerpo': planeta.MARTE, 'avanzado_en': AHORA, **valores})


def plano(key, **aporte):
    """Un plano del catálogo al que se le pone este aporte."""
    return replace(planos.leer()[key], aporte_planeta=aporte)


@dataclass
class Parcela:
    blueprint: object
    level: int = 1
    pending_level: int = 0
    ready_at: datetime = None
    x: int = 0
    y: int = 0

    @property
    def blueprint_id(self):
        return self.blueprint.key


def avanzar(mundo, parcelas, hasta, luz=Decimal('1')):
    aportes = planeta.aportes(
        parcelas, mundo.avanzado_en, hasta, origin_power=luz, origin_parts=Decimal('1'))
    return planeta.avanzar(mundo, aportes, hasta)


def sin_perdidas(test):
    """Quitar la fuga y la evaporación en este test: comprueba lo que suma, con cifras exactas."""
    parche = mock.patch.dict(planeta.CUERPOS[planeta.MARTE], perdidas={})
    parche.start()
    test.addCleanup(parche.stop)


class MotorDelPlanetaTests(SimpleTestCase):

    def setUp(self):
        sin_perdidas(self)

    def test_dos_avances_cortos_dan_lo_mismo_que_uno_largo(self):
        # Con una obra que termina dentro del primer tramo corto, y un reparto que no sale exacto.
        parcelas = [
            Parcela(plano('solar', presion='0.7', temperatura='1.3')),
            Parcela(plano('solar', presion='1.1'), level=0, pending_level=1,
                    ready_at=AHORA + timedelta(seconds=1000), x=3),
        ]
        largo, corto = estado(), estado()

        avanzar(largo, parcelas, AHORA + HORA)
        avanzar(corto, parcelas, AHORA + timedelta(seconds=1234))
        avanzar(corto, parcelas, AHORA + HORA)

        self.assertAlmostEqual(corto.presion, largo.presion, places=8)
        self.assertAlmostEqual(corto.temperatura, largo.temperatura, places=8)
        self.assertEqual(corto.avanzado_en, largo.avanzado_en)

    def test_un_edificio_en_obra_no_aporta(self):
        mundo = estado()
        obra = Parcela(plano('solar', presion='1'), level=0, pending_level=1,
                       ready_at=AHORA + 2 * HORA)
        avanzar(mundo, [obra], AHORA + HORA)
        self.assertEqual(mundo.presion, Decimal('0.6'))

    def test_el_que_termina_a_mitad_aporta_desde_que_termina(self):
        mundo = estado()
        obra = Parcela(plano('solar', presion='2'), level=0, pending_level=1,
                       ready_at=AHORA + HORA / 4)
        avanzar(mundo, [obra], AHORA + HORA)
        self.assertEqual(mundo.presion, Decimal('2.1'))

    def test_subiendo_de_nivel_aporta_lo_de_antes_hasta_que_termina(self):
        mundo = estado()
        obra = Parcela(plano('solar', presion='1'), level=1, pending_level=2,
                       ready_at=AHORA + HORA)
        avanzar(mundo, [obra], AHORA + 2 * HORA)
        # Una hora a nivel 1 y otra a nivel 2, que rinde 1,75 veces más.
        self.assertEqual(mundo.presion, Decimal('0.6') + 1 + Decimal('1.75'))

    def test_un_edificio_silenciado_no_aporta(self):
        mundo = estado()
        planeta.avanzar(
            mundo, [planeta.Aporte({'presion': Decimal('1')}, silenciado=True)], AHORA + HORA)
        self.assertEqual(mundo.presion, Decimal('0.6'))

    def test_el_que_no_se_sostiene_calla_hasta_que_hay_con_que(self):
        # La fábrica de piezas come luz: sin reactor no se sostiene hasta que termina la placa.
        fabrica = Parcela(plano('piezas', presion='1'))
        placa = Parcela(plano('solar'), level=0, pending_level=1,
                        ready_at=AHORA + HORA / 2, x=3)
        mundo = estado()
        avanzar(mundo, [fabrica, placa], AHORA + HORA, luz=Decimal('0'))
        self.assertEqual(mundo.presion, Decimal('1.1'))

    def test_el_umbral_se_marca_al_alcanzar_el_minimo(self):
        parcelas = [Parcela(plano('solar', presion='0.2'))]
        mundo = estado()

        casi = avanzar(mundo, parcelas, AHORA + HORA - timedelta(seconds=1))
        self.assertEqual(casi, [])
        justo = avanzar(mundo, parcelas, AHORA + HORA)
        self.assertEqual(mundo.presion, Decimal('0.8'))
        self.assertEqual([umbral['key'] for umbral in justo], ['agua_liquida'])

    def test_sin_ningun_umbral_no_se_pasa_de_explanada(self):
        self.assertEqual(planeta.tope_de_etapa(estado()), 1)

    def test_con_agua_liquida_no_se_pasa_de_suelo_humedo(self):
        mundo = estado(presion=Decimal('0.8'))
        self.assertEqual(planeta.tope_de_etapa(mundo), 2)

    def test_las_primeras_plantas_piden_temperatura_y_agua_y_dejan_llegar_a_verde(self):
        solo_calor = estado(temperatura=Decimal('-46'))
        solo_agua = estado(agua=Decimal('14'))
        for mundo in (solo_calor, solo_agua):
            self.assertEqual(planeta.cruzados(mundo), [])
        ambos = estado(temperatura=Decimal('-46'), agua=Decimal('14'))
        self.assertEqual(
            [umbral['key'] for umbral in planeta.cruzados(ambos)], ['primeras_plantas'])
        self.assertEqual(planeta.tope_de_etapa(ambos), 4)

    def test_el_aire_respirable_pide_oxigeno_y_presion(self):
        minimos = next(
            u['minimos'] for u in planeta.CUERPOS[planeta.MARTE]['umbrales'] if u['key'] == 'aire_respirable')
        self.assertEqual(set(minimos), {'oxigeno', 'presion'})

        def respirable(**valores):
            return 'aire_respirable' in [u['key'] for u in planeta.cruzados(estado(**valores))]

        self.assertFalse(respirable(oxigeno=minimos['oxigeno']))
        self.assertFalse(respirable(presion=minimos['presion']))
        self.assertTrue(respirable(**minimos))

    def test_los_umbrales_hablan_de_parametros_que_existen(self):
        self.assertEqual(planeta.PARAMETROS, ('temperatura', 'presion', 'oxigeno', 'agua'))
        for umbral in planeta.CUERPOS[planeta.MARTE]['umbrales']:
            self.assertLessEqual(set(umbral['minimos']), set(planeta.PARAMETROS))


class TormentasTests(SimpleTestCase):
    SEMILLA = 7
    MES = AHORA + timedelta(days=30)

    def setUp(self):
        sin_perdidas(self)

    def calefactor(self):
        return [planeta.Aporte({'temperatura': Decimal('1.3'), 'presion': Decimal('1')})]

    def primera(self):
        return planeta.tormentas(self.SEMILLA, AHORA, self.MES)[0]

    def test_con_la_misma_semilla_salen_las_mismas_tormentas(self):
        unas = planeta.tormentas(self.SEMILLA, AHORA, self.MES)
        self.assertEqual(unas, planeta.tormentas(self.SEMILLA, AHORA, self.MES))
        self.assertNotEqual(unas, planeta.tormentas(self.SEMILLA + 1, AHORA, self.MES))
        # Pedidas por trozos son las mismas.
        medio = AHORA + timedelta(days=13, hours=5)
        a_trozos = (planeta.tormentas(self.SEMILLA, AHORA, medio)
                    + planeta.tormentas(self.SEMILLA, medio, self.MES))
        self.assertEqual(sorted(set(a_trozos)), unas)

    def test_hay_una_de_seis_horas_cada_setenta_y_dos(self):
        ventana = 72 * HORA
        desde = planeta.EPOCA + 1000 * ventana
        for numero in range(50):
            principio = desde + numero * ventana
            (empieza, acaba), = planeta.tormentas(self.SEMILLA, principio, principio + ventana)
            self.assertEqual(acaba - empieza, 6 * HORA)
            self.assertTrue(principio <= empieza and acaba <= principio + ventana)

    def test_mientras_dura_la_temperatura_sube_a_la_mitad_y_lo_demas_igual(self):
        empieza, acaba = self.primera()
        mundo = estado(avanzado_en=empieza - HORA)
        planeta.avanzar(mundo, self.calefactor(), acaba + HORA, semilla=self.SEMILLA)
        # Dos horas enteras y seis a la mitad.
        self.assertEqual(mundo.temperatura, Decimal('-60') + Decimal('1.3') * 5)
        self.assertEqual(mundo.presion, Decimal('0.6') + 8)

    def test_de_una_vez_o_en_muchos_pasos_da_lo_mismo(self):
        fin = AHORA + timedelta(days=10)
        de_una, a_pasos = estado(), estado()
        planeta.avanzar(de_una, self.calefactor(), fin, semilla=self.SEMILLA)
        while a_pasos.avanzado_en < fin:
            planeta.avanzar(
                a_pasos, self.calefactor(),
                min(fin, a_pasos.avanzado_en + timedelta(seconds=4321)), semilla=self.SEMILLA)
        self.assertAlmostEqual(a_pasos.temperatura, de_una.temperatura, places=7)
        self.assertAlmostEqual(a_pasos.presion, de_una.presion, places=7)
        # Y ha habido tormentas de por medio.
        self.assertLess(de_una.temperatura, Decimal('-60') + Decimal('1.3') * 240)

    def test_la_temperatura_nunca_baja_por_una_tormenta(self):
        empieza, acaba = self.primera()
        for por_hora in ('0', '1.3', '-1'):
            mundo = estado(avanzado_en=empieza)
            aportes = [planeta.Aporte({'temperatura': Decimal(por_hora)})]
            planeta.avanzar(mundo, aportes, acaba, semilla=self.SEMILLA)
            # La tormenta solo frena lo que sube.
            esperado = Decimal(por_hora) * (3 if Decimal(por_hora) > 0 else 6)
            self.assertEqual(mundo.temperatura, Decimal('-60') + esperado)
            if Decimal(por_hora) >= 0:
                self.assertGreaterEqual(mundo.temperatura, Decimal('-60'))

    def test_el_ritmo_sale_frenado_solo_mientras_dura(self):
        empieza, acaba = self.primera()
        parcelas = [Parcela(plano('solar', temperatura='2', agua='2'))]

        def ritmo(cuando):
            total = planeta.ritmo(
                estado(), parcelas, cuando, origin_power=Decimal('1'), origin_parts=Decimal('1'),
                semilla=self.SEMILLA)
            return total['temperatura'], total['agua']

        self.assertEqual(ritmo(empieza - timedelta(seconds=1)), (2, 2))
        self.assertEqual(ritmo(empieza), (1, 2))
        self.assertEqual(ritmo(acaba), (2, 2))

    def test_ceniza_no_tiene_tormentas(self):
        self.assertEqual(planeta.tormentas(self.SEMILLA, AHORA, self.MES, 'ceniza'), [])
        mundo = SimpleNamespace(**{
            **planeta.iniciales('ceniza'), 'cuerpo': 'ceniza', 'avanzado_en': AHORA})
        planeta.avanzar(mundo, self.calefactor(), self.MES, semilla=self.SEMILLA)
        self.assertEqual(
            mundo.temperatura, planeta.iniciales('ceniza')['temperatura'] + Decimal('1.3') * 720)


class PerdidasTests(SimpleTestCase):
    """La fuga y la evaporación, con las cifras redondas de `PERDIDAS`."""

    PERDIDAS = {
        'presion': {'name': 'Fuga', 'por_hora': Decimal('0.5'), 'suelo': Decimal('0.6')},
        'agua': {'name': 'Evaporación', 'por_hora': Decimal('0.25'), 'suelo': Decimal('0'),
                 'bajo_temperatura': Decimal('-50')},
    }

    def setUp(self):
        parche = mock.patch.dict(planeta.CUERPOS[planeta.MARTE], perdidas=self.PERDIDAS)
        parche.start()
        self.addCleanup(parche.stop)

    def pasan(self, mundo, horas, **por_hora):
        aportes = [planeta.Aporte({k: Decimal(v) for k, v in por_hora.items()})]
        planeta.avanzar(mundo, aportes, mundo.avanzado_en + horas * HORA)
        return mundo

    def neto(self, mundo, **por_hora):
        parcelas = [Parcela(plano('solar', **por_hora))] if por_hora else []
        return planeta.balance(
            mundo, parcelas, AHORA, origin_power=Decimal('1'), origin_parts=Decimal('1'))

    def test_la_presion_baja_sin_extractores(self):
        mundo = estado(presion=Decimal('5'))
        planeta.avanzar(mundo, [], AHORA + 2 * HORA)
        self.assertEqual(mundo.presion, Decimal('4'))
        self.assertEqual(mundo.avanzado_en, AHORA + 2 * HORA)

    def test_no_baja_del_suelo_del_catalogo(self):
        mundo = self.pasan(estado(presion=Decimal('0.75')), 100)
        self.assertEqual(mundo.presion, Decimal('0.6'))
        # Y con menos de lo que se pierde subiendo, se queda ahí.
        self.assertEqual(self.pasan(mundo, 10, presion='0.2').presion, Decimal('0.6'))
        self.assertEqual(self.pasan(mundo, 10, presion='0.7').presion, Decimal('2.6'))

    def test_por_debajo_del_suelo_no_se_pierde_nada(self):
        mundo = self.pasan(estado(presion=Decimal('0.1')), 1, presion='0.2')
        self.assertEqual(mundo.presion, Decimal('0.3'))

    def test_un_umbral_cruzado_no_se_pierde(self):
        mundo = self.pasan(estado(presion=Decimal('20')), 100)
        self.assertEqual(mundo.presion, Decimal('18'))
        mundo = self.pasan(estado(presion=Decimal('17')), 100)
        self.assertEqual(mundo.presion, Decimal('1.5'))

    def test_el_umbral_que_se_cruza_a_mitad_tambien_queda(self):
        mundo = self.pasan(estado(), 2, presion='0.7')
        self.assertEqual(mundo.presion, Decimal('1'))
        self.assertEqual(self.pasan(mundo, 100).presion, Decimal('0.8'))

    def test_el_agua_solo_se_evapora_con_frio(self):
        frio = self.pasan(estado(agua=Decimal('10')), 4)
        self.assertEqual(frio.agua, Decimal('9'))
        for temperatura in ('-50', '-20'):
            templado = estado(agua=Decimal('10'), temperatura=Decimal(temperatura))
            self.assertEqual(self.pasan(templado, 4).agua, Decimal('10'), temperatura)

    def test_la_evaporacion_para_en_cuanto_deja_de_hacer_frio(self):
        # A 2 °C por hora, de -54 a -50 son dos horas.
        mundo = self.pasan(
            estado(agua=Decimal('10'), temperatura=Decimal('-54')), 10, temperatura='2')
        self.assertEqual(mundo.agua, Decimal('9.5'))

    def test_el_suelo_del_agua_llega_con_la_temperatura(self):
        # Las primeras plantas piden -46 y 14: con el calor, el agua que queda ya no se pierde.
        with mock.patch.dict(self.PERDIDAS['agua'], bajo_temperatura=Decimal('0')):
            con_agua = estado(agua=Decimal('15'), temperatura=Decimal('-47'))
            self.pasan(con_agua, 100, temperatura='1')
            self.assertEqual(con_agua.agua, Decimal('14'))
            tarde = estado(agua=Decimal('14'), temperatura=Decimal('-47'))
            self.pasan(tarde, 4, temperatura='1')
            self.assertEqual(tarde.agua, Decimal('13'))

    def test_de_una_vez_o_a_trozos_da_lo_mismo(self):
        # Por el camino: deja de hacer frío, se toca el suelo, termina una obra y hay tormentas.
        parcelas = [
            Parcela(plano('solar', temperatura='0.3')),
            Parcela(plano('solar', agua='0.9'), level=0, pending_level=1,
                    ready_at=AHORA + 30 * HORA, x=3),
        ]
        fin = AHORA + timedelta(days=5)
        salida = {'presion': Decimal('9'), 'agua': Decimal('3')}
        de_una, a_trozos = estado(**salida), estado(**salida)

        def hasta(mundo, cuando):
            aportes = planeta.aportes(
                parcelas, mundo.avanzado_en, cuando,
                origin_power=Decimal('1'), origin_parts=Decimal('1'))
            planeta.avanzar(mundo, aportes, cuando, semilla=7)

        hasta(de_una, fin)
        while a_trozos.avanzado_en < fin:
            hasta(a_trozos, min(fin, a_trozos.avanzado_en + timedelta(seconds=4321)))

        for key in planeta.PARAMETROS:
            self.assertAlmostEqual(getattr(a_trozos, key), getattr(de_una, key), places=7, msg=key)
        self.assertEqual(de_una.presion, Decimal('1.5'))
        self.assertGreater(de_una.temperatura, Decimal('-50'))
        self.assertGreater(de_una.agua, Decimal('3'))

    def test_el_ritmo_da_el_neto_y_lo_que_resta(self):
        netos, restas = self.neto(estado(presion=Decimal('5')), presion='2')
        self.assertEqual((netos['presion'], restas['presion']), (Decimal('1.5'), Decimal('0.5')))
        netos, restas = self.neto(estado(presion=Decimal('5'), agua=Decimal('1')))
        self.assertEqual((netos['presion'], netos['agua']), (Decimal('-0.5'), Decimal('-0.25')))

    def test_en_el_suelo_solo_resta_lo_que_se_sube(self):
        netos, restas = self.neto(estado())
        self.assertEqual((netos['presion'], restas), (0, {}))
        netos, restas = self.neto(estado(), presion='0.2')
        self.assertEqual((netos['presion'], restas), (0, {'presion': Decimal('0.2')}))

    def test_sin_frio_el_ritmo_no_resta_agua(self):
        netos, restas = self.neto(estado(agua=Decimal('1'), temperatura=Decimal('-20')))
        self.assertEqual(netos['agua'], 0)
        self.assertNotIn('agua', restas)


def cuerpo_de_prueba(key, *, presion, minimo, tope, tope_del_umbral):
    """Una entrada de catálogo inventada, con un solo umbral de presión."""
    iniciales = {'temperatura': '-10', 'presion': presion, 'oxigeno': '1', 'agua': '2'}
    return {
        'key': key, 'name': key.title(), 'radio': 5,
        'parametros': [
            {'key': clave, 'name': clave, 'unidad': 'u', 'inicial': valor}
            for clave, valor in iniciales.items()
        ],
        'tope_de_etapa': tope,
        'umbrales': [{
            'key': f'umbral_de_{key}', 'name': f'Umbral de {key}', 'minimos': {'presion': minimo},
            'tope_de_etapa': tope_del_umbral, 'efecto': {'duracion_averias': '0.5'},
        }],
    }


def leer_cuerpos(*cuerpos):
    with tempfile.TemporaryDirectory() as directorio:
        ruta = Path(directorio) / 'planeta.json'
        ruta.write_text(json.dumps(cuerpos), encoding='utf-8')
        return planeta.leer(ruta)


UNO = cuerpo_de_prueba('uno', presion='3', minimo='5', tope=1, tope_del_umbral=2)
DOS = cuerpo_de_prueba('dos', presion='7', minimo='10', tope=3, tope_del_umbral=4)


class CuerposTests(SimpleTestCase):

    def setUp(self):
        parche = mock.patch.object(planeta, 'CUERPOS', leer_cuerpos(UNO, DOS))
        parche.start()
        self.addCleanup(parche.stop)

    def mundo(self, cuerpo, **valores):
        return SimpleNamespace(**{**planeta.iniciales(cuerpo), 'cuerpo': cuerpo, **valores})

    def test_cada_estado_usa_las_reglas_de_su_cuerpo(self):
        uno, dos = self.mundo('uno'), self.mundo('dos')
        self.assertEqual((uno.presion, dos.presion), (Decimal('3'), Decimal('7')))
        self.assertEqual([planeta.cruzados(uno), planeta.cruzados(dos)], [[], []])
        self.assertEqual((planeta.tope_de_etapa(uno), planeta.tope_de_etapa(dos)), (1, 3))

        # Con 8 de presión, uno ha cruzado su umbral y dos todavía no.
        uno, dos = (self.mundo(c, presion=Decimal('8')) for c in ('uno', 'dos'))
        self.assertEqual([u['key'] for u in planeta.cruzados(uno)], ['umbral_de_uno'])
        self.assertEqual(planeta.cruzados(dos), [])
        self.assertEqual((planeta.tope_de_etapa(uno), planeta.tope_de_etapa(dos)), (2, 3))
        self.assertEqual(
            (planeta.factor_averias(uno), planeta.factor_averias(dos)), (Decimal('0.5'), 1))

        dos.presion = Decimal('10')
        self.assertEqual([u['key'] for u in planeta.cruzados(dos)], ['umbral_de_dos'])
        self.assertEqual(planeta.tope_de_etapa(dos), 4)

    def test_no_se_admite_un_cuerpo_sin_un_radio_entero_desde_1(self):
        sin_radio = {clave: valor for clave, valor in UNO.items() if clave != 'radio'}
        for cojo in (sin_radio, *({**UNO, 'radio': radio} for radio in (0, '10', 2.5))):
            with self.subTest(cojo.get('radio')), self.assertRaisesMessage(ValueError, 'radio'):
                leer_cuerpos(cojo)

    def test_no_se_admiten_tormentas_sin_sentido(self):
        buena = {'cada_horas': 72, 'duran_horas': 6, 'temperatura': '0.5'}
        for cambio in ({'duran_horas': 72}, {'cada_horas': '72'}, {'temperatura': '-0.5'}):
            with self.subTest(cambio), self.assertRaisesMessage(ValueError, 'tormentas'):
                leer_cuerpos({**UNO, 'tormentas': {**buena, **cambio}})

    def test_no_se_admiten_perdidas_sin_sentido(self):
        fuga = {'name': 'Fuga', 'por_hora': '0.1', 'suelo': '0'}
        sin_suelo = {'name': 'Fuga', 'por_hora': '0.1'}
        for perdidas in ({'temperatura': fuga}, {'presio': fuga}, {'presion': sin_suelo},
                         {'presion': {**fuga, 'por_hora': '-1'}}):
            with self.subTest(perdidas), self.assertRaisesMessage(ValueError, 'perdidas'):
                leer_cuerpos({**UNO, 'perdidas': perdidas})

    def test_no_se_admiten_dos_cuerpos_con_la_misma_key(self):
        with self.assertRaisesMessage(ValueError, 'repetida'):
            leer_cuerpos(UNO, UNO)

    def test_no_se_admite_un_cuerpo_al_que_le_falta_un_parametro(self):
        for clave in planeta.PARAMETROS:
            cojo = {**UNO, 'parametros': [p for p in UNO['parametros'] if p['key'] != clave]}
            with self.subTest(clave), self.assertRaisesMessage(ValueError, 'cada parámetro'):
                leer_cuerpos(cojo)


class CatalogoDeCuerposTests(SimpleTestCase):
    """Los cuerpos tal como vienen en `catalogo/planeta.json`."""

    def test_estan_marte_y_la_luna(self):
        self.assertEqual(list(planeta.CUERPOS), ['marte', 'ceniza'])

    def test_la_luna_empieza_sin_aire_ni_agua_y_sin_umbrales(self):
        iniciales = planeta.iniciales('ceniza')
        self.assertEqual(
            [iniciales[clave] for clave in ('presion', 'oxigeno', 'agua')], [0, 0, 0])
        self.assertLess(iniciales['temperatura'], planeta.iniciales()['temperatura'])
        luna = planeta.CUERPOS['ceniza']
        self.assertEqual((luna['tope_de_etapa'], luna['umbrales']), (1, []))

    def test_marte_conserva_su_radio_y_sus_umbrales(self):
        marte = planeta.CUERPOS[planeta.MARTE]
        self.assertEqual(marte['radio'], 20)
        self.assertEqual(terrain.world_radius(), 20)
        self.assertEqual(
            [umbral['key'] for umbral in marte['umbrales']],
            ['agua_liquida', 'primera_escarcha', 'aire_denso', 'primeras_plantas', 'aire_respirable'])

    def test_los_limites_de_la_luna_son_los_de_su_radio(self):
        self.assertEqual(terrain.world_radius('ceniza'), 10)
        self.assertEqual(terrain.world_cells('ceniza'), 21 * 21)
        self.assertTrue(terrain.in_world(10, -10, 'ceniza'))
        self.assertFalse(terrain.in_world(11, 0, 'ceniza'))
        self.assertFalse(terrain.in_world(0, -11, 'ceniza'))
        # Sin decir el cuerpo, es Marte.
        self.assertTrue(terrain.in_world(11, 0))

    @override_settings(GAME_WORLD_RADIUS=7)
    def test_el_ajuste_del_radio_manda_en_marte_y_no_en_la_luna(self):
        self.assertEqual((terrain.world_radius(), terrain.world_radius('ceniza')), (7, 10))
        self.assertFalse(terrain.in_world(8, 0))
        self.assertTrue(terrain.in_world(8, 0, 'ceniza'))


class CuerpoDeLaPartidaTests(TestCase):

    def test_una_partida_empieza_en_marte(self):
        partida = Player.objects.create(user=User.objects.create_user('nueva'))
        self.assertEqual(Planeta.de(partida).cuerpo, 'marte')

    def test_la_api_manda_el_valor_inicial_de_cada_parametro(self):
        partida = Player.objects.create(user=User.objects.create_user('barras'))
        Planeta.objects.create(partida=partida, cuerpo='ceniza', **planeta.iniciales('ceniza'))
        for cuerpo in ('marte', 'ceniza'):
            with self.subTest(cuerpo):
                partida.mirando = cuerpo
                visto = serialize_planet(Planeta.de(partida))
                self.assertEqual(
                    {p['key']: Decimal(p['inicial']) for p in visto['parametros']},
                    planeta.iniciales(cuerpo))

    def test_la_api_cuenta_las_reglas_del_cuerpo_del_planeta(self):
        partida = Player.objects.create(user=User.objects.create_user('lejos'))
        with mock.patch.dict(planeta.CUERPOS, leer_cuerpos(DOS)), \
                mock.patch.dict(catalogo.HISTORIA, umbral_de_dos={'titulo': 't', 'texto': 'x'}):
            Planeta.objects.create(
                partida=partida, cuerpo='dos', **{**planeta.iniciales('dos'), 'presion': 10})
            partida.mirando = 'dos'
            visto = serialize_planet(Planeta.de(partida))

        self.assertEqual([u['key'] for u in visto['umbrales']], ['umbral_de_dos'])
        self.assertEqual([m['key'] for m in visto['metas']], ['umbral_de_dos'])
        self.assertEqual(visto['tope_de_etapa'], 4)


class UmbralDelPlanoTests(SimpleTestCase):

    def levantar(self, mundo):
        return construccion.puede_levantar(
            SimpleNamespace(level=0, ready_at=None, attached_to_id=None, blueprint_id=None),
            planos.leer()['invernadero'], activas=[], obras=[], sabe=True, estado=mundo)

    def test_sin_agua_liquida_se_rechaza(self):
        for mundo in (None, estado(), estado(presion=Decimal('0.7999'))):
            rechazo = self.levantar(mundo)
            self.assertEqual(
                (rechazo.motivo, rechazo.umbral), (construccion.SIN_UMBRAL, 'agua_liquida'))

    def test_con_agua_liquida_se_levanta(self):
        self.assertIsNone(self.levantar(estado(presion=Decimal('0.8'))))


class AporteEnElCatalogoTests(TestCase):

    def cargar(self, **cambio):
        import shutil
        import tempfile
        from pathlib import Path

        with tempfile.TemporaryDirectory() as temporal:
            directorio = Path(temporal)
            shutil.copy(catalogo.DIRECTORIO / catalogo.CHASIS, directorio / catalogo.CHASIS)
            filas = catalogo.leer_json(catalogo.DIRECTORIO / catalogo.EDIFICIOS)
            filas[0].update(cambio)
            (directorio / catalogo.EDIFICIOS).write_text(json.dumps(filas), encoding='utf-8')
            catalogo.cargar(directorio)
        return BuildingBlueprint.objects.get(key=filas[0]['key'])

    def test_el_aporte_se_carga_y_si_se_quita_se_vacia(self):
        self.assertEqual(
            self.cargar(aporte_planeta={'presion': '0.5'}).aporte_planeta, {'presion': '0.5'})
        self.assertEqual(self.cargar().aporte_planeta, {})

    def test_un_umbral_que_no_existe(self):
        with self.assertRaisesMessage(catalogo.CatalogoError, 'pide_umbral solo admite'):
            self.cargar(pide_umbral='agua_liqida')

    def test_un_parametro_que_no_existe(self):
        with self.assertRaisesMessage(catalogo.CatalogoError, 'aporte_planeta solo admite'):
            self.cargar(aporte_planeta={'presio': '0.5'})


class PlanetaDeLaPartidaTests(TestCase):

    def setUp(self):
        user = User.objects.create_user(username='geologa', password='geologa123')
        self.player = Player.objects.create(user=user)
        bootstrap_colony(self.player)
        token = RefreshToken.for_user(user).access_token
        self.client.defaults['HTTP_AUTHORIZATION'] = f'Bearer {token}'

    def post(self, path, **data):
        response = self.client.post(
            f'/api/marsform/{path}', data=json.dumps(data), content_type='application/json')
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()

    def valores(self, respuesta=None):
        respuesta = respuesta or self.client.get('/api/marsform/player/').json()
        return {p['key']: p['valor'] for p in respuesta['planeta']['parametros']}

    def placa_que_terraforma(self, **campos):
        BuildingBlueprint.objects.filter(key='solar').update(aporte_planeta={'presion': '10'})
        return Parcel.objects.create(
            planeta=Planeta.de(self.player), owner=self.player, x=5, y=5,
            blueprint=BuildingBlueprint.objects.get(key='solar'), **campos)

    def retrasar(self, delta):
        mundo = Planeta.de(self.player)
        mundo.avanzado_en -= delta
        mundo.save()

    def test_la_api_da_los_cuatro_valores(self):
        respuesta = self.client.get('/api/marsform/player/').json()
        self.assertEqual(self.valores(respuesta), {
            'temperatura': '-60.0000', 'presion': '0.6000', 'oxigeno': '0.0000',
            'agua': '0.0000',
        })
        self.assertEqual(respuesta['planeta']['umbrales'], [])

    def la_suben(self):
        respuesta = self.client.get('/api/marsform/player/').json()
        return {p['key']: p['la_suben'] for p in respuesta['planeta']['parametros']}

    def test_la_api_dice_que_edificios_suben_cada_parametro(self):
        self.assertEqual(self.la_suben(), {
            'temperatura': [{'key': 'calefactor', 'name': 'Calefactor'}],
            'presion': [{'key': 'extractor', 'name': 'Extractor de gas'}],
            'oxigeno': [{'key': 'invernadero', 'name': 'Invernadero de algas',
                         'pide': 'Agua líquida'}],
            'agua': [{'key': 'condensador', 'name': 'Condensador'}],
        })

    def test_con_el_umbral_cruzado_el_edificio_ya_no_dice_que_lo_pide(self):
        mundo = Planeta.de(self.player)
        mundo.presion = Decimal('0.8')
        mundo.save()

        self.assertEqual(
            self.la_suben()['oxigeno'],
            [{'key': 'invernadero', 'name': 'Invernadero de algas'}])

    def test_el_tick_cuenta_la_obra_desde_que_termino(self):
        parcela = self.placa_que_terraforma(
            level=0, pending_level=1, ready_at=reloj.now() - HORA / 2)
        self.retrasar(HORA)

        respuesta = self.client.get('/api/marsform/player/').json()

        # Media hora a 10 por hora, más lo que tarde la petición.
        self.assertAlmostEqual(float(self.valores(respuesta)['presion']), 5.6, delta=0.1)
        parcela.refresh_from_db()
        self.assertEqual(parcela.level, 1)

    def test_la_api_da_el_neto_y_dice_que_resta(self):
        mundo = Planeta.de(self.player)
        mundo.presion = Decimal('3')
        mundo.save()

        respuesta = self.client.get('/api/marsform/player/').json()

        parametros = {p['key']: p for p in respuesta['planeta']['parametros']}
        self.assertEqual(parametros['presion']['por_hora'], '-0.0200')
        self.assertEqual(parametros['presion']['resta'], {'name': 'Fuga', 'por_hora': '0.0200'})
        self.assertNotIn('resta', parametros['agua'])

    def test_la_api_marca_el_umbral_cruzado(self):
        self.placa_que_terraforma(level=1)
        self.retrasar(HORA)
        respuesta = self.client.get('/api/marsform/player/').json()
        self.assertEqual(
            respuesta['planeta']['umbrales'], [
                {'key': 'agua_liquida', 'name': 'Agua líquida'},
                {'key': 'primera_escarcha', 'name': 'Primera escarcha'},
            ])

    def test_la_api_dice_si_hay_tormenta_y_cuanto_le_queda(self):
        # Seis días: en ellos cabe siempre una ventana entera (72 h), sea cual sea la semilla, que
        # es la clave de la partida y depende de los tests que hayan corrido antes.
        empieza, acaba = planeta.tormentas(
            Planeta.de(self.player).semilla, AHORA, AHORA + timedelta(days=6))[0]

        def tormenta(cuando):
            with mock.patch('django.utils.timezone.now', return_value=cuando):
                return serialize_planet(Planeta.de(self.player))['tormenta']

        self.assertIsNone(tormenta(empieza - HORA))
        self.assertEqual(
            tormenta(acaba - HORA), {'hasta': acaba.isoformat(), 'segundos': 3600})

    def test_la_api_da_el_tope_de_etapa(self):
        planeta_de_partida = self.client.get('/api/marsform/player/').json()['planeta']
        self.assertEqual(planeta_de_partida['tope_de_etapa'], 1)
        self.assertEqual([meta['tope_de_etapa'] for meta in planeta_de_partida['metas']], [2, 1, 1, 4, 1])

        self.placa_que_terraforma(level=1)
        self.retrasar(HORA)

        respuesta = self.client.get('/api/marsform/player/').json()
        self.assertEqual(respuesta['planeta']['tope_de_etapa'], 2)

    def test_dos_ranuras_tienen_planetas_independientes(self):
        self.placa_que_terraforma(level=1)
        self.retrasar(HORA)
        primera = self.valores()

        otra = Player.objects.create(user=self.player.user, slot=2, active=False)
        bootstrap_colony(otra)
        segunda = self.valores(self.post('games/select/', slot=2)['player'])

        self.assertEqual(segunda['presion'], '0.6000')
        self.assertGreater(Decimal(primera['presion']), Decimal('10'))
        self.assertEqual(Planeta.objects.count(), 2)

    def test_reiniciar_devuelve_el_planeta_al_principio(self):
        self.placa_que_terraforma(level=1)
        self.retrasar(HORA)
        self.valores()

        self.assertEqual(self.valores(self.post('player/reset/')['player'])['presion'], '0.6000')

    @override_settings(GAME_DEBUG_TOOLS=True)
    def test_adelantar_el_reloj_tambien_mueve_el_planeta(self):
        self.placa_que_terraforma(level=1)
        antes = Decimal(self.valores()['presion'])

        despues = self.valores(self.post('player/skip-clock/', seconds=3600)['player'])

        self.assertAlmostEqual(float(Decimal(despues['presion']) - antes), 10, delta=0.1)


# Sin subvención, que entra sola en la cartera y aquí se comparan monedas al céntimo.
@override_settings(GAME_DEBUG_TOOLS=True, GAME_STIPEND_RATE=Decimal('0'))
class TerraformadoresTests(TestCase):
    """El calefactor, el extractor y el condensador, tal como vienen en el catálogo."""

    CASOS = (('calefactor', 'temperatura'), ('extractor', 'presion'), ('condensador', 'agua'))

    def setUp(self):
        PlanetaDeLaPartidaTests.setUp(self)
        # Se comparan ritmos exactos: que no dependan de si ahora mismo hay tormenta.
        parche = mock.patch.dict(planeta.CUERPOS[planeta.MARTE], tormentas=None)
        parche.start()
        self.addCleanup(parche.stop)
        # Ni de la fuga ni de la evaporación: aquí se mira lo que sube cada edificio.
        sin_perdidas(self)

    post = PlanetaDeLaPartidaTests.post

    def solar_vacio(self):
        """Una partida nueva con dinero y un solar propio sin construir en (5, 5)."""
        self.post('player/reset/')
        Player.objects.filter(pk=self.player.pk).update(money=5000)
        Parcel.objects.create(planeta=Planeta.de(self.player), owner=self.player, x=5, y=5)

    def construir(self, key):
        return self.client.post(
            '/api/marsform/parcels/build/', data=json.dumps({'x': 5, 'y': 5, 'blueprint': key}),
            content_type='application/json')

    def parametros(self, respuesta):
        return {p['key']: p for p in respuesta['planeta']['parametros']}

    def test_cada_uno_sube_su_parametro_y_no_los_otros(self):
        for key, parametro in self.CASOS:
            with self.subTest(key):
                self.solar_vacio()
                Parcel.objects.create(
                    planeta=Planeta.de(self.player), owner=self.player, x=6, y=5, level=1,
                    blueprint=BuildingBlueprint.objects.get(key='solar'))
                respuesta = self.construir(key)
                self.assertEqual(respuesta.status_code, 200, respuesta.content)

                # Primero, que termine la obra; después, una hora de trabajo.
                antes = self.parametros(
                    self.post('player/skip-clock/', seconds=3600)['player'])
                despues = self.parametros(
                    self.post('player/skip-clock/', seconds=3600)['player'])

                sube = Decimal(BuildingBlueprint.objects.get(key=key).aporte_planeta[parametro])
                self.assertGreater(sube, 0)
                for otro in planeta.PARAMETROS:
                    esperado = sube if otro == parametro else Decimal('0')
                    self.assertEqual(Decimal(despues[otro]['por_hora']), esperado, otro)
                    self.assertAlmostEqual(
                        float(Decimal(despues[otro]['valor']) - Decimal(antes[otro]['valor'])),
                        float(esperado), delta=0.001, msg=otro)

    @override_settings(GAME_ORIGIN_POWER=Decimal('0'))
    def test_sin_energia_no_se_puede_levantar(self):
        for key, _ in self.CASOS:
            with self.subTest(key):
                self.solar_vacio()

                respuesta = self.construir(key)

                self.assertEqual(respuesta.status_code, 400)
                self.assertIn('No te da la producción', respuesta.json()['error'])

    @override_settings(GAME_ORIGIN_POWER=Decimal('0'))
    def test_el_que_se_queda_sin_energia_no_aporta(self):
        for key, parametro in self.CASOS:
            with self.subTest(key):
                self.post('player/reset/')
                Parcel.objects.create(
                    planeta=Planeta.de(self.player), owner=self.player, x=5, y=5, level=1,
                    blueprint=BuildingBlueprint.objects.get(key=key))

                respuesta = self.post('player/skip-clock/', seconds=3600)['player']

                valor = self.parametros(respuesta)[parametro]
                self.assertEqual(Decimal(valor['por_hora']), 0)
                self.assertEqual(Decimal(valor['valor']), planeta.iniciales()[parametro])

    def agua_liquida(self):
        mundo = Planeta.de(self.player)
        mundo.presion = Decimal('0.8')
        mundo.save()

    def test_el_invernadero_sin_agua_liquida_se_rechaza_sin_cobrar(self):
        self.solar_vacio()

        respuesta = self.construir('invernadero')

        self.assertEqual(respuesta.status_code, 400)
        self.assertEqual(respuesta.json()['error'], 'Necesita agua líquida')
        self.assertIsNone(Parcel.objects.get(planeta=Planeta.de(self.player), x=5, y=5).blueprint)
        self.assertEqual(Player.objects.get(pk=self.player.pk).money, 5000)

    def test_con_agua_liquida_el_invernadero_se_levanta_y_sube_el_oxigeno(self):
        self.solar_vacio()
        self.agua_liquida()
        Parcel.objects.create(
            planeta=Planeta.de(self.player), owner=self.player, x=6, y=5, level=1,
            blueprint=BuildingBlueprint.objects.get(key='solar'))

        respuesta = self.construir('invernadero')

        self.assertEqual(respuesta.status_code, 200, respuesta.content)
        antes = self.parametros(self.post('player/skip-clock/', seconds=3600)['player'])
        despues = self.parametros(self.post('player/skip-clock/', seconds=3600)['player'])
        self.assertEqual(Decimal(despues['oxigeno']['por_hora']), Decimal('0.1'))
        self.assertAlmostEqual(
            float(Decimal(despues['oxigeno']['valor']) - Decimal(antes['oxigeno']['valor'])),
            0.1, delta=0.001)

    @override_settings(GAME_ORIGIN_POWER=Decimal('0'))
    def test_un_invernadero_sin_luz_no_sube_el_oxigeno(self):
        self.post('player/reset/')
        Parcel.objects.create(
            planeta=Planeta.de(self.player), owner=self.player, x=5, y=5, level=1,
            blueprint=BuildingBlueprint.objects.get(key='invernadero'))

        respuesta = self.post('player/skip-clock/', seconds=3600)['player']

        self.assertEqual(Decimal(self.parametros(respuesta)['oxigeno']['valor']), 0)

    def test_la_api_dice_lo_que_pide_cada_umbral(self):
        respuesta = self.client.get('/api/marsform/player/').json()
        self.assertEqual(respuesta['planeta']['metas'][0], {
            'key': 'agua_liquida', 'name': 'Agua líquida', 'conseguido': False, 'tope_de_etapa': 2,
            'minimos': {'presion': '0.8'}, 'desbloquea': ['Invernadero de algas'], 'efecto': {}, 'colonos': 6,
        })
