from decimal import Decimal

from django.db import migrations, models

# Costs are stored as strings so JSON round-tripping never introduces float error.
BLUEPRINTS = {
    'huerto': dict(
        name='Huerto',
        icon='🌱',
        description='Cultivo hidropónico. Produce la comida que sostiene al resto de la colonia.',
        produces='food',
        base_build_cost={'money': '150'},
        base_upgrade_cost={'money': '200'},
        base_capacity=Decimal('900'),
        base_rate=Decimal('0.5'),
        level_growth=Decimal('1.6'),
        max_level=10,
    ),
    'banco': dict(
        name='Banco',
        icon='🏦',
        description='Genera monedas, pero sus empleados hay que alimentarlos: cuesta comida.',
        produces='money',
        base_build_cost={'money': '400', 'food': '300'},
        base_upgrade_cost={'money': '500', 'food': '400'},
        base_capacity=Decimal('600'),
        base_rate=Decimal('0.2'),
        level_growth=Decimal('1.55'),
        max_level=10,
    ),
}


def seed_blueprints(apps, schema_editor):
    BuildingBlueprint = apps.get_model('marsform', 'BuildingBlueprint')
    for key, defaults in BLUEPRINTS.items():
        BuildingBlueprint.objects.update_or_create(key=key, defaults=defaults)


def unseed_blueprints(apps, schema_editor):
    BuildingBlueprint = apps.get_model('marsform', 'BuildingBlueprint')
    BuildingBlueprint.objects.filter(key='banco').delete()


class Migration(migrations.Migration):

    dependencies = [
        ('marsform', '0002_seed_huerto'),
    ]

    operations = [
        migrations.RenameField(model_name='player', old_name='resources', new_name='money'),
        migrations.AddField(
            model_name='player',
            name='food',
            field=models.DecimalField(decimal_places=2, default=Decimal('200'), max_digits=20),
        ),
        migrations.AddField(
            model_name='buildingblueprint',
            name='icon',
            field=models.CharField(default='🏗️', max_length=8),
        ),
        migrations.AddField(
            model_name='buildingblueprint',
            name='description',
            field=models.CharField(blank=True, max_length=200),
        ),
        migrations.AddField(
            model_name='buildingblueprint',
            name='produces',
            field=models.CharField(
                choices=[('food', 'Comida'), ('money', 'Monedas')], default='food', max_length=20,
            ),
        ),
        # Costs go from a single Decimal to a multi-resource dict. Postgres has no
        # numeric -> jsonb cast, so drop and re-add; the rows are re-seeded below.
        migrations.RemoveField(model_name='buildingblueprint', name='base_build_cost'),
        migrations.RemoveField(model_name='buildingblueprint', name='base_upgrade_cost'),
        migrations.AddField(
            model_name='buildingblueprint',
            name='base_build_cost',
            field=models.JSONField(default=dict, help_text='{"money": "150", "food": "100"}'),
        ),
        migrations.AddField(
            model_name='buildingblueprint',
            name='base_upgrade_cost',
            field=models.JSONField(default=dict, help_text='Cost of level 1 -> 2, scaled by level_growth'),
        ),
        migrations.RunPython(seed_blueprints, unseed_blueprints),
    ]
