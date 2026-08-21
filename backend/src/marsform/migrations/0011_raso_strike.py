from decimal import Decimal

from django.db import migrations


def sharpen_raso(apps, schema_editor):
    """Double the raso's damage, so the opening is winnable by a player, not by an oracle.

    At 1 damage per tick a raso needed roughly 74 ticks of uninterrupted fire to clear a
    typical ring 1 cell, and a wave only walks past for about 50. The consequence, measured
    by playing every ring 1 and 2 cell out with the real engine: the *only* placement that
    won was the single best cell on the board - the one spot that watches all five cells of
    the route from outside the attackers' reach. A safe placement watching three of the five
    lost the cell outright, every time, at 0% control.

    That is not a difficulty setting, it is a puzzle with one answer, and it lands on a
    player who has one soldier, no production yet, and a cuartel that stops healing when the
    starting food runs out. Losing the first siege could end the colony.

    At 2 damage per tick (0.2 per hit point, up from 0.1) every safe placement takes the
    first ten cells a colony can reach, and standing on the route still loses everything -
    so the lesson the board teaches survives, it just stops being the only lesson.

    The escalation survives too, which is what makes this a fix and not a flattening. Same
    engine, sampling eight cells a ring: ring 6 still wants ~5 soldiers, ring 10 wants ~10,
    ring 14 wants ~20. What changed is the floor, not the slope.

    GAME_SIEGE_PRESSURE would have been the other lever, but it also decides how a wave's
    strength is split between how many attackers come and how tough each one is. This is one
    soldier type getting better at its job, which is the axis soldier types are for.
    """
    apps.get_model('marsform', 'SoldierType').objects.filter(key='raso').update(
        power=Decimal('2'),
    )


def blunt_raso(apps, schema_editor):
    apps.get_model('marsform', 'SoldierType').objects.filter(key='raso').update(
        power=Decimal('1'),
    )


class Migration(migrations.Migration):

    dependencies = [
        ('marsform', '0010_siege'),
    ]

    operations = [
        migrations.RunPython(sharpen_raso, blunt_raso),
    ]
