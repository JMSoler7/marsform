"""Todas las partidas empiezan de cero: los talleres cambian de sitio (`docs/diseno.md` §24).

Cada taller guarda ahora sitio para su 3×3 y se aterriza una celda más abajo, así que lo conquistado
ya no casa con el mapa. Decidido por el dueño. Como en la 0046: se borran las partidas, no las
cuentas.
"""

from django.db import migrations


def empezar_de_cero(apps, schema_editor):
    apps.get_model('marsform', 'Player').objects.all().delete()
    apps.get_model('marsform', 'Parcel').objects.all().delete()


class Migration(migrations.Migration):

    dependencies = [('marsform', '0052_planos_y_modulo_construido')]

    operations = [migrations.RunPython(empezar_de_cero, migrations.RunPython.noop)]
