"""La ficha de la cochera dice la regla de ahora.

Decía «No apilable» y «en el asedio», y las dos cosas dejaron de ser verdad: se apilan desde la
0043-y-pico y la conquista es una obra. Ahora además **pertenece** al taller (`Parcel.attached_to`),
que es lo único que hay que saber **antes** de pagar: si no toca un taller, no se puede poner.

Solo texto. Es la única pantalla donde el jugador lee la regla antes de gastar las monedas, así que
una descripción caducada aquí cuesta más que en cualquier comentario.
"""
from django.db import migrations

OLD = ('Pegada a un taller, le da una plaza más: un autómata más de ese chasis en el asedio. '
       'No apilable.')
NEW = ('Se pone pegada a un taller y pasa a ser parte de él: le da una plaza más —una máquina más '
       'a la vez— y se muda con él. Apilan: el tope son las ocho casillas de alrededor.')


def retell(apps, schema_editor):
    apps.get_model('marsform', 'BuildingBlueprint').objects.filter(key='cochera').update(
        description=NEW)


def untell(apps, schema_editor):
    apps.get_model('marsform', 'BuildingBlueprint').objects.filter(key='cochera').update(
        description=OLD)


class Migration(migrations.Migration):

    dependencies = [
        ('marsform', '0046_la_cochera_es_del_taller'),
    ]

    operations = [
        migrations.RunPython(retell, untell),
    ]
