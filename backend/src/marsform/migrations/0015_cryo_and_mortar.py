"""Dos unidades más, y con ellas la idea de que una unidad tenga un *rol*.

Hasta aquí solo había una cosa que hacer en un tablero: disparar al bicho más cercano. Con un
solo rol, la respuesta óptima era siempre la misma - repartirse a distancia dos del camino - y
resuelta una vez quedaba resuelta para toda la partida. Eso es lo que estas dos rompen, porque
piden colocaciones incompatibles entre sí:

* **Criotorreta** — no hace daño. Enfría a todo lo que tiene a tiro y le dobla el tiempo de
  cruzar una casilla, y el frío deja estela unos ticks. Su valor no es lo que mata, es lo que
  deja matar a los demás: puesta al principio del recorrido ralentiza todo lo que viene detrás,
  puesta al final no sirve de nada.

* **Mortero** — dispara cada seis ticks a la casilla donde más bichos hay y revienta todo lo que
  esté a una casilla. Devastador contra una horda, casi inútil contra un solo pesado. Alcance
  largo, así que quiere estar lejos y a cubierto, justo lo contrario del tirador.

Las tres se pisan a propósito. En un tablero solo caben tantas posiciones seguras, así que
llevar mortero significa no llevar tirador, y ahí está la decisión.

`SoldierType` gana tres columnas para describir un rol sin código nuevo por unidad: `role`,
`cadence` (ticks entre acciones) y `splash` (radio de explosión en casillas). Una unidad futura
es una fila más, igual que ya lo era el raso.
"""

from decimal import Decimal

from django.db import migrations, models

CRYO = dict(
    key='cryo',
    name='Criotorreta',
    icon='',
    description=(
        'No hace daño: congela a los bichos que tiene a tiro y les dobla el tiempo de cruzar '
        'cada casilla. Vale lo que deja matar a los demás, así que va al principio del camino.'
    ),
    power=Decimal('0'),
    role='freezer',
    cadence=1,
    splash=0,
    reach=2,
    order=20,
)

MORTAR = dict(
    key='mortero',
    name='Mortero',
    icon='',
    description=(
        'Cada seis rondas suelta un pepinazo donde más bichos hay y revienta todo lo que esté '
        'al lado. Arrasa hordas, apenas raspa a un pesado solo. Alcance largo: quiere estar '
        'lejos.'
    ),
    power=Decimal('6'),
    role='mortar',
    cadence=6,
    splash=1,
    reach=5,
    order=30,
)

CRYO_POST = dict(
    key='cryo',
    name='Puesto criogénico',
    icon='',
    description=(
        'El puesto de una criotorreta. Bebe agua y luz para mantener el compresor en marcha.'
    ),
    kind='soldier',
    produces=None,
    base_build_cost={'money': '240', 'water': '160'},
    base_upgrade_cost={'money': '300', 'water': '200'},
    base_upkeep={'energy': '0.09', 'water': '0.04'},
    base_capacity=Decimal('0'),
    base_rate=Decimal('0'),
    level_growth=Decimal('1.35'),
    max_level=10,
    order=36,
)

MORTAR_POST = dict(
    key='mortero',
    name='Puesto de mortero',
    icon='',
    description=(
        'El puesto de un mortero. Caro de levantar y de alimentar: lo que cuesta es la munición.'
    ),
    kind='soldier',
    produces=None,
    base_build_cost={'money': '340', 'energy': '120', 'food': '80'},
    base_upgrade_cost={'money': '420', 'energy': '150'},
    base_upkeep={'food': '0.05', 'energy': '0.07'},
    base_capacity=Decimal('0'),
    base_rate=Decimal('0'),
    level_growth=Decimal('1.35'),
    max_level=10,
    order=37,
)


def add_units(apps, schema_editor):
    SoldierType = apps.get_model('marsform', 'SoldierType')
    BuildingBlueprint = apps.get_model('marsform', 'BuildingBlueprint')

    for spec, post in ((CRYO, CRYO_POST), (MORTAR, MORTAR_POST)):
        kind, _ = SoldierType.objects.update_or_create(key=spec['key'], defaults=spec)
        # update_or_create sobre la clave: una base que ya tenga estas filas - de un despliegue
        # anterior o de un fixture - se queda con una sola, no con dos.
        BuildingBlueprint.objects.update_or_create(
            key=post['key'], defaults=dict(post, soldier_type=kind))


def drop_units(apps, schema_editor):
    apps.get_model('marsform', 'BuildingBlueprint').objects.filter(
        key__in=('cryo', 'mortero')).delete()
    apps.get_model('marsform', 'SoldierType').objects.filter(
        key__in=('cryo', 'mortero')).delete()


class Migration(migrations.Migration):

    dependencies = [
        ('marsform', '0014_soldiers_without_health'),
    ]

    operations = [
        migrations.AddField(
            model_name='soldiertype',
            name='role',
            field=models.CharField(
                choices=[('shooter', 'Tirador'), ('freezer', 'Criogénica'),
                         ('mortar', 'Mortero')],
                default='shooter', help_text='Qué hace en el tablero', max_length=12),
        ),
        migrations.AddField(
            model_name='soldiertype',
            name='cadence',
            field=models.IntegerField(default=1, help_text='Ticks entre disparos'),
        ),
        migrations.AddField(
            model_name='soldiertype',
            name='splash',
            field=models.IntegerField(default=0, help_text='Radio de explosión en casillas'),
        ),
        migrations.RunPython(add_units, drop_units),
    ]
