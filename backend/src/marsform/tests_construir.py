"""Construir es inmediato (#727): la migración que termina las obras que había en marcha."""
from datetime import timedelta
from importlib import import_module
from types import SimpleNamespace

from django.apps import apps
from django.contrib.auth.models import User
from django.db import connection
from django.test import TestCase
from django.utils import timezone

from .bootstrap import bootstrap_colony
from .models import BuildingBlueprint, Parcel, Planeta, Player


class MigracionTests(TestCase):

    def setUp(self):
        user = User.objects.create_user(username='obrera', password='obrera123')
        self.player = Player.objects.create(user=user)
        bootstrap_colony(self.player)

    def obra(self, x, key, level=0):
        return Parcel.objects.create(
            planeta=Planeta.de(self.player), owner=self.player, x=x, y=9, level=level,
            blueprint=BuildingBlueprint.objects.get(key=key), pending_level=level + 1,
            ready_at=timezone.now() + timedelta(hours=5), obra_segundos=21600)

    def test_termina_las_obras_en_marcha_menos_la_del_puerto(self):
        nueva, subida = self.obra(5, 'solar'), self.obra(6, 'piezas', level=3)
        puerto = self.obra(7, 'puerto')
        fin = puerto.ready_at

        migracion = import_module('marsform.migrations.0039_construir_al_momento')
        migracion.terminar_obras(apps, SimpleNamespace(connection=connection))
        self.player.finish_works(timezone.now())

        for parcel in (nueva, subida, puerto):
            parcel.refresh_from_db()
        self.assertEqual((nueva.level, nueva.ready_at), (1, None))
        self.assertEqual((subida.level, subida.ready_at), (4, None))
        self.assertEqual((puerto.level, puerto.ready_at), (0, fin))
