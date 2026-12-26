"""El suelo madura solo (`motor.terraformacion.madurar`, decisión #320)."""
from datetime import datetime, timedelta, timezone

from django.contrib.auth.models import User
from django.test import SimpleTestCase, TestCase
from rest_framework_simplejwt.tokens import RefreshToken

from . import simulador
from .models import Planeta, Player
from .motor import terraformacion

AHORA = datetime(2027, 1, 1, tzinfo=timezone.utc)
PASO = terraformacion.PASO_DE_SUELO
NIVELES = {(0, 1): 0, (0, 2): 0}


class MotorTests(SimpleTestCase):

    def test_sin_reloj_empieza_ahora_y_antes_de_tiempo_no_cambia_nada(self):
        self.assertEqual(terraformacion.madurar(NIVELES, {}, None, AHORA), ({}, AHORA))
        casi = AHORA + PASO - timedelta(seconds=1)
        self.assertEqual(terraformacion.madurar(NIVELES, {}, AHORA, casi), ({}, AHORA))

    def test_un_paso_cada_vez_empezando_por_la_mas_cercana(self):
        cambios, desde = terraformacion.madurar(NIVELES, {}, AHORA, AHORA + PASO)
        self.assertEqual((cambios, desde), ({(0, 1): 1}, AHORA + PASO))
        # Cuando la primera llega al verde, sigue la siguiente.
        cambios, _ = terraformacion.madurar(NIVELES, {}, AHORA, AHORA + 4 * PASO)
        self.assertEqual(cambios, {(0, 1): 3, (0, 2): 1})

    def test_contarlo_de_una_vez_o_a_trozos_da_lo_mismo(self):
        lleva, desde = {}, AHORA
        for minutos in range(0, 121, 7):
            cambios, desde = terraformacion.madurar(
                NIVELES, lleva, desde, AHORA + timedelta(minutes=minutos))
            lleva.update(cambios)
        de_una, _ = terraformacion.madurar(
            NIVELES, {}, AHORA, AHORA + timedelta(minutes=119))
        self.assertEqual(lleva, de_una)

    def test_el_tiempo_sin_nada_que_madurar_no_se_guarda(self):
        luego = AHORA + 100 * PASO
        cambios, desde = terraformacion.madurar(NIVELES, {}, AHORA, luego)
        self.assertEqual((cambios, desde), ({(0, 1): 3, (0, 2): 3}, luego))

    def test_lo_que_se_ve_no_pasa_del_tope_del_planeta(self):
        self.assertEqual(terraformacion.etapas({(0, 1): 0}, 1, {(0, 1): 2}), {(0, 1): 1})
        self.assertEqual(terraformacion.etapas({(0, 1): 0}, 4, {(0, 1): 2}), {(0, 1): 3})
        self.assertEqual(terraformacion.verdes({(0, 1): 0}, 4, {(0, 1): 3}), {(0, 1)})


class SimuladorTests(SimpleTestCase):

    def test_al_jugador_simulado_le_madura_el_suelo_solo(self):
        partida = simulador.Partida(semilla=1, radio=2)
        celda = next(iter(partida.parcelas.values()))
        partida.avanzar(int(PASO.total_seconds()))
        self.assertEqual(celda.madurado, 1)


class ApiTests(TestCase):

    def setUp(self):
        user = User.objects.create_user(username='suelo', password='suelo123')
        self.client.defaults['HTTP_AUTHORIZATION'] = (
            f'Bearer {RefreshToken.for_user(user).access_token}')
        self.jugador()
        self.partida = Player.objects.get(user=user)

    def jugador(self):
        return self.client.get('/api/marsform/player/').json()

    def test_con_el_tiempo_y_el_clima_la_celda_se_vuelve_verde_sola(self):
        self.assertTrue(self.partida.parcels.exists())
        # Ha pasado mucho tiempo y el planeta ya deja llegar al verde.
        Planeta.objects.filter(partida=self.partida).update(
            suelo_desde=datetime.now(timezone.utc) - 100 * PASO, temperatura=-40, agua=20)
        etapas = self.jugador()['etapas']
        for x, y in self.partida.parcels.values_list('x', 'y'):
            self.assertEqual(etapas[f'{x},{y}'], terraformacion.ETAPA_VERDE)

    def test_ya_no_hay_faena(self):
        jugador = self.jugador()
        self.assertNotIn('faena', jugador)
        self.assertNotIn('faena', [una['tipo'] for una in jugador['ahora']['opciones']])
        self.assertEqual(
            self.client.post('/api/marsform/parcels/faena/', {'x': 0, 'y': 1}).status_code, 404)
