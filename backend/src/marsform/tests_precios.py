"""Los precios en reservas: el catálogo, las reglas y la API."""
from decimal import Decimal

from django.contrib.auth.models import User
from django.test import SimpleTestCase, TestCase, override_settings
from rest_framework_simplejwt.tokens import RefreshToken

from . import terrain
from .bootstrap import bootstrap_colony
from .models import BuildingBlueprint, Parcel, Planeta, Player
from .motor import construccion, economia, planos, reservas


class PreciosDelCatalogoTests(SimpleTestCase):

    def setUp(self):
        self.planos = planos.leer()

    def precios(self, plano):
        """`(nivel al que se llega, precio)` de toda la escalera."""
        return [(nivel + 1, plano.cost_at(nivel)) for nivel in range(plano.max_level)]

    def test_todo_precio_cabe_en_el_techo_alcanzable(self):
        # Alcanzable: el techo base y una nave de acopio. Se pueden poner más, pero ningún precio
        # las pide.
        techo = reservas.CATALOGO['techo_base'] + self.planos['acopio'].sube_techo
        for key, plano in self.planos.items():
            for nivel, coste in self.precios(plano):
                for clase, cantidad in coste.items():
                    with self.subTest(plano=key, nivel=nivel, clase=clase):
                        self.assertIn(clase, (economia.MONEY, *reservas.CLASES))
                        if clase != economia.MONEY:
                            self.assertLessEqual(cantidad, techo)

    def test_hasta_el_nivel_7_se_junta_en_10_minutos_con_una_perforadora(self):
        # Issue #449. Lo de dos reservas se suma: una sola perforadora las saca una detrás de otra.
        # El Puerto queda fuera: es de «lo largo y grande» (`diseno.md` §9).
        en_diez_minutos = self.planos['perforadora'].extrae_por_hora / 6
        for key, plano in self.planos.items():
            if key == 'puerto':
                continue
            for nivel, coste in self.precios(plano):
                if nivel > 7:
                    continue
                pide = sum(coste.get(clase, 0) for clase in reservas.CLASES)
                with self.subTest(plano=key, nivel=nivel):
                    self.assertLessEqual(pide, en_diez_minutos)
                    self.assertLessEqual(pide, reservas.CATALOGO['techo_base'])

    def test_lo_que_saca_y_guarda_reservas_se_paga_solo_con_monedas(self):
        for key in ('perforadora', 'acopio'):
            for nivel, coste in self.precios(self.planos[key]):
                with self.subTest(plano=key, nivel=nivel):
                    self.assertEqual(set(coste), {economia.MONEY})

    def test_las_plazas_del_arranque_solo_piden_monedas(self):
        # La cochera y las primeras series del Trípode: una reserva aquí son horas de perforadora
        # antes de poder sacar una máquina más (#318).
        precios = [self.planos['cochera'].cost_at(0)]
        precios += [self.planos['raso'].cost_at(nivel) for nivel in (1, 2)]
        for coste in precios:
            self.assertEqual(set(coste), {economia.MONEY})

    def test_la_apertura_y_los_primeros_niveles_solo_piden_monedas(self):
        for key in ('solar', 'banco', 'piezas'):
            self.assertEqual(set(self.planos[key].cost_at(0)), {economia.MONEY}, key)
        for key, plano in self.planos.items():
            for nivel, coste in self.precios(plano):
                if 1 < nivel < planos.PRECIOS_DESDE_NIVEL:
                    with self.subTest(plano=key, nivel=nivel):
                        self.assertEqual(set(coste), {economia.MONEY})
        self.assertEqual(
            set(self.planos['raso'].cost_at(planos.PRECIOS_DESDE_NIVEL - 1)),
            {economia.MONEY, 'metales'})


# La subvención entra sola en la cartera: parada, para comparar monedas al céntimo.
@override_settings(GAME_STIPEND_RATE=Decimal('0'))
class CobroDeReservasTests(TestCase):

    def setUp(self):
        user = User.objects.create_user(username='minera', password='minera123')
        self.player = Player.objects.create(user=user)
        bootstrap_colony(self.player)
        Player.objects.filter(pk=self.player.pk).update(money=50000)
        token = RefreshToken.for_user(user).access_token
        self.client.defaults['HTTP_AUTHORIZATION'] = f'Bearer {token}'
        ocupadas = set(self.player.parcels.values_list('x', 'y'))
        libres = [
            (x, y) for x in range(-6, 7) for y in range(-6, 7)
            if terrain.cell_ring(x, y) >= 1 and (x, y) not in ocupadas]
        # Luz de sobra, para que solo falte lo que se prueba. Y la cadena del tutorial en pie: sin
        # ella las obras terminan al momento y no habría nada que cancelar. El banco no da nada, que
        # sus monedas entran solas y aquí se compara al céntimo.
        BuildingBlueprint.objects.filter(key='banco').update(base_rate=0)
        for celda, key in zip(libres, ('solar', 'banco', 'piezas')):
            self.parcela(celda, key, 5 if key == 'solar' else 1)
        self.vacia = self.parcela(libres[3])

    def parcela(self, celda, key=None, level=0):
        return Parcel.objects.create(
            planeta=Planeta.de(self.player), owner=self.player, x=celda[0], y=celda[1], level=level,
            blueprint=key and BuildingBlueprint.objects.get(key=key))

    def dar(self, **cantidades):
        Planeta.de(self.player)
        Planeta.objects.filter(partida=self.player).update(**cantidades)

    def hay(self):
        mundo = Planeta.de(self.player)
        self.player.refresh_from_db()
        return self.player.money, mundo.metales, mundo.minerales

    def post(self, path, parcela, **datos):
        return self.client.post(
            f'/api/marsform/parcels/{path}/', data={'x': parcela.x, 'y': parcela.y, **datos},
            content_type='application/json')

    def test_sin_reservas_no_se_levanta_y_dice_cuanto_falta(self):
        self.dar(metales=Decimal('24.5'))

        respuesta = self.post('build', self.vacia, blueprint='depuradora')

        self.assertEqual(respuesta.status_code, 400)
        self.assertEqual(
            respuesta.json()['error'], 'Te faltan 1 t de metales y 25 t de minerales')
        self.assertEqual(self.hay(), (50000, Decimal('24.5'), 0))

    def test_se_descuentan_y_al_cancelar_vuelven_enteras(self):
        self.dar(metales=45, minerales=35)

        respuesta = self.post('build', self.vacia, blueprint='depuradora')

        self.assertEqual(respuesta.status_code, 200, respuesta.content)
        self.assertEqual(self.hay(), (48600, 20, 10))
        cantidades = {r['key']: r['cantidad'] for r in respuesta.json()['player']['reservas']}
        self.assertEqual(cantidades['metales'], '20.0000')

        self.assertEqual(self.post('cancel', self.vacia).status_code, 200)
        self.assertEqual(self.hay(), (50000, 45, 35))

    def test_subir_de_nivel_tambien_las_pide_y_las_cobra(self):
        banco = self.parcela((self.vacia.x, self.vacia.y + 20), 'banco', 5)
        coste = banco.blueprint.cost_at(5)

        respuesta = self.post('upgrade', banco)
        self.assertEqual(respuesta.status_code, 400)
        self.assertEqual(respuesta.json()['error'], f'Te faltan {coste["metales"]} t de metales')

        self.dar(metales=coste['metales'])
        self.assertEqual(self.post('upgrade', banco).status_code, 200)
        self.assertEqual(self.hay()[1], 0)

    def test_acelerar_se_paga_solo_con_monedas(self):
        self.dar(metales=25, minerales=25)
        self.post('build', self.vacia, blueprint='depuradora')

        respuesta = self.post('rush', self.vacia)

        self.assertEqual(respuesta.status_code, 200, respuesta.content)
        monedas, metales, minerales = self.hay()
        self.assertLess(monedas, 48600)
        self.assertEqual((metales, minerales), (0, 0))

    def test_el_motor_dice_lo_que_falta_de_cada_reserva(self):
        rechazo = construccion.precio_de_levantar(
            planos.leer()['depuradora'], monedas=Decimal('5000'),
            margen={'energy': Decimal('100')}, existencias={'metales': Decimal('10')})

        self.assertEqual(rechazo.motivo, construccion.SIN_RESERVAS)
        self.assertEqual(rechazo.faltas, {'metales': 15, 'minerales': 25})
