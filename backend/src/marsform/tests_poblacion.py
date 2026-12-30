"""La población (`docs/diseno.md` §6): las viviendas, los colonos y lo que cuesta cada módulo."""
from datetime import timedelta
from decimal import Decimal

from django.contrib.auth.models import User
from django.test import SimpleTestCase, TestCase
from django.utils import timezone
from rest_framework_simplejwt.tokens import RefreshToken

from . import catalogo, simulador, support
from .models import BuildingBlueprint, Parcel, Planeta, Player
from .motor import construccion, muralla, planos, poblacion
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

    def test_los_que_trajo_la_terraformacion_no_ocupan_plaza(self):
        self.assertEqual(
            poblacion.avanzar(6, AHORA, AHORA, altas=[None], con_casa=6).colonos, 6 + PLAZAS)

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
    """Una colonia de 3×3, con la luz puesta y el centro libre."""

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

    def test_al_terminarse_el_modulo_llegan_seis(self):
        self.assertEqual(self.consultar()['poblacion']['colonos'], 0)
        self.vivienda(level=0, pending_level=1, ready_at=timezone.now() - timedelta(seconds=1))
        datos = self.consultar()
        self.assertEqual(datos['poblacion']['colonos'], PLAZAS)
        self.assertEqual(datos['poblacion']['personas'], 11 + PLAZAS)

    def test_los_colonos_con_casa_de_antes_se_quedan_y_no_quitan_sitio(self):
        Player.objects.filter(pk=self.player.pk).update(colonos=6, colonos_con_casa=6)
        self.vivienda(level=1)
        self.assertEqual(self.consultar()['poblacion']['colonos'], 6 + PLAZAS)

    def test_si_la_obra_acaba_con_el_juego_cerrado_tambien_llegan(self):
        self.consultar()
        self.player.refresh_from_db()
        Player.objects.filter(pk=self.player.pk).update(
            last_tick_at=self.player.last_tick_at - timedelta(hours=30))
        self.vivienda(level=0, pending_level=1, ready_at=timezone.now() - timedelta(hours=13))
        self.assertEqual(self.consultar()['poblacion']['colonos'], PLAZAS)

    def test_con_tres_modulos_hay_un_mecanico(self):
        for x in (4, 5, 6):
            self.vivienda(x, 5, level=1)
        datos = self.consultar()
        self.assertEqual(datos['poblacion']['colonos'], 3 * PLAZAS)
        self.assertEqual((datos['poblacion']['mecanicos'], datos['reparacion']), (1, 10))

    def test_el_siguiente_modulo_cuesta_mas_tambien_con_el_anterior_en_obra(self):
        self.assertEqual(self.consultar()['poblacion']['precio_modulo']['money'], '1200')
        antes = self.dinero()
        respuesta = self.pedir('build', x=5, y=5, blueprint=poblacion.VIVIENDA)
        self.assertEqual(respuesta.status_code, 200, respuesta.json())
        self.assertAlmostEqual(antes - self.dinero(), 1200, delta=5)
        self.assertEqual(respuesta.json()['player']['poblacion']['precio_modulo']['money'], '1800')

    def test_el_segundo_y_el_tercero_se_pagan_mas_caros_que_el_primero(self):
        Player.objects.filter(pk=self.player.pk).update(colonos=30)
        pagado = []
        for x in (4, 5, 6):
            antes = self.dinero()
            respuesta = self.pedir('build', x=x, y=5, blueprint=poblacion.VIVIENDA)
            self.assertEqual(respuesta.status_code, 200, respuesta.json())
            pagado.append(antes - self.dinero())
        for cuanto, esperado in zip(pagado, (1200, 1800, 2700)):
            self.assertAlmostEqual(cuanto, esperado, delta=5)

    def test_los_modulos_de_otro_planeta_no_encarecen(self):
        marte = Planeta.de(self.player)
        otro = Planeta.objects.create(
            partida=self.player, cuerpo='ceniza')
        Parcel.objects.create(
            x=5, y=5, planeta=otro, owner=self.player, level=1,
            blueprint=BuildingBlueprint.objects.get(key=poblacion.VIVIENDA))
        self.assertEqual(self.player.cuerpo_actual, marte.cuerpo)
        self.assertEqual(self.player.modulos_de_vivienda(), 0)

    def test_levantar_un_modulo_trae_a_la_gente_en_la_misma_respuesta(self):
        self.consultar()
        respuesta = self.pedir('build', x=5, y=5, blueprint=poblacion.VIVIENDA)
        self.assertEqual(respuesta.status_code, 200, respuesta.json())
        self.assertEqual(respuesta.json()['player']['poblacion']['colonos'], PLAZAS)


class MecanicosTests(SimpleTestCase):

    def setUp(self):
        self.planos = planos.leer()

    def gruas(self, cuantas):
        return [ParcelaDeObra(x, 0, self.planos[support.CREW], level=1) for x in range(cuantas)]

    def test_un_mecanico_por_cada_quince_colonos(self):
        self.assertEqual(
            [poblacion.mecanicos(n) for n in (0, 14, 15, 29, 30)], [0, 0, 1, 1, 2])

    def test_las_gruas_y_los_mecanicos_acortan_las_averias_con_suelo(self):
        uno = support.factor_averias(self.gruas(1), 15)
        self.assertEqual(uno, support.GRUA_REPARA * support.MECANICO_REPARA)
        self.assertEqual(
            support.factor_averias(self.gruas(4), 900), support.SUELO_DE_AVERIA)

    def test_la_averia_dura_menos(self):
        entera = muralla.segundos_de_averia(3, reglas=catalogo.MURALLA)
        corta = muralla.segundos_de_averia(3, reglas=catalogo.MURALLA, factor=Decimal('0.5'))
        self.assertEqual(corta, round(entera / 2))


class SimuladorPoblacionTests(SimpleTestCase):

    def test_al_jugador_simulado_tambien_le_llegan(self):
        resultado = simulador.simular(1, 3)
        self.assertGreaterEqual(resultado.colonos, PLAZAS)
        self.assertIsNotNone(resultado.primer_colono)
