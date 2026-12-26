"""La noche de Ceniza: las placas fallan por turnos (`docs/diseno.md` §8, decisiones #293 y #298)."""
import json
import tempfile
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from django.contrib.auth.models import User
from django.test import SimpleTestCase, TestCase
from django.utils import timezone as reloj
from rest_framework_simplejwt.tokens import RefreshToken

from . import terrain
from .bootstrap import bootstrap_colony
from .models import BuildingBlueprint, Parcel, Planeta, Player
from .motor import economia, planeta, planos, reservas, tramos
from .tests_reservas import AHORA, SEMILLA, Parcela, celdas, estado

API = '/api/marsform/'
MINUTO = timedelta(minutes=1)
DIA, NOCHE = 20 * MINUTO, 8 * MINUTO
CICLO = planeta.ciclo(SEMILLA, 'ceniza')


def amanecer(ciclo, desde):
    """El primer amanecer después de `desde`."""
    borde = ciclo.cambio(desde)
    return ciclo.cambio(borde) if ciclo.es_de_noche(borde) else borde


AMANECE = amanecer(CICLO, AHORA)


def hielo():
    return next(
        c for c in celdas(SEMILLA, con_yacimiento=False) + celdas(SEMILLA, con_yacimiento=True)
        if terrain.yacimiento(*c, SEMILLA, 'ceniza') == 'hielo')


def colonia():
    """Una perforadora de hielo que solo tiene la luz de su placa."""
    return [
        Parcela(planos.leer()['perforadora'], *hielo()),
        Parcela(planos.leer()['solar'], 20, 20),
    ]


def extraer(mundo, parcelas, desde, hasta, ciclo=CICLO):
    reservas.avanzar(
        mundo, parcelas, desde, hasta, semilla=SEMILLA, cuerpo='ceniza', ciclo=ciclo,
        origin_power=Decimal('0'), origin_parts=Decimal('0'))


class CicloTests(SimpleTestCase):

    def test_ceniza_alterna_veinte_de_dia_y_ocho_de_noche(self):
        self.assertFalse(CICLO.es_de_noche(AMANECE))
        self.assertFalse(CICLO.es_de_noche(AMANECE + DIA - timedelta(seconds=1)))
        self.assertTrue(CICLO.es_de_noche(AMANECE + DIA))
        self.assertTrue(CICLO.es_de_noche(AMANECE + DIA + NOCHE - timedelta(seconds=1)))
        self.assertFalse(CICLO.es_de_noche(AMANECE + DIA + NOCHE))
        self.assertEqual(CICLO.cambio(AMANECE), AMANECE + DIA)
        self.assertEqual(CICLO.cambio(AMANECE + DIA), AMANECE + DIA + NOCHE)
        # Lo mismo cada vez que se pregunta, y antes de la época también.
        self.assertEqual(CICLO, planeta.ciclo(SEMILLA, 'ceniza'))
        antes = datetime(1990, 1, 1, tzinfo=timezone.utc)
        self.assertLessEqual(CICLO.cambio(antes) - antes, DIA)

    def test_marte_no_tiene_noche(self):
        self.assertIsNone(planeta.ciclo(SEMILLA, 'marte'))
        self.assertIsNone(planeta.ciclo(None, 'ceniza'))

    def test_una_noche_sin_sentido_no_se_lee(self):
        for noche in ({'dia_minutos': 20, 'noche_minutos': 0, 'rinde': {'solar': '0'}},
                      {'dia_minutos': 20, 'noche_minutos': 8, 'rinde': {}},
                      {'dia_minutos': 20, 'noche_minutos': 8, 'rinde': {'solar': '2'}}):
            cuerpos = json.loads(planeta.FICHERO.read_text(encoding='utf-8'))
            cuerpos[1]['noche'] = noche
            with tempfile.TemporaryDirectory() as carpeta:
                ruta = Path(carpeta) / 'planeta.json'
                ruta.write_text(json.dumps(cuerpos), encoding='utf-8')
                with self.assertRaises(ValueError):
                    planeta.leer(ruta)


class MotorDeNocheTests(SimpleTestCase):

    def test_con_noches_se_acumula_menos(self):
        hasta = AMANECE + 3 * (DIA + NOCHE)
        con, sin = estado(), estado()
        extraer(con, colonia(), AMANECE, hasta)
        extraer(sin, colonia(), AMANECE, hasta, ciclo=None)

        self.assertEqual(sin.hielo, 35)
        self.assertAlmostEqual(con.hielo, 25, places=6)

    def test_da_lo_mismo_de_una_vez_que_a_trozos(self):
        desde, hasta = AMANECE + 7 * MINUTO, AMANECE + 200 * MINUTO
        de_una, a_trozos = estado(), estado()
        extraer(de_una, colonia(), desde, hasta)
        antes = desde
        while antes < hasta:
            despues = min(hasta, antes + timedelta(minutes=13, seconds=7))
            extraer(a_trozos, colonia(), antes, despues)
            antes = despues

        self.assertAlmostEqual(de_una.hielo, a_trozos.hielo, places=6)

    def test_de_noche_no_trabaja_y_vuelve_al_amanecer(self):
        hasta = AMANECE + 2 * (DIA + NOCHE)
        turnos = [
            (a - AMANECE, next(p for p in en_pie if p.blueprint.key == 'perforadora').callado)
            for a, _, en_pie in tramos.tramos(
                colonia(), AMANECE, hasta, ciclo=CICLO,
                origin_power=Decimal('0'), origin_parts=Decimal('0'))
        ]

        self.assertEqual(turnos, [
            (0 * MINUTO, False), (DIA, True), (DIA + NOCHE, False), (2 * DIA + NOCHE, True)])

    def test_de_noche_la_placa_no_produce(self):
        produce = [
            economia.throughput(
                colonia(), origin_power=Decimal('1'), origin_parts=Decimal('0'),
                rinde=CICLO.rinde(cuando))['production']['energy']
            for cuando in (AMANECE, AMANECE + DIA)
        ]

        self.assertEqual(produce, [1 + planos.leer()['solar'].rate_at(1), 1])

    def test_los_terraformadores_tambien_paran(self):
        calefactor = planos.leer()['calefactor']
        parcelas = [Parcela(calefactor, 1, 1), Parcela(planos.leer()['solar'], 20, 20)]
        hasta = AMANECE + 2 * (DIA + NOCHE)
        subidas = []
        for ciclo in (None, CICLO):
            mundo = SimpleNamespace(
                **planeta.iniciales('ceniza'), cuerpo='ceniza', avanzado_en=AMANECE)
            aportes = planeta.aportes(
                parcelas, AMANECE, hasta, ciclo=ciclo,
                origin_power=Decimal('0'), origin_parts=Decimal('0'))
            planeta.avanzar(mundo, aportes, hasta, semilla=SEMILLA)
            subidas.append(mundo.temperatura - planeta.iniciales('ceniza')['temperatura'])

        self.assertGreater(subidas[0], 0)
        self.assertAlmostEqual(subidas[1], subidas[0] * 40 / 56, places=6)

    def test_de_noche_rinde_lo_mismo_mientras_la_placa_falla(self):
        parcelas = [
            Parcela(planos.leer()[key], x, 20)
            for x, key in enumerate(('solar', 'pila'))]
        dia, noche = (
            economia.throughput(
                parcelas, origin_power=Decimal('0'), origin_parts=Decimal('0'),
                rinde=CICLO.rinde(cuando))['production']['energy']
            for cuando in (AMANECE, AMANECE + DIA))
        placa, pila = (planos.leer()[key].rate_at(1) for key in ('solar', 'pila'))

        self.assertEqual((dia, noche), (placa + pila, pila))

    def test_cuesta_mas_que_la_placa_por_unidad_de_luz_y_no_consume(self):
        placa, pila = (planos.leer()[key] for key in ('solar', 'pila'))

        def precio(plano):
            return plano.cost_at(0)['money'] / plano.rate_at(1)

        self.assertGreaterEqual(precio(pila), 2 * precio(placa))
        self.assertEqual(pila.base_upkeep, {})
        # Solo monedas: una colonia sin reservas también la levanta.
        self.assertEqual(set(pila.cost_at(0)), {'money'})


class PartidaDeNocheTests(TestCase):

    def setUp(self):
        user = User.objects.create_user(username='noctambula', password='noctambula123')
        self.player = Player.objects.create(user=user)
        bootstrap_colony(self.player)
        self.ceniza = Planeta.objects.create(
            partida=self.player, cuerpo='ceniza', **planeta.iniciales('ceniza'))
        self.player.mirando = 'ceniza'
        self.player.money = Decimal('100000')
        self.player.save(update_fields=['mirando', 'money'])
        self.dia = amanecer(self.ceniza.ciclo(), reloj.now()) + MINUTO
        self.noche = self.dia + DIA
        token = RefreshToken.for_user(user).access_token
        self.client.defaults['HTTP_AUTHORIZATION'] = f'Bearer {token}'

    def celda(self, key, x, y):
        blueprint = BuildingBlueprint.objects.get(key=key) if key else None
        return Parcel.objects.create(
            planeta=self.ceniza, owner=self.player, x=x, y=y, level=1 if key else 0,
            blueprint=blueprint)

    def a_las(self, cuando, desde=None):
        """El reloj parado en `cuando`, con la partida contada hasta `desde` (o hasta `cuando`)."""
        desde = desde or cuando
        Planeta.objects.filter(partida=self.player).update(avanzado_en=desde)
        Player.objects.filter(pk=self.player.pk).update(last_tick_at=desde)
        return mock.patch('django.utils.timezone.now', return_value=cuando)

    def partida(self):
        response = self.client.get(API + 'player/')
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()

    def construir(self, key, x, y):
        return self.client.post(API + 'parcels/build/', {'x': x, 'y': y, 'blueprint': key})

    def test_el_planeta_dice_el_turno_y_cuanto_falta(self):
        for cuando, de_noche, faltan in ((self.dia, False, 19), (self.noche, True, 7)):
            with self.a_las(cuando):
                turno = self.partida()['planeta']['turno']

            self.assertEqual((turno['de_noche'], turno['segundos']), (de_noche, faltan * 60))

        self.player.mirando = 'marte'
        self.player.save(update_fields=['mirando'])
        self.assertIsNone(self.partida()['planeta']['turno'])

    def test_de_noche_se_levanta_lo_mismo_que_de_dia(self):
        self.celda('solar', 5, 5)
        self.celda('banco', 5, 6)
        libre = self.celda(None, 6, 6)
        respuestas = []
        for cuando in (self.dia, self.noche):
            with self.a_las(cuando):
                margen = self.partida()['headroom']
                # Un banco más pide la placa: de noche no hay con qué, de día sí.
                respuesta = self.construir('banco', 6, 6)
            respuestas.append((margen, respuesta.status_code))
            Parcel.objects.filter(pk=libre.pk).update(
                blueprint=None, level=0, pending_level=0, ready_at=None)

        self.assertEqual(respuestas[0], respuestas[1])
        self.assertEqual(respuestas[0][1], 200)

    def test_la_noche_no_deja_saltarse_la_regla(self):
        self.celda(None, 6, 6)
        self.celda('banco', 5, 6)

        with self.a_las(self.noche):
            respuesta = self.construir('banco', 6, 6)

        self.assertEqual(respuesta.status_code, 400, respuesta.content)

    def test_el_caudal_es_el_del_turno(self):
        self.celda('solar', 5, 5)
        produce = []
        for cuando in (self.dia, self.noche):
            with self.a_las(cuando):
                produce.append(Decimal(self.partida()['production']['energy']))

        self.assertGreater(produce[0], produce[1])

    def test_los_bancos_sin_energia_no_ingresan_de_noche(self):
        # Dos bancos piden más de lo que da el Núcleo solo.
        bancos = [self.celda('banco', 5, 5), self.celda('banco', 8, 8)]
        self.celda('solar', 2, 2)
        una_noche = self.noche - MINUTO + NOCHE

        with self.a_las(una_noche, desde=self.noche - MINUTO):
            self.partida()

        for banco in bancos:
            banco.refresh_from_db()
            self.assertEqual(banco.stored, 0)

        with self.a_las(una_noche + MINUTO, desde=una_noche):
            self.partida()

        for banco in bancos:
            banco.refresh_from_db()
            self.assertGreater(banco.stored, 0)

    def catalogo(self):
        return {card['key'] for card in self.client.get(API + 'blueprints/').json()}

    def mirar(self, cuerpo):
        self.player.mirando = cuerpo
        self.player.save(update_fields=['mirando'])

    def test_se_levanta_en_ceniza_y_no_en_marte(self):
        self.celda(None, 6, 6)
        self.assertIn('pila', self.catalogo())

        self.mirar('marte')
        self.assertNotIn('pila', self.catalogo())
        self.assertIn('solar', self.catalogo())
        marte = self.player.celdas().filter(level=0).first() or Parcel.objects.create(
            planeta=Planeta.de(self.player), owner=self.player, x=6, y=6)
        respuesta = self.construir('pila', marte.x, marte.y)
        self.assertEqual(respuesta.status_code, 400, respuesta.content)
        self.assertEqual(respuesta.json()['error'], 'Aquí no se puede levantar')

        self.mirar('ceniza')
        respuesta = self.construir('pila', 6, 6)
        self.assertEqual(respuesta.status_code, 200, respuesta.content)

    def test_ahora_solo_la_propone_en_ceniza(self):
        # Con placa ya en pie, lo más barato que falta por tener puede ser cualquier cosa: se deja
        # el catálogo en la placa y la pila.
        BuildingBlueprint.objects.exclude(key__in=('solar', 'pila')).delete()
        self.celda('solar', 5, 5)
        self.celda(None, 6, 6)
        with self.a_las(self.dia):
            opciones = self.partida()['ahora']['opciones']

        self.assertIn('pila', [una['plano'] for una in opciones])

        self.mirar('marte')
        with self.a_las(self.dia):
            opciones = self.partida()['ahora']['opciones']

        self.assertNotIn('pila', [una['plano'] for una in opciones])

    def test_una_colonia_sin_luz_de_noche_la_levanta_y_no_se_queda_bloqueada(self):
        # Tres bancos piden más de lo que da el Núcleo: de noche, con la placa parada, falta luz.
        for x in (5, 6, 7):
            self.celda('banco', x, 5)
        self.celda('solar', 5, 6)
        self.celda(None, 6, 6)
        # Sin reservas y sin dinero de sobra: justo lo que cuesta.
        self.player.money = Decimal('360')
        self.player.save(update_fields=['money'])

        with self.a_las(self.noche):
            antes = self.partida()
            respuesta = self.construir('pila', 6, 6)

        self.assertLess(
            Decimal(antes['production']['energy']), Decimal(antes['consumption']['energy']))
        self.assertEqual(respuesta.status_code, 200, respuesta.content)

        despues = self.noche + MINUTO
        with self.a_las(despues, desde=self.noche):
            produce = Decimal(self.partida()['production']['energy'])

        self.assertGreater(produce, Decimal(antes['production']['energy']))
