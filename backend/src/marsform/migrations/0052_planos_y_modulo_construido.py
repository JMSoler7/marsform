from django.db import migrations, models


def planos_de_lo_que_hay(apps, schema_editor):
    """Nadie pierde nada: quien ya tiene un módulo, montado o guardado, tiene su plano."""
    Player = apps.get_model('marsform', 'Player')
    Soldier = apps.get_model('marsform', 'Soldier')
    for player in Player.objects.all():
        claves = {one['modulo'] for one in player.modulos_guardados or []}
        for soldier in Soldier.objects.filter(parcel__owner=player):
            claves.update(key for key, nivel in (soldier.modulos or {}).items() if nivel)
        if claves:
            player.planos = sorted(claves)
            player.save(update_fields=['planos'])


class Migration(migrations.Migration):

    dependencies = [('marsform', '0051_extractor')]

    operations = [
        migrations.AddField(
            model_name='player',
            name='planos',
            field=models.JSONField(blank=True, default=list),
        ),
        migrations.AddField(
            model_name='parcel',
            name='modulo',
            field=models.CharField(blank=True, default='', max_length=16),
        ),
        migrations.AddField(
            model_name='parcel',
            name='modulo_soldier',
            field=models.ForeignKey(
                blank=True, null=True, on_delete=models.SET_NULL, related_name='+',
                to='marsform.soldier'),
        ),
        migrations.RunPython(planos_de_lo_que_hay, migrations.RunPython.noop),
    ]
