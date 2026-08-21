from decimal import Decimal

from django.db import migrations


def seed_huerto(apps, schema_editor):
    BuildingBlueprint = apps.get_model('marsform', 'BuildingBlueprint')
    BuildingBlueprint.objects.get_or_create(
        key='huerto',
        defaults=dict(
            name='Huerto',
            base_build_cost=Decimal('150'),
            base_upgrade_cost=Decimal('200'),
            base_capacity=Decimal('900'),
            base_rate=Decimal('0.5'),
            level_growth=Decimal('1.6'),
            max_level=10,
        ),
    )


def remove_huerto(apps, schema_editor):
    BuildingBlueprint = apps.get_model('marsform', 'BuildingBlueprint')
    BuildingBlueprint.objects.filter(key='huerto').delete()


class Migration(migrations.Migration):

    dependencies = [
        ('marsform', '0001_initial'),
    ]

    operations = [
        migrations.RunPython(seed_huerto, remove_huerto),
    ]
