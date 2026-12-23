from django.db import migrations


class Migration(migrations.Migration):
    """La tabla del autómata humanoide. Va aparte de la 0056 para no mezclar datos y esquema."""

    dependencies = [
        ('marsform', '0056_fuera_la_fragua'),
    ]

    operations = [
        migrations.DeleteModel(name='Robot'),
    ]
