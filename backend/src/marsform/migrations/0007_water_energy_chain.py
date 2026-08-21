from decimal import Decimal

from django.db import migrations, models

# The production chain, root first. Solar needs nothing, so it can always be built
# from scratch; everything else hangs off it:
#
#   ⚡ solar  ->  💧 pozo  ->  🌱 huerto  ->  🏦 banco
#                  (⚡)         (💧)         (🌾 + ⚡)
#
# Ratios are tuned so one producer feeds roughly two to three consumers, and every
# building shares level_growth so those ratios hold at every level.
BLUEPRINTS = {
    'solar': dict(
        name='Placa solar',
        icon='⚡',
        description='No consume nada, así que siempre se puede levantar. Es la raíz de toda la colonia.',
        produces='energy',
        base_build_cost={'money': '120'},
        base_upgrade_cost={'money': '160'},
        base_upkeep={},
        base_capacity=Decimal('600'),
        base_rate=Decimal('0.4'),
        level_growth=Decimal('1.6'),
        max_level=10,
        order=10,
    ),
    'pozo': dict(
        name='Pozo de hielo',
        icon='💧',
        description='Derrite hielo del subsuelo para sacar agua. Funde hielo con electricidad.',
        produces='water',
        base_build_cost={'money': '180', 'energy': '100'},
        base_upgrade_cost={'money': '240', 'energy': '130'},
        base_upkeep={'energy': '0.1'},
        base_capacity=Decimal('700'),
        base_rate=Decimal('0.4'),
        level_growth=Decimal('1.6'),
        max_level=10,
        order=20,
    ),
    'huerto': dict(
        name='Huerto',
        icon='🌱',
        description='Cultivo hidropónico: sin agua no crece nada. Da la comida que sostiene la colonia.',
        produces='food',
        base_build_cost={'money': '150', 'water': '100'},
        base_upgrade_cost={'money': '200', 'water': '130'},
        base_upkeep={'water': '0.15'},
        base_capacity=Decimal('900'),
        base_rate=Decimal('0.5'),
        level_growth=Decimal('1.6'),
        max_level=10,
        order=30,
    ),
    'banco': dict(
        name='Banco',
        icon='🏦',
        description='La única fuente real de monedas. Sus empleados comen y sus servidores gastan luz.',
        produces='money',
        base_build_cost={'money': '400', 'food': '300'},
        base_upgrade_cost={'money': '500', 'food': '400'},
        base_upkeep={'food': '0.15', 'energy': '0.1'},
        base_capacity=Decimal('600'),
        base_rate=Decimal('0.2'),
        level_growth=Decimal('1.6'),
        max_level=10,
        order=40,
    ),
}


def seed_chain(apps, schema_editor):
    BuildingBlueprint = apps.get_model('marsform', 'BuildingBlueprint')
    for key, defaults in BLUEPRINTS.items():
        BuildingBlueprint.objects.update_or_create(key=key, defaults=defaults)


def unseed_chain(apps, schema_editor):
    BuildingBlueprint = apps.get_model('marsform', 'BuildingBlueprint')
    BuildingBlueprint.objects.filter(key__in=('solar', 'pozo')).delete()
    BuildingBlueprint.objects.filter(key='huerto').update(
        base_build_cost={'money': '150'}, base_upgrade_cost={'money': '200'}, base_upkeep={},
    )
    BuildingBlueprint.objects.filter(key='banco').update(base_upkeep={'food': '0.15'})


class Migration(migrations.Migration):

    dependencies = [
        ('marsform', '0006_align_bank_growth'),
    ]

    operations = [
        # Existing colonies get the same landing supplies a new one starts with, so
        # the huerto they already own does not starve the moment water becomes a need.
        migrations.AddField(
            model_name='player',
            name='energy',
            field=models.DecimalField(decimal_places=2, default=Decimal('400'), max_digits=20),
        ),
        migrations.AddField(
            model_name='player',
            name='water',
            field=models.DecimalField(decimal_places=2, default=Decimal('400'), max_digits=20),
        ),
        migrations.AlterField(
            model_name='player',
            name='money',
            field=models.DecimalField(decimal_places=2, default=Decimal('600'), max_digits=20),
        ),
        migrations.AddField(
            model_name='buildingblueprint',
            name='order',
            field=models.IntegerField(default=0, help_text='Position in the build menu, cheapest chain first'),
        ),
        migrations.AlterModelOptions(
            name='buildingblueprint',
            options={'ordering': ('order', 'id')},
        ),
        migrations.RunPython(seed_chain, unseed_chain),
    ]
