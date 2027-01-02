"""El saqueo (issue #725)."""
from datetime import timedelta
from decimal import Decimal

from django.conf import settings
from django.contrib.auth.models import User
from django.test import SimpleTestCase, TestCase
from django.utils import timezone
from rest_framework_simplejwt.tokens import RefreshToken

from .catalogo import SAQUEO
from .equilibrio import equilibrio
from .models import (
    Averia, BuildingBlueprint, Parcel, Planeta, Player, Saqueo, Soldier,
)
from .catalogo import MURALLA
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

    def test_el_nivel_sale_de_lo_lejos_que_has_llegado(self):
        niveles = [saqueo.nivel(anillo, arriba=False, reglas=SAQUEO) for anillo in range(60)]
        self.assertEqual(niveles[:7], [1, 1, 1, 2, 2, 3, 3])
        self.assertEqual(niveles, sorted(niveles))
        self.assertEqual(niveles[-1], SAQUEO['nivel']['max'])
        self.assertGreater(
            saqueo.nivel(1, arriba=True, reglas=SAQUEO),
            saqueo.nivel(1, arriba=False, reglas=SAQUEO))

    def test_un_campo_mas_duro_paga_mas(self):
        base = {'recurso': 'monedas', 'tipo': 'tranquilo', 'arriba': False}
        uno, cinco = (
            sum(saqueo.valores(
                base, anillo=1, nivel=nivel, reglas=SAQUEO)['monedas'])
            for nivel in (1, 5))
        self.assertAlmostEqual(cinco / uno, 1.4, places=1)

    def test_el_de_arriba_paga_mas(self):
        base = {'recurso': 'monedas', 'tipo': 'tranquilo', 'arriba': False}
        abajo = saqueo.valores(base, anillo=1, reglas=SAQUEO)
        arriba = saqueo.valores(
            {**base, 'arriba': True}, anillo=1, reglas=SAQUEO)
        self.assertGreater(sum(arriba['monedas']), sum(abajo['monedas']))
        self.assertEqual(abajo['material'], [0] * 6)

    @equilibrio
    def test_en_el_anillo_6_un_destino_da_la_mitad_de_material_que_antes(self):
        """Unas 50 toneladas, para que conquistar y tener extractores pesen (#996)."""
        for tipo in SAQUEO['tipos']:
            for arriba in (False, True):
                destino = {'recurso': 'hielo', 'tipo': tipo, 'arriba': arriba}
                nivel = saqueo.nivel(6, arriba=arriba, reglas=SAQUEO)
                total = sum(saqueo.valores(
                    destino, anillo=6, nivel=nivel, reglas=SAQUEO)['material'])
                self.assertGreaterEqual(total, 30, destino)
                self.assertLessEqual(total, 70, destino)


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

    def test_el_material_se_guarda_sin_techo(self):
        """Dos destinos pagan en material, y entra entero (`docs/diseno.md` §23)."""
        destinos = self.destinos()['destinos']
        indice = next(i for i, one in enumerate(destinos) if one['recurso'] != saqueo.MONEDAS)
        recurso = destinos[indice]['recurso']
        Planeta.objects.filter(partida=self.player).update(**{recurso: Decimal('5000')})
        partida = self.empezada(destino=indice)
        body = self.cobrado(partida, vetas=3)
        traido = body['botin']['material']
        self.assertGreater(traido, 0)
        cantidades = {one['key']: Decimal(one['cantidad']) for one in body['player']['reservas']}
        self.assertEqual(cantidades[recurso], 5000 + traido)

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

    def test_cambian_los_destinos_al_volver(self):
        antes = self.destinos()['destinos']
        self.assertEqual(self.destinos()['destinos'], antes)
        # Solo cambian el tipo y cuál va por encima: con dos viajes ya no pueden coincidir siempre.
        vistos = []
        for _ in range(3):
            self.cobrado(self.empezada(), vetas=1)
            vistos.append(self.destinos()['destinos'])
        self.assertTrue(any(uno != antes for uno in vistos))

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

    def test_el_nivel_sigue_a_lo_conquistado_y_no_a_los_modulos(self):
        antes = self.destinos()['destinos']
        Soldier.objects.filter(parcel__owner=self.player).update(modulos={'municion': 6})
        self.assertEqual(
            [one['nivel'] for one in self.destinos()['destinos']], [one['nivel'] for one in antes])
        ox, oy = settings.GAME_ORIGIN
        Parcel.objects.update_or_create(
            planeta=Planeta.de(self.player), x=ox + 9, y=oy, defaults={'owner': self.player})
        for uno, otro in zip(antes, self.destinos()['destinos']):
            self.assertGreater(otro['nivel'], uno['nivel'])
            self.assertGreater(otro['monedas'], uno['monedas'])

    def test_la_paga_no_mira_las_mejoras_del_tirador(self):
        antes = self.destinos()['destinos']
        barras = [one['key'] for one in MURALLA['tirador_mejoras']['barras']]
        Player.objects.filter(pk=self.player.pk).update(tirador={key: 3 for key in barras})
        # Repetir el mismo campo no rinde más por ir mejorado (#967).
        self.assertEqual(self.destinos()['destinos'], antes)

    def test_una_escolta_que_no_esta_libre_no_entra(self):
        self.assertEqual(self.empezar(escolta=[12345]).status_code, 400)
        self.assertEqual(self.empezar(destino=3).status_code, 400)
        self.assertFalse(Saqueo.objects.exists())
