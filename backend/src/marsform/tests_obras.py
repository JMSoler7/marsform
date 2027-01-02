"""Lo que se construye en una celda tuya (`docs/diseno.md` §23 y §24)."""

from datetime import timedelta
from decimal import Decimal
from unittest.mock import patch

from django.conf import settings
from django.contrib.auth.models import User
from django.test import TestCase, override_settings

from . import premios, terrain
from .bootstrap import find_landing_cell
from .catalogo import OBRAS
from .models import ConquistaJugada, Parcel, Planeta, Player, Saqueo, Soldier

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

    def test_cada_extractor_cuesta_mas_y_quitarlo_no_da_dinero(self):
        for x in (6, 7):
            Parcel.objects.create(planeta=Planeta.de(self.player), x=x, y=5, owner=self.player)
        precios = []
        for x in (5, 6, 7):
            jugador = self.client.get(API + 'player/').json()
            precios.append(jugador['extractor']['precio'])
            dado = self.construir(x=x).json()['player']
            self.assertEqual(Decimal(jugador['money']) - Decimal(dado['money']), precios[-1])
        self.assertEqual(precios, sorted(set(precios)))

        jugador = self.client.get(API + 'player/').json()
        self.assertEqual(jugador['extractor']['devuelve'], precios[-1] // 2)
        dado = self.client.post(
            API + 'obras/demoler/', {'x': 7, 'y': 5}, content_type='application/json').json()['player']
        self.assertEqual(Decimal(dado['money']) - Decimal(jugador['money']), precios[-1] // 2)
        self.assertEqual(dado['extractor']['precio'], precios[-1])

    def modulo(self, x, y, modulo='blindaje'):
        return self.client.post(
            API + 'obras/modulo/', {'x': x, 'y': y, 'modulo': modulo},
            content_type='application/json')

    def subir(self, x, y):
        return self.client.post(
            API + 'obras/subir/', {'x': x, 'y': y}, content_type='application/json')

    def preparar_modulos(self):
        """Plano y material de sobra, y celdas tuyas: dos pegadas al Trípode y una lejos."""
        self.planeta = Planeta.de(self.player)
        self.planeta.metales = self.planeta.minerales = self.planeta.hielo = 100
        self.planeta.save(update_fields=['metales', 'minerales', 'hielo'])
        self.x, self.y = find_landing_cell()
        for dx in (1, -1):
            Parcel.objects.create(
                planeta=self.planeta, x=self.x + dx, y=self.y, owner=self.player)
        Player.objects.filter(pk=self.player.pk).update(
            planos=[{'chasis': 'raso', 'modulo': 'blindaje'}, {'chasis': 'cryo', 'modulo': 'motor'}])
        return Soldier.objects.get(parcel__owner=self.player)

    def test_un_modulo_solo_cabe_pegado_a_su_taller_con_plano_y_una_vez(self):
        tripode = self.preparar_modulos()
        x, y = self.x, self.y

        self.assertEqual(self.modulo(5, 5).status_code, 400)  # lejos del taller
        self.assertEqual(self.modulo(x + 1, y, 'motor').status_code, 400)  # plano de otro chasis
        self.assertEqual(self.modulo(x + 1, y, 'optica').status_code, 400)  # sin plano
        self.assertEqual(self.modulo(x + 1, y).status_code, 200)
        self.assertEqual(self.modulo(x + 1, y).status_code, 400)  # la celda ya está ocupada
        self.assertEqual(self.modulo(x - 1, y).status_code, 400)  # la máquina ya lo lleva
        tripode.refresh_from_db()
        self.assertEqual(tripode.modulos, {'blindaje': 1})
        self.planeta.refresh_from_db()
        self.assertEqual(self.planeta.metales, 100 - OBRAS['modulo']['material'])

    def test_el_taller_no_se_demuele(self):
        """Demolerlo sería perder su máquina para siempre."""
        tripode = self.preparar_modulos()
        response = self.client.post(
            API + 'obras/demoler/', {'x': self.x, 'y': self.y}, content_type='application/json')
        self.assertEqual(response.status_code, 400)
        self.assertTrue(Soldier.objects.filter(pk=tripode.pk, parcel__blueprint__isnull=False).exists())

    def test_subir_cobra_monedas_y_mejora_en_batalla_y_demoler_lo_deshace(self):
        tripode = self.preparar_modulos()
        x, y = self.x + 1, self.y
        self.assertEqual(self.subir(x, y).status_code, 400)  # no hay módulo
        self.assertEqual(self.modulo(x, y).status_code, 200)

        def vida():
            ConquistaJugada.objects.all().delete()
            response = self.client.post(
                API + 'conquista/empezar/', {'x': self.x, 'y': self.y + 1},
                content_type='application/json')
            self.assertEqual(response.status_code, 201, response.content)
            return response.json()['automatas'][0]['vida']

        antes = vida()
        dinero = 1000 - OBRAS['modulo']['monedas']
        primero, segundo = OBRAS['modulo']['subir']['monedas'], None
        for _ in range(2):
            response = self.subir(x, y)
            self.assertEqual(response.status_code, 200, response.content)
            segundo = segundo or response.json()['parcel']['modulo']['subir']
        self.assertGreater(segundo, primero)
        self.assertEqual(Decimal(response.json()['player']['money']), dinero - primero - segundo)
        tripode.refresh_from_db()
        self.assertEqual(tripode.modulos, {'blindaje': 3})
        self.assertGreater(vida(), antes)

        response = self.client.post(
            API + 'obras/demoler/', {'x': x, 'y': y}, content_type='application/json')
        self.assertEqual(response.status_code, 200, response.content)
        tripode.refresh_from_db()
        self.planeta.refresh_from_db()
        self.assertEqual(tripode.modulos, {})
        gastado = OBRAS['modulo']['monedas'] + primero + segundo
        self.assertEqual(
            Decimal(response.json()['player']['money']), 1000 - gastado + gastado // 2)
        # Construirlo y dos subidas, cada una con más material que la anterior (#937).
        material = OBRAS['modulo']['material'] + 3 * OBRAS['modulo']['subir']['material']
        self.assertEqual(self.planeta.metales, 100 - material + material // 2)

    def test_sin_material_no_se_sube_y_la_ficha_dice_cuanto_pide(self):
        tripode = self.preparar_modulos()
        x, y = self.x + 1, self.y
        pide = self.modulo(x, y).json()['parcel']['modulo']['subir_material']
        self.assertEqual(pide, {'clase': 'metales', 'cantidad': OBRAS['modulo']['subir']['material']})
        Planeta.objects.filter(pk=self.planeta.pk).update(metales=pide['cantidad'] - 1)
        self.assertEqual(self.subir(x, y).status_code, 400)
        Planeta.objects.filter(pk=self.planeta.pk).update(metales=pide['cantidad'])
        self.assertEqual(self.subir(x, y).status_code, 200)
        self.planeta.refresh_from_db()
        self.assertEqual(self.planeta.metales, 0)
        tripode.refresh_from_db()
        self.assertEqual(tripode.modulos, {'blindaje': 2})

    def test_sin_planos_que_falten_la_celda_sube_un_modulo(self):
        tripode = self.preparar_modulos()
        self.modulo(self.x + 1, self.y)
        self.player.refresh_from_db()
        celda = Parcel(planeta=self.planeta, x=self.x, y=self.y + 1)
        with patch('marsform.motor.modulos.que_faltan', return_value=[]), \
                patch('marsform.motor.modulos.toca_plano', return_value=True):
            self.assertEqual(premios.mejora_de_celda(celda, self.player)['nivel'], 2)
            tripode.modulos = {'blindaje': OBRAS['modulo']['tope']}
            tripode.save(update_fields=['modulos'])
            self.assertIsNone(premios.mejora_de_celda(celda, self.player))

    def test_una_infestada_paga_mas_que_sus_vecinas_y_es_mas_dura(self):
        seed = self.player.map_seed
        duras = [Parcel(x=x, y=y) for x in range(-12, 13) for y in range(-12, 13)
                 if premios.infestada(Parcel(x=x, y=y), seed)]
        self.assertTrue(60 < len(duras) < 190, len(duras))
        regla = OBRAS['conquista']['infestada']
        self.assertTrue(all(one.ring >= regla['desde_anillo'] for one in duras))
        for celda in duras:
            self.assertGreater(celda.loot(premios.factor_de_paga(celda, seed)), celda.loot())
            self.assertEqual(premios.anillo_de_reto(celda, seed), celda.ring + regla['anillos'])

    def test_la_maquina_dice_donde_esta_cada_modulo_y_lo_que_cuesta_subirlo(self):
        self.preparar_modulos()
        x, y = self.x + 1, self.y
        jugador = self.modulo(x, y).json()['player']

        def blindaje(jugador):
            return next(
                one for one in jugador['soldiers'][0]['modulos'] if one['key'] == 'blindaje')

        puesto = blindaje(jugador)
        self.assertEqual((puesto['x'], puesto['y']), (x, y))
        self.assertEqual(puesto['subir'], OBRAS['modulo']['subir']['monedas'])
        self.assertNotEqual(puesto['siguiente'], puesto['efecto'])
        self.assertNotIn('subir', next(
            one for one in jugador['soldiers'][0]['modulos'] if one['key'] == 'motor'))

    def test_el_menu_conoce_los_modulos_de_cada_chasis_tengan_o_no_plano(self):
        catalogo = self.client.get(API + 'config/').json()['modulos']
        self.assertIn('cadencia', [one['key'] for one in catalogo['raso']])
        self.assertNotIn('cadencia', [one['key'] for one in catalogo['cryo']])

    def test_ni_al_maximo_ni_sin_monedas_se_sube(self):
        tripode = self.preparar_modulos()
        x, y = self.x + 1, self.y
        self.assertEqual(self.modulo(x, y).status_code, 200)
        Player.objects.filter(pk=self.player.pk).update(money=Decimal('1'))
        self.assertEqual(self.subir(x, y).status_code, 400)
        Player.objects.filter(pk=self.player.pk).update(money=Decimal('100000'))
        Soldier.objects.filter(pk=tripode.pk).update(
            modulos={'blindaje': OBRAS['modulo']['tope']})
        self.assertEqual(self.subir(x, y).status_code, 400)

    def mover(self, x, y, a_x, a_y):
        return self.client.post(
            API + 'obras/mover/', {'x': x, 'y': y, 'a_x': a_x, 'a_y': a_y},
            content_type='application/json')

    def test_un_extractor_se_muda_gratis_a_otra_celda_tuya_y_vacia(self):
        self.construir()
        dinero = self.client.get(API + 'player/').json()['money']
        self.assertEqual(self.mover(5, 5, 6, 5).status_code, 400)  # no es tuya
        Parcel.objects.create(planeta=Planeta.de(self.player), x=6, y=5, owner=self.player)
        response = self.mover(5, 5, 6, 5)
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()['player']['money'], dinero)
        sacan = {one['x']: one['extractor'] for one in response.json()['parcels']}
        self.assertEqual(sacan, {5: None, 6: 'hielo'})
        self.assertEqual(self.mover(5, 5, 6, 5).status_code, 400)  # ya no hay nada que mover
        self.construir('metales')
        self.assertEqual(self.mover(5, 5, 6, 5).status_code, 400)  # ocupada

    def test_un_modulo_solo_cambia_de_hueco_en_su_taller(self):
        tripode = self.preparar_modulos()
        x, y = self.x, self.y
        self.modulo(x + 1, y)
        self.assertEqual(self.mover(x + 1, y, 5, 5).status_code, 400)
        self.assertEqual(self.mover(x + 1, y, x - 1, y).status_code, 200)
        celda = Parcel.objects.get(planeta=self.planeta, x=x - 1, y=y)
        self.assertEqual((celda.modulo, celda.modulo_soldier), ('blindaje', tripode))
        tripode.refresh_from_db()
        self.assertEqual(tripode.modulos, {'blindaje': 1})

    def test_el_taller_se_muda_con_sus_modulos_y_lejos_de_los_demas(self):
        tripode = self.preparar_modulos()
        x, y = self.x, self.y
        self.modulo(x + 1, y)
        # Una casilla a la derecha: el taller cae donde estaba su módulo.
        self.assertEqual(self.mover(x, y, x + 1, y).status_code, 400)  # el módulo no cabe
        Parcel.objects.create(planeta=self.planeta, x=x + 2, y=y, owner=self.player)
        with patch.object(terrain, 'cache_map', return_value={(x + 3, y): 'cryo'}):
            self.assertEqual(self.mover(x, y, x + 1, y).status_code, 400)  # otro taller, cerca
        with patch.object(terrain, 'cache_map', return_value={}):
            response = self.mover(x, y, x + 1, y)
        self.assertEqual(response.status_code, 200, response.content)
        tripode.refresh_from_db()
        self.assertEqual((tripode.parcel.x, tripode.parcel.y), (x + 1, y))
        self.assertEqual(tripode.parcel.soldier_type.key, 'raso')
        modulo = Parcel.objects.get(planeta=self.planeta, x=x + 2, y=y)
        self.assertEqual((modulo.modulo, modulo.modulo_soldier), ('blindaje', tripode))
        antigua = Parcel.objects.get(planeta=self.planeta, x=x, y=y)
        self.assertEqual((antigua.owner, antigua.blueprint, antigua.level), (self.player, None, 0))

    def test_la_conquista_rapida_toma_la_celda_y_cobra(self):
        cx, cy = find_landing_cell()
        ocupadas = {*terrain.cache_map(self.player.map_seed), tuple(settings.GAME_ORIGIN)}
        # La semilla cambia en cada ejecución y alguna vecina puede caer en la niebla.
        niebla = self.player.niebla()
        celda = next(
            c for c in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1))
            if c not in ocupadas and not niebla(*c))
        response = self.client.post(
            API + 'conquista/rapida/', {'x': celda[0], 'y': celda[1]},
            content_type='application/json')
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()['parcel']['owner'], 'obras')
        ganado = response.json()['ganado']
        self.assertGreater(Decimal(ganado['monedas']), 0)
        self.assertTrue(ganado['materiales'])
        self.assertGreater(Decimal(response.json()['player']['money']), 1000)

    @override_settings(GAME_DEBUG_TOOLS=False, GAME_TESTERS=['probador'])
    def test_la_conquista_rapida_es_solo_para_quien_prueba(self):
        nido = self.client.get(API + 'incursion/nidos/').json()[0]

        def intentos():
            # Con una celda que no toca la colonia: a quien puede, le contesta otra cosa.
            return [
                self.client.post(API + ruta, datos, content_type='application/json').status_code
                for ruta, datos in (
                    ('conquista/rapida/', {'x': 900, 'y': 900}),
                    ('incursion/rapida/', {'x': nido['x'], 'y': nido['y']}))]

        def se_ofrece():
            return self.client.get(API + 'config/').json()['debug']['rapida']

        self.assertFalse(se_ofrece())
        self.assertEqual(intentos(), [403, 403])
        usuario = self.player.user
        usuario.username = 'probador'
        usuario.save(update_fields=['username'])
        self.assertTrue(se_ofrece())
        self.assertEqual(intentos(), [400, 200])

    def test_la_conquista_rapida_despeja_un_nido(self):
        nido = self.client.get(API + 'incursion/nidos/').json()[0]
        response = self.client.post(
            API + 'incursion/rapida/', {'x': nido['x'], 'y': nido['y']},
            content_type='application/json')
        self.assertEqual(response.status_code, 200, response.content)
        quedan = self.client.get(API + 'incursion/nidos/').json()
        self.assertNotIn((nido['x'], nido['y']), [(one['x'], one['y']) for one in quedan])
        # Paga lo que decía la ficha (#940).
        ganado, promete = response.json()['ganado'], nido['premio']
        self.assertEqual(Decimal(ganado['monedas']), promete['monedas'])
        self.assertEqual(
            ganado['materiales'], {promete['material']['clase']: promete['material']['cantidad']})
        self.assertEqual(bool(ganado['plano']), promete['plano'])
        self.assertTrue(promete['plano'])
        # Con qué dibujarlo en el anuncio.
        self.assertEqual(
            {key: ganado['plano'][key] for key in ('modulo', 'chasis', 'modulo_nombre', 'chasis_nombre')},
            {'modulo': 'blindaje', 'chasis': 'raso', 'modulo_nombre': 'Blindaje',
             'chasis_nombre': 'Trípode'})
        self.assertEqual(len(response.json()['player']['planos']), 1)
