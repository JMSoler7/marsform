from django.db import migrations


class Migration(migrations.Migration):
    """El tower defence se quita (`docs/diseno.md` §2.2): se van sus dos tablas."""

    dependencies = [
        ('marsform', '0054_las_cocheras_se_amplian'),
    ]

    operations = [
        migrations.DeleteModel(name='SiegeUnit'),
        migrations.DeleteModel(name='Siege'),
    ]
