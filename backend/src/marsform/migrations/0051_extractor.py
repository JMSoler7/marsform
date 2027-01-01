from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [('marsform', '0050_parcel_premio')]

    operations = [
        migrations.AddField(
            model_name='parcel',
            name='extractor',
            field=models.CharField(
                blank=True, default='', max_length=12,
                help_text='El material que saca el extractor de esta celda. Vacío: no hay extractor'),
        ),
    ]
