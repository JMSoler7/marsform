"""`volcar_planeta`: la partida en un fichero, para mirar el visor 3D sin navegador."""
import json
import tempfile
from io import StringIO
from pathlib import Path

from django.contrib.auth.models import User
from django.core.management import CommandError, call_command
from django.test import TestCase

from .models import Player
from .terrain import world_cells


class VolcarPlanetaTests(TestCase):

    def setUp(self):
        user = User.objects.create_user(username='visora', password='visora123')
        self.client.force_login(user)
        self.player = Player.objects.create(user=user, slot=1, active=True)
        self.carpeta = tempfile.TemporaryDirectory()
        self.addCleanup(self.carpeta.cleanup)
        self.fichero = Path(self.carpeta.name) / 'partida.json'

    def test_escribe_la_partida_sin_tocarla(self):
        antes = Player.objects.values().get(pk=self.player.pk)

        call_command('volcar_planeta', 'visora', str(self.fichero), stdout=StringIO())

        self.assertEqual(len(json.loads(self.fichero.read_text())['celdas']), world_cells())
        self.assertEqual(Player.objects.values().get(pk=self.player.pk), antes)

    def test_una_ranura_que_no_existe(self):
        with self.assertRaises(CommandError):
            call_command('volcar_planeta', 'visora', str(self.fichero), '--ranura=3')
