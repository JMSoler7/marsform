import json
import subprocess
from pathlib import Path

from django.contrib.auth.models import User
from django.contrib.staticfiles.testing import StaticLiveServerTestCase
from django.test import override_settings
from rest_framework_simplejwt.tokens import RefreshToken

from . import terrain
from .catalogo import MURALLA
from .models import Player
from .motor import muralla
from .serializers import azar_de_plaga
from .views import _cell

FRONTEND = Path(__file__).resolve().parents[3] / 'frontend'


@override_settings(GAME_NIEBLA=False, DEBUG=True)
class NavegadorTests(StaticLiveServerTestCase):

    def test_navegador(self):
        casos = []
        for i, (key, anillo) in enumerate(
                (('reventon', 2), ('alado', 3), ('escupidor', 4), ('mezcla', 4))):
            user = User.objects.create_user(username=f'plaga{i}', password='plaga-de-prueba-1')
            token = RefreshToken.for_user(user)
            self.client.get('/api/marsform/player/',
                            HTTP_AUTHORIZATION=f'Bearer {token.access_token}')
            player = Player.objects.get(user=user)
            player.conquistas_a_pie = False
            player.save()
            for x in range(-anillo + 1, anillo):
                for y in range(-anillo + 1, anillo):
                    if (x, y) != (0, 0):
                        cell = _cell(player, x, y)
                        cell.owner = player
                        cell.save()
            seed = player.map_seed
            celdas = []
            for x in range(-anillo, anillo + 1):
                for y in range(-anillo, anillo + 1):
                    if max(abs(x), abs(y)) != anillo:
                        continue
                    plaga = muralla.plaga(anillo, azar_de_plaga(x, y, seed), reglas=MURALLA)
                    if plaga and plaga['key'] == key:
                        celdas.append({
                            'x': x, 'y': y, 'semilla': terrain.cell_hash(x + seed, y + seed * 7)})
            casos.append({
                'key': key, 'anillo': anillo, 'celdas': celdas,
                'acceso': str(token.access_token), 'refresco': str(token)})
        subprocess.run(
            ['node', str(FRONTEND / 'scripts' / 'tmp-plagas.mjs')],
            input=json.dumps({'api': self.live_server_url, 'casos': casos}), text=True,
            check=True, timeout=1500)
