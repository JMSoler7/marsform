from decimal import Decimal

from django.db import migrations
from django.db.models import F


def raze_forge(apps, schema_editor):
    """Quita La Fragua del mapa y del catálogo, y devuelve lo que costó.

    Cuenta también la que estaba a medio levantar o mudándose: ya estaba pagada.
    """
    Parcel = apps.get_model('marsform', 'Parcel')
    Player = apps.get_model('marsform', 'Player')
    forge = apps.get_model('marsform', 'BuildingBlueprint').objects.filter(key='fragua').first()
    if forge is None:
        return
    price = Decimal(forge.base_build_cost.get('money', '0'))
    built = Parcel.objects.filter(blueprint=forge)
    for parcel in built:
        owner = parcel.owner_id or parcel.game_id
        if owner is not None:
            Player.objects.filter(pk=owner).update(money=F('money') + price)
    # El patio se suelta antes de vaciar el edificio, que es por donde se le encuentra.
    Parcel.objects.filter(attached_to__blueprint=forge).update(attached_to=None)
    built.update(blueprint=None, level=0, pending_level=0, ready_at=None)
    forge.delete()


class Migration(migrations.Migration):
    """La arena y el robot se quitan (`docs/diseno.md` §2.3), y La Fragua con ellos."""

    dependencies = [
        ('marsform', '0055_fuera_el_asedio'),
    ]

    operations = [
        migrations.RunPython(raze_forge, migrations.RunPython.noop),
    ]
