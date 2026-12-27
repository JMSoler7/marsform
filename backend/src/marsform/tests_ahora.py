"""Qué puede hacer la colonia ahora mismo (`motor.ahora`, `docs/diseno.md` §9)."""
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from types import SimpleNamespace
from unittest import mock

from django.conf import settings
from django.contrib.auth.models import User
from django.test import SimpleTestCase, TestCase, override_settings
from django.utils import timezone as reloj
from rest_framework_simplejwt.tokens import RefreshToken

from . import support, terrain
from .models import BuildingBlueprint, Parcel, Planeta, Player
from .motor import ahora, planeta, planos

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


def marte(**valores):
    """Marte con sus valores de partida, salvo los que se pasen."""
    return SimpleNamespace(cuerpo=planeta.MARTE, **{**planeta.iniciales(), **valores})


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
        # Hay también qué subir, pero comparten hueco.
        self.assertNotIn('subir', que)
        self.assertIn('conquistar', que)
        una = colonia()
        self.assertEqual((ahora.subir(una).x, ahora.subir(una).y), (0, 1))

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

    def test_conquistar_senala_el_chasis_que_falta_aunque_haya_otra_mas_blanda(self):
        nevera = CATALOGO['cryo']
        # La frontera de la placa y el solar, y en ella las celdas con la Nevera enterrada.
        vecinas = [(x, y) for x in (-1, 0, 1, 2) for y in (0, 1, 2)
                   if (x, y) not in ((0, 0), (0, 1), (1, 1))]
        dura, blanda = vecinas[-1], vecinas[0]

        def senalada(enterradas, sabidos=()):
            with mock.patch.object(
                    terrain, 'cache_key',
                    side_effect=lambda x, y, seed: 'cryo' if (x, y) in enterradas else None):
                que = ahora.conquistar(
                    colonia(), planos=[PLACA, nevera],
                    sabe=lambda plano: plano.key in sabidos, en_niebla=lambda x, y: False,
                    defensa_en=lambda x, y: Decimal(1 if (x, y) == blanda else 9 if (x, y) == dura
                                                    else 5),
                    now=AHORA, ajustes=settings)
            return que.x, que.y

        self.assertEqual(senalada({dura}), dura)
        # Con varias, la más blanda de ellas.
        otra = vecinas[1]
        self.assertEqual(senalada({dura, otra}), otra)
        # Sin ninguna, o si ya se tiene el chasis, la más blanda.
        self.assertEqual(senalada(set()), blanda)
        self.assertEqual(senalada({dura}, sabidos=('cryo',)), blanda)

    def test_con_luz_de_sobra_no_se_recomienda_la_placa(self):
        justo = ahora.SOBRA_DESDE * PLACA.rate_at(1)
        que = opciones(colonia(margen={'energy': justo}))
        self.assertNotIn('construir', que)
        self.assertNotIn('subir', que)
        una = colonia(margen={'energy': justo - Decimal('0.0001')})
        self.assertEqual(opciones(una)['construir'].plano, 'solar')
        self.assertEqual(ahora.subir(una).plano, 'solar')

    def test_el_banco_no_se_filtra(self):
        banco = CATALOGO['banco']
        puesto = Parcela(0, 1, banco, level=1, pk=1)
        una = colonia(
            parcelas=[puesto, Parcela(1, 1, pk=2)], activas=[puesto],
            margen={'energy': Decimal('10')})
        self.assertEqual(opciones(una, planos_=(banco,))['construir'].plano, 'banco')
        self.assertEqual(ahora.subir(una).plano, 'banco')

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

    def test_construir_y_subir_comparten_un_hueco(self):
        extractor = CATALOGO['extractor']
        planos_ = (PLACA, extractor)

        def obra(serie, **cambios):
            una = colonia_con_tripode(serie, **cambios)
            una.parcelas.append(Parcela(1, 1, pk=2))
            que = opciones(una, planos_=planos_)
            self.assertEqual(len({'construir', 'subir'} & set(que)), 1)
            return next((uno.tipo, uno.plano) for uno in que.values()
                        if uno.tipo in ('construir', 'subir'))

        # El terraformador del próximo hito va antes que la tercera plaza del Trípode.
        self.assertEqual(obra(1, estado=marte()), ('construir', 'extractor'))
        # Sin hito que atender, el Trípode mientras le falte la plaza, y después construir.
        self.assertEqual(obra(1), ('subir', 'raso'))
        self.assertEqual(obra(3), ('construir', 'extractor'))
        # Sin qué construir, subir.
        una = colonia()
        una.parcelas.pop()
        self.assertIn('subir', opciones(una))

    def test_conquistar_y_reconocer_van_delante_de_cobrar_y_de_la_obra(self):
        banco = CATALOGO['banco']
        lleno = Parcela(0, 1, banco, level=1, stored=banco.capacity_at(1), pk=1)
        una = colonia(
            parcelas=[lleno, Parcela(1, 1, pk=2)], activas=[lleno],
            reconocidas={(0, 1), (1, 1)}, margen={'energy': Decimal('0.05')}, llenas=['Hielo'])
        # Se puede construir y subir a la vez que cobrar, conquistar y reconocer.
        self.assertIsNotNone(ahora.subir(una))
        self.assertEqual(
            list(opciones(una)), ['conquistar', 'reconocer', 'cobrar', 'construir', 'almacen'])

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

    def test_va_delante_el_terraformador_que_pide_el_proximo_hito(self):
        banco, calefactor = CATALOGO['banco'], CATALOGO['calefactor']
        extractor = CATALOGO['extractor']
        self.assertLess(banco.cost_at(0)['money'], calefactor.cost_at(0)['money'])
        self.assertLess(calefactor.cost_at(0)['money'], extractor.cost_at(0)['money'])
        planos_ = (banco, extractor, calefactor)

        def senalado(*puestos, **cambios):
            una = colonia(margen={'energy': Decimal('0.05')}, estado=marte(), **cambios)
            una.parcelas.extend(puestos)
            return opciones(una, planos_=planos_)['construir'].plano

        # El primer hito solo pide presión: el Extractor, aunque los otros sean más baratos.
        self.assertEqual(senalado(), 'extractor')
        # Un Calefactor no sube la presión.
        self.assertEqual(senalado(Parcela(-1, 1, calefactor, level=1, pk=3)), 'extractor')
        # Si no se puede pagar, el orden normal.
        self.assertEqual(senalado(monedas=extractor.cost_at(0)['money'] - 1), 'banco')
        # Con el Extractor en obra o en pie, el orden normal.
        for puesto in (
                Parcela(-1, 1, extractor, pending_level=1, ready_at=AHORA, pk=3),
                Parcela(-1, 1, extractor, level=1, pk=3)):
            self.assertEqual(senalado(puesto), 'banco')

    def test_con_el_primer_hito_cumplido_manda_el_siguiente(self):
        banco, extractor = CATALOGO['banco'], CATALOGO['extractor']
        planos_ = (banco, extractor)
        margen = {'energy': Decimal('0.05')}
        # «Aire denso» pide más presión, y sin Extractor se sigue señalando.
        una = colonia(margen=margen, estado=marte(presion=Decimal('0.8')))
        self.assertEqual(opciones(una, planos_=planos_)['construir'].plano, 'extractor')
        # Un parámetro que ya llega no se señala.
        una = colonia(margen=margen, estado=marte(presion=Decimal('18')))
        self.assertEqual(opciones(una, planos_=planos_)['construir'].plano, 'banco')

    def test_el_silo_de_banco_no_se_propone(self):
        una = colonia(margen={'energy': Decimal('0.05')})
        self.assertNotIn('construir', opciones(una, planos_=(CATALOGO[support.STORE],)))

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

    def test_cobrar_solo_con_un_banco_lleno_y_va_detras_de_conquistar(self):
        banco = CATALOGO['banco']
        cabe = banco.capacity_at(1)
        medio = Parcela(0, 1, banco, level=1, stored=cabe - 1, pk=1)
        solar = Parcela(1, 1, pk=2)
        self.assertNotIn('cobrar', opciones(colonia(parcelas=[medio, solar], activas=[medio])))

        lleno = Parcela(0, 1, banco, level=1, stored=cabe, pk=1)
        que = opciones(colonia(parcelas=[lleno, solar], activas=[lleno]))
        self.assertEqual(list(que)[:2], ['conquistar', 'cobrar'])
        self.assertEqual(que['cobrar'].cuantas, 1)
        self.assertIsNone(que['cobrar'].x)

    def test_con_recolector_no_hay_nada_que_cobrar(self):
        banco = CATALOGO['banco']
        lleno = Parcela(0, 1, banco, level=1, stored=banco.capacity_at(1), pk=1)
        recolector = Parcela(1, 1, CATALOGO['recolector'], level=1, pk=2)
        activas = [lleno, recolector]
        self.assertNotIn('cobrar', opciones(colonia(parcelas=activas, activas=activas)))

    def test_la_subvencion_llena_cuenta_como_un_silo(self):
        self.assertNotIn('cobrar', opciones(colonia(subvencion_llena=False)))
        que = opciones(colonia(subvencion_llena=True))
        self.assertEqual(list(que)[:2], ['conquistar', 'cobrar'])
        self.assertEqual(que['cobrar'].cuantas, 1)
        self.assertIsNone(que['cobrar'].x)
        # Con un banco lleno además, son dos.
        banco = CATALOGO['banco']
        lleno = Parcela(0, 1, banco, level=1, stored=banco.capacity_at(1), pk=1)
        que = opciones(colonia(parcelas=[lleno], activas=[lleno], subvencion_llena=True))
        self.assertEqual(que['cobrar'].cuantas, 2)

    def test_con_almacen_pegado_la_capacidad_base_no_llena_el_banco(self):
        banco, nave = CATALOGO['banco'], CATALOGO['almacen']
        puesto = Parcela(0, 1, banco, level=1, stored=banco.capacity_at(1), pk=1)
        al_lado = Parcela(1, 1, nave, level=1, pk=2)
        parcelas = [puesto, al_lado]
        self.assertNotIn('cobrar', opciones(colonia(parcelas=parcelas, activas=parcelas)))
        puesto.stored = banco.capacity_at(1) * support.STORE_FACTOR
        self.assertIn('cobrar', opciones(colonia(parcelas=parcelas, activas=parcelas)))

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

    def test_el_informe_dice_que_maquina_hay_enterrada(self):
        user = User.objects.create_user(username='informe', password='informe123')
        self.client.defaults['HTTP_AUTHORIZATION'] = (
            f'Bearer {RefreshToken.for_user(user).access_token}')
        que = self.client.get('/api/marsform/player/').json()['ahora']
        donde = next(una for una in que['opciones'] if una['tipo'] == 'conquistar')

        def enterrado():
            with mock.patch.object(terrain, 'cache_key', return_value='cryo'):
                informe = self.client.get(
                    '/api/marsform/parcels/briefing/', {'x': donde['x'], 'y': donde['y']})
            self.assertEqual(informe.status_code, 200, informe.content)
            return informe.json()['enterrado']

        self.assertEqual(enterrado(), {'key': 'cryo', 'name': 'Nevera', 'role': 'freezer'})
        # Con la máquina ya en casa, la celda no la trae.
        Player.objects.filter(user=user).update(unlocked=['cryo'])
        self.assertIsNone(enterrado())

    def test_la_subvencion_en_su_tope_se_cobra_sin_banco_ni_recolector(self):
        user = User.objects.create_user(username='subvencion', password='subvencion123')
        self.client.defaults['HTTP_AUTHORIZATION'] = (
            f'Bearer {RefreshToken.for_user(user).access_token}')
        self.client.get('/api/marsform/player/')
        player = Player.objects.filter(user=user)
        tope = settings.GAME_STIPEND_CAP

        def poner(subvencion):
            # Con el reloj al día, para que la subvención no crezca entre medias.
            player.update(stipend=subvencion, last_tick_at=reloj.now())

        def tipos():
            que = self.client.get('/api/marsform/player/').json()['ahora']
            return [una['tipo'] for una in que['opciones']]

        poner(tope - 1)
        self.assertNotIn('cobrar', tipos())
        respuesta = self.client.post('/api/marsform/parcels/collect-all/')
        self.assertEqual(respuesta.status_code, 400, respuesta.content)

        poner(tope)
        self.assertIn('cobrar', tipos())
        monedas = player.get().money
        respuesta = self.client.post('/api/marsform/parcels/collect-all/')
        self.assertEqual(respuesta.status_code, 200, respuesta.content)
        self.assertEqual(player.get().stipend, 0)
        self.assertEqual(player.get().money, monedas + tope)

    def test_el_extractor_se_senala_y_al_terminar_marte_se_mueve(self):
        user = User.objects.create_user(username='arranque', password='arranque123')
        self.client.defaults['HTTP_AUTHORIZATION'] = (
            f'Bearer {RefreshToken.for_user(user).access_token}')
        self.client.get('/api/marsform/player/')
        player = Player.objects.get(user=user)
        Player.objects.filter(pk=player.pk).update(money=10000)
        mundo = Planeta.de(player)
        Parcel.objects.create(
            planeta=mundo, owner=player, x=6, y=5, level=1,
            blueprint=BuildingBlueprint.objects.get(key='solar'))
        Parcel.objects.create(planeta=mundo, owner=player, x=5, y=5)

        que = self.client.get('/api/marsform/player/').json()['ahora']
        donde = next(una for una in que['opciones'] if una['tipo'] == 'construir')
        self.assertEqual(donde['plano'], 'extractor')

        obra = self.client.post(
            '/api/marsform/parcels/build/',
            {'x': donde['x'], 'y': donde['y'], 'blueprint': donde['plano']},
            content_type='application/json')
        self.assertEqual(obra.status_code, 200, obra.content)
        with override_settings(GAME_DEBUG_TOOLS=True):
            despues = self.client.post(
                '/api/marsform/player/skip-clock/', {'seconds': 3600},
                content_type='application/json').json()['player']
        # Con un parámetro subiendo, el panel despliega las barras (`PlanetPanel.isStill`).
        presion = next(p for p in despues['planeta']['parametros'] if p['key'] == 'presion')
        self.assertGreater(Decimal(presion['por_hora']), 0)
