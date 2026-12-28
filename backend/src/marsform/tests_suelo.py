"""El suelo madura solo (`motor.terraformacion.madurar`, decisión #320)."""
from datetime import datetime, timedelta, timezone

from django.contrib.auth.models import User
from django.test import SimpleTestCase, TestCase
from rest_framework_simplejwt.tokens import RefreshToken

from . import ritmo, simulador
from .equilibrio import equilibrio
from .models import Planeta, Player
from .motor import planeta, terraformacion

AHORA = datetime(2027, 1, 1, tzinfo=timezone.utc)
PASO = terraformacion.PASO_DE_SUELO
NIVELES = {(0, 1): 0, (0, 2): 0}


class MotorTests(SimpleTestCase):

    def test_sin_reloj_empieza_ahora_y_antes_de_tiempo_no_cambia_nada(self):
        self.assertEqual(terraformacion.madurar(NIVELES, {}, None, AHORA, 4), ({}, AHORA))
        casi = AHORA + PASO - timedelta(seconds=1)
        self.assertEqual(terraformacion.madurar(NIVELES, {}, AHORA, casi, 4), ({}, AHORA))

    def test_un_paso_cada_vez_empezando_por_la_mas_cercana(self):
        cambios, desde = terraformacion.madurar(NIVELES, {}, AHORA, AHORA + PASO, 4)
        self.assertEqual((cambios, desde), ({(0, 1): 1}, AHORA + PASO))
        # Cuando la primera llega al verde, sigue la siguiente.
        cambios, _ = terraformacion.madurar(NIVELES, {}, AHORA, AHORA + 4 * PASO, 4)
        self.assertEqual(cambios, {(0, 1): 3, (0, 2): 1})

    def test_contarlo_de_una_vez_o_a_trozos_da_lo_mismo(self):
        lleva, desde = {}, AHORA
        for minutos in range(0, 121, 7):  # en treintavos de paso
            cambios, desde = terraformacion.madurar(
                NIVELES, lleva, desde, AHORA + minutos * PASO / 30, 2)
            lleva.update(cambios)
        de_una, _ = terraformacion.madurar(
            NIVELES, {}, AHORA, AHORA + 119 * PASO / 30, 2)
        self.assertEqual(lleva, de_una)

    def test_el_tiempo_sin_nada_que_madurar_no_se_guarda(self):
        luego = AHORA + 100 * PASO
        cambios, desde = terraformacion.madurar(NIVELES, {}, AHORA, luego, 2)
        self.assertEqual((cambios, desde), ({(0, 1): 3, (0, 2): 3}, luego))

    def test_primero_madura_donde_se_ve(self):
        # Con tope 2, (0, 1) ya se ve en 2 por su edificio: el paso va a (0, 2), que está en 1.
        niveles = {(0, 1): 1, (0, 2): 0}
        cambios, _ = terraformacion.madurar(niveles, {}, AHORA, AHORA + PASO, 2)
        self.assertEqual(cambios, {(0, 2): 1})
        # Lo que sobra se guarda hasta el verde, empezando otra vez por la muralla.
        cambios, _ = terraformacion.madurar(niveles, {}, AHORA, AHORA + 3 * PASO, 2)
        self.assertEqual(cambios, {(0, 2): 1, (0, 1): 2})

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


class PartidaQueMira(ritmo.PartidaRitmo):
    """Apunta cuándo cambia a la vista cada celda porque ha madurado su suelo."""

    def __init__(self, *args, **kwargs):
        self.vistas = []
        super().__init__(*args, **kwargs)

    def _madurar(self):
        niveles, tope = self._niveles(), planeta.tope_de_etapa(self.planeta)
        antes = terraformacion.etapas(niveles, tope, self._madurado())
        super()._madurar()
        despues = terraformacion.etapas(niveles, tope, self._madurado())
        self.vistas += [(self._segundos(), c) for c in niveles if antes[c] != despues[c]]


class RitmoDelSueloTests(SimpleTestCase):

    @equilibrio
    def test_en_la_hora_tras_el_agua_liquida_cambian_al_menos_diez_celdas(self):
        partida = PartidaQueMira(1, 20, horas=2.25).jugar_ritmo()
        cruce = partida.resultado.umbrales['agua_liquida']
        self.assertLessEqual(cruce + 3600, 2.25 * 3600)
        celdas = {celda for cuando, celda in partida.vistas if cruce < cuando <= cruce + 3600}
        self.assertGreaterEqual(len(celdas), 10)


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
