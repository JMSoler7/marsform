"""La primera expedición: sale del Puerto, se paga en Marte y al llegar crea Ceniza."""
from datetime import timedelta
from decimal import Decimal

from django.contrib.auth.models import User
from django.test import SimpleTestCase, TestCase, override_settings
from django.utils import timezone
from rest_framework_simplejwt.tokens import RefreshToken

from .bootstrap import bootstrap_colony
from .models import BuildingBlueprint, Expedicion, Parcel, Planeta, Player
from .motor import economia, expedicion, planeta, planos, reservas

API = '/api/marsform/'


class CargaTests(SimpleTestCase):

    def test_son_ocho_horas_a_ceniza(self):
        self.assertEqual((expedicion.DESTINO, expedicion.HORAS), ('ceniza', 8))

    def test_se_paga_con_monedas_y_reservas_que_caben_con_una_nave_de_acopio(self):
        techo = reservas.CATALOGO['techo_base'] + planos.leer()['acopio'].sube_techo

        self.assertEqual(set(expedicion.CARGA), {economia.MONEY, *reservas.CLASES})
        for clase in reservas.CLASES:
            with self.subTest(clase=clase):
                self.assertLessEqual(expedicion.CARGA[clase], techo)


# La subvención entra sola en la cartera: parada, para comparar monedas al céntimo.
@override_settings(GAME_STIPEND_RATE=Decimal('0'))
class MandarLaExpedicionTests(TestCase):

    MONEDAS = 50000
    SOBRA = 7

    def setUp(self):
        user = User.objects.create_user(username='capitana', password='capitana123')
        self.player = Player.objects.create(user=user)
        bootstrap_colony(self.player)
        token = RefreshToken.for_user(user).access_token
        self.client.defaults['HTTP_AUTHORIZATION'] = f'Bearer {token}'
        Player.objects.filter(pk=self.player.pk).update(money=self.MONEDAS)
        Planeta.de(self.player)
        Planeta.objects.filter(partida=self.player).update(
            **{clase: expedicion.CARGA[clase] + self.SOBRA for clase in reservas.CLASES})

    def puerto(self, **estado):
        return Parcel.objects.create(
            planeta=Planeta.de(self.player), owner=self.player, x=5, y=5,
            blueprint=BuildingBlueprint.objects.get(key='puerto'), **(estado or {'level': 1}))

    def mandar(self):
        return self.client.post(API + 'expedicion/mandar/')

    def jugador(self):
        respuesta = self.client.get(API + 'player/')
        self.assertEqual(respuesta.status_code, 200, respuesta.content)
        return respuesta.json()

    def hay(self):
        self.player.refresh_from_db()
        marte = Planeta.objects.get(partida=self.player, cuerpo='marte')
        return (self.player.money, *(getattr(marte, clase) for clase in reservas.CLASES))

    def rechazada(self, frase):
        antes = self.hay()
        salidas = Expedicion.objects.count()
        respuesta = self.mandar()
        self.assertEqual(respuesta.status_code, 400, respuesta.content)
        self.assertEqual(respuesta.json()['error'], frase)
        self.assertEqual(self.hay(), antes)
        self.assertEqual(Expedicion.objects.count(), salidas)

    def pasan(self, tiempo):
        """Como si la expedición hubiera salido `tiempo` antes."""
        trip = Expedicion.objects.get(partida=self.player)
        Expedicion.objects.filter(pk=trip.pk).update(
            salio_en=trip.salio_en - tiempo, llega_en=trip.llega_en - tiempo)

    def cenizas(self):
        return Planeta.objects.filter(partida=self.player, cuerpo='ceniza')

    def test_sin_puerto_se_rechaza(self):
        self.rechazada('Hace falta un puerto terminado en Marte')

    def test_con_el_puerto_en_obra_se_rechaza(self):
        self.puerto(level=0, pending_level=1, ready_at=timezone.now() + timedelta(hours=1))
        self.rechazada('Hace falta un puerto terminado en Marte')

    def test_sin_monedas_se_rechaza(self):
        self.puerto()
        Player.objects.filter(pk=self.player.pk).update(money=expedicion.CARGA['money'] - 1)
        self.rechazada('Recursos insuficientes')

    def test_sin_reservas_se_rechaza(self):
        self.puerto()
        Planeta.objects.filter(partida=self.player).update(hielo=expedicion.CARGA['hielo'] - 1)
        self.rechazada('Te faltan 1 t de hielo')

    def test_al_salir_se_descuenta_la_carga_y_nada_mas(self):
        self.puerto()

        respuesta = self.mandar()

        self.assertEqual(respuesta.status_code, 200, respuesta.content)
        self.assertEqual(
            self.hay(), (self.MONEDAS - expedicion.CARGA['money'], *[self.SOBRA] * 3))
        estado = respuesta.json()['player']['expedicion']
        self.assertFalse(estado['alcanzado'])
        self.assertAlmostEqual(estado['segundos'], 8 * 3600, delta=5)
        self.assertEqual((estado['x'], estado['y']), (5, 5))

    def test_antes_de_ocho_horas_no_ha_llegado(self):
        self.puerto()
        self.mandar()
        self.pasan(timedelta(hours=8, minutes=-1))

        estado = self.jugador()['expedicion']

        self.assertFalse(estado['alcanzado'])
        self.assertGreater(estado['segundos'], 0)
        self.assertFalse(self.cenizas().exists())
        self.rechazada('Ya hay una expedición en camino')

    def test_al_llegar_hay_un_solo_planeta_ceniza_con_sus_valores_iniciales(self):
        self.puerto()
        self.mandar()
        self.pasan(timedelta(hours=9))

        self.jugador()
        estado = self.jugador()['expedicion']

        self.assertTrue(estado['alcanzado'])
        self.assertIsNone(estado['segundos'])
        ceniza = self.cenizas().get()
        for key, inicial in planeta.iniciales('ceniza').items():
            self.assertEqual(getattr(ceniza, key), inicial)
        for clase in reservas.CLASES:
            self.assertEqual(getattr(ceniza, clase), 0)
        self.assertIsNotNone(Expedicion.objects.get(partida=self.player).llego_en)
        # La cartera es una y se sigue mirando Marte.
        self.player.refresh_from_db()
        self.assertEqual(self.player.mirando, 'marte')

    def test_una_segunda_expedicion_se_rechaza(self):
        self.puerto()
        self.mandar()
        self.pasan(timedelta(hours=9))
        Planeta.objects.filter(partida=self.player).update(
            **{clase: expedicion.CARGA[clase] for clase in reservas.CLASES})

        self.rechazada('Esa expedición ya ha llegado')
        self.assertEqual(self.cenizas().count(), 1)

    def test_reiniciar_se_lleva_la_expedicion(self):
        self.puerto()
        self.mandar()

        respuesta = self.client.post(API + 'player/reset/')

        self.assertEqual(respuesta.status_code, 200, respuesta.content)
        self.assertFalse(Expedicion.objects.filter(partida=self.player).exists())
        self.assertIsNone(respuesta.json()['player']['expedicion']['segundos'])
