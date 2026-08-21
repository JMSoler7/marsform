"""La Cochera: la cantidad se compra con terreno.

### El problema que resuelve

Un chasis recién encontrado llega con **una plaza**, y su primer hito de plazas está en el nivel 9 al
13 según el chasis. Así que la Nevera que acabas de desenterrar es una máquina durante muchas horas,
y la queja de la que salió todo esto era justamente ésa: pocas unidades.

Pegada a un taller, la cochera le da **una plaza más**. Doblar un chasis pasa a costar una celda en
vez de diez niveles.

### Por qué no rompe la escalera

Tener varios talleres del mismo chasis sí la rompía: con una parcela dando una máquina por 320
monedas y un nivel dando una por miles, la escalera se convertía en la opción mala. Una cochera no es
un taller: **no trae daño, ni alcance, ni cadencia**. Solo una copia más de lo que ya tienes, al
nivel que ya tenía. Subir el taller sigue siendo la única forma de que las máquinas sean *mejores*, y
sigue siendo donde va todo el dinero de la colonia.

Una por taller y no apilable, que es la regla de siempre de los edificios de efecto local: sin eso,
la jugada óptima sería rodear un taller de cocheras.

### Lo que cuesta en dificultad, medido

Con las seis cocheras puestas, un ejército de final de partida pasa de 16 máquinas a 21 y la frontera
se mueve **un anillo**: del 52 al 53. El borde del sector está en el 50 y ya se limpiaba antes, así
que no amenaza nada. Y caben: el tablero más estrecho —La Serpiente— tiene 22 huecos seguros desde
que su galería de abajo pasó a dos filas.
"""

from django.db import migrations

PER_HOUR = 3600


def raise_garage(apps, schema_editor):
    apps.get_model('marsform', 'BuildingBlueprint').objects.update_or_create(
        key='cochera',
        defaults={
            'name': 'Cochera',
            'description': 'Pegada a un taller, le da una plaza más: un autómata más de ese '
                           'chasis en el asedio. No apilable.',
            'kind': 'support',
            'produces': None,
            'base_build_cost': {'money': '2200'},
            'base_upgrade_cost': {},
            'base_upkeep': {'energy': f'{40 / PER_HOUR:.4f}', 'food': f'{30 / PER_HOUR:.4f}'},
            'base_capacity': '0',
            'base_rate': '0',
            'unique': False,
            'max_level': 1,
            'order': 70,
            'build_seconds': 14400,
        },
    )


def raze_garage(apps, schema_editor):
    Parcel = apps.get_model('marsform', 'Parcel')
    Parcel.objects.filter(blueprint__key='cochera').update(
        blueprint=None, level=0, pending_level=0, ready_at=None)
    apps.get_model('marsform', 'BuildingBlueprint').objects.filter(key='cochera').delete()


class Migration(migrations.Migration):

    dependencies = [
        ('marsform', '0029_alambrada'),
    ]

    operations = [
        migrations.RunPython(raise_garage, raze_garage),
    ]
