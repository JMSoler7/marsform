"""Las reservas: el motor, la partida y la API."""
import json
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from types import SimpleNamespace

from django.contrib.auth.models import User
from django.test import SimpleTestCase, TestCase, override_settings
from rest_framework_simplejwt.tokens import RefreshToken

from . import terrain, views
from .bootstrap import bootstrap_colony
from .models import BuildingBlueprint, Parcel, Planeta, Player
from .motor import planos, reservas

AHORA = datetime(2027, 1, 1, tzinfo=timezone.utc)
HORA = timedelta(hours=1)
SEMILLA = 1
RADIO = range(-6, 7)


def celdas(seed, *, con_yacimiento):
    """Las celdas cercanas, con o sin yacimiento, sin el Núcleo."""
    return [
        (x, y) for x in RADIO for y in RADIO
        if terrain.cell_ring(x, y) >= 1
        and (terrain.yacimiento(x, y, seed) is not None) == con_yacimiento
    ]


def celda_de(clase, seed=SEMILLA):
    return next(
        c for c in celdas(seed, con_yacimiento=True) if terrain.yacimiento(*c, seed) == clase)


@dataclass
class Parcela:
    blueprint: object
    x: int = 0
    y: int = 0
    level: int = 1
    pending_level: int = 0
    ready_at: datetime = None

    @property
    def blueprint_id(self):
        return self.blueprint.key


def perforadora(clase='hielo', **campos):
    x, y = celda_de(clase)
    return Parcela(planos.leer()['perforadora'], x, y, **campos)


def nave(**campos):
    return Parcela(planos.leer()['acopio'], **campos)


def estado(**valores):
    return SimpleNamespace(**{**dict.fromkeys(reservas.CLASES, Decimal('0')), **valores})


def avanzar(mundo, parcelas, horas, desde=AHORA, luz=Decimal('1')):
    reservas.avanzar(
        mundo, parcelas, desde, desde + horas * HORA, semilla=SEMILLA,
        origin_power=luz, origin_parts=Decimal('1'))


class MotorDeReservasTests(SimpleTestCase):

    def test_el_tope_entre_todas_para_la_produccion_y_un_mes_da_lo_mismo_que_un_dia(self):
        def lo_extraido(horas, trozos=1):
            mundo, sumado = estado(), Decimal('0')
            for i in range(trozos):
                sumado += reservas.avanzar(
                    mundo, [perforadora('hielo'), perforadora('metales'), nave()],
                    AHORA + i * horas * HORA / trozos, AHORA + (i + 1) * horas * HORA / trozos,
                    semilla=SEMILLA, origin_power=Decimal('1'), origin_parts=Decimal('1'),
                    libre=Decimal('100') - sumado)
            return sumado, mundo.hielo, mundo.metales

        self.assertEqual(lo_extraido(24), (100, 50, 50))
        self.assertEqual(lo_extraido(24 * 30), lo_extraido(24))
        self.assertEqual(lo_extraido(24, trozos=288), lo_extraido(24))

    def test_acumulan_segun_el_tiempo_cada_una_su_clase(self):
        mundo = estado()
        avanzar(mundo, [perforadora('hielo'), perforadora('metales'), nave()], 2)
        self.assertEqual((mundo.hielo, mundo.metales, mundo.minerales), (600, 600, 0))
        avanzar(mundo, [perforadora('hielo'), nave()], 1, desde=AHORA + 2 * HORA)
        self.assertEqual((mundo.hielo, mundo.metales), (900, 600))

    def test_en_ceniza_acumula_la_clase_que_hay_en_ceniza(self):
        # Una celda que en Ceniza tiene hielo y en Marte otra cosa o nada.
        x, y = next(
            c for c in celdas(SEMILLA, con_yacimiento=False)
            if terrain.yacimiento(*c, SEMILLA, 'ceniza') == 'hielo')
        parcela = Parcela(planos.leer()['perforadora'], x, y)
        mundo = estado()
        reservas.avanzar(
            mundo, [parcela], AHORA, AHORA + HORA, semilla=SEMILLA, cuerpo='ceniza',
            origin_power=Decimal('1'), origin_parts=Decimal('1'))
        self.assertEqual((mundo.hielo, mundo.metales, mundo.minerales), (300, 0, 0))
        _, por_hora = reservas.situacion(
            [parcela], AHORA, semilla=SEMILLA, cuerpo='ceniza',
            origin_power=Decimal('1'), origin_parts=Decimal('1'))
        self.assertEqual(por_hora['hielo'], 300)

    def test_no_pasan_del_techo(self):
        mundo = estado()
        avanzar(mundo, [perforadora()], 100)
        self.assertEqual(mundo.hielo, 300)

    def test_la_nave_sube_el_techo(self):
        mundo = estado()
        avanzar(mundo, [perforadora(), nave()], 100)
        self.assertEqual(mundo.hielo, 2400)

    def test_lo_que_pasa_del_techo_no_se_recorta(self):
        mundo = estado(hielo=Decimal('900'))
        avanzar(mundo, [perforadora()], 1)
        self.assertEqual(mundo.hielo, 900)

    def test_una_obra_sin_terminar_no_cuenta(self):
        mundo = estado()
        avanzar(mundo, [perforadora(level=0, pending_level=1, ready_at=AHORA + 2 * HORA)], 1)
        self.assertEqual(mundo.hielo, 0)

        avanzar(mundo, [perforadora(), nave(level=0, pending_level=1,
                                            ready_at=AHORA + 1000 * HORA)], 100)
        self.assertEqual(mundo.hielo, 300)

    def test_la_perforadora_cuenta_desde_que_termina(self):
        mundo = estado()
        avanzar(mundo, [perforadora(level=0, pending_level=1, ready_at=AHORA + HORA)], 1.5)
        self.assertEqual(mundo.hielo, 150)

    def test_el_techo_de_la_nave_vale_desde_que_termina(self):
        # Sin nave se llena a la hora y se para; la nave llega a las 10 h y sigue desde ahí.
        mundo = estado()
        avanzar(mundo, [perforadora(), nave(level=0, pending_level=1,
                                            ready_at=AHORA + 10 * HORA)], 12)
        self.assertEqual(mundo.hielo, 900)

    def test_sin_energia_no_se_extrae(self):
        mundo = estado()
        avanzar(mundo, [perforadora()], 1, luz=Decimal('0'))
        self.assertEqual(mundo.hielo, 0)


@override_settings(GAME_DEBUG_TOOLS=True)
class ReservasDeLaPartidaTests(TestCase):

    def setUp(self):
        user = User.objects.create_user(username='minera', password='minera123')
        self.player = Player.objects.create(user=user)
        bootstrap_colony(self.player)
        Player.objects.filter(pk=self.player.pk).update(money=20000)
        token = RefreshToken.for_user(user).access_token
        self.client.defaults['HTTP_AUTHORIZATION'] = f'Bearer {token}'
        seed = self.player.map_seed
        libres = set(self.player.parcels.values_list('x', 'y'))
        self.hielo = next(c for c in celdas(seed, con_yacimiento=True)
                          if terrain.yacimiento(*c, seed) == 'hielo' and c not in libres)
        self.metales = next(c for c in celdas(seed, con_yacimiento=True)
                            if terrain.yacimiento(*c, seed) == 'metales' and c not in libres)
        self.secas = [c for c in celdas(seed, con_yacimiento=False) if c not in libres][:2]
        # Luz de sobra: la colonia recién aterrizada no sostiene una perforadora.
        self.solar(self.secas[1], key='solar', level=5)

    def post(self, path, **data):
        return self.client.post(
            f'/api/marsform/{path}', data=json.dumps(data), content_type='application/json')

    def solar(self, cell, **campos):
        key = campos.pop('key', None)
        if key:
            campos['blueprint'] = BuildingBlueprint.objects.get(key=key)
        return Parcel.objects.create(
            planeta=Planeta.de(self.player), owner=self.player, x=cell[0], y=cell[1], **campos)

    def construir(self, cell, key):
        return self.post('parcels/build/', x=cell[0], y=cell[1], blueprint=key)

    def mudar(self, origen, destino):
        return self.post('parcels/relocate/', **{
            'from': {'x': origen[0], 'y': origen[1]}, 'to': {'x': destino[0], 'y': destino[1]}})

    def reservas(self, respuesta=None):
        respuesta = respuesta or self.client.get('/api/marsform/player/').json()
        return {r['key']: r for r in respuesta['reservas']}

    def test_la_api_da_las_tres_con_su_techo(self):
        datos = self.reservas()
        self.assertEqual(list(datos), ['hielo', 'metales', 'minerales'])
        for reserva in datos.values():
            self.assertEqual(
                (reserva['cantidad'], reserva['techo'], reserva['llena']),
                ('0.0000', '300.00', False))

    def test_la_perforadora_se_rechaza_sin_yacimiento(self):
        self.solar(self.secas[0])
        respuesta = self.construir(self.secas[0], 'perforadora')
        self.assertEqual(respuesta.status_code, 400)
        self.assertEqual(respuesta.json()['error'], views.NO_DEPOSIT)

    def test_la_perforadora_no_se_muda_a_donde_no_hay_yacimiento(self):
        self.solar(self.hielo, key='perforadora', level=1)
        self.solar(self.secas[0])
        self.solar(self.metales)

        respuesta = self.mudar(self.hielo, self.secas[0])
        self.assertEqual(respuesta.status_code, 400)
        self.assertEqual(respuesta.json()['error'], views.NO_DEPOSIT)

        respuesta = self.mudar(self.hielo, self.metales)
        self.assertEqual(respuesta.status_code, 200, respuesta.content)
        datos = self.reservas(respuesta.json()['player'])
        self.assertEqual((datos['hielo']['por_hora'], datos['metales']['por_hora']),
                         ('0.00', '300.00'))

    def test_se_construye_y_extrae_mientras_no_estas_hasta_su_tope(self):
        self.solar(self.hielo)
        respuesta = self.construir(self.hielo, 'perforadora')
        self.assertEqual(respuesta.status_code, 200, respuesta.content)

        # Primero, que termine la obra; después, diez minutos de trabajo.
        antes = self.reservas(self.post('player/skip-clock/', seconds=180).json()['player'])
        despues = self.reservas(self.post('player/skip-clock/', seconds=600).json()['player'])
        self.assertAlmostEqual(
            float(despues['hielo']['cantidad']) - float(antes['hielo']['cantidad']), 50, delta=1)

        # Un día fuera: la perforadora se para en su tope, por debajo de lo que cabe.
        datos = self.post('player/skip-clock/', seconds=86400).json()['player']
        tope = float(datos['pasivo']['material']['tope'])
        parado = self.reservas(datos)['hielo']
        self.assertAlmostEqual(float(parado['cantidad']), tope, delta=0.01)
        self.assertEqual((parado['parada'], parado['llena']), (True, False))

        # Con varias partidas de por medio, el almacén sigue poniendo el límite total.
        for _ in range(5):
            Player.objects.get(pk=self.player.pk).partida_jugada()
            datos = self.post('player/skip-clock/', seconds=86400).json()['player']
        lleno = self.reservas(datos)
        self.assertEqual(
            (lleno['hielo']['cantidad'], lleno['hielo']['llena']), ('300.0000', True))
        self.assertFalse(lleno['metales']['llena'])

    def test_reiniciar_vacia_las_reservas(self):
        Planeta.de(self.player)
        Planeta.objects.filter(partida=self.player).update(hielo=150)
        datos = self.reservas(self.post('player/reset/').json()['player'])
        self.assertEqual(datos['hielo']['cantidad'], '0.0000')
