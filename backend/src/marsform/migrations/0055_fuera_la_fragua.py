"""Fuera La Fragua: se quita del catálogo y de las partidas, y se devuelve lo que costó.

Ver `docs/diseno.md` §2.3. La tabla del autómata se borra en la migración siguiente, aparte, para no
mezclar datos y esquema en la misma transacción.

Se devuelve **el precio del edificio**, esté acabado o todavía en obra: en los dos casos estaba
pagado. Las piezas del autómata no se devuelven.

No tiene vuelta atrás útil: el dinero devuelto no se vuelve a cobrar ni el edificio se replanta.
"""
from decimal import Decimal

from django.db import migrations
from django.db.models import F

FORGE = 'fragua'


def remove_forge(apps, schema_editor):
    Blueprint = apps.get_model('marsform', 'BuildingBlueprint')
    Parcel = apps.get_model('marsform', 'Parcel')
    Player = apps.get_model('marsform', 'Player')

    forge = Blueprint.objects.filter(key=FORGE).first()
    if forge is None:
        return
    price = Decimal(str(forge.base_build_cost.get('money', 0)))

    built = Parcel.objects.filter(blueprint=forge)
    # Una devolución por Fragua, a la partida dueña de la celda.
    for owner in built.exclude(owner__isnull=True).values_list('owner', flat=True):
        Player.objects.filter(pk=owner).update(money=F('money') + price)

    # El patio primero: la huella es una relación, y sin soltarla las tres casillas seguirían
    # «cubiertas» por una celda vacía.
    Parcel.objects.filter(attached_to__blueprint=forge).update(attached_to=None)
    built.update(blueprint=None, level=0, pending_level=0, ready_at=None, stored=Decimal('0'))
    forge.delete()


class Migration(migrations.Migration):

    dependencies = [
        ('marsform', '0054_las_cocheras_se_amplian'),
    ]

    operations = [
        migrations.RunPython(remove_forge, migrations.RunPython.noop),
    ]
