from django.db import migrations


class Migration(migrations.Migration):

    dependencies = [
        ('marsform', '0055_fuera_la_fragua'),
    ]

    operations = [
        migrations.DeleteModel(
            name='Robot',
        ),
    ]
