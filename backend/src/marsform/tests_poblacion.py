"""La población (`docs/diseno.md` §6): la comida de las celdas verdes, las viviendas y las naves."""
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
from .tests_verde import con_umbral_verde

RACIONES = poblacion.RACIONES_POR_CELDA_VERDE


def bloque(ancho, alto, nivel=3):
    return {(x, y): nivel for x in range(ancho) for y in range(alto)}


class MotorComidaTests(SimpleTestCase):

    def test_sin_celdas_verdes_no_hay_comida(self):
        self.assertEqual(poblacion.comida_producida({}, 4), 0)
        # Una celda sola no llega a verde.
        self.assertEqual(poblacion.comida_producida(bloque(1, 1), 4), 0)

    def test_cada_celda_verde_suma_lo_del_catalogo(self):
        # En un 3×3 son verdes el centro y las cuatro de los lados (cinco vecinas); en un 3×2,
        # las dos del medio.
        self.assertEqual(poblacion.comida_producida(bloque(3, 2), 4), 2 * RACIONES)
        self.assertEqual(poblacion.comida_producida(bloque(3, 3), 4), 5 * RACIONES)

    def test_lo_que_el_tope_del_planeta_deja_sin_verde_no_suma(self):
        self.assertEqual(poblacion.comida_producida(bloque(3, 3), 3), 0)


class ApiComidaTests(TestCase):

    def setUp(self):
        user = User.objects.create_user(username='comida', password='comida123')
        self.player = Player.objects.create(user=user, slot=1, active=True)
        for x, y in bloque(3, 3):
            Parcel.objects.create(x=x + 4, y=y + 4, level=3, planeta=Planeta.de(self.player), owner=self.player)
        Planeta.objects.filter(pk=Planeta.de(self.player).pk).update(presion=Decimal('30'))
        self.auth = {'HTTP_AUTHORIZATION': f'Bearer {RefreshToken.for_user(user).access_token}'}

    def comida(self):
        response = self.client.get('/api/marsform/player/', **self.auth)
        self.assertEqual(response.status_code, 200)
        return response.json()['comida']

    def test_sin_verde_no_hay_produccion(self):
        self.assertEqual(
            self.comida(), {'produccion': 0, 'consumo': 0, 'por_celda_verde': RACIONES})

    def test_con_celdas_verdes_la_api_da_produccion_y_consumo(self):
        with con_umbral_verde():
            comida = self.comida()
        self.assertEqual(comida['produccion'], 5 * RACIONES)
        self.assertEqual(comida['consumo'], 0)


AHORA = timezone.now()
NAVE = poblacion.COLONOS_POR_NAVE
VIAJE = timedelta(hours=poblacion.HORAS_ENTRE_NAVES)
PLAZAS = poblacion.PLAZAS_POR_MODULO


def naves(horas, *, altas, comida, colonos=0, proxima=None, huertos=()):
    return poblacion.avanzar(
        colonos, proxima, AHORA, AHORA + timedelta(hours=horas), altas=altas, comida=comida,
        huertos=huertos)


class MotorNavesTests(SimpleTestCase):

    def test_las_cifras_del_catalogo(self):
        self.assertEqual(
            (poblacion.TRIPULACION_INICIAL, PLAZAS, NAVE, poblacion.HORAS_ENTRE_NAVES),
            (11, 6, 2, 12))

    def test_sin_plazas_no_llega_nadie(self):
        self.assertEqual(naves(72, altas=[], comida=100), (0, None, []))

    def test_sin_comida_no_llega_nadie(self):
        self.assertEqual(naves(72, altas=[None], comida=0), (0, None, []))

    def test_con_ambas_llega_una_nave_cada_doce_horas(self):
        despues = naves(30, altas=[None], comida=100)
        self.assertEqual(despues.colonos, 2 * NAVE)
        self.assertEqual(
            despues.llegadas, [(AHORA + VIAJE, NAVE), (AHORA + 2 * VIAJE, NAVE)])
        self.assertEqual(despues.proxima_nave, AHORA + 3 * VIAJE)

    def test_no_pasa_de_las_plazas(self):
        despues = naves(240, altas=[None], comida=100)
        self.assertEqual((despues.colonos, despues.proxima_nave), (PLAZAS, None))

    def test_no_pasa_de_la_comida_y_la_ultima_nave_trae_a_los_que_caben(self):
        despues = naves(240, altas=[None], comida=3)
        self.assertEqual((despues.colonos, despues.proxima_nave), (3, None))
        self.assertEqual([llegada.colonos for llegada in despues.llegadas], [2, 1])

    def test_si_al_llegar_ya_no_caben_no_baja_nadie_ni_se_va_nadie(self):
        despues = naves(24, colonos=4, proxima=AHORA + VIAJE, altas=[], comida=0)
        self.assertEqual(despues, (4, None, []))

    def test_un_modulo_que_se_termina_a_mitad_cuenta_desde_entonces(self):
        alta = AHORA + timedelta(hours=50)
        despues = naves(72, altas=[alta], comida=100)
        self.assertEqual(despues.llegadas, [(alta + VIAJE, NAVE)])
        self.assertEqual(despues.proxima_nave, alta + 2 * VIAJE)

    def test_de_una_vez_da_lo_mismo_que_hora_a_hora(self):
        altas = [AHORA + timedelta(hours=5, minutes=20), AHORA + timedelta(hours=40)]
        colonos, proxima = 0, None
        for hora in range(72):
            colonos, proxima, _ = poblacion.avanzar(
                colonos, proxima, AHORA + timedelta(hours=hora),
                AHORA + timedelta(hours=hora + 1), altas=altas, comida=9)
        self.assertEqual((colonos, proxima), naves(72, altas=altas, comida=9)[:2])
        self.assertEqual(colonos, 9)


class ApiNavesTests(TestCase):
    """Una colonia de 3×3 con cuatro celdas verdes (las de los lados) y el centro libre."""

    def setUp(self):
        user = User.objects.create_user(username='naves', password='naves123')
        self.player = Player.objects.create(user=user, slot=1, active=True)
        for x, y in bloque(3, 3):
            Parcel.objects.create(x=x + 4, y=y + 4, level=3, planeta=Planeta.de(self.player), owner=self.player)
        # La placa que da luz al módulo y un taller, para que no se vuelva a aterrizar encima.
        for x, y, key in ((4, 4, 'solar'), (6, 6, 'raso')):
            Parcel.objects.filter(planeta__partida=self.player, x=x, y=y).update(
                blueprint=BuildingBlueprint.objects.get(key=key))
        Parcel.objects.filter(planeta__partida=self.player, x=5, y=5).update(level=0)
        Planeta.objects.filter(pk=Planeta.de(self.player).pk).update(presion=Decimal('30'))
        self.auth = {'HTTP_AUTHORIZATION': f'Bearer {RefreshToken.for_user(user).access_token}'}
        verde = con_umbral_verde()
        verde.start()
        self.addCleanup(verde.stop)

    def consultar(self):
        response = self.client.get('/api/marsform/player/', **self.auth)
        self.assertEqual(response.status_code, 200)
        return response.json()

    def vivienda(self, **campos):
        Parcel.objects.filter(planeta__partida=self.player, x=5, y=5).update(
            blueprint=BuildingBlueprint.objects.get(key=poblacion.VIVIENDA), **campos)

    def pasan(self, horas):
        """Atrasar los relojes de la colonia, como si hubieran pasado `horas`."""
        salto = timedelta(hours=horas)
        self.player.refresh_from_db()
        self.player.last_tick_at -= salto
        if self.player.proxima_nave:
            self.player.proxima_nave -= salto
        self.player.save()
        planeta = Planeta.de(self.player)
        planeta.avanzado_en -= salto
        planeta.save()

    def test_el_modulo_se_puede_construir(self):
        response = self.client.post(
            '/api/marsform/parcels/build/',
            {'x': 5, 'y': 5, 'blueprint': poblacion.VIVIENDA},
            content_type='application/json', **self.auth)
        self.assertEqual(response.status_code, 200, response.json())
        parcela = Parcel.objects.get(planeta=Planeta.de(self.player), x=5, y=5)
        self.assertEqual(parcela.blueprint.key, poblacion.VIVIENDA)

    def test_sin_modulo_no_sale_ninguna_nave_y_dice_que_faltan_plazas(self):
        self.consultar()
        self.pasan(72)
        datos = self.consultar()['poblacion']
        self.assertEqual(
            (datos['personas'], datos['plazas'], datos['proxima_nave'], datos['faltas']),
            (11, 0, None, ['plazas']))

    def test_con_modulo_sale_la_nave_llega_y_los_colonos_comen(self):
        self.vivienda(level=1)
        datos = self.consultar()
        self.assertIsNotNone(datos['poblacion']['proxima_nave'])
        self.assertEqual(datos['poblacion']['faltas'], [])
        self.pasan(13)
        datos = self.consultar()
        self.assertEqual(datos['poblacion']['personas'], 11 + NAVE)
        self.assertEqual(datos['poblacion']['plazas_libres'], PLAZAS - NAVE)
        self.assertEqual(datos['comida']['consumo'], NAVE)

    def test_tres_dias_de_ausencia_llenan_el_modulo_sin_pasarse(self):
        self.vivienda(level=1)
        self.consultar()
        self.pasan(72)
        datos = self.consultar()['poblacion']
        self.assertEqual((datos['colonos'], datos['proxima_nave']), (PLAZAS, None))

    def test_los_colonos_dan_una_cuadrilla_mas_para_construir(self):
        Player.objects.filter(pk=self.player.pk).update(colonos=15)
        datos = self.consultar()
        self.assertEqual(datos['crews'], settings.GAME_CREWS + 1)
        self.assertEqual(
            (datos['poblacion']['cuadrillas'], datos['poblacion']['para_otra_cuadrilla']), (1, 15))

        def construir(x, y):
            return self.client.post(
                '/api/marsform/parcels/build/', {'x': x, 'y': y, 'blueprint': 'solar'},
                content_type='application/json', **self.auth)

        # Tantas obras como cuadrillas de base, más la de los colonos; la siguiente, no.
        Parcel.objects.filter(planeta__partida=self.player, x__in=(4, 5), y__in=(5, 6)).update(
            level=0, blueprint=None)
        Player.objects.filter(pk=self.player.pk).update(money=Decimal('100000'))
        libres = [(4, 5), (5, 5), (4, 6), (5, 6)]
        for x, y in libres[:settings.GAME_CREWS + 1]:
            respuesta = construir(x, y)
            self.assertEqual(respuesta.status_code, 200, respuesta.json())
        respuesta = construir(*libres[settings.GAME_CREWS + 1])
        self.assertEqual(respuesta.status_code, 400, respuesta.json())
        self.assertEqual(len(self.player.works()), settings.GAME_CREWS + 1)

    def test_un_modulo_terminado_en_la_ausencia_cuenta_desde_que_se_termino(self):
        self.consultar()
        self.pasan(30)
        # La obra acabó hace 13 horas: una nave ha llegado y la siguiente está de camino.
        self.vivienda(level=0, pending_level=1, ready_at=timezone.now() - timedelta(hours=13))
        datos = self.consultar()['poblacion']
        self.assertEqual(datos['colonos'], NAVE)
        self.assertIsNotNone(datos['proxima_nave'])


class PrimerasPlantasTests(TestCase):
    """Con el catálogo tal cual: una solar de nivel 3 con cinco vecinas y un módulo de vivienda."""

    def setUp(self):
        user = User.objects.create_user(username='plantas', password='plantas123')
        self.player = Player.objects.create(user=user, slot=1, active=True)
        for x, y in bloque(3, 3):
            Parcel.objects.create(x=x + 4, y=y + 4, planeta=Planeta.de(self.player), owner=self.player)
        for x, y, key, level in (
                (4, 5, 'solar', 3), (5, 5, poblacion.VIVIENDA, 1), (6, 6, 'raso', 1)):
            Parcel.objects.filter(planeta__partida=self.player, x=x, y=y).update(
                blueprint=BuildingBlueprint.objects.get(key=key), level=level)
        self.auth = {'HTTP_AUTHORIZATION': f'Bearer {RefreshToken.for_user(user).access_token}'}

    def consultar(self, **valores):
        Planeta.objects.filter(pk=Planeta.de(self.player).pk).update(**valores)
        response = self.client.get('/api/marsform/player/', **self.auth)
        self.assertEqual(response.status_code, 200)
        return response.json()

    def test_al_cruzar_el_umbral_hay_celda_verde_comida_y_nave_en_camino(self):
        minimos = next(
            u['minimos'] for u in planeta.CUERPOS[planeta.MARTE]['umbrales'] if u['key'] == 'primeras_plantas')

        antes = self.consultar()
        self.assertEqual(antes['comida']['produccion'], 0)
        self.assertIsNone(antes['poblacion']['proxima_nave'])

        despues = self.consultar(**minimos)
        self.assertEqual(despues['etapas']['4,5'], 4)
        self.assertEqual(despues['comida']['produccion'], RACIONES)
        self.assertIsNotNone(despues['poblacion']['proxima_nave'])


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


class SimuladorPoblacionTests(SimpleTestCase):

    def test_sin_umbral_verde_no_llega_nadie(self):
        resultado = simulador.simular(1, 2)
        self.assertEqual((resultado.colonos, resultado.primer_colono), (0, None))
        self.assertNotIn(poblacion.VIVIENDA, resultado.edificios)


HUERTO_GENTE = poblacion.COLONOS_POR_HUERTO
HUERTO_DA = poblacion.RACIONES_POR_HUERTO


class MotorHuertoTests(SimpleTestCase):

    def test_solo_producen_los_que_tienen_gente(self):
        for huertos, colonos, atendidos in (
                (0, 40, 0), (2, HUERTO_GENTE - 1, 0), (2, HUERTO_GENTE, 1),
                (2, 2 * HUERTO_GENTE, 2), (2, 40, 2)):
            with self.subTest(huertos=huertos, colonos=colonos):
                self.assertEqual(
                    poblacion.comida_de_huertos(huertos, colonos), atendidos * HUERTO_DA)

    def test_con_gente_sus_raciones_dejan_venir_a_mas(self):
        # Comida verde justa para los que hay: sin huerto no sale ninguna nave.
        datos = {'altas': [None, None], 'comida': HUERTO_GENTE, 'colonos': HUERTO_GENTE}
        self.assertIsNone(naves(1, **datos).proxima_nave)
        self.assertEqual(naves(240, huertos=[None], **datos).colonos, HUERTO_GENTE + HUERTO_DA)

    def test_sin_gente_suficiente_no_suma(self):
        despues = naves(
            240, altas=[None], comida=HUERTO_GENTE - 1, colonos=HUERTO_GENTE - 1, huertos=[None])
        self.assertEqual((despues.colonos, despues.proxima_nave), (HUERTO_GENTE - 1, None))

    def test_un_huerto_terminado_a_mitad_cuenta_desde_entonces(self):
        alta = AHORA + timedelta(hours=5)
        despues = naves(
            5, altas=[None], comida=HUERTO_GENTE, colonos=HUERTO_GENTE, huertos=[alta])
        self.assertEqual(despues.proxima_nave, alta + VIAJE)

    def test_de_una_vez_da_lo_mismo_que_a_trozos(self):
        datos = {
            'altas': [None, AHORA + timedelta(hours=20), AHORA + timedelta(hours=50)],
            'huertos': [None, AHORA + timedelta(hours=31), AHORA + timedelta(hours=70)],
            'comida': HUERTO_GENTE,
        }
        entero = poblacion.avanzar(
            HUERTO_GENTE, None, AHORA, AHORA + timedelta(hours=200), **datos)
        colonos, proxima, desde, llegadas = HUERTO_GENTE, None, AHORA, []
        for hora in range(1, 201):
            hasta = AHORA + timedelta(hours=hora)
            paso = poblacion.avanzar(colonos, proxima, desde, hasta, **datos)
            colonos, proxima, desde = paso.colonos, paso.proxima_nave, hasta
            llegadas += paso.llegadas
        self.assertEqual(entero, (colonos, proxima, llegadas))
        self.assertGreater(colonos, HUERTO_GENTE)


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

    def test_la_api_cuenta_sus_raciones_solo_con_gente(self):
        Parcel.objects.filter(planeta__partida=self.player, x=5, y=5).update(
            blueprint=BuildingBlueprint.objects.get(key=poblacion.HUERTO), level=1)
        for colonos, atendidos in ((0, 0), (HUERTO_GENTE, 1)):
            with self.subTest(colonos=colonos):
                Player.objects.filter(pk=self.player.pk).update(colonos=colonos)
                datos = self.consultar()
                self.assertEqual(datos['comida']['produccion'], atendidos * HUERTO_DA)
                self.assertEqual(
                    (datos['poblacion']['huertos'], datos['poblacion']['huertos_atendidos']),
                    (1, atendidos))

    def test_la_descripcion_dice_las_cifras_del_catalogo(self):
        descripcion = BuildingBlueprint.objects.get(key=poblacion.HUERTO).description
        self.assertIn(f'{HUERTO_GENTE} hortelanos', descripcion)
        self.assertIn(f'{HUERTO_DA} raciones', descripcion)
