"""El segundo umbral, aire denso: las obras que se empiezan con él cruzado duran menos."""
import json
from datetime import timedelta
from decimal import Decimal
from types import SimpleNamespace

from django.conf import settings
from django.contrib.auth.models import User
from django.test import SimpleTestCase, TestCase, override_settings
from rest_framework_simplejwt.tokens import RefreshToken

from . import simulador
from .bootstrap import bootstrap_colony
from .models import BuildingBlueprint, Operation, Parcel, Planeta, Player
from .motor import construccion, obra, planeta, planos
from .tests_apertura import AHORA, CELDA, COLONIA, abrir

# Colonia grande: pasado el tutorial y los tiempos cortos, las obras duran horas.
CELDAS = 50


def aire(presion):
    return SimpleNamespace(
        **{**planeta.iniciales(), 'cuerpo': planeta.MARTE, 'presion': Decimal(presion)})


DENSO = aire('18')
SIN_DENSIDAD = (None, aire('0.6'), aire('1.4999'))
# Con «Primera escarcha» y sin llegar a «Aire denso».
CON_ESCARCHA = (aire('1.5'), aire('17.9999'))


def parcela(**campos):
    return SimpleNamespace(**{
        'x': 3, 'y': 0, 'level': 0, 'pending_level': 0, 'ready_at': None, 'obra_segundos': 0,
        'blueprint': None, 'blueprint_id': None, 'attached_to': None, 'attached_to_id': None,
        **campos})


class MotorTests(SimpleTestCase):

    def levantar(self, estado):
        una = parcela()
        construccion.levantar(
            una, planos.leer()['solar'], activas=[], celdas=CELDAS, now=AHORA, ajustes=settings,
            estado=estado)
        return una

    def subir(self, estado):
        una = parcela(level=1, blueprint=planos.leer()['solar'])
        construccion.subir(una, celdas=CELDAS, now=AHORA, ajustes=settings, estado=estado)
        return una

    def conquistar(self, estado, celdas):
        colonia = COLONIA | {(-n, 20) for n in range(celdas - len(COLONIA))}
        abierta = abrir(colonia=colonia, estado=estado, ajustes=settings).obra
        return obra.total(abierta, ajustes=settings)

    def comprobar(self, segundos):
        sin = segundos(None)
        for estado in SIN_DENSIDAD:
            self.assertEqual(segundos(estado), sin)
        for estado in CON_ESCARCHA:
            self.assertAlmostEqual(float(segundos(estado)), float(sin) * 0.9, delta=1)
        # Los dos efectos se multiplican.
        self.assertAlmostEqual(float(segundos(DENSO)), float(sin) * 0.72, delta=1)

    def test_construir_dura_menos(self):
        self.comprobar(lambda estado: self.levantar(estado).obra_segundos)

    def test_subir_de_nivel_dura_menos(self):
        self.comprobar(lambda estado: self.subir(estado).obra_segundos)

    def test_conquistar_cuesta_menos_con_la_colonia_pequena_y_con_la_grande(self):
        self.assertGreater(CELDA[0], 0)
        for celdas in (len(COLONIA), CELDAS):
            with self.subTest(celdas=celdas):
                self.comprobar(lambda estado: self.conquistar(estado, celdas))

    def test_lo_instantaneo_sigue_siendolo(self):
        self.assertEqual(planeta.segundos_de_obra(0, Decimal('0.8')), 0)
        self.assertEqual(planeta.segundos_de_obra(1, Decimal('0.1')), 1)


class PartidaTests(TestCase):

    def setUp(self):
        user = User.objects.create_user(username='geologa', password='geologa123')
        self.player = Player.objects.create(user=user)
        bootstrap_colony(self.player)
        token = RefreshToken.for_user(user).access_token
        self.client.defaults['HTTP_AUTHORIZATION'] = f'Bearer {token}'

    def presion(self, valor):
        mundo = Planeta.de(self.player)
        mundo.presion = Decimal(valor)
        mundo.save()

    def pedir(self, path):
        respuesta = self.client.get(f'/api/marsform/{path}')
        self.assertEqual(respuesta.status_code, 200, respuesta.content)
        return respuesta.json()

    def mandar(self, path, **datos):
        respuesta = self.client.post(
            f'/api/marsform/{path}', data=json.dumps(datos), content_type='application/json')
        self.assertLess(respuesta.status_code, 300, respuesta.content)
        return respuesta.json()

    @override_settings(GAME_OPERATION_OPENING=0)
    def test_una_obra_en_marcha_no_cambia_al_cruzar_el_umbral(self):
        Player.objects.filter(pk=self.player.pk).update(money=50000)
        Parcel.objects.create(planeta=Planeta.de(self.player), owner=self.player, x=5, y=5)
        self.mandar('parcels/build/', x=5, y=5, blueprint='solar')
        antes = Parcel.objects.get(planeta=Planeta.de(self.player), x=5, y=5)

        self.presion('18')
        self.pedir('player/')

        despues = Parcel.objects.get(planeta=Planeta.de(self.player), x=5, y=5)
        self.assertIsNotNone(antes.ready_at)
        self.assertEqual(
            (despues.ready_at, despues.obra_segundos), (antes.ready_at, antes.obra_segundos))

    def test_una_conquista_en_marcha_no_cambia_y_la_nueva_dura_lo_que_dice_el_informe(self):
        # Pegada a la celda del aterrizaje, (0, 1).
        x, y = 0, 2
        sin = Decimal(self.pedir(f'parcels/briefing/?x={x}&y={y}')['work']['total'])
        self.presion('18')
        con = Decimal(self.pedir(f'parcels/briefing/?x={x}&y={y}')['work']['total'])
        self.assertAlmostEqual(float(con), float(sin) * 0.72, delta=0.02)

        self.presion('0.6')
        self.mandar('operations/start/', x=x, y=y)
        abierta = Operation.objects.get(player=self.player)
        total = abierta.total()

        self.presion('18')
        self.pedir('player/')
        abierta.refresh_from_db()
        self.assertEqual(abierta.total(), total)
        self.assertEqual(total, sin)

    def test_el_catalogo_ensena_la_duracion_con_el_factor(self):
        def solar():
            return next(c for c in self.pedir('blueprints/') if c['key'] == 'solar')

        with override_settings(GAME_OPERATION_OPENING=0):
            sin = solar()['build_seconds']
            self.presion('18')
            con = solar()['build_seconds']

        self.assertGreater(sin, 0)
        self.assertAlmostEqual(con, sin * 0.72, delta=1)

    def test_la_api_dice_lo_que_da_el_aire_denso(self):
        meta = next(
            m for m in self.pedir('player/')['planeta']['metas'] if m['key'] == 'aire_denso')

        self.assertEqual(meta, {
            'key': 'aire_denso', 'name': 'Aire denso', 'conseguido': False,
            'minimos': {'presion': '18'}, 'desbloquea': [], 'tope_de_etapa': 1,
            'efecto': {'duracion_obras': '0.8'}, 'colonos': 6,
        })
        self.assertTrue(BuildingBlueprint.objects.exists())


class SimuladorTests(SimpleTestCase):

    def test_llega_entre_el_dia_3_y_el_5_al_que_vuelve_cada_8_horas(self):
        # El objetivo de la issue #76, medido como el del agua líquida (ver `tests_planeta.py`).
        partidas = [simulador.simular(semilla, radio=3, cada=8) for semilla in range(1, 10)]

        cifras = simulador.resumir(partidas)['umbrales']['aire_denso']

        self.assertEqual(cifras['partidas'], len(partidas))
        self.assertGreaterEqual(cifras['mediana'], 72)
        self.assertLessEqual(cifras['mediana'], 120)
