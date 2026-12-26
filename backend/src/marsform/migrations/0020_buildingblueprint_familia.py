from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('marsform', '0019_cuenta'),
    ]

    operations = [
        # Las filas que ya hay quedan en blanco hasta que se recarga el catálogo, al acabar `migrate`.
        migrations.AddField(
            model_name='buildingblueprint',
            name='familia',
            field=models.CharField(
                choices=[
                    ('energia', 'Energía'), ('terraformacion', 'Terraformación'),
                    ('extraccion', 'Extracción'), ('poblacion', 'Población'), ('obra', 'Obra'),
                    ('dinero', 'Dinero'), ('maquinas', 'Máquinas'),
                ],
                default='', max_length=20),
            preserve_default=False,
        ),
    ]
