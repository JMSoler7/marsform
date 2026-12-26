"""En una celda verde el edificio rinde más (`docs/diseno.md` §4.3)."""
import copy
from datetime import timedelta
from decimal import Decimal
from types import SimpleNamespace
from unittest import mock

from django.contrib.auth.models import User
from django.test import SimpleTestCase, TestCase
from django.utils import timezone

from .models import BuildingBlueprint, Parcel, Planeta, Player
from .motor import economia, planeta, planos, reservas, terraformacion
from .serializers import serialize_parcel, serialize_player
from .tests_motor import AHORA, SIN_ORIGEN, UNA_HORA, Colonia, ParcelaDeObra
from .views import _tick

PLANOS = planos.leer()
BONO = terraformacion.RENDIMIENTO_EN_VERDE
VERDE = frozenset({(1, 0)})


def con_umbral_verde():
    """El catálogo con un umbral de prueba que abre las celdas verdes solo con presión."""
    cuerpos = copy.deepcopy(planeta.CUERPOS)
    cuerpos[planeta.MARTE]['umbrales'].append({
        'key': 'prueba_verde', 'name': 'Prueba', 'minimos': {'presion': Decimal('30')},
        'tope_de_etapa': 4, 'efecto': {}})
    return mock.patch.object(planeta, 'CUERPOS', cuerpos)


def parcela(key, x=1, y=0, level=3):
    return ParcelaDeObra(x, y, PLANOS[key], level)


class MotorVerdeTests(SimpleTestCase):

    def test_solo_es_verde_la_celda_de_etapa_cuatro(self):
        niveles = {(x, y): 3 for x in range(3) for y in range(3)}
        self.assertIn((1, 1), terraformacion.verdes(niveles, 4))
        # La esquina solo tiene tres vecinas.
        self.assertNotIn((0, 0), terraformacion.verdes(niveles, 4))
        self.assertEqual(terraformacion.verdes(niveles, 3), frozenset())

    def test_produce_mas_y_consume_lo_mismo(self):
        fabrica = [parcela('piezas')]
        normal = economia.throughput(fabrica, **SIN_ORIGEN)
        verde = economia.throughput(fabrica, verdes=VERDE, **SIN_ORIGEN)
        self.assertEqual(verde['production']['parts'], normal['production']['parts'] * BONO)
        self.assertEqual(verde['consumption'], normal['consumption'])

    def test_el_silo_del_banco_se_llena_mas_deprisa_y_no_cabe_mas(self):
        llenos = []
        for verdes in (frozenset(), VERDE):
            banco = parcela('banco')
            banco.stored = Decimal('0')
            economia.advance(
                Colonia(), [banco], AHORA + timedelta(seconds=60),
                stipend_rate=Decimal('0'), stipend_cap=Decimal('0'), verdes=verdes)
            llenos.append(banco.stored)
            self.assertLess(banco.stored, economia.silo_capacity(banco))
        self.assertAlmostEqual(llenos[1], llenos[0] * BONO, delta=Decimal('0.02'))

    def test_la_perforadora_y_los_terraformadores_tambien_rinden_mas(self):
        origen = {'origin_power': Decimal('1'), 'origin_parts': Decimal('1')}
        calefactor = [parcela('calefactor', level=1)]
        marte = SimpleNamespace(**planeta.iniciales(), cuerpo=planeta.MARTE)
        normal = planeta.ritmo(marte, calefactor, AHORA, **origen)
        verde = planeta.ritmo(marte, calefactor, AHORA, verdes=VERDE, **origen)
        self.assertEqual(verde['temperatura'], normal['temperatura'] * BONO)

        perforadora = [parcela('perforadora', level=1)]
        with mock.patch.object(reservas.terrain, 'yacimiento', return_value='hielo'):
            _, normal = reservas.situacion(perforadora, AHORA, semilla=1, **origen)
            techo, verde = reservas.situacion(
                perforadora, AHORA, semilla=1, verdes=VERDE, **origen)
        self.assertEqual(verde['hielo'], normal['hielo'] * BONO)
        self.assertEqual(techo, reservas.CATALOGO['techo_base'])


class PartidaVerdeTests(TestCase):
    """Con la base: una solar de nivel 3 en (5, 5), rodeada de celdas propias."""

    def setUp(self):
        user = User.objects.create_user(username='verde', password='verde123')
        self.player = Player.objects.create(user=user, slot=1, active=True)
        solar = BuildingBlueprint.objects.get(key='solar')
        for x in range(4, 7):
            for y in range(4, 7):
                Parcel.objects.create(x=x, y=y, planeta=Planeta.de(self.player), owner=self.player)
        self.solar = Parcel.objects.get(planeta=Planeta.de(self.player), x=5, y=5)
        self.solar.blueprint, self.solar.level = solar, 3
        self.solar.save()
        self.base = solar.rate_at(3)

    def presion(self, valor):
        Planeta.objects.filter(pk=Planeta.de(self.player).pk).update(presion=Decimal(valor))

    def energia(self):
        parcelas = self.player.active_parcels()
        return (self.player.throughput(parcelas)['production']['energy']
                - economia.throughput(
                    [], origin_power=Decimal('0'), origin_parts=Decimal('0'))[
                        'production']['energy'])

    def test_sin_el_umbral_ninguna_celda_recibe_la_bonificacion(self):
        # Con la presión de sobra, pero sin la temperatura ni el agua de las primeras plantas.
        self.presion('1000')
        self.assertEqual(self.player.verdes(), frozenset())
        datos = serialize_parcel(self.solar, self.player)
        self.assertEqual(Decimal(datos['rate']), self.base)
        self.assertEqual(serialize_player(self.player)['etapas']['5,5'], 2)

    def test_con_el_umbral_la_celda_es_verde_y_el_servidor_lo_dice(self):
        self.presion('30')
        with con_umbral_verde():
            self.assertEqual(self.player.verdes(), frozenset({(5, 5)}))
            datos = serialize_parcel(self.solar, self.player)
            jugador = serialize_player(self.player)
        self.assertEqual(Decimal(datos['rate']), self.base * BONO)
        self.assertEqual(jugador['etapas']['5,5'], 4)
        self.assertEqual(jugador['planeta']['rendimiento_en_verde'], str(BONO))

    def test_lo_que_se_vuelve_verde_no_rinde_mas_por_el_tiempo_anterior(self):
        """La solar sube a nivel 3 durante la hora que se cuenta: esa hora no se bonifica."""
        calefactor = BuildingBlueprint.objects.get(key='calefactor')
        Parcel.objects.filter(planeta__partida=self.player, x=4, y=4).update(blueprint=calefactor, level=1)
        Parcel.objects.filter(planeta__partida=self.player, x=4, y=5).update(
            blueprint=BuildingBlueprint.objects.get(key='solar'), level=10)
        Parcel.objects.filter(pk=self.solar.pk).update(blueprint=calefactor, level=3)
        hace_una_hora = timezone.now() - timedelta(hours=1)
        self.presion('30')
        temperatura = Planeta.de(self.player).temperatura

        def subida(level):
            Parcel.objects.filter(pk=self.solar.pk).update(
                level=level, pending_level=3 if level < 3 else 0,
                ready_at=hace_una_hora + timedelta(minutes=1) if level < 3 else None)
            Planeta.objects.filter(partida=self.player).update(
                temperatura=temperatura, avanzado_en=hace_una_hora)
            with con_umbral_verde(), mock.patch(
                    'django.utils.timezone.now', return_value=hace_una_hora + timedelta(hours=1)):
                _tick(self.player)
            return Planeta.objects.get(partida=self.player).temperatura - temperatura

        recien_subida = subida(2)
        verde_desde_el_principio = subida(3)
        self.assertGreater(verde_desde_el_principio, recien_subida)
