from decimal import Decimal

from django.db import migrations


def align_growth(apps, schema_editor):
    """Make the bank scale at the huerto's rate.

    With the bank at 1.55 and the huerto at 1.6, the huerto's food output outgrew the
    bank's coin output, and past level ~10 selling food beat banking - which inverts
    the whole point of banks. Matching the rates keeps banking ~23% better per parcel
    at every level instead.
    """
    apps.get_model('marsform', 'BuildingBlueprint').objects.filter(key='banco').update(
        level_growth=Decimal('1.6'),
    )


def restore_growth(apps, schema_editor):
    apps.get_model('marsform', 'BuildingBlueprint').objects.filter(key='banco').update(
        level_growth=Decimal('1.55'),
    )


class Migration(migrations.Migration):

    dependencies = [
        ('marsform', '0005_stipend_and_dev_admin'),
    ]

    operations = [
        migrations.RunPython(align_growth, restore_growth),
    ]
