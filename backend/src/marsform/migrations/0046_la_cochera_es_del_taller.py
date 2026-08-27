"""La cochera pasa a ser **parte de un taller** y no una vecina de todos.

Dos operaciones, en este orden y en el mismo archivo a propósito: la columna y su reparto. La
lección de la 0043 fue que una migración de datos en un archivo aparte se puede colar **antes** de
la que crea el campo si alguien renumera; aquí no hay dos archivos que ordenar.

### Qué reparte

Antes una cochera daba plaza a todo taller que tuviera pegado, así que una puesta en la esquina
entre dos daba dos plazas por una compra. Al pasar a un dueño explícito hay que elegirlo para las
que ya están puestas, y se elige **el taller con menos cocheras** de los que toca — desempate por
coordenada, que es lo único estable.

Por qué el que menos tiene y no el primero: es el reparto que menos plazas quita. Un jugador que
tenía dos talleres con una cochera compartida se queda con una plaza de más en uno de los dos, y la
elección que menos duele es la que reparte. Y se puede cambiar desde la ficha de la cochera, así que
nadie queda atrapado en lo que decida esta función.
"""
from django.db import migrations, models


def attach_garages(apps, schema_editor):
    Parcel = apps.get_model('marsform', 'Parcel')
    # Las terminadas **y las que estaban en obra**. Esto último se aprendió midiendo: la base de
    # desarrollo salió de aquí con dos cocheras huérfanas, y eran las dos que tenían la cuadrilla
    # dentro cuando pasó la migración — terminaron un minuto después, ya sin nadie a quien
    # pertenecer. Una cochera en obra ya está pagada, así que también tiene dueño.
    garages = list(
        Parcel.objects.filter(blueprint__key='cochera', owner__isnull=False)
        .filter(models.Q(level__gte=1) | models.Q(ready_at__isnull=False))
        .order_by('x', 'y')
    )
    if not garages:
        return
    owners = {garage.owner_id for garage in garages}
    workshops = list(
        Parcel.objects.filter(owner_id__in=owners, level__gte=1, blueprint__kind='soldier')
    )
    count = {workshop.pk: 0 for workshop in workshops}
    for garage in garages:
        touching = [
            workshop for workshop in workshops
            if workshop.owner_id == garage.owner_id
            and max(abs(workshop.x - garage.x), abs(workshop.y - garage.y)) == 1
        ]
        if not touching:
            continue
        host = min(touching, key=lambda w: (count[w.pk], w.x, w.y))
        count[host.pk] += 1
        garage.attached_to = host
        garage.save(update_fields=['attached_to'])


def unattach(apps, schema_editor):
    """Al revés no hace falta hacer nada: la columna se va con el campo."""


class Migration(migrations.Migration):

    dependencies = [
        ('marsform', '0045_un_nivel_compra_eficiencia'),
    ]

    operations = [
        migrations.AddField(
            model_name='parcel',
            name='attached_to',
            field=models.ForeignKey(
                blank=True, null=True, on_delete=models.SET_NULL, related_name='annexes',
                to='marsform.parcel',
                help_text='El edificio del que esta parcela es un anexo (cocheras)'),
        ),
        migrations.RunPython(attach_garages, unattach),
    ]
