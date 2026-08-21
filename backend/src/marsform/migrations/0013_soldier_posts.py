"""One building per soldier, instead of one barracks holding several.

The cuartel was a box with N plazas in it: build one, train soldiers into it, upgrade it to
fit more. That made the army a number, and a soldier nobody in particular - upgrading could
only ever buy *room*, never a better fighter.

Here a soldier *is* a building. One parcel, one post, one soldier; his post's level is his
level, so upgrading it sharpens that particular man's shot and toughens him up. Want two
soldiers, build two posts - which costs land, which costs a siege, which is what ties the
army back to the map. New soldier types are a SoldierType row plus the blueprint that
raises it, and nothing else.

The cuartel row is reshaped rather than replaced, so every cell that had one becomes the
post of the soldier standing in it, at the level it was already at.
"""

from decimal import Decimal

from django.db import migrations, models
from django.utils import timezone
import django.db.models.deletion

# The soldier's post. One growth number carries the whole line - build cost, upgrade cost,
# upkeep, damage and hit points all move at 1.35 a level - so a level 5 raso costs roughly
# what his numbers are worth and there is no second curve to keep in step with this one.
#
# Cheaper to put down than the old cuartel-plus-recruit (250+150 then 60+40 a head) because
# it now buys exactly one soldier, and lighter to run (0.06 food/s against 0.12) because the
# bill is per soldier rather than per barracks: a colony that lands with one man should not
# be paying a garrison's rent.
RASO_POST = dict(
    key='raso',
    name='Soldado raso',
    icon='🪖',
    description=(
        'Un soldado y su puesto. Dispara en línea a 2 casillas y no muere nunca: vuelve '
        'herido y se recupera aquí. Subir el nivel le sube el daño y la vida.'
    ),
    kind='soldier',
    produces=None,
    base_build_cost={'money': '200', 'food': '120'},
    base_upgrade_cost={'money': '260', 'food': '160'},
    base_upkeep={'food': '0.06', 'water': '0.03', 'energy': '0.03'},
    # A post stores nothing and produces nothing: what it holds is a man.
    base_capacity=Decimal('0'),
    base_rate=Decimal('0'),
    level_growth=Decimal('1.35'),
    max_level=10,
    order=35,
)


def build_posts(apps, schema_editor):
    BuildingBlueprint = apps.get_model('marsform', 'BuildingBlueprint')
    Parcel = apps.get_model('marsform', 'Parcel')
    Siege = apps.get_model('marsform', 'Siege')
    Soldier = apps.get_model('marsform', 'Soldier')
    SoldierType = apps.get_model('marsform', 'SoldierType')

    raso = SoldierType.objects.filter(key='raso').first()
    if raso is None:
        return
    # The old blurb sent the player to a cuartel that no longer exists.
    SoldierType.objects.filter(pk=raso.pk).update(
        description='Infantería básica. Dispara en línea a 2 casillas y nunca muere: '
                    'vuelve herido y se recupera en su puesto.',
    )

    # Reshaped in place, on the row the cuartel already was, so the parcels pointing at it
    # come along without a second pass.
    fields = dict(RASO_POST, soldier_type=raso)
    post = BuildingBlueprint.objects.filter(key='cuartel').first()
    if post is None:
        post = BuildingBlueprint.objects.create(**fields)
    else:
        BuildingBlueprint.objects.filter(pk=post.pk).update(**fields)

    # Every cuartel on the map becomes the post of one soldier, at full health and at the
    # level the cuartel had reached. Whatever head count the old squads carried beyond that
    # is dropped: there is nowhere to put a second soldier on one parcel, and handing out
    # free land to house them would be a bigger lie than losing them.
    for parcel in Parcel.objects.filter(blueprint_id=post.pk, level__gte=1):
        level = min(parcel.level, RASO_POST['max_level'])
        if level != parcel.level:
            Parcel.objects.filter(pk=parcel.pk).update(level=level)
        Soldier.objects.get_or_create(
            parcel_id=parcel.pk,
            defaults={'health': raso.health * RASO_POST['level_growth'] ** (level - 1)},
        )

    # Sieges in flight cannot survive the change: their units pointed at squads, and the
    # squads are gone. Closing them hands the cells back untouched rather than leaving a
    # battle nobody can finish.
    Siege.objects.filter(outcome='').update(outcome='abandoned', finished_at=timezone.now())


def clear_board(apps, schema_editor):
    """Empty the siege boards, so the new column can go straight to non-null."""
    apps.get_model('marsform', 'SiegeUnit').objects.all().delete()


def unbuild_posts(apps, schema_editor):
    """Put the barracks back, empty.

    The soldiers themselves cannot come back - a squad has no room for the levels these
    rows carry - so this restores the building and leaves the army to be retrained.
    """
    apps.get_model('marsform', 'BuildingBlueprint').objects.filter(key='raso').update(
        key='cuartel',
        name='Cuartel',
        icon='🏰',
        description='Aloja y cura a tus soldados. No produce recursos: da plazas, y sin comida no cura.',
        kind='barracks',
        base_build_cost={'money': '250', 'food': '150'},
        base_upgrade_cost={'money': '320', 'food': '200'},
        base_upkeep={'food': '0.12', 'water': '0.05', 'energy': '0.05'},
        base_capacity=Decimal('5'),
        level_growth=Decimal('1.6'),
        soldier_type=None,
    )


class Migration(migrations.Migration):

    dependencies = [
        ('marsform', '0012_raze_orphan_buildings'),
    ]

    operations = [
        migrations.AlterField(
            model_name='buildingblueprint',
            name='kind',
            field=models.CharField(choices=[('producer', 'Productor'), ('soldier', 'Soldado')],
                                   default='producer', max_length=20),
        ),
        migrations.AlterField(
            model_name='buildingblueprint',
            name='base_capacity',
            field=models.DecimalField(decimal_places=2, max_digits=15,
                                      help_text='Storage at level 1; unused on a soldier post'),
        ),
        migrations.AddField(
            model_name='buildingblueprint',
            name='soldier_type',
            field=models.OneToOneField(blank=True, null=True, related_name='blueprint',
                                       on_delete=django.db.models.deletion.SET_NULL,
                                       to='marsform.soldiertype',
                                       help_text='Set on soldier posts; null for producers'),
        ),
        # Cost and room lived on the type while a cuartel was what you built; now the
        # blueprint carries both, and the type is only ever the numbers a soldier fights on.
        migrations.RemoveField(model_name='soldiertype', name='train_cost'),
        migrations.RemoveField(model_name='soldiertype', name='plazas'),
        migrations.AlterField(
            model_name='soldiertype',
            name='power',
            field=models.DecimalField(decimal_places=2, help_text='Damage dealt per tick at level 1',
                                      max_digits=10),
        ),
        migrations.AlterField(
            model_name='soldiertype',
            name='health',
            field=models.DecimalField(decimal_places=2, help_text='Hit points at level 1', max_digits=10),
        ),
        migrations.CreateModel(
            name='Soldier',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('health', models.DecimalField(decimal_places=2, default=Decimal('0'),
                                               help_text='Current hit points', max_digits=20)),
                ('parcel', models.OneToOneField(on_delete=django.db.models.deletion.CASCADE,
                                                related_name='soldier', to='marsform.parcel')),
            ],
            options={
                'ordering': ('parcel__blueprint__order', 'id'),
            },
        ),
        migrations.RunPython(build_posts, unbuild_posts),
        # The board is cleared by build_posts, so the new column can go straight to
        # non-null in two steps without a placeholder soldier to point every unit at.
        migrations.RemoveField(model_name='siegeunit', name='squad'),
        migrations.AddField(
            model_name='siegeunit',
            name='soldier',
            field=models.OneToOneField(null=True, on_delete=django.db.models.deletion.CASCADE,
                                       related_name='deployment', to='marsform.soldier'),
        ),
        migrations.RunPython(clear_board, migrations.RunPython.noop),
        migrations.AlterField(
            model_name='siegeunit',
            name='soldier',
            field=models.OneToOneField(on_delete=django.db.models.deletion.CASCADE,
                                       related_name='deployment', to='marsform.soldier'),
        ),
        migrations.DeleteModel(name='Squad'),
    ]
