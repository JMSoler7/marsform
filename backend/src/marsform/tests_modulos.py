"""Talleres y módulos repartidos por el mapa, y el tirador con sus barras (#831)."""
import json
import shutil
import subprocess
from datetime import timedelta
from decimal import Decimal
from pathlib import Path
from unittest import skipUnless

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

    def test_cada_3x3_tiene_sus_ocho_huecos(self):
        """Con el del aterrizaje: ni se pisan entre ellos, ni el Núcleo, ni el borde."""
        for semilla in range(500):
            celdas = [find_landing_cell(), *self.talleres(semilla)]
            self.assertEqual(len(celdas), 24, f'semilla {semilla}')
            ocupadas = set()
            for x, y in celdas:
                bloque = {(x + dx, y + dy) for dx in (-1, 0, 1) for dy in (-1, 0, 1)}
                self.assertFalse(bloque & ocupadas, f'semilla {semilla}: dos 3×3 se pisan')
                self.assertNotIn(tuple(settings.GAME_ORIGIN), bloque, f'semilla {semilla}')
                self.assertTrue(
                    all(terrain.in_world(*c) for c in bloque), f'semilla {semilla}: fuera')
                ocupadas |= bloque

    @skipUnless(shutil.which('node'), 'hace falta node para ejecutar el cliente')
    def test_el_cliente_los_pone_en_el_mismo_sitio(self):
        cliente = Path(__file__).resolve().parents[3] / 'frontend' / 'src' / 'game' / 'terrain.js'
        caches = {
            'radius': settings.GAME_WORLD_RADIUS, 'landing': find_landing_cell(),
            'separation': terrain.SEPARACION_DE_TALLERES,
            'bands': [
                {'from': one[0], 'to': one[1], 'key': one[2], 'count': one[3]}
                for one in settings.GAME_CACHE_BANDS]}
        semillas = [*range(100), 99991, 2**31 - 1]
        guion = f"""
            import {{ cacheMap }} from {json.dumps(cliente.as_uri())}
            const caches = {json.dumps(caches)}
            process.stdout.write(JSON.stringify(
              {json.dumps(semillas)}.map((seed) => [...cacheMap(caches, seed)])))
        """
        hecho = subprocess.run(
            ['node', '--input-type=module'], input=guion, capture_output=True, text=True,
            timeout=60)
        self.assertEqual(hecho.returncode, 0, hecho.stderr)
        for semilla, suyo in zip(semillas, json.loads(hecho.stdout)):
            self.assertEqual(
                dict(suyo),
                {f'{x},{y}': key for (x, y), key in self.talleres(semilla).items()}, semilla)

    def test_con_la_misma_semilla_estan_en_el_mismo_sitio(self):
        self.assertEqual(self.talleres(42), self.talleres(42))
        self.assertNotEqual(self.talleres(42), self.talleres(43))


class PlanoTests(SimpleTestCase):

    def plano(self, anillo, azar, tengo, chasis=('raso', 'cryo')):
        return modulos.plano(anillo, azar, tengo, chasis=chasis, reglas=MURALLA)

    def test_sin_ninguno_sale_seguro_del_tripode_y_nunca_uno_que_ya_tengas(self):
        primero = {'chasis': 'raso', 'modulo': 'blindaje'}
        for azar in range(0, 3000, 7):
            self.assertEqual(self.plano(1, azar, []), primero)
            uno = self.plano(1, azar, [primero])
            self.assertNotEqual(uno, primero)
            self.assertEqual(uno, self.plano(1, azar, [primero]))

    def test_solo_a_veces_y_la_pieza_propia_no_sale_cerca(self):
        tengo = [{'chasis': 'raso', 'modulo': 'blindaje'}]

        def salen(anillo):
            return [self.plano(anillo, azar, tengo) for azar in range(0, 3000)]

        self.assertIn(None, salen(3))
        self.assertNotIn(modulos.PROPIA, [one and one['modulo'] for one in salen(3)])
        self.assertIn(modulos.PROPIA, [one and one['modulo'] for one in salen(9)])
        self.assertEqual({one['chasis'] for one in salen(3) if one}, {'raso', 'cryo'})
        todos = [
            {'chasis': chasis, 'modulo': one['key']}
            for chasis in ('raso', 'cryo') for one in modulos.sirven(chasis, reglas=MURALLA)]
        self.assertIsNone(self.plano(9, 0, todos))
        # Cuanto más lejos, más espaciados (#943).
        veces = [sum(one is not None for one in salen(anillo)) for anillo in (3, 6, 9)]
        self.assertEqual(veces, sorted(veces, reverse=True))
        self.assertGreater(veces[0], 2 * veces[2])

    def test_primero_los_de_las_maquinas_que_ya_tienes(self):
        tengo = [{'chasis': 'raso', 'modulo': 'blindaje'}]

        def salen(tengo, propios):
            planos = (modulos.plano(3, azar, tengo, chasis=('raso', 'cryo'), propios=propios,
                                    reglas=MURALLA) for azar in range(0, 3000))
            return {one['chasis'] for one in planos if one}

        self.assertEqual(salen(tengo, {'raso'}), {'raso'})
        self.assertEqual(salen(tengo, {'raso', 'cryo'}), {'raso', 'cryo'})
        # Con todos los suyos, los demás.
        suyos = [{'chasis': 'raso', 'modulo': one['key']}
                 for one in modulos.sirven('raso', reglas=MURALLA)]
        self.assertEqual(salen(suyos, {'raso'}), {'cryo'})

    def test_solo_de_los_chasis_que_tienes_o_puedes_encontrar_pronto(self):
        def al_alcance(anillo, propios=()):
            return modulos.al_alcance(
                anillo, set(propios), bandas=settings.GAME_CACHE_BANDS, inicial=STARTING_POST,
                reglas=MURALLA)

        self.assertEqual(al_alcance(1), ['raso', 'cryo'])
        self.assertNotIn('remachadora', al_alcance(3))
        self.assertIn('remachadora', al_alcance(3, ['remachadora']))
        self.assertIn('remachadora', al_alcance(6))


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

    def celda_libre(self):
        """Una celda sin taller pegada al aterrizaje."""
        cx, cy = find_landing_cell()
        talleres = terrain.cache_map(self.player.map_seed)
        return next(
            (cx + dx, cy + dy) for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))
            if (cx + dx, cy + dy) not in talleres and (cx + dx, cy + dy) != tuple(settings.GAME_ORIGIN))

    def test_se_empieza_con_un_tripode_sin_modulos_y_el_tirador_a_cero(self):
        partida = self.jugador()
        self.assertEqual(
            [(one['type']['key'], one['numero'], one['slots']) for one in partida['soldiers']],
            [('raso', 1, 1)])
        self.assertEqual({one['nivel'] for one in partida['soldiers'][0]['modulos']}, {0})
        self.assertEqual(len(partida['soldiers'][0]['modulos']), 8)
        self.assertEqual(partida['modulos_guardados'], [])
        self.assertEqual({one['nivel'] for one in partida['tirador']['barras']}, {0})
        for retirado in ('poblacion', 'production', 'consumption', 'headroom',
                         'perforadoras', 'expedicion', 'ahora'):
            self.assertNotIn(retirado, partida)

    def test_ganar_la_primera_celda_da_material_y_un_plano(self):
        x, y = self.celda_libre()
        ficha = self.client.get(API + 'parcels/briefing/', {'x': x, 'y': y}).json()
        self.assertEqual(ficha['premio'], 'plano')

        final = self.ganar(x, y)

        premio = final['premio']
        self.assertEqual(
            (premio['plano'], premio['chasis'], premio['nombre']),
            ('blindaje', 'raso', 'Blindaje · Trípode'))
        self.assertEqual(
            [(one['chasis'], one['key']) for one in final['player']['planos']],
            [('raso', 'blindaje')])
        reservas = {one['key']: int(one['cantidad']) for one in final['player']['reservas']}
        self.assertEqual(reservas[premio['material']], premio['cantidad'])
        # Con el primer plano llega lo que cuesta construirlo y subirlo un nivel.
        self.assertEqual(
            self.post('obras/modulo/', x=x, y=y, modulo='blindaje').status_code, 200)
        self.assertEqual(self.post('obras/subir/', x=x, y=y).status_code, 200)
        Parcel.objects.filter(x=x, y=y, owner=self.player).update(modulo='', modulo_soldier=None)
        Soldier.objects.filter(parcel__owner=self.player).update(modulos={})
        # No monta nada, y la celda lo recuerda al volver a pedir el mapa.
        self.assertEqual(Soldier.objects.get(parcel__owner=self.player).modulos, {})
        self.assertEqual(self.celda_del_mapa(x, y)['premio']['plano'], 'blindaje')

    def test_el_modulo_cambia_las_cifras_con_las_que_se_pelea(self):
        antes = self.post('conquista/empezar/', x=1, y=1).json()['automatas'][0]
        ConquistaJugada.objects.all().delete()
        Soldier.objects.filter(parcel__owner=self.player).update(modulos={'blindaje': 3})
        despues = self.post('conquista/empezar/', x=1, y=1).json()['automatas'][0]
        self.assertGreater(despues['vida'], antes['vida'])
        self.assertEqual(despues['dano'], antes['dano'])

    def guardar(self, *premios):
        Player.objects.filter(pk=self.player.pk).update(modulos_guardados=list(premios))

    def test_lo_guardado_de_antes_lo_monta_su_taller(self):
        esperado = {'chasis': 'cryo', 'modulo': 'blindaje', 'niveles': 1}
        self.guardar(esperado)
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

        final = self.ganar(tx, ty)

        self.assertEqual(final['premio']['taller'], esperado['chasis'])
        nueva = Soldier.objects.get(pk=final['premio']['soldier'])
        self.assertEqual(nueva.modulos, {esperado['modulo']: esperado['niveles']})
        self.assertEqual(final['player']['modulos_guardados'], [])

    def test_lo_guardado_de_antes_se_monta_a_mano_y_sube_de_nivel(self):
        segundo = self.taller('raso', 5)
        premio = {'chasis': 'raso', 'modulo': 'blindaje', 'niveles': 2}
        self.guardar(premio)
        self.assertEqual(self.post('maquinas/montar/', indice=0, soldier=999999).status_code, 400)
        self.assertEqual(self.post('maquinas/montar/', indice=5, soldier=segundo.pk).status_code, 400)

        response = self.post('maquinas/montar/', indice=0, soldier=segundo.pk)

        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()['player']['modulos_guardados'], [])
        self.guardar(premio)
        self.post('maquinas/montar/', indice=0, soldier=segundo.pk)
        segundo.refresh_from_db()
        self.assertEqual(segundo.modulos, {'blindaje': 4})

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
        self.assertEqual(partida['parcels_owned'], 2)
