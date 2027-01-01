"""El motor es puro: no toca la base de datos."""
import ast
from pathlib import Path

from django.test import SimpleTestCase


class MotorPuroTests(SimpleTestCase):

    PROHIBIDOS = ('django.db', 'marsform.models')

    def importados(self, ruta, raiz):
        """Los nombres completos de lo que importa este fichero, con los relativos resueltos."""
        paquete = ['marsform', *ruta.relative_to(raiz).parts[:-1]]
        for nodo in ast.walk(ast.parse(ruta.read_text(encoding='utf-8'))):
            if isinstance(nodo, ast.Import):
                yield from (alias.name for alias in nodo.names)
            elif isinstance(nodo, ast.ImportFrom):
                base = paquete[:len(paquete) - nodo.level + 1] if nodo.level else []
                modulo = '.'.join(base + ([nodo.module] if nodo.module else []))
                yield modulo
                # `from django import db` y `from .. import models` importan un módulo.
                yield from (f'{modulo}.{alias.name}' for alias in nodo.names)

    def test_el_motor_no_toca_la_base_de_datos(self):
        """Ni directamente ni a través de los módulos de `marsform` que use."""
        raiz = Path(__file__).resolve().parent
        pendientes = sorted((raiz / 'motor').rglob('*.py'))
        self.assertTrue(pendientes)
        vistos = set()
        while pendientes:
            ruta = pendientes.pop()
            if ruta in vistos:
                continue
            vistos.add(ruta)
            for nombre in self.importados(ruta, raiz):
                for prohibido in self.PROHIBIDOS:
                    self.assertFalse(
                        nombre == prohibido or nombre.startswith(prohibido + '.'),
                        f'{ruta.name} importa {nombre}')
                partes = nombre.split('.')
                if partes[0] == 'marsform' and len(partes) > 1:
                    modulo = raiz.joinpath(*partes[1:]).with_suffix('.py')
                    if modulo.exists():
                        pendientes.append(modulo)
        self.assertIn(raiz / 'terrain.py', vistos)
        self.assertIn(raiz / 'motor' / 'toma.py', vistos)
