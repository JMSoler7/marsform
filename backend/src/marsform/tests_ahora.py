"""Qué puede hacer la colonia ahora mismo (`motor.ahora`, `docs/diseno.md` §9)."""
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from decimal import Decimal

from django.conf import settings
from django.contrib.auth.models import User
from django.test import SimpleTestCase, TestCase
from rest_framework_simplejwt.tokens import RefreshToken

from .motor import ahora, planos

AHORA = datetime(2027, 1, 1, tzinfo=timezone.utc)
CATALOGO = planos.leer()
PLACA = CATALOGO['solar']
TRIPODE = CATALOGO['raso']


@dataclass
class Parcela:
    x: int
    y: int
    blueprint: planos.Plano = None
    level: int = 0
    pending_level: int = 0
    ready_at: datetime = None
    stored: Decimal = Decimal('0')
    attached_to_id: int = None
    pk: int = None

    @property
    def blueprint_id(self):
        return self.blueprint and self.blueprint.key


@dataclass
class Chasis:
    role: str = 'shooter'


@dataclass
class Maquina:
    soldier_type: Chasis
    slots: int = 2
    busy_count: int = 0
    pk: int = 1


def colonia(**cambios):
    """Una colonia con una placa, un solar vacío, una cuadrilla y una máquina libres."""
    placa = Parcela(0, 1, PLACA, level=1, pk=1)
    solar = Parcela(1, 1, pk=2)
    datos = {
        'parcelas': [placa, solar], 'activas': [placa], 'obras': [],
        'maquinas': [Maquina(Chasis())], 'frentes': 0, 'colonos': 0,
        'monedas': Decimal('100000'), 'margen': {}, 'existencias': {}, 'semilla': 1,
    }
    datos.update(cambios)
    return ahora.Colonia(**datos)


def colonia_con_tripode(serie, **cambios):
    """Una placa y el taller del Trípode en esa serie, con caudal y metales para subir los dos."""
    placa = Parcela(0, 1, PLACA, level=1, pk=1)
    taller = Parcela(-1, 1, TRIPODE, level=serie, pk=3)
    return colonia(
        parcelas=[placa, taller], activas=[placa, taller],
        margen={'energy': Decimal('0.05'), 'parts': Decimal('0.05')},
        existencias={'metales': Decimal('1000')}, **cambios)


def opciones(una, planos_=(PLACA,)):
    return {opcion.tipo: opcion for opcion in ahora.opciones(
        una, planos=list(planos_), sabe=lambda plano: True, yacimiento_en=lambda x, y: None,
        en_niebla=lambda x, y: False, defensa_en=lambda x, y: Decimal('5'), now=AHORA,
        ajustes=settings)}


class MotorTests(SimpleTestCase):

    def test_con_una_cuadrilla_libre_y_algo_pagable(self):
        que = opciones(colonia())
        self.assertEqual((que['construir'].x, que['construir'].y), (1, 1))
        self.assertEqual(que['construir'].plano, 'solar')
        self.assertEqual((que['subir'].x, que['subir'].y), (0, 1))
        self.assertIn('conquistar', que)

    def test_sin_dinero_no_se_ofrece_construir_ni_subir(self):
        que = opciones(colonia(monedas=Decimal('0')))
        self.assertNotIn('construir', que)
        self.assertNotIn('subir', que)
        # Conquistar no cuesta monedas.
        self.assertIn('conquistar', que)

    def test_con_todo_ocupado_no_hay_obras_que_ofrecer(self):
        obra = Parcela(1, 1, PLACA, pending_level=1, ready_at=AHORA + timedelta(hours=1), pk=2)
        placa = Parcela(0, 1, PLACA, level=1, pk=1)
        que = opciones(colonia(
            parcelas=[placa, obra, Parcela(-1, 1, pk=3)], activas=[placa], obras=[obra],
            maquinas=[Maquina(Chasis(), busy_count=2)]))
        self.assertEqual(que, {})

    def test_con_luz_de_sobra_no_se_recomienda_la_placa(self):
        justo = ahora.SOBRA_DESDE * PLACA.rate_at(1)
        que = opciones(colonia(margen={'energy': justo}))
        self.assertNotIn('construir', que)
        self.assertNotIn('subir', que)
        que = opciones(colonia(margen={'energy': justo - Decimal('0.0001')}))
        self.assertEqual(que['construir'].plano, 'solar')
        self.assertEqual(que['subir'].plano, 'solar')

    def test_el_banco_no_se_filtra(self):
        banco = CATALOGO['banco']
        puesto = Parcela(0, 1, banco, level=1, pk=1)
        que = opciones(colonia(
            parcelas=[puesto, Parcela(1, 1, pk=2)], activas=[puesto],
            margen={'energy': Decimal('10')}), planos_=(banco,))
        self.assertEqual(que['construir'].plano, 'banco')
        self.assertEqual(que['subir'].plano, 'banco')

    def test_subir_senala_el_tripode_hasta_la_tercera_plaza(self):
        for serie in (1, 2):
            que = opciones(colonia_con_tripode(serie))['subir']
            self.assertEqual((que.x, que.y, que.plano), (-1, 1, 'raso'))
            self.assertEqual(que.cuantas, 2)

    def test_sin_dinero_para_el_tripode_senala_la_placa(self):
        precio = TRIPODE.cost_at(1)['money']
        self.assertLess(PLACA.cost_at(1)['money'], precio)
        que = opciones(colonia_con_tripode(1, monedas=Decimal(precio) - 1))['subir']
        self.assertEqual(que.plano, 'solar')
        self.assertEqual(que.cuantas, 1)

    def test_con_la_tercera_plaza_senala_el_mas_barato(self):
        que = opciones(colonia_con_tripode(3))['subir']
        self.assertEqual(que.plano, 'solar')
        self.assertEqual(que.cuantas, 2)

    def test_antes_un_plano_que_no_se_tiene_que_otro_mas_barato(self):
        calefactor = CATALOGO['calefactor']
        margen = {'energy': Decimal('0.05')}
        que = opciones(colonia(margen=margen), planos_=(PLACA, calefactor))
        self.assertEqual(que['construir'].plano, 'calefactor')
        # Con los dos ya en la colonia, manda el precio; la obra abierta también cuenta.
        obra = Parcela(-1, 1, calefactor, pending_level=1, ready_at=AHORA, pk=3)
        una = colonia(margen=margen)
        una.parcelas.append(obra)
        self.assertEqual(opciones(una, planos_=(PLACA, calefactor))['construir'].plano, 'solar')

    def test_celda_por_reconocer(self):
        que = opciones(colonia(reconocidas={(0, 1), (1, 1)}))
        self.assertGreater(que['reconocer'].cuantas, 0)
        # El explorador no ocupa máquinas: sale aunque estén todas fuera, pero no sin sonda libre.
        ocupada = colonia(reconocidas={(0, 1), (1, 1)}, maquinas=[Maquina(Chasis(), busy_count=2)])
        self.assertIn('reconocer', opciones(ocupada))
        sin_sondas = colonia(reconocidas={(0, 1), (1, 1)}, explorando={(-2, 0), (-2, 1)})
        self.assertNotIn('reconocer', opciones(sin_sondas))
        # Y una partida sin niebla no tiene nada que reconocer.
        self.assertNotIn('reconocer', opciones(colonia()))

    def test_almacen_lleno(self):
        acopio = CATALOGO['acopio']
        que = opciones(colonia(llenas=['Hielo']), planos_=(acopio,))
        self.assertEqual(que['almacen'].reservas, ('Hielo',))
        self.assertEqual(que['almacen'].plano, 'acopio')
        self.assertIsNone(que['almacen'].x)

    def test_nada_que_hacer_y_lo_proximo(self):
        que = opciones(colonia(
            parcelas=[Parcela(0, 1, pk=1)], activas=[], maquinas=[], monedas=Decimal('0')))
        self.assertEqual(que, {})
        pendientes = [ahora.Pendiente(900, 'conquista', 2, 2), ahora.Pendiente(60, 'obra', 0, 1)]
        self.assertEqual(ahora.proximo(pendientes).tipo, 'obra')
        self.assertIsNone(ahora.proximo([]))


class ApiTests(TestCase):

    def test_la_respuesta_del_jugador_trae_lo_que_se_puede_hacer(self):
        user = User.objects.create_user(username='ahora', password='ahora123')
        self.client.defaults['HTTP_AUTHORIZATION'] = (
            f'Bearer {RefreshToken.for_user(user).access_token}')
        response = self.client.get('/api/marsform/player/')
        self.assertEqual(response.status_code, 200, response.content)
        que = response.json()['ahora']
        self.assertIn('conquistar', [una['tipo'] for una in que['opciones']])
        self.assertIsNone(que['proximo'])

        # La orden se acepta donde la franja dice que se puede.
        donde = next(una for una in que['opciones'] if una['tipo'] == 'conquistar')
        abierta = self.client.post(
            '/api/marsform/operations/start/', {'x': donde['x'], 'y': donde['y']})
        self.assertEqual(abierta.status_code, 201, abierta.content)
        self.assertEqual(abierta.json()['player']['ahora']['proximo']['tipo'], 'conquista')
