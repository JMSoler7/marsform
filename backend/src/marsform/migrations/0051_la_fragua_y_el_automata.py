"""La Fragua y el autómata humanoide.

Tres cosas: la huella del edificio (para que algo pueda ocupar más de una celda), la tabla del
autómata, y **La Fragua**, que es el edificio de 2×2 donde vive y donde se le cambian las piezas.

### La Fragua, y sus números

    coste        3.200 monedas · obra 240 s · una sola por colonia · 2×2 casillas

Cara para lo que hay construido hasta ahora, y a propósito: es la puerta de la única parte del juego
que se juega con las manos, así que tiene que ser una decisión de una tarde y no una compra de paso.
No pide chasis ni componentes —`Player.knows` deja pasar todo lo que no es un taller— porque lo que
abre no es un escalón de la cadena: es otro juego encima del mismo mapa.

De momento **una sola**, con `unique`: hay un autómata. Cuando haya varios, esto se quita y La Fragua
reparte plazas como un taller con sus cocheras.

### El autómata no se crea aquí

Lo crea el servidor al terminar La Fragua (ver `views._raise_robot`), y no esta migración: una
colonia que nunca construya el taller no tiene por qué tener un personaje en la base de datos, y
—más importante— el autómata **sale de la fragua** en la ficción. Un robot que existiera desde el
aterrizaje pero no se pudiera ver ni tocar sería un dato, no un personaje.
"""

from django.db import migrations, models
import django.db.models.deletion

PER_HOUR = 3600


def raise_forge(apps, schema_editor):
    apps.get_model('marsform', 'BuildingBlueprint').objects.update_or_create(
        key='fragua',
        defaults={
            'name': 'La Fragua',
            'description': 'El taller del autómata humanoide: 2×2 casillas. Dentro se le cambian '
                           'la cabeza, la coraza, las manos y las piernas — y se le pone nombre.',
            'kind': 'support',
            'produces': None,
            'base_build_cost': {'money': '3200'},
            'base_upgrade_cost': {},
            # Bebe luz como una fábrica mediana: es una nave con un puente grúa dentro.
            'base_upkeep': {'energy': f'{60 / PER_HOUR:.4f}'},
            'base_capacity': '0',
            'base_rate': '0',
            'unique': True,
            'max_level': 1,
            'footprint': 2,
            'order': 30,
            'build_seconds': 240,
        },
    )


def raze_forge(apps, schema_editor):
    Parcel = apps.get_model('marsform', 'Parcel')
    forge = apps.get_model('marsform', 'BuildingBlueprint').objects.filter(key='fragua')
    # Las celdas cubiertas se sueltan antes de que el plano se vaya, o quedarían apuntando a una
    # celda vacía: la huella es una relación, no una propiedad de la celda.
    Parcel.objects.filter(attached_to__blueprint__key='fragua').update(attached_to=None)
    Parcel.objects.filter(blueprint__key='fragua').update(blueprint=None, level=0)
    forge.delete()


class Migration(migrations.Migration):

    dependencies = [
        ('marsform', '0050_la_escalera_paga_lo_que_cuesta'),
    ]

    operations = [
        migrations.AddField(
            model_name='buildingblueprint',
            name='footprint',
            field=models.PositiveSmallIntegerField(default=1, help_text='Casillas de lado que ocupa: 1, o 2 para los edificios grandes'),
        ),
        migrations.RunPython(raise_forge, raze_forge),
        migrations.CreateModel(
            name='Robot',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('name', models.CharField(default='Capataz', max_length=24)),
                ('xp', models.IntegerField(default=0, help_text='Lo que ha peleado; el nivel se deriva')),
                ('head', models.PositiveSmallIntegerField(default=1)),
                ('armour', models.PositiveSmallIntegerField(default=1)),
                ('hands', models.PositiveSmallIntegerField(default=1)),
                ('legs', models.PositiveSmallIntegerField(default=1)),
                ('parcel', models.ForeignKey(blank=True, help_text='La Fragua donde vive; nula si el taller ya no está', null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='robots', to='marsform.parcel')),
                ('player', models.OneToOneField(on_delete=django.db.models.deletion.CASCADE, related_name='robot', to='marsform.player')),
            ],
        ),
    ]
