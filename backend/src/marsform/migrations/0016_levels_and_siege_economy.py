"""El nivel del jugador y la economía del asedio.

Hasta aquí un asedio era «pon todos los soldados que tengas y dale a oleada». No había ninguna
decisión que tomar antes de la primera colocación, porque no había nada que repartir: llevar
todo era siempre correcto. Esta migración mete el recurso que hacía falta.

**Presupuesto por asedio.** `Siege.budget` empieza en función del nivel del jugador y muere con
el asedio. Plantar una unidad cuesta `SoldierType.deploy_cost`; matar bichos y cerrar oleadas
pagan. Así el tablero tiene una pregunta desde el primer segundo - ¿tres tiradores o un mortero
y una criogénica? - y el nivel abre el abanico sin regalar potencia bruta.

**Nivel del jugador.** `Player.xp`, y el nivel derivado de ella - ver `levels.py`. La
experiencia sale de tomar terreno (por punto de defensa, así que la frontera dura paga más) y de
levantar la colonia.

**Refuerzos en caliente.** `Siege.wave_control`, `wave_budget`, `joins`, `wave_at`, `wave_ticks`
y `pending`, más `SiegeUnit.since`. Una oleada se resuelve de una pasada, así que meter una
unidad a mitad de oleada se hace **rehaciendo la oleada** con el refuerzo apuntado en su tick;
como el simulador no tiene dados, los ticks anteriores salen idénticos y el cliente sigue
reproduciendo donde estaba. `pending` es el desenlace que espera a que la grabación termine de
verse: cerrar un asedio captura la celda y paga el botín, y eso no se puede deshacer si al final
llega un refuerzo.

Los tres costes de despliegue salen de lo que cada unidad hace en el tablero, no de lo que cuesta
su puesto: el tirador es la referencia, la criogénica cuesta algo más porque multiplica a los
demás, y el mortero bastante más porque una sola pieza puede cerrar una horda entera.
"""

from decimal import Decimal

from django.db import migrations, models

COSTS = {'raso': Decimal('40'), 'cryo': Decimal('55'), 'mortero': Decimal('85')}


def price_units(apps, schema_editor):
    SoldierType = apps.get_model('marsform', 'SoldierType')
    for key, cost in COSTS.items():
        SoldierType.objects.filter(key=key).update(deploy_cost=cost)


def unprice_units(apps, schema_editor):
    apps.get_model('marsform', 'SoldierType').objects.update(deploy_cost=Decimal('40'))


class Migration(migrations.Migration):

    dependencies = [
        ('marsform', '0015_cryo_and_mortar'),
    ]

    operations = [
        migrations.AddField(
            model_name='player',
            name='xp',
            field=models.IntegerField(
                default=0, help_text='Experiencia acumulada; el nivel se deriva'),
        ),
        migrations.AddField(
            model_name='soldiertype',
            name='deploy_cost',
            field=models.DecimalField(
                decimal_places=2, default=Decimal('40'), max_digits=10,
                help_text='Coste de desplegarlo, del presupuesto'),
        ),
        migrations.AddField(
            model_name='siege',
            name='budget',
            field=models.DecimalField(
                decimal_places=2, default=Decimal('0'), max_digits=10,
                help_text='Dinero disponible dentro de este asedio'),
        ),
        migrations.AddField(
            model_name='siege',
            name='wave_control',
            field=models.DecimalField(
                decimal_places=2, default=Decimal('0'), max_digits=6,
                help_text='Control al empezar la oleada en curso'),
        ),
        migrations.AddField(
            model_name='siege',
            name='wave_budget',
            field=models.DecimalField(
                decimal_places=2, default=Decimal('0'), max_digits=10,
                help_text='Presupuesto al empezar la oleada en curso'),
        ),
        migrations.AddField(
            model_name='siege',
            name='joins',
            field=models.JSONField(
                blank=True, default=list,
                help_text='Refuerzos entrados en caliente en la oleada en curso'),
        ),
        migrations.AddField(
            model_name='siege',
            name='wave_at',
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name='siege',
            name='wave_ticks',
            field=models.IntegerField(default=0),
        ),
        migrations.AddField(
            model_name='siege',
            name='pending',
            field=models.CharField(blank=True, default='', max_length=12),
        ),
        migrations.AddField(
            model_name='siegeunit',
            name='since',
            field=models.IntegerField(default=0),
        ),
        migrations.RunPython(price_units, unprice_units),
    ]
