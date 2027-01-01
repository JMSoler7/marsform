"""La conquista a pie, el nido con pilones y la oruga (`docs/diseno.md` §21)."""
import json
import shutil
import subprocess
from datetime import timedelta
from decimal import Decimal
from pathlib import Path
from unittest import skipUnless
from unittest.mock import patch

from django.contrib.auth.models import User
from django.test import SimpleTestCase, TestCase, override_settings
from rest_framework_simplejwt.tokens import RefreshToken

from . import terrain
from .catalogo import MURALLA, ORUGA, PILONES
from .equilibrio import equilibrio
from .models import Averia, ConquistaJugada, Cuenta, Parcel, Planeta, Player
from .motor import modulos, oruga, pilones
from .serializers import azar_de_celda

API = '/api/marsform/'
FRONTEND = Path(__file__).resolve().parents[3] / 'frontend'


class MotorTests(SimpleTestCase):

    def tipos(self, semilla):
        lado = range(-10, 11)
        return {
            (x, y): pilones.tipo_de(
                x, y, semilla, azar_de_celda(x, y, semilla), reglas=PILONES)
            for x in lado for y in lado}

    def test_una_de_cada_cuatro_es_oruga_y_las_vecinas_procuran_no_repetir(self):
        for semilla in (1, 2, 12345):
            with self.subTest(semilla=semilla):
                tipos = self.tipos(semilla)
                nidos = sum(tipo == pilones.NIDO for tipo in tipos.values()) / len(tipos)
                orugas = sum(tipo == pilones.ORUGA for tipo in tipos.values()) / len(tipos)
                murallas = 1 - nidos - orugas
                self.assertTrue(0.22 < orugas < 0.28, orugas)
                self.assertGreater(nidos, murallas)
                parejas = [
                    tipo != tipos[x + dx, y + dy]
                    for (x, y), tipo in tipos.items() for dx, dy in ((1, 0), (0, 1))
                    if (x + dx, y + dy) in tipos]
                self.assertGreater(sum(parejas) / len(parejas), 0.75)

    def dificultad(self, anillo, azar=0, cuadrilla=None):
        return pilones.dificultad(anillo, azar=azar, cuadrilla=cuadrilla or [], reglas=PILONES)

    def test_el_nivel_sale_del_anillo(self):
        self.assertEqual(
            [self.dificultad(anillo)['nivel'] for anillo in (1, 2, 3, 5, 6, 20)],
            ['facil', 'facil', 'normal', 'normal', 'dificil', 'dificil'])

    def test_la_forma_da_cinco_cuatro_o_tres_pilones(self):
        self.assertEqual(
            [self.dificultad(1, azar=azar)['pilones'] for azar in (0, 1, 2)], [5, 4, 3])

    def test_en_los_anillos_1_y_2_la_oruga_no_tiene_gigante(self):
        self.assertEqual(
            [oruga.dificultad(anillo, cuadrilla=[], reglas=ORUGA)['gigante']
             for anillo in (1, 2, 3, 6)],
            [False, False, True, True])

    @equilibrio
    def test_en_dificil_los_pilones_traen_mas_bichos_y_que_muerden_mas(self):
        datos = self.dificultad(8)
        self.assertEqual((datos['ritmo'], datos['dano']), (1.92, 0.825))

    @equilibrio
    def test_en_dificil_la_oruga_trae_bichos_mas_duros_mas_y_que_muerden_mas(self):
        datos = oruga.dificultad(8, cuadrilla=[], reglas=ORUGA)
        self.assertEqual(
            (datos['vida'], datos['ritmo'], datos['dano']), (2.4, 2.21, 0.99))

    def test_desde_el_anillo_9_cada_anillo_trae_mas_bichos_y_que_muerden_mas(self):
        modos = (
            ('pilones', PILONES, self.dificultad),
            ('oruga', ORUGA,
             lambda anillo: oruga.dificultad(anillo, cuadrilla=[], reglas=ORUGA)),
        )
        for modo, reglas, dificultad in modos:
            with self.subTest(modo=modo):
                self.assertEqual(
                    [round(pilones.factor_de_lejos(anillo, reglas=reglas), 2)
                     for anillo in (1, 8, 9, 13, 18, 22)],
                    [1, 1, 1.05, 1.25, 1.5, 1.5])
                ocho = dificultad(8)
                for anillo, factor in ((9, 1.05), (18, 1.5), (22, 1.5)):
                    lejos = dificultad(anillo)
                    # Las cifras salen redondeadas: `ritmo` a centésimas y `dano` a milésimas.
                    self.assertAlmostEqual(lejos['ritmo'], ocho['ritmo'] * factor, delta=0.01)
                    self.assertAlmostEqual(lejos['dano'], ocho['dano'] * factor, delta=0.001)
                self.assertEqual(ocho['vida'], dificultad(22)['vida'])

    def test_ningun_anillo_es_un_escalon(self):
        # Antes, al llegar al 6 se doblaban de golpe el ritmo y el daño (#944).
        for dificultad in (
                self.dificultad,
                lambda anillo: oruga.dificultad(anillo, cuadrilla=[], reglas=ORUGA)):
            for anillo in range(1, 25):
                antes, ahora = dificultad(anillo), dificultad(anillo + 1)
                for campo in ('ritmo', 'vida', 'dano'):
                    with self.subTest(tipo=ahora['tipo'], anillo=anillo + 1, campo=campo):
                        self.assertGreaterEqual(ahora[campo], antes[campo])
                        self.assertLess(ahora[campo] / antes[campo], 1.5)

    def test_que_se_cree_del_final_de_la_oruga(self):
        dificultad = oruga.dificultad(1, cuadrilla=[], reglas=ORUGA)
        datos = dict(
            ganada=True, tramos=10, duracion=120, caidos=[], automatas=[1], transcurrido=120,
            dificultad=dificultad, reglas=ORUGA)
        self.assertIsInstance(oruga.revisar(**datos), pilones.Final)
        self.assertIsInstance(
            oruga.revisar(**{**datos, 'ganada': False, 'tramos': 0, 'duracion': 3}), pilones.Final)
        for motivo, cambios in (
                (oruga.TRAMOS, {'tramos': 9}), (oruga.TRAMOS, {'tramos': 11, 'ganada': False}),
                (oruga.TRAMOS, {'tramos': None}), (pilones.DURACION, {'duracion': 60}),
                (pilones.CAIDOS, {'caidos': [2]})):
            with self.subTest(cambios=cambios):
                self.assertEqual(oruga.revisar(**{**datos, **cambios}), pilones.Rechazo(motivo))

    def test_con_menos_brigada_vienen_menos_y_muerden_menos(self):
        poca, entera = self.dificultad(3, cuadrilla=[{'fuerza': 1}]), self.dificultad(3)
        self.assertLess(poca['ritmo'], entera['ritmo'])
        self.assertLess(poca['dano'], entera['dano'])

    def revisar(self, **cambios):
        datos = dict(
            ganada=True, pilones=5, duracion=60, caidos=[], automatas=[1, 2], transcurrido=60,
            dificultad=self.dificultad(1), reglas=PILONES)
        datos.update(cambios)
        return pilones.revisar(**datos)

    def test_que_se_cree_del_final(self):
        self.assertIsInstance(self.revisar(), pilones.Final)
        self.assertIsInstance(
            self.revisar(ganada=False, pilones=0, duracion=0, transcurrido=0), pilones.Final)
        casos = (
            (pilones.PILONES, {'pilones': 4}),
            (pilones.PILONES, {'pilones': 6, 'ganada': False}),
            (pilones.PILONES, {'pilones': None}),
            (pilones.DURACION, {'duracion': 20}),
            (pilones.DURACION, {'duracion': 120}),
            (pilones.DURACION, {'duracion': 60, 'transcurrido': 5}),
            (pilones.DURACION, {'duracion': float('nan')}),
            (pilones.CAIDOS, {'caidos': [3]}),
            (pilones.CAIDOS, {'caidos': [1, 1]}),
        )
        for motivo, cambios in casos:
            with self.subTest(cambios=cambios):
                self.assertEqual(self.revisar(**cambios), pilones.Rechazo(motivo))


@skipUnless(shutil.which('node'), 'hace falta Node')
class RecorridosDeLaOrugaTests(SimpleTestCase):
    """Cada celda de oruga tiene su recorrido (`oruga-recorridos.mjs`, con el jugador simulado)."""

    def dificultad(self, azar, anillo=1):
        return oruga.dificultad(anillo, azar=azar, cuadrilla=[], reglas=ORUGA)

    def test_la_misma_celda_da_siempre_el_mismo_recorrido_y_salen_los_cuatro(self):
        def recorridos():
            return [self.dificultad(azar_de_celda(x, y, 7))['recorrido']
                    for x in range(-6, 7) for y in range(-6, 7)]

        self.assertEqual(recorridos(), recorridos())
        self.assertEqual(set(recorridos()), {0, 1, 2, 3})

    def test_en_facil_se_llega_al_asedio_y_se_gana_en_los_cuatro_y_por_los_dos_lados(self):
        # Con la semilla 1 sale por un lado del espejo, y con la 2, por el otro.
        casos = [
            {'semilla': semilla, 'reglas': {k: ORUGA[k] for k in ('reglas', 'descarga')},
             'dificultad': self.dificultad(recorrido)}
            for recorrido in range(4) for semilla in (1, 2, 7, 12345)]
        salida = subprocess.run(
            ['node', str(FRONTEND / 'scripts' / 'oruga-recorridos.mjs')], input=json.dumps(casos),
            capture_output=True, text=True, check=True, timeout=300)
        vistos = json.loads(salida.stdout)
        lados, caminos = {}, set()
        for caso, visto in zip(casos, vistos):
            recorrido = caso['dificultad']['recorrido']
            lados.setdefault(recorrido, set()).add(visto['lado'])
            caminos.add(json.dumps([[x, abs(z)] for x, z in visto['ruta']]))
            with self.subTest(recorrido=recorrido, semilla=caso['semilla']):
                self.assertEqual(visto['estorbos'], [])
                self.assertGreaterEqual(
                    visto['largo'], ORUGA['duracion']['travesia'], 'el servidor no lo creería')
                self.assertIsNotNone(visto['planta'], visto['causa'])
                self.assertEqual(visto['fin'], 'ganas', visto['causa'])
                self.assertGreater(visto['t'], caso['dificultad']['duracion_minima'])
        self.assertEqual(lados, {recorrido: {-1, 1} for recorrido in range(4)})
        self.assertEqual(len(caminos), 4)


@skipUnless(shutil.which('node'), 'hace falta Node')
class TiradorAPieTests(SimpleTestCase):
    """Las mejoras del tirador cuentan también a pie (#939, `tirador-a-pie.mjs`)."""

    def test_sin_mejoras_el_arma_es_la_de_siempre(self):
        self.assertEqual(
            set(modulos.tirador_a_pie({}, reglas=MURALLA).values()), {1})

    def test_mejorado_dispara_mas_se_calienta_menos_y_pega_mas(self):
        arma = modulos.tirador_a_pie(
            {'dano': 5, 'cadencia': 5, 'calor': 5, 'gigante': 20}, reglas=MURALLA)
        self.assertEqual(
            (arma['dano'], arma['cadencia'], arma['calor'], arma['gigante']), (1.6, 1.3, 0.65, 3))
        casos = {
            'incursion': {'semilla': 7, 'nivel': 1, 'tuneles': 2, 'sellados': [], 'primera': True},
            'oruga': {
                'semilla': 7, 'reglas': {k: ORUGA[k] for k in ('reglas', 'descarga')},
                'dificultad': oruga.dificultad(1, cuadrilla=[], reglas=ORUGA)},
            'nido': {
                'semilla': 7, 'reglas': {k: PILONES[k] for k in ('reglas', 'pilon', 'respira')},
                'dificultad': pilones.dificultad(1, azar=0, cuadrilla=[], reglas=PILONES)}}
        salida = subprocess.run(
            ['node', str(FRONTEND / 'scripts' / 'tirador-a-pie.mjs')],
            input=json.dumps({modo: {**datos, 'tirador': arma} for modo, datos in casos.items()}),
            capture_output=True, text=True, check=True, timeout=60)
        visto = json.loads(salida.stdout)
        for modo in casos:
            with self.subTest(modo=modo):
                serie, mejor = visto[modo]
                self.assertGreater(mejor['tiros'], serie['tiros'] * 1.2)
                self.assertLess(mejor['calor'], serie['calor'])
        self.assertGreater(visto['bicho'][1], visto['bicho'][0] * 1.6)
        # Contra el gigante cuenta además el antigigante.
        self.assertGreater(visto['gigante'][1], visto['gigante'][0] * 1.6 * 2)


@skipUnless(shutil.which('node'), 'hace falta Node')
class MuroDeLaOrugaTests(SimpleTestCase):
    """El asedio con la simulación de verdad (`oruga-muro.mjs`): matar levanta el muro."""

    def test_el_muro_sube_matando_y_se_cierra_con_el_ultimo_bicho(self):
        casos = [
            {'semilla': semilla, 'reglas': {k: ORUGA[k] for k in ('reglas', 'descarga')},
             'dificultad': oruga.dificultad(anillo, cuadrilla=[], reglas=ORUGA)}
            for anillo in (1, 3, 6, 15) for semilla in (1, 2, 7, 12345)]
        salida = subprocess.run(
            ['node', str(FRONTEND / 'scripts' / 'oruga-muro.mjs')], input=json.dumps(casos),
            capture_output=True, text=True, check=True, timeout=300)
        for caso, visto in zip(casos, json.loads(salida.stdout)):
            anillo = caso['dificultad']['anillo']
            with self.subTest(anillo=anillo, semilla=caso['semilla']):
                tramos = caso['dificultad']['tramos']
                # Acaba, así que todos han llegado a donde se les podía dar.
                self.assertEqual(visto['fin'], 'ganas', visto)
                self.assertEqual(visto['muroSinMuertes'], 0, visto)
                self.assertFalse(visto['enteroConVivos'], visto)
                self.assertEqual(
                    (visto['obra'], visto['tramos'], visto['vivos']), (tramos, tramos, 0), visto)
                self.assertEqual(visto['muertos'], visto['horda'], visto)
                self.assertGreater(
                    visto['asedio'], ORUGA['duracion']['asedio'], 'el servidor no lo creería')


@skipUnless(shutil.which('node'), 'hace falta Node')
class TorresDeLaOrugaTests(SimpleTestCase):
    """Las torres con la simulación de verdad (`oruga-torres.mjs`): cada recambio enciende una."""

    def test_disparan_tantas_torres_como_recambios_se_recogen(self):
        caso = {'semilla': 7, 'reglas': {k: ORUGA[k] for k in ('reglas', 'descarga')},
                'dificultad': oruga.dificultad(3, cuadrilla=[], reglas=ORUGA)}
        salida = subprocess.run(
            ['node', str(FRONTEND / 'scripts' / 'oruga-torres.mjs')], input=json.dumps(caso),
            capture_output=True, text=True, check=True, timeout=120)
        # La primera, la del centro.
        self.assertEqual(json.loads(salida.stdout), [[], [0], [-15, 0], [-15, 0, 15]])


@override_settings(GAME_NIEBLA=False)
class ApiTests(TestCase):

    def setUp(self):
        user = User.objects.create_user(username='pilones', password='pilones123')
        self.client.defaults['HTTP_AUTHORIZATION'] = (
            f'Bearer {RefreshToken.for_user(user).access_token}')
        self.jugador()
        self.player = Player.objects.get(user=user)

    def jugador(self):
        response = self.client.get(API + 'player/')
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()

    def post(self, ruta, datos):
        return self.client.post(API + ruta, datos, content_type='application/json')

    def ficha(self, x, y):
        return self.client.get(API + 'parcels/briefing/', {'x': x, 'y': y}).json()

    def aprendida(self, x=9):
        """Una conquista ya ganada: desde entonces hay nidos."""
        parcel, _ = Parcel.objects.get_or_create(planeta=Planeta.de(self.player), x=x, y=9)
        ConquistaJugada.objects.create(
            player=self.player, parcel=parcel, semilla=1, dificultad={},
            resultado=ConquistaJugada.GANADA, iniciada_en=self.player.last_tick_at)

    def nido(self, tipo='nido'):
        """Una celda pegada a la colonia que sea de ese tipo."""
        for x, y in ((1, 1), (-1, 1), (0, 1), (1, 2), (-1, 2), (0, 3)):
            if self.ficha(x, y).get('tipo') == tipo and self.ficha(x, y)['adjacent']:
                return x, y
        # Según la semilla, ninguna de las de al lado: la colonia se alarga hasta ella.
        for x in range(2, 7):
            if self.ficha(x, 2).get('tipo') == tipo:
                for paso in range(1, x):
                    Parcel.objects.update_or_create(
                        planeta=Planeta.de(self.player), x=paso, y=2,
                        defaults={'owner': self.player})
                return x, 2
        return self.fail(f'no hay ninguna celda de {tipo} cerca de la colonia')

    def empezar(self, x, y):
        response = self.post('conquista/empezar/', {'x': x, 'y': y})
        self.assertEqual(response.status_code, 201, response.content)
        return response.json()

    def terminar(self, partida, ganada, caidos=(), **cambios):
        datos = {
            'partida': partida['partida'], 'ganada': ganada, 'duracion': 90,
            'pilones': partida['dificultad'].get('pilones') if ganada else 1, 'caidos': list(caidos)}
        return self.post('conquista/terminar/', {**datos, **cambios})

    def adelantar(self, segundos=120):
        for game in ConquistaJugada.objects.filter(resultado=''):
            game.iniciada_en -= timedelta(seconds=segundos)
            game.save(update_fields=['iniciada_en'])

    def test_la_primera_conquista_es_la_muralla(self):
        self.assertEqual({self.ficha(x, y)['tipo'] for x, y in ((1, 1), (-1, 1), (1, 2))},
                         {'muralla'})
        self.assertEqual(self.empezar(1, 1)['tipo'], 'muralla')

    def tipos_libres(self):
        return {self.ficha(one['x'], one['y'])['tipo'] for one in self.jugador()['celdas_libres']}

    def test_con_el_tutorial_en_marcha_todo_es_muralla_hasta_la_tercera_conquista(self):
        # Con esta semilla, las dos celdas del anillo 1 son a pie.
        Planeta.objects.filter(pk=Planeta.de(self.player).pk).update(semilla=1)
        Cuenta.poner_tutorial(self.player.user_id, Cuenta.TUTORIAL_SI)

        for x in (8, 9):
            self.aprendida(x)
            self.assertEqual(self.tipos_libres(), {'muralla'})
        self.assertEqual(self.empezar(1, 1)['tipo'], 'muralla')

        Cuenta.poner_tutorial(self.player.user_id, Cuenta.TUTORIAL_NO)
        self.assertTrue(self.tipos_libres() & set(pilones.A_PIE))

        Cuenta.poner_tutorial(self.player.user_id, Cuenta.TUTORIAL_SI)
        self.aprendida(10)
        self.assertTrue(self.tipos_libres() & set(pilones.A_PIE))

    def test_el_interruptor_cambia_la_celda_en_los_dos_sentidos(self):
        self.assertTrue(self.jugador()['conquistas_a_pie'])
        self.aprendida()
        x, y = self.nido()
        for activas, tipo in ((False, 'muralla'), (True, 'nido')):
            response = self.post('player/a-pie/', {'activas': activas})
            self.assertEqual(response.status_code, 200, response.content)
            self.assertEqual(response.json()['player']['conquistas_a_pie'], activas)
            self.assertEqual(self.ficha(x, y)['tipo'], tipo)
        self.assertEqual(self.post('player/a-pie/', {'activas': 'sí'}).status_code, 400)

    def test_una_celda_con_el_muro_a_medias_sigue_siendo_muralla(self):
        self.aprendida()
        x, y = self.nido()
        Parcel.objects.update_or_create(
            planeta=Planeta.de(self.player), x=x, y=y,
            defaults={'muralla': [1, 0.5, 0, 0, 0, 0.2, 0.4]})
        self.assertEqual(self.ficha(x, y)['tipo'], 'muralla')

    def test_la_ficha_y_la_partida_dicen_lo_mismo(self):
        self.aprendida()
        x, y = self.nido()
        ficha = self.ficha(x, y)
        partida = self.empezar(x, y)

        self.assertEqual(partida['tipo'], 'nido')
        self.assertEqual(ficha['nido']['pilones'], partida['dificultad']['pilones'])
        self.assertEqual(set(partida['reglas']), {'reglas', 'pilon', 'respira'})
        self.assertEqual(
            self.jugador()['conquistas'],
            [{'partida': partida['partida'], 'x': x, 'y': y, 'tipo': 'nido'}])

    def test_el_jugador_dice_el_nivel_de_las_celdas_pegadas_que_dira_su_ficha(self):
        def libres():
            return {(one['x'], one['y']): one['nivel']
                    for one in self.jugador()['celdas_libres']}

        def comprueba():
            celdas = libres()
            propias = self.player.cells_held()
            tipos = set()
            for (x, y), nivel in celdas.items():
                ficha = self.ficha(x, y)
                tipos.add(ficha['tipo'])
                dicho = {'muralla': ficha['partida'], 'nido': ficha.get('nido'),
                         'oruga': ficha.get('oruga')}[ficha['tipo']]
                self.assertEqual(nivel, dicho['nivel'], (x, y, ficha['tipo']))
                self.assertTrue(ficha['adjacent'])
                self.assertNotIn((x, y), propias)
            return tipos

        # Antes de la primera conquista, todo es muralla.
        self.assertEqual(comprueba(), {'muralla'})
        self.aprendida()
        # Con esta semilla, las dos celdas del anillo 1 son a pie.
        Planeta.objects.filter(pk=Planeta.de(self.player).pk).update(semilla=1)
        self.assertEqual((libres()[1, 1], libres()[-1, 1]), ('facil', 'facil'))
        self.assertTrue(comprueba() & set(pilones.A_PIE))

        self.post('player/a-pie/', {'activas': False})
        self.assertEqual(comprueba(), {'muralla'})

        # Lejos hay gigante, y los tres niveles: la colonia se alarga hasta el anillo 5.
        for x in range(1, 6):
            Parcel.objects.update_or_create(
                planeta=Planeta.de(self.player), x=x, y=0, defaults={'owner': self.player})
        self.assertGreater(self.ficha(6, 0)['partida']['gigantes'], 0)
        self.assertEqual(set(libres().values()), {'facil', 'normal', 'dificil'})
        comprueba()
        self.post('player/a-pie/', {'activas': True})
        comprueba()

    def test_ganar_paga_lo_de_la_ficha(self):
        self.aprendida()
        x, y = self.nido()
        ficha = self.ficha(x, y)
        partida = self.empezar(x, y)
        self.adelantar()

        response = self.terminar(partida, True)

        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(Decimal(response.json()['botin']), Decimal(ficha['loot']))
        self.assertEqual(response.json()['parcel']['owner'], 'pilones')
        self.assertFalse(Averia.objects.exists())

    def test_perder_averia_a_los_caidos_y_la_celda_empieza_de_cero(self):
        self.aprendida()
        x, y = self.nido()
        partida = self.empezar(x, y)

        response = self.terminar(
            partida, False, duracion=0, caidos=[partida['automatas'][0]['id']])

        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(Averia.objects.count(), 1)
        parcel = Parcel.objects.get(planeta=Planeta.de(self.player), x=x, y=y)
        self.assertIsNone(parcel.owner)
        self.assertEqual(parcel.muralla, [])
        self.assertEqual(self.ficha(x, y)['tipo'], 'nido')

    def test_no_se_gana_sin_todos_los_pilones_ni_antes_de_tiempo(self):
        self.aprendida()
        x, y = self.nido()
        partida = self.empezar(x, y)

        self.assertEqual(self.terminar(partida, True, duracion=1).status_code, 400)
        self.adelantar()
        self.assertEqual(self.terminar(partida, True, pilones=1).status_code, 400)
        self.assertFalse(Parcel.objects.filter(
            planeta=Planeta.de(self.player), x=x, y=y, owner=self.player).exists())

    def test_la_forma_es_fija_para_cada_celda(self):
        self.aprendida()
        x, y = self.nido()
        primera = self.empezar(x, y)
        self.terminar(primera, False, duracion=0)
        segunda = self.empezar(x, y)

        self.assertEqual(primera['semilla'], segunda['semilla'])
        self.assertEqual(primera['dificultad']['forma'], segunda['dificultad']['forma'])
        self.assertEqual(primera['dificultad']['anillo'], terrain.cell_ring(x, y))

    def test_la_oruga_se_ve_en_la_ficha_y_se_empieza_igual(self):
        self.aprendida()
        x, y = self.nido('oruga')
        ficha = self.ficha(x, y)
        partida = self.empezar(x, y)

        self.assertEqual(partida['tipo'], 'oruga')
        self.assertEqual(ficha['oruga']['tramos'], partida['dificultad']['tramos'])
        self.assertEqual(set(partida['reglas']), {'reglas', 'descarga'})
        self.assertEqual(
            self.jugador()['conquistas'],
            [{'partida': partida['partida'], 'x': x, 'y': y, 'tipo': 'oruga'}])
        self.post('player/a-pie/', {'activas': False})
        self.assertEqual(self.ficha(x, y)['tipo'], 'muralla')

    def test_la_ficha_del_nido_y_de_la_oruga_dice_su_nivel(self):
        self.aprendida()
        # Con esta semilla, las dos celdas del anillo 1 son de esos tipos.
        Planeta.objects.filter(pk=Planeta.de(self.player).pk).update(semilla=1)
        for x, tipo in ((1, 'nido'), (-1, 'oruga')):
            ficha = self.ficha(x, 0)
            self.assertEqual(ficha['tipo'], tipo)
            self.assertEqual(ficha[tipo]['nivel'], 'facil')

    # Sin infestadas, que van por otro anillo (#942).
    @patch('marsform.premios.infestada', return_value=False)
    def test_la_muralla_dice_su_nivel_por_anillo_en_la_ficha(self, _):
        for anillo, nivel in ((1, 'facil'), (2, 'facil'), (3, 'normal'), (5, 'normal'),
                              (6, 'dificil')):
            with self.subTest(anillo=anillo):
                # La colonia se alarga hasta la celda de al lado.
                for x in range(1, anillo):
                    Parcel.objects.update_or_create(
                        planeta=Planeta.de(self.player), x=x, y=0,
                        defaults={'owner': self.player})
                ficha = self.ficha(anillo, 0)
                self.assertEqual((ficha['ring'], ficha['partida']['nivel']), (anillo, nivel))

    def test_ganar_con_la_oruga_paga_y_perder_averia_sin_guardar_nada(self):
        self.aprendida()
        x, y = self.nido('oruga')
        partida = self.empezar(x, y)

        response = self.terminar(
            partida, False, duracion=0, tramos=4, caidos=[partida['automatas'][0]['id']])

        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(Averia.objects.count(), 1)
        self.assertEqual(Parcel.objects.get(planeta=Planeta.de(self.player), x=x, y=y).muralla, [])

        Averia.objects.all().delete()
        ficha = self.ficha(x, y)
        partida = self.empezar(x, y)
        self.adelantar(200)
        self.assertEqual(self.terminar(partida, True, duracion=150, tramos=9).status_code, 400)

        response = self.terminar(partida, True, duracion=150, tramos=10)

        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(Decimal(response.json()['botin']), Decimal(ficha['loot']))
        self.assertEqual(response.json()['parcel']['owner'], 'pilones')
