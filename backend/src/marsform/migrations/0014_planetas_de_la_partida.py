"""El planeta pasa a ser una entidad de la partida: puede haber varios, y las celdas cuelgan de él.

Primer paso de tres: añadir lo nuevo. Los datos se pasan en `0015` y lo viejo se quita en `0016`.
"""

import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('marsform', '0013_operation_con_plantas'),
    ]

    operations = [
        migrations.AddField(
            model_name='player',
            name='mirando',
            field=models.CharField(default='marte', help_text='El cuerpo del planeta que se mira', max_length=40),
        ),
        migrations.AlterField(
            model_name='planeta',
            name='partida',
            field=models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='planetas', to='marsform.player'),
        ),
        migrations.AddField(
            model_name='planeta',
            name='semilla',
            field=models.BigIntegerField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name='parcel',
            name='planeta',
            field=models.ForeignKey(blank=True, help_text='El planeta al que pertenece esta celda', null=True, on_delete=django.db.models.deletion.CASCADE, related_name='celdas', to='marsform.planeta'),
        ),
    ]
