"""La faena: trabajar la tierra ya tomada (`motor.faena`, decisión #198)."""
from datetime import datetime, timedelta, timezone

from django.contrib.auth.models import User
from django.test import SimpleTestCase, TestCase
from rest_framework_simplejwt.tokens import RefreshToken

from . import simulador
from .models import Parcel, Planeta, Player
from .motor import faena, terraformacion

AHORA = datetime(2027, 1, 1, tzinfo=timezone.utc)
NIVELES = {(0, 1): 0}


def orden(x=0, y=1, faenas=None, lista_en=None, niveles=NIVELES):
    return faena.trabajar(
        x, y, niveles=niveles, faenas=faenas or {}, lista_en=lista_en, now=AHORA)


class MotorTests(SimpleTestCase):

    def test_una_celda_tomada_sube_un_paso_y_la_cuadrilla_descansa(self):
        una = orden()
        self.assertEqual((una.paso, una.faenas), ('Regar', 1))
        self.assertEqual(una.lista_en, AHORA + faena.DESCANSO)
        self.assertEqual(orden(faenas={(0, 1): 1}).paso, 'Sembrar')

    def test_lo_que_se_ve_no_pasa_del_tope_del_planeta(self):
        self.assertEqual(terraformacion.etapas(NIVELES, 1, {(0, 1): 2}), {(0, 1): 1})
        self.assertEqual(terraformacion.etapas(NIVELES, 4, {(0, 1): 2}), {(0, 1): 3})
        self.assertEqual(terraformacion.verdes(NIVELES, 4, {(0, 1): 3}), {(0, 1)})

    def test_no_se_repite_antes_de_tiempo(self):
        lista = AHORA + timedelta(seconds=1)
        self.assertEqual(orden(lista_en=lista).motivo, faena.DESCANSANDO)
        self.assertIsInstance(orden(lista_en=AHORA), faena.Faena)

    def test_una_celda_sin_tomar_o_ya_verde_se_rechaza(self):
        self.assertEqual(orden(5, 5).motivo, faena.SIN_TOMAR)
        self.assertEqual(orden(faenas={(0, 1): 3}).motivo, faena.AL_MAXIMO)


class SimuladorTests(SimpleTestCase):

    def test_el_jugador_simulado_da_la_faena_cuando_la_cuadrilla_esta_libre(self):
        partida = simulador.Partida(semilla=1, radio=2)
        celda = next(iter(partida.parcelas.values()))
        partida.trabajar()
        partida.trabajar()
        self.assertEqual(celda.faenas, 1)
        partida.now += faena.DESCANSO
        partida.trabajar()
        self.assertEqual(celda.faenas, 2)


class ApiTests(TestCase):

    def setUp(self):
        user = User.objects.create_user(username='faena', password='faena123')
        self.client.defaults['HTTP_AUTHORIZATION'] = (
            f'Bearer {RefreshToken.for_user(user).access_token}')
        self.jugador = self.client.get('/api/marsform/player/').json()
        self.partida = Player.objects.get(user=user)

    def opcion(self, jugador):
        return next((o for o in jugador['ahora']['opciones'] if o['tipo'] == 'faena'), None)

    def trabajar(self, x, y):
        return self.client.post('/api/marsform/parcels/faena/', {'x': x, 'y': y})

    def test_la_franja_la_ofrece_solo_cuando_la_orden_se_acepta(self):
        donde = self.opcion(self.jugador)
        clave = f'{donde["x"]},{donde["y"]}'
        self.assertIn(self.jugador['faena']['celdas'][clave]['paso'], ('Regar', 'Sembrar'))

        hecha = self.trabajar(donde['x'], donde['y'])
        self.assertEqual(hecha.status_code, 200, hecha.content)
        despues = hecha.json()['player']
        self.assertEqual(
            Parcel.objects.get(owner=self.partida, x=donde['x'], y=donde['y']).faenas, 1)
        # El planeta todavía no deja pasar de la etapa 1: queda guardado.
        self.assertEqual(despues['etapas'][clave], 1)
        self.assertTrue(despues['faena']['celdas'][clave]['pendiente'])
        self.assertGreater(despues['faena']['segundos'], 0)
        self.assertIsNone(self.opcion(despues))
        self.assertEqual(self.trabajar(donde['x'], donde['y']).status_code, 400)

        Planeta.objects.filter(partida=self.partida).update(
            faena_lista_en=datetime.now(timezone.utc) - timedelta(seconds=1))
        self.assertIsNotNone(self.opcion(self.client.get('/api/marsform/player/').json()))

    def test_con_el_clima_se_ve_lo_trabajado(self):
        donde = self.opcion(self.jugador)
        self.trabajar(donde['x'], donde['y'])
        clave = f'{donde["x"]},{donde["y"]}'
        # Con las primeras plantas el tope es el verde, y la faena ya se ve: un paso más que sin ella.
        Planeta.objects.filter(partida=self.partida).update(temperatura=-40, agua=20)
        con = self.client.get('/api/marsform/player/').json()['etapas'][clave]
        Parcel.objects.filter(owner=self.partida).update(faenas=0)
        sin = self.client.get('/api/marsform/player/').json()['etapas'][clave]
        self.assertEqual(con, sin + 1)

    def test_una_celda_sin_tomar_se_rechaza(self):
        self.assertEqual(self.trabajar(9, 9).status_code, 404)
