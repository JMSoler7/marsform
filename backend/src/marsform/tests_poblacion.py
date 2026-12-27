"""La población (`docs/diseno.md` §6): las viviendas, los colonos y lo que cuesta cada módulo."""
from datetime import timedelta
from decimal import Decimal

from django.conf import settings
from django.contrib.auth.models import User
from django.test import SimpleTestCase, TestCase
from django.utils import timezone
from rest_framework_simplejwt.tokens import RefreshToken

from . import simulador, support
from .models import BuildingBlueprint, Parcel, Planeta, Player
from .motor import construccion, planeta, planos, poblacion
from .tests_motor import ParcelaDeObra

def bloque(ancho, alto, nivel=3):
    return {(x, y): nivel for x in range(ancho) for y in range(alto)}


AHORA = timezone.now()
PLAZAS = poblacion.PLAZAS_POR_MODULO


def llegan(horas, *, altas, colonos=0):
    return poblacion.avanzar(colonos, AHORA, AHORA + timedelta(hours=horas), altas=altas)


class MotorColonosTests(SimpleTestCase):

    def test_las_cifras_del_catalogo(self):
        self.assertEqual(
            (poblacion.TRIPULACION_INICIAL, PLAZAS, poblacion.ENCARECE_POR_MODULO),
            (11, 6, Decimal('1.5')))

    def test_sin_modulos_no_llega_nadie(self):
        self.assertEqual(llegan(72, altas=[]), (0, []))

    def test_cada_modulo_en_pie_llena_sus_plazas(self):
        self.assertEqual(llegan(0, altas=[None, None]), (2 * PLAZAS, [(AHORA, PLAZAS)] * 2))

    def test_un_modulo_terminado_cuenta_desde_que_se_termino(self):
        alta = AHORA + timedelta(hours=5)
        self.assertEqual(llegan(72, altas=[alta]), (PLAZAS, [(alta, PLAZAS)]))

    def test_uno_en_obra_todavia_no_trae_a_nadie(self):
        self.assertEqual(llegan(1, altas=[AHORA + timedelta(hours=2)]), (0, []))

    def test_rehacer_un_modulo_no_duplica_gente_ni_se_va_nadie(self):
        self.assertEqual(llegan(1, colonos=PLAZAS, altas=[]), (PLAZAS, []))
        self.assertEqual(llegan(1, colonos=PLAZAS, altas=[None]), (PLAZAS, []))

    def test_con_plazas_a_medias_bajan_los_que_faltan(self):
        self.assertEqual(llegan(1, colonos=4, altas=[None]).colonos, PLAZAS)


class PrecioDelModuloTests(SimpleTestCase):

    def setUp(self):
        self.modulo = planos.leer()[poblacion.VIVIENDA]

    def precio(self, ya_hay):
        return construccion.coste_de_levantar(self.modulo, ya_hay)['money']

    def test_cada_uno_cuesta_la_mitad_mas_que_el_anterior(self):
        self.assertEqual([self.precio(n) for n in range(4)], [1200, 1800, 2700, 4050])

    def test_los_demas_edificios_no_se_encarecen(self):
        solar = planos.leer()['solar']
        self.assertEqual(construccion.coste_de_levantar(solar, 5), solar.cost_at(0))


class ApiColonosTests(TestCase):
    """Una colonia de 3×3 sin ninguna celda verde, con la luz puesta y el centro libre."""

    def setUp(self):
        user = User.objects.create_user(username='colonos', password='colonos123')
        self.player = Player.objects.create(user=user, slot=1, active=True)
        for x, y in bloque(3, 3):
            Parcel.objects.create(x=x + 4, y=y + 4, planeta=Planeta.de(self.player), owner=self.player)
        # La placa que da luz a los módulos y un taller, para que no se vuelva a aterrizar encima.
        for x, y, key, level in ((4, 4, 'solar', 3), (6, 6, 'raso', 1)):
            self.celda(x, y).update(blueprint=BuildingBlueprint.objects.get(key=key), level=level)
        Player.objects.filter(pk=self.player.pk).update(money=Decimal('100000'))
        self.auth = {'HTTP_AUTHORIZATION': f'Bearer {RefreshToken.for_user(user).access_token}'}

    def celda(self, x, y):
        return Parcel.objects.filter(planeta__partida=self.player, x=x, y=y)

    def consultar(self):
        response = self.client.get('/api/marsform/player/', **self.auth)
        self.assertEqual(response.status_code, 200)
        return response.json()

    def vivienda(self, x=5, y=5, **campos):
        self.celda(x, y).update(
            blueprint=BuildingBlueprint.objects.get(key=poblacion.VIVIENDA), **campos)

    def pedir(self, ruta, **datos):
        return self.client.post(
            f'/api/marsform/parcels/{ruta}/', datos, content_type='application/json', **self.auth)

    def dinero(self):
        return Player.objects.get(pk=self.player.pk).money

    def cruzar_agua_liquida(self):
        Planeta.objects.filter(pk=Planeta.de(self.player).pk).update(presion=Decimal('0.9'))

    def test_cruzar_agua_liquida_trae_gente_una_sola_vez(self):
        self.assertEqual(self.consultar()['poblacion']['colonos'], 0)
        self.cruzar_agua_liquida()
        for _ in range(3):
            datos = self.consultar()['poblacion']
            self.assertEqual((datos['colonos'], datos['colonos_de_umbral'], datos['plazas']), (6, 6, 0))

    def test_una_partida_que_ya_lo_tenia_cruzado_la_recibe_una_vez(self):
        self.cruzar_agua_liquida()
        self.vivienda(level=1)
        for _ in range(2):
            self.assertEqual(self.consultar()['poblacion']['colonos'], 6 + PLAZAS)

    def test_comprar_la_obra_que_cruza_el_umbral_trae_a_la_gente_en_la_misma_respuesta(self):
        self.consultar()
        Planeta.objects.filter(pk=Planeta.de(self.player).pk).update(presion=Decimal('0.79'))
        respuesta = self.client.post(
            '/api/marsform/planeta/obra/', {'parametro': 'presion'},
            content_type='application/json', **self.auth)
        self.assertEqual(respuesta.status_code, 200, respuesta.json())
        self.assertEqual(respuesta.json()['player']['poblacion']['colonos'], 6)

    def test_al_terminarse_el_modulo_llegan_seis_sin_celdas_verdes(self):
        self.assertEqual(self.consultar()['poblacion']['colonos'], 0)
        self.vivienda(level=0, pending_level=1, ready_at=timezone.now() - timedelta(seconds=1))
        datos = self.consultar()
        self.assertEqual(datos['poblacion']['colonos'], PLAZAS)
        self.assertEqual(datos['poblacion']['personas'], 11 + PLAZAS)

    def test_si_la_obra_acaba_con_el_juego_cerrado_tambien_llegan(self):
        self.consultar()
        self.player.refresh_from_db()
        Player.objects.filter(pk=self.player.pk).update(
            last_tick_at=self.player.last_tick_at - timedelta(hours=30))
        self.vivienda(level=0, pending_level=1, ready_at=timezone.now() - timedelta(hours=13))
        self.assertEqual(self.consultar()['poblacion']['colonos'], PLAZAS)

    def test_con_tres_modulos_hay_una_cuadrilla_mas(self):
        for x in (4, 5, 6):
            self.vivienda(x, 5, level=1)
        datos = self.consultar()
        self.assertEqual(datos['poblacion']['colonos'], 3 * PLAZAS)
        self.assertEqual(datos['crews'], settings.GAME_CREWS + 1)

    def test_el_siguiente_modulo_cuesta_mas_tambien_con_el_anterior_en_obra(self):
        self.assertEqual(self.consultar()['poblacion']['precio_modulo']['money'], '1200')
        antes = self.dinero()
        respuesta = self.pedir('build', x=5, y=5, blueprint=poblacion.VIVIENDA)
        self.assertEqual(respuesta.status_code, 200, respuesta.json())
        self.assertAlmostEqual(antes - self.dinero(), 1200, delta=5)
        self.assertEqual(respuesta.json()['player']['poblacion']['precio_modulo']['money'], '1800')

    def test_cancelar_devuelve_lo_que_se_pago(self):
        self.vivienda(4, 5, level=1)
        self.consultar()
        antes = self.dinero()
        self.vivienda(level=0, pending_level=1, ready_at=timezone.now() + timedelta(hours=1))
        respuesta = self.pedir('cancel', x=5, y=5)
        self.assertEqual(respuesta.status_code, 200, respuesta.json())
        self.assertAlmostEqual(self.dinero() - antes, 1800, delta=5)

    def test_el_segundo_y_el_tercero_se_pagan_mas_caros_que_el_primero(self):
        Player.objects.filter(pk=self.player.pk).update(colonos=30)  # Tres cuadrillas.
        pagado = []
        for x in (4, 5, 6):
            antes = self.dinero()
            respuesta = self.pedir('build', x=x, y=5, blueprint=poblacion.VIVIENDA)
            self.assertEqual(respuesta.status_code, 200, respuesta.json())
            pagado.append(antes - self.dinero())
        for cuanto, esperado in zip(pagado, (1200, 1800, 2700)):
            self.assertAlmostEqual(cuanto, esperado, delta=5)

    def test_cancelar_el_primero_con_otro_en_obra_devuelve_lo_que_costo_el_primero(self):
        Player.objects.filter(pk=self.player.pk).update(colonos=15)  # Dos cuadrillas.
        for x in (4, 5):
            respuesta = self.pedir('build', x=x, y=5, blueprint=poblacion.VIVIENDA)
            self.assertEqual(respuesta.status_code, 200, respuesta.json())
        for x, esperado in ((4, 1200), (5, 1800)):
            antes = self.dinero()
            respuesta = self.pedir('cancel', x=x, y=5)
            self.assertEqual(respuesta.status_code, 200, respuesta.json())
            self.assertAlmostEqual(self.dinero() - antes, esperado, delta=5)

    def test_los_modulos_de_otro_planeta_no_encarecen(self):
        marte = Planeta.de(self.player)
        otro = Planeta.objects.create(
            partida=self.player, cuerpo='ceniza', **planeta.iniciales('ceniza'))
        Parcel.objects.create(
            x=5, y=5, planeta=otro, owner=self.player, level=1,
            blueprint=BuildingBlueprint.objects.get(key=poblacion.VIVIENDA))
        self.assertEqual(self.player.cuerpo_actual, marte.cuerpo)
        self.assertEqual(self.player.modulos_de_vivienda(), 0)

    def test_acelerar_la_obra_trae_a_la_gente_en_la_misma_respuesta(self):
        self.consultar()
        self.vivienda(level=0, pending_level=1, ready_at=timezone.now() + timedelta(minutes=2))
        respuesta = self.pedir('rush', x=5, y=5)
        self.assertEqual(respuesta.status_code, 200, respuesta.json())
        self.assertEqual(respuesta.json()['player']['poblacion']['colonos'], PLAZAS)

    def test_los_colonos_dan_una_cuadrilla_mas_para_construir(self):
        Player.objects.filter(pk=self.player.pk).update(colonos=15)
        datos = self.consultar()
        self.assertEqual(datos['crews'], settings.GAME_CREWS + 1)
        self.assertEqual(
            (datos['poblacion']['cuadrillas'], datos['poblacion']['para_otra_cuadrilla']), (1, 15))

        libres = [(4, 5), (5, 5), (6, 5), (4, 6)]
        for x, y in libres[:settings.GAME_CREWS + 1]:
            respuesta = self.pedir('build', x=x, y=y, blueprint='solar')
            self.assertEqual(respuesta.status_code, 200, respuesta.json())
        x, y = libres[settings.GAME_CREWS + 1]
        respuesta = self.pedir('build', x=x, y=y, blueprint='solar')
        self.assertEqual(respuesta.status_code, 400, respuesta.json())
        self.assertEqual(len(self.player.works()), settings.GAME_CREWS + 1)


class CuadrillasDeColonosTests(SimpleTestCase):

    def setUp(self):
        self.planos = planos.leer()

    def gruas(self, cuantas):
        return [ParcelaDeObra(x, 0, self.planos[support.CREW], level=1) for x in range(cuantas)]

    def test_una_cuadrilla_por_cada_quince_sumada_a_las_de_las_gruas(self):
        for gruas in (0, 2):
            for colonos, extra in ((0, 0), (14, 0), (15, 1), (29, 1), (30, 2)):
                with self.subTest(gruas=gruas, colonos=colonos):
                    self.assertEqual(
                        support.crews(self.gruas(gruas), colonos),
                        settings.GAME_CREWS + gruas + extra)

    def test_lo_que_falta_para_la_siguiente(self):
        self.assertEqual(
            [poblacion.para_otra_cuadrilla(n) for n in (0, 14, 15, 29, 30)], [15, 1, 15, 1, 15])

    def test_el_motor_deja_abrir_la_obra_de_mas_y_rechaza_la_siguiente(self):
        solar = self.planos['solar']
        en_pie = ParcelaDeObra(9, 9, solar, level=1)
        obras = [ParcelaDeObra(x, 1) for x in range(settings.GAME_CREWS)]

        def motivos(colonos):
            levantar = construccion.puede_levantar(
                ParcelaDeObra(0, 2), solar, activas=[en_pie], obras=obras, sabe=True,
                colonos=colonos)
            subir = construccion.puede_subir(
                en_pie, activas=[en_pie], obras=obras, colonos=colonos)
            return [r and r.motivo for r in (levantar, subir)]

        self.assertEqual(motivos(14), [construccion.SIN_CUADRILLA] * 2)
        self.assertEqual(motivos(15), [None, None])
        obras.append(ParcelaDeObra(5, 1))
        self.assertEqual(motivos(15), [construccion.SIN_CUADRILLA] * 2)


class GenteDeUmbralTests(SimpleTestCase):

    def test_cada_umbral_de_marte_trae_un_grupo(self):
        self.assertEqual(
            [u['colonos'] for u in planeta.CUERPOS[planeta.MARTE]['umbrales']], [6] * 5)

    def test_solo_se_dan_los_que_faltan(self):
        umbrales = planeta.CUERPOS[planeta.MARTE]['umbrales'][:2]
        self.assertEqual(
            poblacion.de_umbrales(umbrales, {'agua_liquida': 6}), {'primera_escarcha': 6})

    def test_no_ocupan_las_plazas_de_los_modulos(self):
        self.assertEqual(
            poblacion.avanzar(6, AHORA, AHORA, altas=[None], de_umbral=6).colonos, 6 + PLAZAS)


class SimuladorPoblacionTests(SimpleTestCase):

    def test_un_umbral_trae_a_su_gente_una_sola_vez(self):
        partida = simulador.Partida(1, 3)
        umbral = planeta.CUERPOS[planeta.MARTE]['umbrales'][0]
        partida._apuntar_umbrales([umbral])
        partida._apuntar_umbrales([umbral])
        self.assertEqual(partida.colonos, umbral['colonos'])

    def test_sin_celdas_verdes_tambien_llegan(self):
        resultado = simulador.simular(1, 3)
        self.assertGreaterEqual(resultado.colonos, PLAZAS)
        self.assertIsNotNone(resultado.primer_colono)


HUERTO_GENTE = poblacion.COLONOS_POR_HUERTO
HUERTO_DA = poblacion.RACIONES_POR_HUERTO


class HuertoAtendidoTests(SimpleTestCase):

    def test_solo_cuentan_los_que_tienen_gente(self):
        for huertos, colonos, atendidos in (
                (0, 40, 0), (2, HUERTO_GENTE - 1, 0), (2, HUERTO_GENTE, 1),
                (2, 2 * HUERTO_GENTE, 2), (2, 40, 2)):
            with self.subTest(huertos=huertos, colonos=colonos):
                self.assertEqual(poblacion.huertos_atendidos(huertos, colonos), atendidos)


class ApiHuertoTests(TestCase):

    def setUp(self):
        user = User.objects.create_user(username='huerto', password='huerto123')
        self.player = Player.objects.create(user=user, slot=1, active=True)
        for x, y in bloque(3, 3):
            Parcel.objects.create(x=x + 4, y=y + 4, planeta=Planeta.de(self.player), owner=self.player)
        for x, y, key in ((4, 4, 'solar'), (6, 6, 'raso')):
            Parcel.objects.filter(planeta__partida=self.player, x=x, y=y).update(
                blueprint=BuildingBlueprint.objects.get(key=key), level=1)
        Player.objects.filter(pk=self.player.pk).update(money=Decimal('100000'))
        self.auth = {'HTTP_AUTHORIZATION': f'Bearer {RefreshToken.for_user(user).access_token}'}

    def respirable(self):
        minimos = next(
            u['minimos'] for u in planeta.CUERPOS[planeta.MARTE]['umbrales']
            if u['key'] == 'aire_respirable')
        Planeta.objects.filter(pk=Planeta.de(self.player).pk).update(**minimos)

    def construir(self):
        return self.client.post(
            '/api/marsform/parcels/build/', {'x': 5, 'y': 5, 'blueprint': poblacion.HUERTO},
            content_type='application/json', **self.auth)

    def consultar(self):
        response = self.client.get('/api/marsform/player/', **self.auth)
        self.assertEqual(response.status_code, 200)
        return response.json()

    def test_sin_aire_respirable_no_se_construye(self):
        respuesta = self.construir()
        self.assertEqual(respuesta.status_code, 400, respuesta.json())
        self.assertIsNone(Parcel.objects.get(planeta=Planeta.de(self.player), x=5, y=5).blueprint)

    def test_con_aire_respirable_se_construye(self):
        self.respirable()
        respuesta = self.construir()
        self.assertEqual(respuesta.status_code, 200, respuesta.json())
        self.assertEqual(
            Parcel.objects.get(planeta=Planeta.de(self.player), x=5, y=5).blueprint.key, poblacion.HUERTO)

    def test_la_api_cuenta_los_que_tienen_gente(self):
        Parcel.objects.filter(planeta__partida=self.player, x=5, y=5).update(
            blueprint=BuildingBlueprint.objects.get(key=poblacion.HUERTO), level=1)
        for colonos, atendidos in ((0, 0), (HUERTO_GENTE, 1)):
            with self.subTest(colonos=colonos):
                Player.objects.filter(pk=self.player.pk).update(colonos=colonos)
                datos = self.consultar()
                self.assertEqual(
                    (datos['poblacion']['huertos'], datos['poblacion']['huertos_atendidos']),
                    (1, atendidos))

    def test_la_descripcion_dice_las_cifras_del_catalogo(self):
        descripcion = BuildingBlueprint.objects.get(key=poblacion.HUERTO).description
        self.assertIn(f'{HUERTO_GENTE} hortelanos', descripcion)
        self.assertIn(f'{HUERTO_DA} raciones', descripcion)
