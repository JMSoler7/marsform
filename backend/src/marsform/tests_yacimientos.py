"""Los yacimientos: reparto determinista, una de cada clase cerca y el cliente de acuerdo."""
import hashlib
import json
import shutil
import subprocess
import tempfile
from collections import Counter
from pathlib import Path
from unittest import skipUnless

from django.conf import settings
from django.contrib.auth import get_user_model
from django.test import SimpleTestCase, TestCase
from rest_framework.test import APIRequestFactory, force_authenticate

from . import catalogo, terrain, views
from .models import Player

CLASES = {'hielo', 'metales', 'minerales'}
CLIENTE = Path(__file__).resolve().parents[3] / 'frontend' / 'src' / 'game' / 'terrain.js'


def mapa(seed, cuerpo='marte'):
    """Todos los yacimientos del sector para una semilla."""
    radius = terrain.world_radius(cuerpo)
    return {
        (x, y): clase
        for x in range(-radius, radius + 1)
        for y in range(-radius, radius + 1)
        if (clase := terrain.yacimiento(x, y, seed, cuerpo)) is not None
    }


def clases_cercanas(seed, cuerpo='marte'):
    anillo = terrain.YACIMIENTOS['anillo_cercano']
    lado = range(-anillo, anillo + 1)
    return {terrain.yacimiento(x, y, seed, cuerpo) for x in lado for y in lado} - {None}


class RepartoTests(SimpleTestCase):
    def test_es_determinista_para_una_semilla(self):
        primero = mapa(7)
        terrain._garantizados.cache_clear()
        self.assertEqual(mapa(7), primero)

    def test_es_distinto_entre_semillas(self):
        mapas = [mapa(seed) for seed in range(1, 21)]
        self.assertEqual(len({frozenset(m.items()) for m in mapas}), len(mapas))

    def test_no_es_el_mismo_mapa_desplazado(self):
        uno, otro = mapa(1), mapa(2)
        for dx in range(-3, 4):
            for dy in range(-3, 4):
                comunes = sum(otro.get((x + dx, y + dy)) == clase for (x, y), clase in uno.items())
                self.assertLess(comunes, len(uno) / 2, (dx, dy))

    def test_las_tres_clases_estan_cerca_del_aterrizaje(self):
        for seed in range(1, 2001):
            self.assertEqual(clases_cercanas(seed), CLASES, seed)

    def test_la_garantia_hace_falta_y_no_quita_lo_sorteado(self):
        puestos = 0
        for seed in range(1, 500):
            for cell, clase in terrain._garantizados(seed).items():
                puestos += 1
                self.assertIsNone(terrain._natural(*cell, seed))
                self.assertEqual(terrain.yacimiento(*cell, seed), clase)
        self.assertGreater(puestos, 0)

    def test_las_frecuencias_son_las_del_fichero(self):
        cuantos, celdas = Counter(), 0
        for seed in range(1, 41):
            cuantos.update(mapa(seed).values())
            celdas += terrain.world_cells() - 1
        for clase in terrain.YACIMIENTOS['clases']:
            self.assertAlmostEqual(
                cuantos[clase['key']] / celdas, clase['por_mil']['marte'] / 1000, delta=0.01,
                msg=clase['key'])

    def test_ni_en_el_modulo_ni_fuera_del_sector(self):
        fuera = settings.GAME_WORLD_RADIUS + 1
        for seed in range(1, 200):
            self.assertIsNone(terrain.yacimiento(0, 0, seed))
            self.assertIsNone(terrain.yacimiento(fuera, 0, seed))

    def test_marte_no_cambia(self):
        # La huella del reparto de Marte de antes de que cada cuerpo tuviera el suyo.
        huella = hashlib.sha256()
        for seed in (1, 2, 7, 12345, 70000):
            for x in range(-20, 21):
                for y in range(-20, 21):
                    huella.update(f'{seed},{x},{y},{terrain.yacimiento(x, y, seed)};'.encode())
        self.assertEqual(
            huella.hexdigest(), 'c18e8cacd7f329936d903346fc88caf55de01c6de9baadfc0c6cabf7a614e207')

    def test_ceniza_tiene_mas_hielo_y_menos_metales_que_marte(self):
        def proporcion(cuerpo):
            cuantos = Counter()
            for seed in range(1, 41):
                cuantos.update(mapa(seed, cuerpo).values())
            celdas = 40 * (terrain.world_cells(cuerpo) - 1)
            return {clase: cuantos[clase] / celdas for clase in CLASES}

        marte, ceniza = proporcion('marte'), proporcion('ceniza')
        self.assertGreater(ceniza['hielo'], 2 * marte['hielo'])
        self.assertLess(ceniza['metales'], marte['metales'] / 2)

    def test_en_ceniza_tambien_estan_las_tres_clases_cerca(self):
        for seed in range(1, 2001):
            self.assertEqual(clases_cercanas(seed, 'ceniza'), CLASES, seed)

    def test_nada_fuera_del_sector_de_ceniza(self):
        fuera = terrain.world_radius('ceniza') + 1
        for seed in range(1, 200):
            self.assertIsNone(terrain.yacimiento(fuera, 0, seed, 'ceniza'))


class CatalogoTests(SimpleTestCase):
    def test_las_tres_clases(self):
        self.assertEqual({c['key'] for c in terrain.YACIMIENTOS['clases']}, CLASES)

    def rechaza(self, por_mil, frase):
        clase = {'key': 'hielo', 'name': 'Hielo', 'por_mil': por_mil}
        with tempfile.TemporaryDirectory() as carpeta:
            ruta = Path(carpeta) / 'yacimientos.json'
            ruta.write_text(json.dumps({'anillo_cercano': 3, 'clases': [clase]}), encoding='utf-8')
            with self.assertRaisesMessage(catalogo.CatalogoError, frase):
                catalogo.leer_yacimientos(ruta)

    def test_rechaza_frecuencias_que_suman_mas_de_mil(self):
        self.rechaza({'marte': 70, 'ceniza': 1001}, 'más de 1000')

    def test_rechaza_que_falte_un_cuerpo(self):
        self.rechaza({'marte': 70}, 'justo estos cuerpos')


@skipUnless(shutil.which('node'), 'hace falta node para ejecutar el cliente')
# Con base de datos: `/config/` lee la partida para saber qué cuerpo se mira.
class ClienteTests(TestCase):
    def test_el_cliente_calcula_lo_mismo_que_el_servidor(self):
        usuario = get_user_model().objects.create_user('prueba')
        partida = Player.objects.create(user=usuario)
        for cuerpo in ('marte', 'ceniza'):
            with self.subTest(cuerpo=cuerpo):
                Player.objects.filter(pk=partida.pk).update(mirando=cuerpo)
                self.comprobar(get_user_model().objects.get(pk=usuario.pk), cuerpo)

    def comprobar(self, usuario, cuerpo):
        # Con la configuración que de verdad manda `/config/`.
        peticion = APIRequestFactory().get('/marsform/config/')
        force_authenticate(peticion, user=usuario)
        config = views.get_config(peticion).data
        self.assertEqual(config['world']['radius'], terrain.world_radius(cuerpo))

        # Entre ellas, semillas en las que la garantía tiene que poner algo.
        forzadas = [s for s in range(1, 500) if terrain._garantizados(s, cuerpo)][:5]
        self.assertTrue(forzadas)
        semillas = [1, 2, 12345, 70000, *forzadas]

        guion = f"""
            import {{ yacimiento }} from {json.dumps(CLIENTE.as_uri())}
            const config = {json.dumps(config, default=str)}
            const radio = config.world.radius
            const salida = {json.dumps(semillas)}.map((seed) => {{
              const celdas = []
              for (let x = -radio - 1; x <= radio + 1; x++) {{
                for (let y = -radio - 1; y <= radio + 1; y++) {{
                  const clase = yacimiento(x, y, config, seed)
                  if (clase) celdas.push([x, y, clase])
                }}
              }}
              return celdas
            }})
            process.stdout.write(JSON.stringify(salida))
        """
        hecho = subprocess.run(
            ['node', '--input-type=module'], input=guion, capture_output=True, text=True,
            timeout=60)
        self.assertEqual(hecho.returncode, 0, hecho.stderr)

        for seed, celdas in zip(semillas, json.loads(hecho.stdout)):
            self.assertEqual({(x, y): clase for x, y, clase in celdas}, mapa(seed, cuerpo), seed)
