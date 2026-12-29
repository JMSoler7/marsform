from django.db import migrations
from django.utils import timezone


def terminar_obras(apps, schema_editor):
    """Se construye al momento: las obras a medias vencen ahora, menos la del Puerto.

    No se cierran aquí: el primer tick las termina como cualquier obra vencida, y así cuenta lo que
    aportan desde este momento.
    """
    Parcel = apps.get_model('marsform', 'Parcel')
    ahora = timezone.now()
    (Parcel.objects.using(schema_editor.connection.alias)
     .filter(ready_at__gt=ahora).exclude(blueprint__key='puerto')
     .update(ready_at=ahora))


class Migration(migrations.Migration):

    dependencies = [
        ('marsform', '0038_tope_pasivo'),
    ]

    operations = [
        migrations.RunPython(terminar_obras, migrations.RunPython.noop),
    ]
