"""Escribe en un fichero lo que la API del planeta contestaría para una partida.

    python backend/manage.py volcar_planeta usuario /tmp/partida.json

Sirve para mirar el visor 3D fuera del navegador (`planeta/scripts/captura.sh`). No cambia nada: la
partida se pone al día para leerla y después se deshace.
"""
import json

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from marsform import views, visor
from marsform.models import Player


class Command(BaseCommand):
    help = 'Escribe en un fichero la partida tal como la lee el visor 3D.'

    def add_arguments(self, parser):
        parser.add_argument('usuario')
        parser.add_argument('fichero')
        parser.add_argument('--ranura', type=int, help='por defecto, la que está jugando')

    @transaction.atomic
    def handle(self, *args, usuario, fichero, ranura, **options):
        partidas = Player.objects.select_for_update().filter(user__username=usuario)
        partidas = partidas.filter(slot=ranura) if ranura else partidas.filter(active=True)
        partida = partidas.first()
        if partida is None:
            raise CommandError('No encuentro esa partida.')

        _, parcelas, automatas = views._tick(partida)
        datos = visor.leer(partida, parcelas, automatas)
        transaction.set_rollback(True)

        with open(fichero, 'w', encoding='utf-8') as salida:
            json.dump(datos, salida)
        self.stdout.write(f'Partida de {usuario}, ranura {partida.slot}, en {fichero}')
