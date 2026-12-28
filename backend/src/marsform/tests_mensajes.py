"""Los mensajes que llegan al jugador: ninguno sale con las llaves sin rellenar (#323).

El fallo que motiva esto: dos constantes `NO_CREW` en `views.py`, y la segunda, que era una
plantilla, tapaba a la primera. Construir con las cuadrillas ocupadas contestaba «Esta obra pide
{trades}…».
"""

import ast
import string
from collections import Counter
from pathlib import Path

from django.test import SimpleTestCase, override_settings

from . import views
from .tests import ColonyTests


def _huecos(texto):
    """Los nombres que hay que rellenar en una plantilla."""
    return {campo for _, campo, _, _ in string.Formatter().parse(texto) if campo is not None}


class PlantillasTests(SimpleTestCase):
    """Se lee el código de `views.py`: así se miran todos los mensajes, no solo los que un test
    sabe provocar."""

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.arbol = ast.parse(Path(views.__file__).read_text(encoding='utf-8'))
        cls.constantes = [
            (destino.id, nodo.value)
            for nodo in cls.arbol.body if isinstance(nodo, ast.Assign)
            for destino in nodo.targets
            if isinstance(destino, ast.Name) and destino.id.isupper()
        ]

    def test_cada_constante_se_define_una_sola_vez(self):
        veces = Counter(nombre for nombre, _ in self.constantes)
        self.assertEqual([nombre for nombre, n in veces.items() if n > 1], [])

    def test_las_plantillas_siempre_se_rellenan_enteras(self):
        plantillas = {
            nombre: _huecos(getattr(views, nombre))
            for nombre, _ in self.constantes
            if isinstance(getattr(views, nombre), str) and _huecos(getattr(views, nombre))
        }
        self.assertIn('NO_ROOM_FOR_BLOCK', plantillas)

        rellenadas = set()
        for nodo in ast.walk(self.arbol):
            if not (isinstance(nodo, ast.Call) and isinstance(nodo.func, ast.Attribute)
                    and nodo.func.attr == 'format' and isinstance(nodo.func.value, ast.Name)
                    and nodo.func.value.id in plantillas):
                continue
            nombre = nodo.func.value.id
            with self.subTest(nombre, linea=nodo.lineno):
                self.assertLessEqual(plantillas[nombre], {k.arg for k in nodo.keywords})
            rellenadas.add(nodo.func.value)

        for nodo in ast.walk(self.arbol):
            if (isinstance(nodo, ast.Name) and isinstance(nodo.ctx, ast.Load)
                    and nodo.id in plantillas):
                with self.subTest(nodo.id, linea=nodo.lineno):
                    self.assertIn(nodo, rellenadas, 'se usa la plantilla sin `.format`')

    def test_las_tablas_de_mensajes_no_llevan_llaves(self):
        for nombre, _ in self.constantes:
            tabla = getattr(views, nombre)
            if not isinstance(tabla, dict):
                continue
            for mensaje in tabla.values():
                if isinstance(mensaje, str):
                    with self.subTest(nombre, mensaje=mensaje):
                        self.assertEqual(_huecos(mensaje), set())


@override_settings(GAME_NIEBLA=False)
class SinCuadrillaTests(ColonyTests):
    """Las dos respuestas de «no hay cuadrilla», pedidas como las pide el juego."""

    def assertRellenado(self, mensaje):
        self.assertNotIn('{', mensaje)
        self.assertNotIn('}', mensaje)

    def test_construir_con_las_cuadrillas_ocupadas(self):
        with self.grant_power():
            self.player.money = 100000
            self.player.save()
            for _ in range(10):
                parcela = self.grant_parcel()
                respuesta = self.post(
                    'parcels/build/', x=parcela.x, y=parcela.y, blueprint='solar')
                if 'error' in respuesta:
                    break
        self.assertEqual(respuesta.get('error'), views.NO_BUILD_CREW)
        self.assertRellenado(respuesta['error'])

    def test_conquistar_sin_automata_libre(self):
        # La primera partida se lleva todas las plazas; la segunda ya no encuentra ninguna.
        ox, oy = self.player.parcels.values_list('x', 'y').get()
        self.assertNotIn('error', self.post('conquista/empezar/', x=ox + 1, y=oy))
        respuesta = self.post('conquista/empezar/', x=ox - 1, y=oy)
        self.assertEqual(respuesta.get('error'), views.NO_FREE_AUTOMATA)
        self.assertRellenado(respuesta['error'])
