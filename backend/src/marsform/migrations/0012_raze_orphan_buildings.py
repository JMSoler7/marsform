from decimal import Decimal

from django.db import migrations


def raze_orphans(apps, schema_editor):
    """Clear buildings left standing on cells nobody owns.

    Deleting a colony only nulls its parcels' owner (SET_NULL), so every account deleted
    before Parcel.raze() existed left its city on the map as free ground with buildings
    on it. On the map that reads as somebody's cuartel - an army unit - sitting on land
    nobody has conquered, and the next colony to take the cell inherits it for free.

    Only unowned cells are touched, so a live colony's city is never in scope.
    """
    apps.get_model('marsform', 'Parcel').objects.filter(owner__isnull=True).exclude(
        blueprint__isnull=True, level=0,
    ).update(blueprint=None, level=0, stored=Decimal('0'), conquered_at=None)


class Migration(migrations.Migration):

    dependencies = [
        ('marsform', '0011_raso_strike'),
    ]

    operations = [
        # Nothing to undo: the buildings this clears were unreachable state, and putting
        # them back would mean remembering which colony they belonged to.
        migrations.RunPython(raze_orphans, migrations.RunPython.noop),
    ]
