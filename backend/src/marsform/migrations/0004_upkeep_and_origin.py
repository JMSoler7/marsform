from decimal import Decimal

import django.utils.timezone
from django.db import migrations, models

# Upkeep is what ties food to money: a bank earns 0.2 coins/s but eats 0.15 food/s,
# so roughly three banks need one huerto behind them at every level.
UPKEEP = {
    'huerto': {},
    'banco': {'food': '0.15'},
}


def seed_upkeep(apps, schema_editor):
    BuildingBlueprint = apps.get_model('marsform', 'BuildingBlueprint')
    for key, upkeep in UPKEEP.items():
        BuildingBlueprint.objects.filter(key=key).update(base_upkeep=upkeep)


def free_origin(apps, schema_editor):
    """The origin is a permanent neutral landmark, so release it if anyone holds it."""
    Parcel = apps.get_model('marsform', 'Parcel')
    Parcel.objects.filter(x=0, y=0).update(owner=None, blueprint=None, level=0, conquered_at=None)


def noop(apps, schema_editor):
    pass


class Migration(migrations.Migration):

    dependencies = [
        ('marsform', '0003_multi_resource_economy'),
    ]

    operations = [
        migrations.AddField(
            model_name='player',
            name='last_tick_at',
            field=models.DateTimeField(default=django.utils.timezone.now),
        ),
        migrations.AddField(
            model_name='buildingblueprint',
            name='base_upkeep',
            field=models.JSONField(default=dict, help_text='Resources consumed per second at level 1'),
        ),
        # Production is no longer derived from a timestamp: it has to be interruptible
        # when a famine stalls the colony, so each parcel now persists its storage.
        migrations.AddField(
            model_name='parcel',
            name='stored',
            field=models.DecimalField(
                decimal_places=2, default=Decimal('0'), max_digits=20,
                help_text='Produced but not yet collected',
            ),
        ),
        migrations.RemoveField(model_name='parcel', name='last_collected_at'),
        migrations.RunPython(seed_upkeep, noop),
        migrations.RunPython(free_origin, noop),
    ]
