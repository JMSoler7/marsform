from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('marsform', '0015_celdas_a_su_planeta'),
    ]

    operations = [
        migrations.AlterUniqueTogether(
            name='parcel',
            unique_together={('planeta', 'x', 'y')},
        ),
        migrations.RemoveField(
            model_name='parcel',
            name='game',
        ),
        migrations.AlterUniqueTogether(
            name='planeta',
            unique_together={('partida', 'cuerpo')},
        ),
        migrations.AlterField(
            model_name='planeta',
            name='semilla',
            field=models.BigIntegerField(blank=True),
        ),
    ]
