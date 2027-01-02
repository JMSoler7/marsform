"""Las incursiones a los nidos de la niebla (issue #696)."""
import random
import shutil
import subprocess
from datetime import timedelta
from pathlib import Path
from unittest import skipUnless

from django.contrib.auth.models import User
from django.test import SimpleTestCase, TestCase, override_settings
from django.utils import timezone
from rest_framework_simplejwt.tokens import RefreshToken

from .catalogo import INCURSION
from .models import (
    Averia, BuildingBlueprint, Incursion, Parcel, Planeta, Player, Soldier, ZonaDeNiebla,
)
from .motor import incursion, zonas
from .nidos import ficha as ficha_de_nido

API = '/api/marsform/'
ATERRIZAJE = (0, 2)
FRONTEND = Path(__file__).resolve().parents[3] / 'frontend'


def pegadas(x, y):
    return {(x + dx, y + dy) for dx in (-1, 0, 1) for dy in (-1, 0, 1) if dx or dy}


@skipUnless(shutil.which('node') and (FRONTEND / 'node_modules' / 'vite').is_dir(),
            'el cañón se hace en JavaScript: hace falta Node y las dependencias del juego')
class CanonesTests(SimpleTestCase):

    def test_cientos_de_canones_se_pueden_andar_y_cada_forma_se_termina(self):
        """Lo que comprueba, en `scripts/incursion-canones.mjs` (#698)."""
        hecho = subprocess.run(
            ['node', str(FRONTEND / 'scripts' / 'incursion-canones.mjs')],
            capture_output=True, text=True, timeout=600)
        self.assertEqual(hecho.returncode, 0, hecho.stderr)

    def test_nada_nace_junto_a_un_tunel_sellado_y_sellar_cuesta_lo_mismo(self):
        """Lo que comprueba, en `scripts/incursion-tuneles.mjs` (#728)."""
        hecho = subprocess.run(
            ['node', str(FRONTEND / 'scripts' / 'incursion-tuneles.mjs')],
            capture_output=True, text=True, timeout=600)
        self.assertEqual(hecho.returncode, 0, hecho.stderr)

    def test_cada_maquina_tiene_su_papel_a_pie_y_los_pilones_cambian(self):
        """Lo que comprueba, en `scripts/a-pie-papeles.mjs` (#970, #971, #977)."""
        hecho = subprocess.run(
            ['node', str(FRONTEND / 'scripts' / 'a-pie-papeles.mjs')],
            capture_output=True, text=True, timeout=600)
        self.assertEqual(hecho.returncode, 0, hecho.stderr)

    def test_los_segundos_de_carga_llegan_a_cero_con_la_huida_y_fuera_no_bajan(self):
        """Lo que comprueba, en `scripts/incursion-carga.mjs` (#733)."""
        hecho = subprocess.run(
            ['node', str(FRONTEND / 'scripts' / 'incursion-carga.mjs')],
            capture_output=True, text=True, timeout=600)
        self.assertEqual(hecho.returncode, 0, hecho.stderr)


class ZonasTests(SimpleTestCase):

    def test_todas_las_celdas_en_zonas_pegadas_y_sin_huecos(self):
        for semilla in range(20):
            for radio in (10, 20):
                mapa = zonas.reparto(semilla, radio)
                lado = range(-radio, radio + 1)
                self.assertEqual(set(mapa.de), {(x, y) for x in lado for y in lado})
                self.assertEqual(sum(len(zona.celdas) for zona in mapa.zonas), len(mapa.de))
                for indice, zona in enumerate(mapa.zonas):
                    self.assertTrue(all(mapa.de[celda] == indice for celda in zona.celdas))
                    vistas, orilla = set(), [next(iter(zona.celdas))]
                    while orilla:
                        x, y = celda = orilla.pop()
                        if celda in vistas or celda not in zona.celdas:
                            continue
                        vistas.add(celda)
                        orilla += [(x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)]
                    self.assertEqual(vistas, zona.celdas, (semilla, radio, indice))

    def test_las_mismas_siempre_y_distintas_con_otra_semilla(self):
        primero = zonas.reparto(7, 20)
        zonas.reparto.cache_clear()
        self.assertEqual(zonas.reparto(7, 20), primero)
        self.assertNotEqual(zonas.reparto(8, 20).de, primero.de)

    def test_diez_celdas_cerca_y_hasta_unas_veinte_lejos(self):
        for semilla in range(20):
            con_nido = zonas.reparto(semilla, 20).zonas[1:]
            cerca = [len(z.celdas) for z in con_nido
                     if min(zonas.anillo(*c) for c in z.celdas) <= 2]
            lejos = [len(z.celdas) for z in con_nido
                     if min(zonas.anillo(*c) for c in z.celdas) >= 16]
            self.assertTrue(all(8 <= n <= 14 for n in cerca), cerca)
            self.assertGreaterEqual(sum(lejos) / len(lejos), 17)
            self.assertLessEqual(max(len(z.celdas) for z in con_nido), 32)

    def test_la_zona_de_casa_no_tiene_nido_y_las_demas_si(self):
        for semilla in range(20):
            casa, *resto = zonas.reparto(semilla, 20).zonas
            self.assertIsNone(casa.nido)
            self.assertTrue({(0, 0), ATERRIZAJE} <= casa.celdas)
            self.assertIn(len(casa.celdas - {(0, 0), ATERRIZAJE}), (5, 6))
            for zona in resto:
                self.assertIn(zona.nido, zona.celdas)

    def test_siempre_hay_a_donde_ir_haciendo_crecer_la_colonia_de_formas_distintas(self):
        # Cada forma dice qué celda conquistar y cada cuánto se prefiere una incursión.
        formas = {
            'al azar': (lambda azar, libres: azar.choice(libres), 0.2),
            'hacia un lado': (lambda azar, libres: max(libres), 0.1),
            'compacta': (lambda azar, libres: min(libres, key=lambda c: zonas.anillo(*c)), 0.05),
            'solo incursiones': (lambda azar, libres: libres[0], 1),
        }
        for semilla in range(12):
            for nombre, (elegir, prefiere) in formas.items():
                azar = random.Random(semilla)
                mapa = zonas.reparto(semilla, 8)
                colonia, despejadas = {ATERRIZAJE}, set()
                while len(despejadas) < len(mapa.zonas) - 1:
                    vistas = set(colonia).union(
                        *(mapa.zonas[i].celdas for i in despejadas | {zonas.CASA}))
                    tiro = zonas.a_tiro(mapa, despejadas=despejadas, conocidas=vistas)
                    self.assertTrue(tiro, (semilla, nombre))
                    self.assertNotIn(zonas.CASA, tiro)
                    self.assertFalse(set(tiro) & despejadas)
                    # Están las que tocan por un lado algo descubierto, y ninguna más.
                    for i, zona in enumerate(mapa.zonas):
                        if i in despejadas | {zonas.CASA}:
                            continue
                        colinda = any(
                            lado in vistas for x, y in zona.celdas
                            for lado in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)))
                        self.assertEqual(i in tiro, colinda, (semilla, nombre, i))
                    libres = sorted(
                        celda for celda in mapa.de
                        if celda not in colonia | {(0, 0)}
                        and mapa.de[celda] in despejadas | {zonas.CASA}
                        and pegadas(*celda) & colonia)
                    if libres and azar.random() >= prefiere:
                        colonia.add(elegir(azar, libres))
                    else:
                        despejadas.add(azar.choice(tiro))
                self.assertEqual(
                    zonas.a_tiro(mapa, despejadas=despejadas, conocidas=colonia), [])

    def test_el_nivel_crece_con_el_anillo_y_la_pista(self):
        niveles = [incursion.nivel(anillo) for anillo in range(2, 21)]
        self.assertEqual(niveles, sorted(set(niveles)))
        self.assertEqual(niveles[0], 1)
        self.assertEqual(incursion.pista(yacimientos={None, 'hielo'}, gigante=True), 'gigante')
        self.assertEqual(incursion.pista(yacimientos={'metales', 'hielo'}, gigante=False), 'hielo')
        self.assertEqual(incursion.pista(yacimientos={'metales'}, gigante=False), 'deposito')
        self.assertIsNone(incursion.pista(yacimientos={None}, gigante=False))


@override_settings(GAME_NIEBLA=True)
class ApiBase(TestCase):

    def setUp(self):
        user = User.objects.create_user(username='incursion', password='incursion123')
        self.client.defaults['HTTP_AUTHORIZATION'] = (
            f'Bearer {RefreshToken.for_user(user).access_token}')
        self.jugador()
        self.player = Player.objects.get(user=user)

    def jugador(self):
        response = self.client.get(API + 'player/')
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()

    def nidos(self):
        response = self.client.get(API + 'incursion/nidos/')
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()

    def empezar(self, nido):
        return self.client.post(
            API + 'incursion/empezar/', {'x': nido['x'], 'y': nido['y']},
            content_type='application/json')

    def empezada(self, nido=None):
        response = self.empezar(nido or self.nidos()[0])
        self.assertEqual(response.status_code, 201, response.content)
        return response.json()

    def adelantar(self, segundos):
        for raid in Incursion.objects.all():
            Incursion.objects.filter(pk=raid.pk).update(
                iniciada_en=raid.iniciada_en - timedelta(seconds=segundos))

    def terminar(self, partida, ganada, sellados=None, caidos=(), duracion=60):
        if sellados is None:
            sellados = list(range(partida['tuneles'])) if ganada else partida['sellados']
        return self.client.post(API + 'incursion/terminar/', {
            'incursion': partida['incursion'], 'ganada': ganada, 'sellados': sellados,
            'duracion': duracion, 'caidos': list(caidos),
        }, content_type='application/json')


@override_settings(GAME_NIEBLA=True)
class ApiTests(ApiBase):

    def test_los_nidos_a_tiro_dicen_nivel_y_pista(self):
        nidos = self.nidos()

        self.assertGreaterEqual(len(nidos), 2)
        for nido in nidos:
            self.assertGreaterEqual(nido['nivel'], 1)
            self.assertIn(nido['pista'], (None, 'gigante', 'hielo', 'deposito'))
            self.assertIn([nido['x'], nido['y']], nido['celdas'])
            self.assertEqual(nido['sellados'], [])

    def test_cada_nido_dice_la_dificultad_de_su_anillo(self):
        # Las de todo el sector, no solo las que están a tiro al empezar, que son cercanas.
        mapa = self.player.reparto()
        vistas = set()
        for index, zona in enumerate(mapa.zonas):
            if zona.nido is None:
                continue
            nido = ficha_de_nido(self.player, mapa, {}, index, conocidas=set())
            anillo = zonas.anillo(*zona.nido)
            esperada = 'facil' if anillo <= 2 else 'normal' if anillo <= 5 else 'dificil'
            self.assertEqual(nido['dificultad'], esperada, f'anillo {anillo}')
            vistas.add(nido['dificultad'])
        self.assertEqual(vistas, {'facil', 'normal', 'dificil'})
        for nido in self.nidos():
            self.assertIn('dificultad', nido)

    def test_el_mapa_trae_toda_la_niebla_por_sectores(self):
        niebla = self.jugador()['niebla']

        sectores = [n['celdas'] for n in niebla['nidos']] + niebla['lejos']
        celdas = [tuple(c) for sector in sectores for c in sector]
        self.assertEqual(len(celdas), len(set(celdas)))
        self.assertEqual(
            set(celdas) | {tuple(c) for c in niebla['conocidas']}, set(self.player.reparto().de))

    def test_despejar_una_zona_pone_a_tiro_las_que_colindan_con_ella(self):
        mapa = self.player.reparto()
        antes = {(n['x'], n['y']) for n in self.nidos()}
        self.player.recordar(mapa.zonas[mapa.de[min(antes)]].celdas)

        nuevos = {(n['x'], n['y']) for n in self.nidos()} - antes
        self.assertTrue(nuevos)

    def test_empezar_da_semilla_nivel_tuneles_y_automatas_ocupados(self):
        partida = self.empezada()

        self.assertIsInstance(partida['semilla'], int)
        self.assertEqual(partida['tuneles'], incursion.tuneles(partida['nivel'], reglas=INCURSION))
        self.assertEqual(partida['sellados'], [])
        # La pista de la ficha va también a la partida: se ve dentro del cañón.
        self.assertEqual(partida['pista'], self.nidos()[0]['pista'])
        for clave in ('vida', 'dano', 'recarga', 'velocidad'):
            self.assertIn(clave, partida['automatas'][0])
        estado = self.jugador()
        self.assertEqual(estado['soldiers'][0]['out'], len(partida['automatas']))
        self.assertEqual(
            estado['incursiones'],
            [{'incursion': partida['incursion'], 'x': partida['x'], 'y': partida['y'],
              'sellados': []}])
        # Sin nadie libre no hay otra incursión ni conquista.
        otra = self.empezar(self.nidos()[1])
        self.assertEqual(otra.status_code, 400)
        self.assertIn('libre', otra.json()['error'])
        repetida = self.empezar(partida)
        self.assertEqual(repetida.json()['incursion'], partida['incursion'])

    def test_sellar_los_tuneles_no_es_obligatorio(self):
        partida = self.empezada()
        self.adelantar(60)

        self.assertEqual(self.terminar(partida, True, sellados=[0]).status_code, 200)

    def test_no_se_empieza_una_que_no_esta_a_tiro(self):
        a_tiro = {(n['x'], n['y']) for n in self.nidos()}
        mapa = self.player.reparto()
        lejos = max(
            (zona.nido for zona in mapa.zonas[1:] if zona.nido not in a_tiro),
            key=lambda c: zonas.anillo(*c))

        for x, y in (lejos, ATERRIZAJE, (99, 99)):
            response = self.empezar({'x': x, 'y': y})
            self.assertEqual(response.status_code, 400, (x, y))
            self.assertIn('a tiro', response.json()['error'])
        self.assertFalse(Incursion.objects.exists())

    def test_sin_niebla_no_hay_nidos(self):
        nido = self.nidos()[0]
        Player.objects.filter(pk=self.player.pk).update(con_niebla=False)

        self.assertEqual(self.nidos(), [])
        self.assertEqual(self.empezar(nido).status_code, 400)

    def test_ganar_despeja_la_zona_y_no_se_entrega_dos_veces(self):
        partida = self.empezada()
        self.adelantar(60)

        response = self.terminar(partida, True)

        self.assertEqual(response.status_code, 200, response.content)
        zona = ZonaDeNiebla.objects.get()
        self.assertIsNotNone(zona.despejada_en)
        self.assertEqual((zona.x, zona.y), (partida['x'], partida['y']))
        self.assertEqual(response.json()['player']['soldiers'][0]['out'], 0)
        self.assertNotIn((partida['x'], partida['y']), {(n['x'], n['y']) for n in self.nidos()})
        self.assertEqual(self.empezar(partida).status_code, 400)
        self.assertEqual(self.terminar(partida, True).status_code, 400)

    def test_perder_guarda_los_tuneles_y_averia_a_los_caidos(self):
        partida = self.empezada()
        caido = partida['automatas'][0]['id']
        self.adelantar(60)

        response = self.terminar(partida, False, sellados=[1], caidos=[caido])

        self.assertEqual(response.status_code, 200, response.content)
        self.assertIsNone(ZonaDeNiebla.objects.get().despejada_en)
        self.assertEqual(response.json()['player']['soldiers'][0]['averiados'], 1)
        self.assertGreater(response.json()['averia_segundos'], 0)
        self.assertEqual(Averia.objects.count(), 1)
        self.assertEqual(self.terminar(partida, False, sellados=[1]).status_code, 400)
        self.assertEqual(Averia.objects.count(), 1)

        Averia.objects.all().delete()
        segunda = self.empezada(partida)
        self.assertEqual(segunda['sellados'], [1])
        # Lo sellado no se pierde.
        self.assertEqual(self.terminar(segunda, False, sellados=[]).status_code, 400)

    def test_un_final_que_no_cuadra_deja_la_incursion_abierta(self):
        partida = self.empezada()
        for cambios in (
                {'ganada': False, 'sellados': [partida['tuneles']]},
                {'ganada': False, 'sellados': [0, 0]},
                {'ganada': True, 'duracion': 60},  # no ha pasado ese rato
                {'ganada': False, 'caidos': [999999]}):
            response = self.terminar(partida, **cambios)
            self.assertEqual(response.status_code, 400, cambios)

        self.assertEqual(Incursion.objects.get().resultado, Incursion.ABIERTA)

    def test_una_olvidada_caduca_y_reiniciar_la_borra(self):
        partida = self.empezada()
        self.adelantar(INCURSION['duracion']['maxima'] + 60)

        self.assertEqual(self.terminar(partida, False).status_code, 400)
        self.assertEqual(Incursion.objects.get().resultado, Incursion.CADUCADA)
        self.assertEqual(self.jugador()['soldiers'][0]['out'], 0)

        self.client.post(API + 'player/reset/')
        self.assertFalse(Incursion.objects.exists())
        self.assertFalse(ZonaDeNiebla.objects.exists())
        self.assertFalse(Planeta.objects.filter(zonas__isnull=False).exists())


@override_settings(GAME_NIEBLA=True)
class NieblaPorNidosTests(ApiBase):
    """La niebla solo se abre destruyendo nidos."""

    def conocidas(self, jugador=None):
        return {tuple(c) for c in (jugador or self.jugador())['niebla']['conocidas']}

    def propia(self, x, y, **campos):
        Parcel.objects.update_or_create(
            planeta=Planeta.de(self.player), x=x, y=y,
            defaults={'owner': self.player, **campos})

    def test_al_empezar_solo_se_ve_la_casa(self):
        estado = self.jugador()

        casa = self.player.reparto().zonas[zonas.CASA].celdas
        self.assertEqual(self.conocidas(estado), set(casa))
        self.assertTrue(estado['niebla']['nidos'])

    def test_ganar_una_celda_no_despeja_las_vecinas(self):
        antes = self.conocidas()
        self.propia(0, 1)

        self.assertEqual(self.conocidas(), antes)

    def test_una_zona_medio_vista_conserva_su_nido(self):
        nido = self.nidos()[0]
        conocidas = self.conocidas()
        tapadas = [tuple(c) for c in nido['celdas'] if tuple(c) not in conocidas]
        self.player.recordar(tapadas[:1])

        ahora = [n for n in self.nidos() if (n['x'], n['y']) == (nido['x'], nido['y'])]

        self.assertEqual([n['despeja'] for n in ahora], [len(tapadas) - 1])

    def test_con_un_solo_automata_se_entra(self):
        partida = self.empezada()

        self.assertEqual([a['chasis'] for a in partida['automatas']], ['raso'])
        self.assertTrue(partida['primera'])

    def test_la_horda_se_mide_con_las_que_podian_venir(self):
        _, *neveras = self.maquinas(3)
        response = self.entrar(escolta=[neveras[0].pk])
        self.assertEqual(len(self.entran(response)), 1)
        self.assertEqual(response.json()['podian'], 3)

    def maquinas(self, cuantas):
        """El Trípode de salida y, hasta `cuantas` en total, Neveras."""
        tripode = Soldier.objects.get(parcel__owner=self.player)
        neveras = [
            Soldier.objects.create(parcel=Parcel.objects.create(
                planeta=Planeta.de(self.player), owner=self.player, x=4 + i, y=4,
                blueprint=BuildingBlueprint.objects.get(key='cryo'), level=1))
            for i in range(cuantas - 1)]
        return [tripode, *neveras]

    def entrar(self, **datos):
        nido = self.nidos()[0]
        return self.client.post(
            API + 'incursion/empezar/', {'x': nido['x'], 'y': nido['y'], **datos},
            content_type='application/json')

    def entran(self, response):
        self.assertEqual(response.status_code, 201, response.content)
        return [a['soldier'] for a in response.json()['automatas']]

    def test_con_el_tripode_averiado_se_entra_con_otra(self):
        tripode, nevera = self.maquinas(2)
        Averia.objects.create(soldier=tripode, hasta=timezone.now() + timedelta(hours=1))

        self.assertEqual(self.entran(self.entrar()), [nevera.pk])

    def test_el_tripode_libre_se_puede_dejar_fuera(self):
        _, nevera = self.maquinas(2)

        self.assertEqual(self.entran(self.entrar(escolta=[nevera.pk])), [nevera.pk])

    def test_entran_tres_como_mucho(self):
        cuatro = [one.pk for one in self.maquinas(4)]

        response = self.entrar(escolta=cuatro)
        self.assertEqual(response.status_code, 400)
        self.assertIn('escolta', response.json()['error'])
        self.assertEqual(len(self.entran(self.entrar())), 3)

    def test_la_escolta_elegida_tiene_que_estar_libre_y_no_puede_ir_vacia(self):
        for escolta in ([999999], []):
            response = self.entrar(escolta=escolta)
            self.assertEqual(response.status_code, 400, escolta)
            self.assertIn('escolta', response.json()['error'])
        self.assertFalse(Incursion.objects.exists())

    def test_sin_maquinas_libres_no_se_entra(self):
        tripode, = self.maquinas(1)
        Averia.objects.create(soldier=tripode, hasta=timezone.now() + timedelta(hours=1))

        response = self.entrar()

        self.assertEqual(response.status_code, 400)
        self.assertIn('libre', response.json()['error'])
