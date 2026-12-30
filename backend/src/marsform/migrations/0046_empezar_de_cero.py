"""Todas las partidas empiezan de cero y se van los edificios que se construían (#831).

Los talleres y los módulos pasan a estar repartidos por el mapa: no hay conversión con sentido
desde una colonia construida a mano, y el dueño lo confirmó el 30/12/2026. Se borran las partidas
(la cuenta, su contraseña y si ya vio el tutorial se quedan) y cada una vuelve a aterrizar al
entrar. De los planos solo quedan los talleres.
"""

from django.db import migrations

TALLER = 'soldier'


def empezar_de_cero(apps, schema_editor):
    apps.get_model('marsform', 'Player').objects.all().delete()
    apps.get_model('marsform', 'Parcel').objects.all().delete()
    apps.get_model('marsform', 'BuildingBlueprint').objects.exclude(kind=TALLER).delete()


class Migration(migrations.Migration):

    dependencies = [
        ('marsform', '0045_modulos_y_tirador'),
    ]

    operations = [
        migrations.RunPython(empezar_de_cero, migrations.RunPython.noop),
    ]
