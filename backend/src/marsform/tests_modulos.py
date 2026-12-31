"""Talleres y módulos repartidos por el mapa, y el tirador con sus barras (#831)."""
from datetime import timedelta
from decimal import Decimal
from unittest.mock import patch

from django.conf import settings
from django.contrib.auth.models import User
from django.db import connection
from django.db.migrations.executor import MigrationExecutor
from django.test import SimpleTestCase, TestCase, TransactionTestCase, override_settings
from rest_framework_simplejwt.tokens import RefreshToken

from . import terrain
from .bootstrap import STARTING_POST, find_landing_cell
from .catalogo import MURALLA
from .models import BuildingBlueprint, ConquistaJugada, Parcel, Planeta, Player, Soldier
from .motor import modulos, muralla

API = '/api/marsform/'
CHASIS = ('raso', 'cryo', 'mortero', 'zumbador', 'rodillo', 'remachadora')


class RepartoDeTalleresTests(SimpleTestCase):
    """Los 24 talleres: cuatro por chasis, por anillos y nunca dos pegados."""

    def talleres(self, semilla):
        return terrain.cache_map(semilla)

    def test_son_cuatro_por_chasis_contando_el_del_aterrizaje(self):
        for semilla in (1, 7, 1234, 99991):
            with self.subTest(semilla=semilla):
                encontrados = list(self.talleres(semilla).values())
                self.assertEqual(len(encontrados), 23)
                cuenta = {chasis: encontrados.count(chasis) for chasis in CHASIS}
                cuenta[STARTING_POST] += 1
                self.assertEqual(cuenta, {chasis: 4 for chasis in CHASIS})

    def test_cuatro_cerca_ocho_en_medio_y_el_resto_lejos(self):
        for semilla in (1, 7, 1234, 99991):
            with self.subTest(semilla=semilla):
                anillos = [terrain.cell_ring(x, y) for x, y in self.talleres(semilla)]
                self.assertEqual(sum(1 for a in anillos if a <= 5), 4)
                self.assertEqual(sum(1 for a in anillos if 6 <= a <= 12), 8)
                self.assertEqual(sum(1 for a in anillos if a >= 13), 11)

    def test_nunca_dos_en_celdas_vecinas_ni_en_el_aterrizaje(self):
        for semilla in range(1, 60):
            celdas = set(self.talleres(semilla))
            self.assertNotIn(find_landing_cell(), celdas)
            for x, y in celdas:
                vecinas = {(x + dx, y + dy) for dx in (-1, 0, 1) for dy in (-1, 0, 1)} - {(x, y)}
                self.assertFalse(vecinas & celdas, f'semilla {semilla}: dos talleres pegados')

    def test_con_la_misma_semilla_estan_en_el_mismo_sitio(self):
        self.assertEqual(self.talleres(42), self.talleres(42))
        self.assertNotEqual(self.talleres(42), self.talleres(43))


class PremioTests(SimpleTestCase):

    def premio(self, anillo, azar, especial=False):
        return modulos.premio(anillo, azar, especial=especial, reglas=MURALLA)

    def test_ninguna_celda_sale_vacia_y_siempre_da_lo_mismo(self):
        for anillo in (1, 5, 6, 12, 13, 20):
            for azar in range(0, 60000, 37):
                uno = self.premio(anillo, azar)
                self.assertIn(uno['chasis'], CHASIS)
                self.assertIn(
                    uno['modulo'], [m['key'] for m in modulos.sirven(uno['chasis'], reglas=MURALLA)])
                self.assertGreaterEqual(uno['niveles'], 1)
                self.assertEqual(uno, self.premio(anillo, azar))

    def test_lejos_vale_mas_y_la_pieza_propia_no_sale_cerca(self):
        def salen(anillo):
            return [self.premio(anillo, azar) for azar in range(0, 60000, 37)]

        cerca, lejos = salen(4), salen(15)
        self.assertNotIn(modulos.PROPIA, {uno['modulo'] for uno in cerca})
        self.assertIn(modulos.PROPIA, {uno['modulo'] for uno in lejos})
        self.assertGreater(
            max(uno['niveles'] for uno in lejos), max(uno['niveles'] for uno in cerca))
        # Cerca solo salen los chasis que se encuentran antes.
        self.assertEqual({uno['chasis'] for uno in cerca}, {'raso', 'cryo', 'mortero'})
        self.assertEqual({uno['chasis'] for uno in lejos}, set(CHASIS))
        # Y pegado al aterrizaje, solo de Trípode: el primer módulo tiene que servir.
        self.assertEqual({uno['chasis'] for uno in salen(2)}, {'raso'})

    def test_las_celdas_guardadas_y_los_nidos_dan_mas(self):
        azar = next(a for a in range(1000) if self.premio(3, a)['modulo'] != modulos.PROPIA)
        self.assertGreater(
            self.premio(3, azar, especial=True)['niveles'], self.premio(3, azar)['niveles'])


class ModulosDeLaMaquinaTests(SimpleTestCase):

    def test_cada_modulo_cambia_su_cifra(self):
        pelada = muralla.estadisticas('raso', reglas=MURALLA)
        casos = (
            ('blindaje', 'vida', 1), ('municion', 'dano', 1), ('refrigeracion', 'recarga', -1),
            ('motor', 'velocidad', 1), ('cadencia', 'cadencia', 1), ('optica', 'area', 1),
            ('reparacion', 'averia', -1), (modulos.PROPIA, 'doble', 1))
        for modulo, cifra, signo in casos:
            with self.subTest(modulo=modulo):
                con = muralla.estadisticas('raso', {modulo: 2}, reglas=MURALLA)
                self.assertGreater(signo * con[cifra], signo * pelada[cifra])

    def test_repetir_sube_de_nivel_y_cada_nivel_rinde_algo_menos(self):
        vida = [
            muralla.estadisticas('cryo', {'blindaje': nivel}, reglas=MURALLA)['vida']
            for nivel in (0, 1, 2, 10, 11)]
        self.assertEqual(vida, sorted(vida))
        self.assertGreater(vida[2] - vida[1], vida[4] - vida[3])
        puestos = modulos.montar({}, {'chasis': 'cryo', 'modulo': 'blindaje', 'niveles': 1})
        puestos = modulos.montar(puestos, {'chasis': 'cryo', 'modulo': 'blindaje', 'niveles': 2})
        self.assertEqual(puestos, {'blindaje': 3})

    def test_la_cadencia_solo_le_sirve_a_quien_dispara_en_rafaga(self):
        self.assertIn('cadencia', [m['key'] for m in modulos.sirven('raso', reglas=MURALLA)])
        self.assertNotIn('cadencia', [m['key'] for m in modulos.sirven('cryo', reglas=MURALLA)])


class TiradorTests(SimpleTestCase):

    def test_cada_barra_cambia_su_cifra(self):
        base = muralla.tirador(reglas=MURALLA)
        menos = {'calor'}
        for barra in modulos.barras(reglas=MURALLA):
            with self.subTest(barra=barra['key']):
                con = muralla.tirador({barra['key']: 3}, reglas=MURALLA)
                signo = -1 if barra['key'] in menos else 1
                self.assertGreater(signo * con[barra['key']], signo * base[barra['key']])
                otras = set(base) - {barra['key']}
                self.assertEqual({k: con[k] for k in otras}, {k: base[k] for k in otras})

    def test_el_coste_crece_cada_vez_mas(self):
        for barra in modulos.barras(reglas=MURALLA):
            precios = [modulos.precio(barra['key'], n, reglas=MURALLA) for n in range(12)]
            saltos = [b - a for a, b in zip(precios, precios[1:])]
            self.assertEqual(saltos, sorted(saltos), barra['key'])
            self.assertGreater(precios[10], precios[0] * 10, barra['key'])


@override_settings(GAME_NIEBLA=False)
class ApiTests(TestCase):

    def setUp(self):
        user = User.objects.create_user(username='modulos', password='modulos123')
        self.client.defaults['HTTP_AUTHORIZATION'] = (
            f'Bearer {RefreshToken.for_user(user).access_token}')
        self.jugador()
        self.player = Player.objects.get(user=user)

    def jugador(self):
        response = self.client.get(API + 'player/')
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()

    def post(self, ruta, **datos):
        return self.client.post(API + ruta, datos, content_type='application/json')

    def taller(self, chasis, x, y=6):
        parcel = Parcel.objects.create(
            planeta=Planeta.de(self.player), owner=self.player, x=x, y=y,
            blueprint=BuildingBlueprint.objects.get(key=chasis), level=1)
        return Soldier.objects.create(parcel=parcel)

    def ganar(self, x, y):
        """Ganar la celda `(x, y)`, que tiene que tocar la colonia. Devuelve la respuesta."""
        response = self.post('conquista/empezar/', x=x, y=y)
        self.assertEqual(response.status_code, 201, response.content)
        partida = response.json()
        for game in ConquistaJugada.objects.all():
            ConquistaJugada.objects.filter(pk=game.pk).update(
                iniciada_en=game.iniciada_en - timedelta(seconds=90))
        response = self.post(
            'conquista/terminar/', partida=partida['partida'], ganada=True, alturas=[1] * 7,
            duracion=90, caidos=[])
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()

    def celda_del_mapa(self, x, y):
        mapa = self.client.get(API + 'map/', {'cx': x, 'cy': y, 'radius': 1}).json()
        return next(one for one in mapa if (one['x'], one['y']) == (x, y))

    def premio_de(self, x, y):
        seed = self.player.map_seed
        parcel = Parcel(x=x, y=y)
        return modulos.premio(
            parcel.ring, terrain.cell_hash(x * 7 + seed, y * 13 + seed * 3),
            especial=parcel.is_boss, reglas=MURALLA)

    def celda_con(self, chasis, propio=True):
        """Una celda pegada al aterrizaje cuyo módulo es (o no es) de este chasis."""
        cx, cy = find_landing_cell()
        talleres = terrain.cache_map(self.player.map_seed)
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (1, 1), (-1, 1), (0, -1), (1, -1), (-1, -1)):
            x, y = cx + dx, cy + dy
            if (x, y) in talleres or (x, y) == tuple(settings.GAME_ORIGIN):
                continue
            if (self.premio_de(x, y)['chasis'] == chasis) == propio:
                return x, y
        self.fail('esta semilla no tiene una celda así junto al aterrizaje')

    def test_se_empieza_con_un_tripode_sin_modulos_y_el_tirador_a_cero(self):
        partida = self.jugador()
        self.assertEqual(
            [(one['type']['key'], one['numero'], one['slots']) for one in partida['soldiers']],
            [('raso', 1, 1)])
        self.assertEqual({one['nivel'] for one in partida['soldiers'][0]['modulos']}, {0})
        self.assertEqual(len(partida['soldiers'][0]['modulos']), 8)
        self.assertEqual(partida['modulos_guardados'], [])
        self.assertEqual({one['nivel'] for one in partida['tirador']['barras']}, {0})
        for retirado in ('reservas', 'poblacion', 'production', 'consumption', 'headroom',
                         'perforadoras', 'expedicion', 'ahora'):
            self.assertNotIn(retirado, partida)

    def test_ganar_una_celda_monta_su_modulo_en_la_unica_maquina(self):
        x, y = self.celda_con('raso')
        esperado = self.premio_de(x, y)
        ficha = self.client.get(API + 'parcels/briefing/', {'x': x, 'y': y}).json()
        self.assertEqual(ficha['premio'], 'modulo')
        self.assertNotIn(esperado['modulo'], str(ficha.get('enterrado')))

        final = self.ganar(x, y)

        premio = final['premio']
        self.assertEqual(premio['modulo']['modulo'], esperado['modulo'])
        self.assertFalse(premio['elegir'])
        tripode = Soldier.objects.get(parcel__owner=self.player)
        self.assertEqual(premio['soldier'], tripode.pk)
        self.assertEqual(tripode.modulos, {esperado['modulo']: esperado['niveles']})
        self.assertEqual(final['player']['modulos_guardados'], [])
        # La celda lo recuerda, también al volver a pedir el mapa.
        for celda in (final['parcel'], self.celda_del_mapa(x, y)):
            self.assertEqual(celda['premio']['modulo'], esperado['modulo'])
            self.assertEqual(celda['premio']['niveles'], esperado['niveles'])
            self.assertEqual(celda['premio']['soldier'], tripode.pk)

    def test_una_celda_ganada_antes_dice_el_modulo_pero_no_la_maquina(self):
        x, y = self.celda_con('raso')
        self.ganar(x, y)
        Parcel.objects.filter(x=x, y=y, owner=self.player).update(premio=None)

        premio = self.celda_del_mapa(x, y)['premio']

        self.assertEqual(premio['modulo'], self.premio_de(x, y)['modulo'])
        self.assertIsNone(premio['soldier'])

    def test_el_modulo_cambia_las_cifras_con_las_que_se_pelea(self):
        antes = self.post('conquista/empezar/', x=1, y=1).json()['automatas'][0]
        ConquistaJugada.objects.all().delete()
        Soldier.objects.filter(parcel__owner=self.player).update(modulos={'blindaje': 3})
        despues = self.post('conquista/empezar/', x=1, y=1).json()['automatas'][0]
        self.assertGreater(despues['vida'], antes['vida'])
        self.assertEqual(despues['dano'], antes['dano'])

    def test_sin_maquina_de_ese_chasis_se_guarda_y_su_taller_lo_monta(self):
        # Junto al aterrizaje todos los módulos son de Trípode, así que el de Nevera se pone a mano.
        x, y = self.celda_con('raso')
        esperado = {'chasis': 'cryo', 'modulo': 'blindaje', 'niveles': 1}

        with patch.object(modulos, 'premio', return_value=dict(esperado)):
            final = self.ganar(x, y)

        self.assertIsNone(final['premio']['soldier'])
        self.assertFalse(final['premio']['elegir'])
        guardados = final['player']['modulos_guardados']
        self.assertEqual([(g['chasis'], g['modulo']) for g in guardados],
                         [(esperado['chasis'], esperado['modulo'])])

        self.assertIsNone(final['parcel']['premio']['soldier'])
        self.assertEqual(guardados[0]['celda'], final['parcel']['premio']['celda'])

        # Al encontrar el taller de ese chasis, la máquina sale con lo guardado puesto.
        seed = self.player.map_seed
        tx, ty = next(c for c, k in terrain.cache_map(seed).items() if k == esperado['chasis'])
        for paso_x, paso_y in ((tx - 1, ty), (tx + 1, ty), (tx, ty - 1), (tx, ty + 1)):
            if terrain.in_world(paso_x, paso_y, 'marte'):
                Parcel.objects.update_or_create(
                    planeta=Planeta.de(self.player), x=paso_x, y=paso_y,
                    defaults={'owner': self.player})
                break
        # Con cualquier tipo de celda vale; el ayudante `ganar` juega murallas.
        self.assertEqual(self.post('player/a-pie/', activas=False).status_code, 200)
        ficha = self.client.get(API + 'parcels/briefing/', {'x': tx, 'y': ty}).json()
        self.assertEqual(ficha['premio'], 'taller')
        final = self.ganar(tx, ty)

        self.assertEqual(final['premio']['taller'], esperado['chasis'])
        nueva = Soldier.objects.get(pk=final['premio']['soldier'])
        self.assertEqual(nueva.modulos, {esperado['modulo']: esperado['niveles']})
        self.assertEqual(final['player']['modulos_guardados'], [])
        premio = self.celda_del_mapa(x, y)['premio']
        self.assertEqual((premio['modulo'], premio['soldier']), (esperado['modulo'], nueva.pk))

    def test_con_dos_maquinas_se_elige_y_repetir_sube_de_nivel(self):
        segundo = self.taller('raso', 5)
        primero = Soldier.objects.exclude(pk=segundo.pk).get(parcel__owner=self.player)
        x, y = self.celda_con('raso')
        esperado = self.premio_de(x, y)

        final = self.ganar(x, y)

        self.assertTrue(final['premio']['elegir'])
        self.assertEqual(final['premio']['indice'], 0)
        self.assertEqual(
            [one['numero'] for one in final['player']['soldiers']], [1, 2])
        self.assertEqual(self.post('maquinas/montar/', indice=0, soldier=999999).status_code, 400)
        self.assertEqual(self.post('maquinas/montar/', indice=5, soldier=segundo.pk).status_code, 400)

        response = self.post('maquinas/montar/', indice=0, soldier=segundo.pk)

        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()['player']['modulos_guardados'], [])
        self.assertEqual(response.json()['parcel']['premio']['soldier'], segundo.pk)
        self.assertEqual(self.celda_del_mapa(x, y)['premio']['soldier'], segundo.pk)
        segundo.refresh_from_db()
        primero.refresh_from_db()
        self.assertEqual(segundo.modulos, {esperado['modulo']: esperado['niveles']})
        self.assertEqual(primero.modulos, {})

        # Otro igual en la misma máquina: sube de nivel.
        Player.objects.filter(pk=self.player.pk).update(modulos_guardados=[esperado])
        self.post('maquinas/montar/', indice=0, soldier=segundo.pk)
        segundo.refresh_from_db()
        self.assertEqual(segundo.modulos, {esperado['modulo']: esperado['niveles'] * 2})

    def test_un_modulo_no_se_monta_en_una_maquina_de_otro_chasis(self):
        nevera = self.taller('cryo', 5)
        Player.objects.filter(pk=self.player.pk).update(
            modulos_guardados=[{'chasis': 'raso', 'modulo': 'blindaje', 'niveles': 1}])
        self.assertEqual(self.post('maquinas/montar/', indice=0, soldier=nevera.pk).status_code, 400)
        nevera.refresh_from_db()
        self.assertEqual(nevera.modulos, {})

    def test_el_tirador_se_mejora_con_monedas_y_sin_saldo_no(self):
        barra = modulos.barras(reglas=MURALLA)[0]['key']
        precio = modulos.precio(barra, 0, reglas=MURALLA)
        Player.objects.filter(pk=self.player.pk).update(money=Decimal(precio - 1))
        self.assertEqual(self.post('tirador/mejorar/', barra=barra).status_code, 400)
        self.assertEqual(self.post('tirador/mejorar/', barra='laser').status_code, 400)

        Player.objects.filter(pk=self.player.pk).update(money=Decimal(precio + 5))
        antes = self.jugador()['tirador']
        response = self.post('tirador/mejorar/', barra=barra)

        self.assertEqual(response.status_code, 200, response.content)
        partida = response.json()['player']
        self.assertEqual(Decimal(partida['money']), Decimal(5))
        fila = next(one for one in partida['tirador']['barras'] if one['key'] == barra)
        self.assertEqual(fila['nivel'], 1)
        self.assertGreater(fila['precio'], precio)
        self.assertNotEqual(partida['tirador']['arma'][barra], antes['arma'][barra])
        # Y es con lo que se entra a pelear.
        arma = self.post('conquista/empezar/', x=1, y=1).json()['tirador']
        self.assertEqual(arma[barra], partida['tirador']['arma'][barra])

    def test_no_queda_ninguna_ruta_de_construir(self):
        for ruta in ('parcels/build/', 'parcels/upgrade/', 'parcels/relocate/', 'blueprints/'):
            self.assertEqual(self.client.post(API + ruta, {}).status_code, 404, ruta)


class MigracionTests(TransactionTestCase):
    """Las partidas de antes de la 0046 empiezan de cero y se quedan solo los talleres."""

    def migrar(self, destino):
        executor = MigrationExecutor(connection)
        executor.migrate([('marsform', destino)])
        executor.loader.build_graph()
        return executor.loader.project_state([('marsform', destino)]).apps

    def test_las_partidas_se_borran_y_la_cuenta_vuelve_a_aterrizar(self):
        ultima = MigrationExecutor(connection).loader.graph.leaf_nodes('marsform')[0][1]
        self.addCleanup(self.migrar, ultima)
        antes = self.migrar('0045_modulos_y_tirador')
        modelo = lambda nombre: antes.get_model('marsform', nombre)  # noqa: E731
        user = User.objects.create_user(username='antigua', password='antigua123')
        player = modelo('Player').objects.create(user_id=user.pk, money=Decimal('54321'))
        planeta = modelo('Planeta').objects.create(partida=player, semilla=1)
        taller = modelo('BuildingBlueprint').objects.filter(key='raso').values().get()
        taller.pop('id')
        placa = modelo('BuildingBlueprint').objects.create(**{
            **taller, 'key': 'solar', 'name': 'Placa solar', 'kind': 'power',
            'soldier_type_id': None})
        modelo('Parcel').objects.create(
            planeta=planeta, x=3, y=3, owner=player, level=4, blueprint=placa)

        self.migrar(ultima)

        self.assertFalse(Player.objects.exists())
        self.assertFalse(Parcel.objects.exists())
        self.assertFalse(BuildingBlueprint.objects.filter(key='solar').exists())
        self.assertEqual(set(BuildingBlueprint.objects.values_list('key', flat=True)), set(CHASIS))
        self.assertTrue(User.objects.filter(pk=user.pk).exists())

        self.client.defaults['HTTP_AUTHORIZATION'] = (
            f'Bearer {RefreshToken.for_user(user).access_token}')
        partida = self.client.get(API + 'player/').json()
        self.assertEqual([one['type']['key'] for one in partida['soldiers']], ['raso'])
        self.assertEqual(partida['parcels_owned'], 1)
