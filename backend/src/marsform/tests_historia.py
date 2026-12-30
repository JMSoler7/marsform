"""La historia de Marte: un fragmento por hito (`docs/diseno.md` §10)."""
import json
import tempfile
from datetime import timedelta
from pathlib import Path

from django.contrib.auth.models import User
from django.test import SimpleTestCase, TestCase
from django.utils import timezone
from rest_framework_simplejwt.tokens import RefreshToken

from . import catalogo
from .models import BuildingBlueprint, Parcel, Planeta, Player

API = '/api/marsform/'


class CatalogoTests(SimpleTestCase):

    def falla(self, mensaje, cambio):
        filas = json.loads((catalogo.DIRECTORIO / 'historia.json').read_text(encoding='utf-8'))
        cambio(filas)
        with tempfile.TemporaryDirectory() as temporal:
            ruta = Path(temporal) / 'historia.json'
            ruta.write_text(json.dumps(filas), encoding='utf-8')
            with self.assertRaisesMessage(catalogo.CatalogoError, mensaje):
                catalogo.leer_historia(ruta)

    def test_hay_un_fragmento_por_hito(self):
        self.assertEqual(sorted(catalogo.HISTORIA), ['primeros_colonos', 'puerto'])

    def test_falta_un_fragmento(self):
        for key in ('primeros_colonos', 'puerto'):
            with self.subTest(key=key):
                self.falla(
                    f'falta el fragmento de: {key}',
                    lambda filas: filas.remove(next(f for f in filas if f['key'] == key)))

    def test_sobra_una_entrada(self):
        self.falla('no es un hito', lambda filas: filas.append({**filas[0], 'key': 'huerto'}))

    def test_sobra_un_campo(self):
        self.falla('campo desconocido: autor', lambda filas: filas[0].update(autor='nadie'))

    def test_un_texto_vacio(self):
        self.falla('«texto» no puede estar vacío', lambda filas: filas[0].update(texto=' '))


class ApiTests(TestCase):

    def setUp(self):
        user = User.objects.create_user(username='historia', password='historia123')
        self.client.defaults['HTTP_AUTHORIZATION'] = (
            f'Bearer {RefreshToken.for_user(user).access_token}')
        response = self.client.get(API + 'player/')
        self.assertEqual(response.status_code, 200, response.content)
        self.player = Player.objects.get(user=user)

    def historia(self):
        response = self.client.get(API + 'player/')
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()['planeta']['historia']

    def test_una_partida_nueva_no_recibe_ninguno(self):
        self.assertEqual(self.historia(), [])

    def llega_un_colono(self):
        Player.objects.filter(pk=self.player.pk).update(colonos=1)

    def puerto(self, **estado):
        ocupadas = set(self.player.parcels.values_list('x', 'y'))
        x = next(x for x in range(1, 20) if (x, 0) not in ocupadas)
        Parcel.objects.create(
            planeta=Planeta.de(self.player), owner=self.player, x=x, y=0,
            blueprint=BuildingBlueprint.objects.get(key='puerto'), **estado)

    def fragmento(self, key):
        return {'key': key, 'name': catalogo.HITOS[key], **catalogo.HISTORIA[key]}

    def test_con_el_primer_colono_llega_el_suyo(self):
        self.llega_un_colono()

        self.assertEqual(self.historia(), [self.fragmento('primeros_colonos')])

    def test_con_el_puerto_terminado_llega_el_suyo(self):
        self.puerto(level=1)

        self.assertEqual(self.historia(), [self.fragmento('puerto')])

    def test_un_puerto_a_medio_construir_no_cuenta(self):
        self.puerto(level=0, pending_level=1, ready_at=timezone.now() + timedelta(hours=3))

        self.assertEqual(self.historia(), [])
