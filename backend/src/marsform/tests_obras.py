"""Lo que se construye en una celda tuya (`docs/diseno.md` §23)."""

from datetime import timedelta
from decimal import Decimal

from django.conf import settings
from django.contrib.auth.models import User
from django.test import TestCase

from . import terrain
from .bootstrap import find_landing_cell
from .catalogo import OBRAS
from .models import Parcel, Planeta, Player, Saqueo, Soldier

API = '/api/marsform/'


class ExtractorTests(TestCase):

    def setUp(self):
        user = User.objects.create_user(username='obras', password='obras12345')
        token = self.client.post(
            '/api/auth/token/', {'username': 'obras', 'password': 'obras12345'}).json()['access']
        self.client.defaults['HTTP_AUTHORIZATION'] = f'Bearer {token}'
        self.client.get(API + 'player/')
        self.player = Player.objects.get(user=user)
        self.player.money = Decimal('1000')
        self.player.save(update_fields=['money'])
        self.celda = Parcel.objects.create(
            planeta=Planeta.de(self.player), x=5, y=5, owner=self.player)

    def construir(self, material='hielo', x=5, y=5):
        return self.client.post(
            API + 'obras/extractor/', {'x': x, 'y': y, 'material': material},
            content_type='application/json')

    def saquear(self, fin):
        partida = self.client.post(
            API + 'saqueo/empezar/', {'destino': 0}, content_type='application/json').json()
        run = Saqueo.objects.get(pk=partida['saqueo'])
        Saqueo.objects.filter(pk=run.pk).update(
            iniciada_en=run.iniciada_en - timedelta(seconds=600))
        response = self.client.post(API + 'saqueo/terminar/', {
            'saqueo': run.pk, 'fin': fin, 'picado': [0] * 6, 'monedas': 0, 'material': 0,
            'duracion': 120, 'caidos': [],
        }, content_type='application/json')
        self.assertEqual(response.status_code, 200, response.content)
        return {one['key']: int(one['cantidad']) for one in response.json()['player']['reservas']}

    def test_se_paga_y_solo_cabe_uno(self):
        response = self.construir()
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()['parcel']['extractor'], 'hielo')
        self.assertEqual(
            Decimal(response.json()['player']['money']), 1000 - OBRAS['extractor']['monedas'])
        self.assertEqual(self.construir('metales').status_code, 400)

    def test_no_se_construye_en_celda_ajena_ni_sin_monedas_ni_de_cualquier_cosa(self):
        self.assertEqual(self.construir(x=9).status_code, 400)
        self.assertEqual(self.construir('oro').status_code, 400)
        self.player.money = Decimal('1')
        self.player.save(update_fields=['money'])
        self.assertEqual(self.construir().status_code, 400)

    def test_produce_al_ganar_y_no_al_perder(self):
        self.construir()
        self.assertEqual(self.saquear('caes')['hielo'], 0)
        self.assertEqual(self.saquear('ganas')['hielo'], OBRAS['extractor']['da'])

    def test_demoler_devuelve_la_mitad(self):
        self.construir()
        response = self.client.post(
            API + 'obras/demoler/', {'x': 5, 'y': 5}, content_type='application/json')
        self.assertEqual(response.status_code, 200, response.content)
        self.assertIsNone(response.json()['parcel']['extractor'])
        self.assertEqual(
            Decimal(response.json()['player']['money']),
            1000 - OBRAS['extractor']['monedas'] // 2)

    def test_un_modulo_pide_plano_y_material_y_sube_la_maquina(self):
        tripode = Soldier.objects.get(parcel__owner=self.player)
        planeta = Planeta.de(self.player)

        def construir(x=5):
            return self.client.post(
                API + 'obras/modulo/',
                {'x': x, 'y': 5, 'modulo': 'blindaje', 'soldier': tripode.pk},
                content_type='application/json')

        self.assertEqual(construir().status_code, 400)  # sin plano
        Player.objects.filter(pk=self.player.pk).update(planos=['blindaje'])
        self.assertEqual(construir().status_code, 400)  # sin material
        planeta.metales = 100
        planeta.save(update_fields=['metales'])
        Parcel.objects.create(planeta=planeta, x=6, y=5, owner=self.player)

        self.assertEqual(construir().status_code, 200)
        self.assertEqual(construir(6).status_code, 200)
        self.assertEqual(construir(6).status_code, 400)  # la celda ya está ocupada
        tripode.refresh_from_db()
        self.assertEqual(tripode.modulos, {'blindaje': 2})

        response = self.client.post(
            API + 'obras/demoler/', {'x': 6, 'y': 5}, content_type='application/json')
        self.assertEqual(response.status_code, 200, response.content)
        tripode.refresh_from_db()
        planeta.refresh_from_db()
        self.assertEqual(tripode.modulos, {'blindaje': 1})
        coste = OBRAS['modulo']
        self.assertEqual(planeta.metales, 100 - 2 * coste['material'] + coste['material'] // 2)
        # Al máximo no se construye más.
        Soldier.objects.filter(pk=tripode.pk).update(modulos={'blindaje': coste['tope']})
        self.assertEqual(construir(6).status_code, 400)

    def test_la_conquista_rapida_toma_la_celda_y_cobra(self):
        cx, cy = find_landing_cell()
        ocupadas = {*terrain.cache_map(self.player.map_seed), tuple(settings.GAME_ORIGIN)}
        celda = next(
            c for c in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)) if c not in ocupadas)
        response = self.client.post(
            API + 'conquista/rapida/', {'x': celda[0], 'y': celda[1]},
            content_type='application/json')
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()['parcel']['owner'], 'obras')
        ganado = response.json()['ganado']
        self.assertEqual(ganado['plano']['nombre'], 'Blindaje')
        self.assertEqual(ganado['materiales'], {'metales': OBRAS['modulo']['material']})
        self.assertGreater(Decimal(ganado['monedas']), 0)
        self.assertGreater(Decimal(response.json()['player']['money']), 1000)

    def test_la_conquista_rapida_despeja_un_nido(self):
        nido = self.client.get(API + 'incursion/nidos/').json()[0]
        response = self.client.post(
            API + 'incursion/rapida/', {'x': nido['x'], 'y': nido['y']},
            content_type='application/json')
        self.assertEqual(response.status_code, 200, response.content)
        quedan = self.client.get(API + 'incursion/nidos/').json()
        self.assertNotIn((nido['x'], nido['y']), [(one['x'], one['y']) for one in quedan])
