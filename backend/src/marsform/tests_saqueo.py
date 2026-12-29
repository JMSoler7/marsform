"""El saqueo (issue #725)."""
from datetime import timedelta
from decimal import Decimal

from django.contrib.auth.models import User
from django.test import SimpleTestCase, TestCase
from django.utils import timezone
from rest_framework_simplejwt.tokens import RefreshToken

from .catalogo import SAQUEO
from .models import (
    Averia, BuildingBlueprint, Parcel, Planeta, Player, Saqueo, Soldier,
)
from .motor import saqueo

API = '/api/marsform/'
CLASES = ('hielo', 'metales', 'minerales')


class ReglasTests(SimpleTestCase):

    def destinos(self, hechos, semilla=7):
        return saqueo.destinos(
            semilla=semilla, cuerpo='marte', hechos=hechos, clases=CLASES, reglas=SAQUEO)

    def test_uno_da_monedas_dos_reservas_y_uno_va_por_encima(self):
        for semilla in range(40):
            for hechos in range(5):
                tres = self.destinos(hechos, semilla)
                self.assertEqual(tres[0]['recurso'], saqueo.MONEDAS)
                self.assertEqual(len({one['recurso'] for one in tres}), 3)
                self.assertEqual(len({one['tipo'] for one in tres}), 3)
                self.assertEqual(sum(one['arriba'] for one in tres), 1)
        self.assertEqual(self.destinos(0)[0]['tipo'], 'tranquilo')
        self.assertFalse(self.destinos(0)[0]['arriba'])

    def test_cambian_con_cada_saqueo(self):
        self.assertEqual(self.destinos(3), self.destinos(3))
        self.assertNotEqual(self.destinos(3), self.destinos(4))

    def test_el_nivel_sale_de_la_fuerza_y_sube_mas_despacio(self):
        self.assertEqual(saqueo.nivel([1, 1, 1], arriba=False, reglas=SAQUEO), 1)
        niveles = [
            saqueo.nivel([1.1 ** (n - 1)] * 3, arriba=False, reglas=SAQUEO) for n in range(1, 8)]
        self.assertEqual(niveles, sorted(niveles))
        self.assertTrue(all(nivel <= n for n, nivel in enumerate(niveles, start=1)), niveles)
        self.assertGreater(
            saqueo.nivel([1], arriba=True, reglas=SAQUEO),
            saqueo.nivel([1], arriba=False, reglas=SAQUEO))

    def test_el_de_arriba_paga_mas(self):
        base = {'recurso': 'monedas', 'tipo': 'tranquilo', 'arriba': False}
        abajo = saqueo.valores(base, mejora_monedas=1000, mejora_material=5, reglas=SAQUEO)
        arriba = saqueo.valores(
            {**base, 'arriba': True}, mejora_monedas=1000, mejora_material=5, reglas=SAQUEO)
        self.assertGreater(sum(arriba['monedas']), sum(abajo['monedas']))
        self.assertEqual(abajo['material'], [0] * 6)


class ApiTests(TestCase):

    def setUp(self):
        user = User.objects.create_user(username='saqueo', password='saqueo12345')
        self.client.defaults['HTTP_AUTHORIZATION'] = (
            f'Bearer {RefreshToken.for_user(user).access_token}')
        self.jugador()
        self.player = Player.objects.get(user=user)

    def jugador(self):
        response = self.client.get(API + 'player/')
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()

    def destinos(self, escolta=None):
        params = {} if escolta is None else {'escolta': ','.join(map(str, escolta))}
        response = self.client.get(API + 'saqueo/', params)
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()

    def empezar(self, destino=0, **datos):
        return self.client.post(
            API + 'saqueo/empezar/', {'destino': destino, **datos}, content_type='application/json')

    def empezada(self, destino=0, **datos):
        response = self.empezar(destino, **datos)
        self.assertEqual(response.status_code, 201, response.content)
        return response.json()

    def adelantar(self, segundos=600):
        for run in Saqueo.objects.all():
            Saqueo.objects.filter(pk=run.pk).update(
                iniciada_en=run.iniciada_en - timedelta(seconds=segundos))

    def terminar(self, partida, fin='ganas', vetas=0, monedas=None, material=None, **datos):
        picado = [1] * vetas + [0] * (6 - vetas)
        if monedas is None:
            monedas = sum(partida['monedas'][:vetas])
        if material is None:
            material = sum(partida['material'][:vetas])
        return self.client.post(API + 'saqueo/terminar/', {
            'saqueo': partida['saqueo'], 'fin': fin, 'picado': picado, 'monedas': monedas,
            'material': material, 'duracion': 120, 'caidos': [], **datos,
        }, content_type='application/json')

    def test_un_saqueo_vuelve_a_poner_en_marcha_bancos_y_perforadoras(self):
        hace_un_mes = timezone.now() - timedelta(days=30)
        Player.objects.filter(pk=self.player.pk).update(last_tick_at=hace_un_mes)
        lleno = self.jugador()
        banco = lleno['pasivo']['monedas']
        self.assertEqual(Decimal(banco['lleva']), Decimal(banco['tope']))
        self.assertEqual(Decimal(lleno['ingreso_monedas']), 0)

        partida = self.empezada()
        self.adelantar()
        vuelta = self.terminar(partida, fin='retirada').json()['player']
        self.assertEqual(Decimal(vuelta['pasivo']['monedas']['lleva']), 0)
        self.assertGreater(Decimal(vuelta['ingreso_monedas']), 0)

    def cobrado(self, partida, **datos):
        antes = Decimal(self.jugador()['money'])
        self.adelantar()
        response = self.terminar(partida, **datos)
        self.assertEqual(response.status_code, 200, response.content)
        body = response.json()
        # Con lo que entra solo entre las dos peticiones, céntimos.
        self.assertAlmostEqual(
            float(Decimal(body['player']['money']) - antes), body['botin']['monedas'], delta=1)
        return body

    def averiar(self):
        for soldier in Soldier.objects.filter(parcel__owner=self.player):
            Averia.objects.bulk_create([
                Averia(soldier=soldier, hasta=timezone.now() + timedelta(hours=1))
                for _ in range(soldier.slots)])

    def taller(self, chasis='raso', nivel=1, x=5):
        plano = BuildingBlueprint.objects.get(key=chasis)
        ya = Soldier.objects.filter(parcel__owner=self.player, parcel__blueprint=plano).first()
        if ya:
            Parcel.objects.filter(pk=ya.parcel_id).update(level=nivel)
            return Soldier.objects.get(pk=ya.pk)
        parcel = Parcel.objects.create(
            planeta=Planeta.de(self.player), x=x, y=5, owner=self.player, blueprint=plano,
            level=nivel)
        return Soldier.objects.get_or_create(
            parcel=parcel)[0]

    def test_sin_tripode_en_pie_se_sale_con_uno_de_repuesto_y_no_cuesta_nada(self):
        self.averiar()
        self.assertTrue(self.destinos()['repuesto'])
        antes = Decimal(self.jugador()['money'])
        partida = self.empezada()
        self.assertEqual([one['id'] for one in partida['automatas']], [0])
        self.assertAlmostEqual(float(Decimal(partida['player']['money']) - antes), 0, delta=1)
        self.assertEqual(partida['player']['saqueos'], [{'saqueo': partida['saqueo']}])

    def test_irse_con_parte_vaciarlo_y_caer(self):
        parte = self.cobrado(self.empezada(), vetas=3)
        self.assertEqual(parte['botin']['vetas'], 3)
        self.assertFalse(parte['botin']['pleno'])
        self.assertEqual(parte['botin']['extra'], 0)

        partida = self.empezada()
        entero = self.cobrado(partida, vetas=6)
        total = sum(partida['monedas'])
        self.assertTrue(entero['botin']['pleno'])
        self.assertEqual(entero['botin']['monedas'], int(total * 1.25))

        partida = self.empezada()
        caida = self.cobrado(partida, fin='caes', vetas=4, caidos=[0])
        total = sum(partida['monedas'][:4])
        self.assertEqual(caida['botin']['monedas'], int(total * 0.2 + 1e-6))
        self.assertEqual(caida['botin']['perdido'], total - caida['botin']['monedas'])

    def test_solo_se_cobra_una_vez(self):
        partida = self.empezada()
        self.cobrado(partida, vetas=2)
        dinero = self.jugador()['money']
        self.assertEqual(self.terminar(partida, vetas=2).status_code, 400)
        self.assertLess(Decimal(self.jugador()['money']) - Decimal(dinero), 1)

    def test_solo_uno_abierto(self):
        partida = self.empezada()
        response = self.empezar()
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()['saqueo'], partida['saqueo'])

    def test_no_se_cree_mas_botin_que_vetas_ni_menos_tiempo(self):
        partida = self.empezada()
        self.adelantar()
        tope = sum(partida['monedas'][:2]) + partida['bichos']
        for datos in (
            {'vetas': 2, 'monedas': tope + 5},
            {'vetas': 0, 'material': 3},
            {'vetas': 6, 'duracion': 20},
            {'vetas': 1, 'duracion': 5000},
            {'vetas': 1, 'caidos': [99]},
            {'vetas': 1, 'fin': 'otra'},
        ):
            self.assertEqual(self.terminar(partida, **datos).status_code, 400, datos)
        self.assertEqual(self.terminar(partida, vetas=2, monedas=tope).status_code, 200)

    def test_las_reservas_van_al_almacen_y_lo_que_no_cabe_se_pierde(self):
        partida = self.empezada(1)
        clase = partida['recurso']
        self.assertIn(clase, CLASES)
        body = self.cobrado(partida, vetas=3)
        guardado = sum(partida['material'][:3])
        self.assertEqual(body['botin']['material'], guardado)
        self.assertEqual(getattr(Planeta.de(self.player), clase), guardado)

        partida = self.empezada(1)
        clase = partida['recurso']
        Planeta.objects.filter(partida=self.player).update(**{clase: 298})
        body = self.cobrado(partida, vetas=3)
        self.assertEqual(body['botin']['material'], 2)
        self.assertEqual(body['botin']['no_cabe'], sum(partida['material'][:3]) - 2)
        self.assertEqual(getattr(Planeta.de(self.player), clase), 300)

    def test_cambian_los_destinos_al_volver(self):
        antes = self.destinos()['destinos']
        self.assertEqual(self.destinos()['destinos'], antes)
        self.cobrado(self.empezada(), vetas=1)
        self.assertNotEqual(self.destinos()['destinos'], antes)

    def test_tus_automatas_quedan_ocupados_y_los_caidos_averiados(self):
        tripode = self.taller('raso', nivel=1)
        nevera = self.taller('cryo', nivel=1, x=6)
        self.assertFalse(self.destinos()['repuesto'])

        partida = self.empezada(escolta=[nevera.pk])
        self.assertEqual([one['chasis'] for one in partida['automatas']], ['raso', 'cryo'])
        self.assertEqual(tripode.playing_count, 1)
        ids = [one['id'] for one in partida['automatas']]
        self.cobrado(partida, fin='caes', caidos=ids)
        self.assertEqual(Averia.objects.filter(soldier__in=[tripode, nevera]).count(), 2)
        self.assertEqual(tripode.playing_count, 0)

    def test_el_nivel_y_la_paga_siguen_a_los_talleres(self):
        antes = self.destinos()['destinos']
        for x, chasis in enumerate(('raso', 'cryo'), start=5):
            self.taller(chasis, nivel=7, x=x)
        despues = self.destinos()['destinos']
        for uno, otro in zip(antes, despues):
            self.assertGreater(otro['nivel'], uno['nivel'])
            self.assertGreater(otro['monedas'], uno['monedas'])

    def test_una_escolta_que_no_esta_libre_no_entra(self):
        self.assertEqual(self.empezar(escolta=[12345]).status_code, 400)
        self.assertEqual(self.empezar(destino=3).status_code, 400)
        self.assertFalse(Saqueo.objects.exists())
