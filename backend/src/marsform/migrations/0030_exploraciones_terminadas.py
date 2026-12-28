from django.db import migrations


def terminar_exploraciones(apps, schema_editor):
    """El explorador se retira: las que estaban en marcha se dan por terminadas."""
    Exploracion = apps.get_model('marsform', 'Exploracion')
    Parcel = apps.get_model('marsform', 'Parcel')
    Parcel.objects.filter(
        pk__in=Exploracion.objects.values('parcel_id')).update(reconocida=True)


class Migration(migrations.Migration):

    dependencies = [
        ('marsform', '0029_fuera_la_conquista_por_espera'),
    ]

    operations = [
        migrations.RunPython(terminar_exploraciones, migrations.RunPython.noop),
    ]
