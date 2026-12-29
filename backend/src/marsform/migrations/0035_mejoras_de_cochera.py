from decimal import Decimal

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [('marsform', '0034_player_escuadra')]

    operations = [
        migrations.AlterField(
            model_name='player',
            name='money',
            field=models.DecimalField(decimal_places=2, default=Decimal('2800'), max_digits=20),
        ),
        migrations.AddField(
            model_name='parcel',
            name='mejora',
            field=models.CharField(blank=True, default='', help_text='La mejora que da esta cochera a su taller. Ver `catalogo/muralla.json`', max_length=12),
        ),
        migrations.AddField(
            model_name='player',
            name='aviso_cocheras',
            field=models.JSONField(blank=True, default=dict),
        ),
    ]
