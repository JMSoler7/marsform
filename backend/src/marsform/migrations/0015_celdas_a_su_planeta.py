"""Cada partida, también las archivadas, se queda con su Marte, sus celdas y la misma semilla.

La semilla era la clave de la partida y pasa a guardarse en el planeta con ese mismo valor, así que
el mapa no cambia. Las reservas y los parámetros ya estaban en la fila del planeta.
"""

from django.db import migrations

# Lo que traía Marte al empezar el día de esta migración. Va copiado: la terraformación ya no existe
# (#830) y una migración no puede depender del catálogo de hoy.
MARTE = {'cuerpo': 'marte', 'temperatura': '-60', 'presion': '0.6', 'oxigeno': '0', 'agua': '0'}


def al_planeta(apps, schema_editor):
    Player = apps.get_model('marsform', 'Player')
    Planeta = apps.get_model('marsform', 'Planeta')
    Parcel = apps.get_model('marsform', 'Parcel')
    for partida_id in Player.objects.values_list('pk', flat=True).iterator():
        # El planeta se creaba la primera vez que hacía falta: puede que no esté.
        mundo = Planeta.objects.filter(partida_id=partida_id).first()
        if mundo is None:
            mundo = Planeta.objects.create(partida_id=partida_id, **MARTE)
        mundo.semilla = partida_id
        mundo.save(update_fields=['semilla'])
        Parcel.objects.filter(game_id=partida_id).update(planeta_id=mundo.pk)


def a_la_partida(apps, schema_editor):
    Planeta = apps.get_model('marsform', 'Planeta')
    Parcel = apps.get_model('marsform', 'Parcel')
    for mundo_id, partida_id in Planeta.objects.values_list('pk', 'partida_id').iterator():
        Parcel.objects.filter(planeta_id=mundo_id).update(game_id=partida_id)


class Migration(migrations.Migration):

    dependencies = [
        ('marsform', '0014_planetas_de_la_partida'),
    ]

    operations = [
        migrations.RunPython(al_planeta, a_la_partida),
    ]
