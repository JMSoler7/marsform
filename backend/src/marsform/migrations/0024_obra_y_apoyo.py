"""Los tiempos de obra, y los ocho edificios que no producen.

### Los tiempos

Planos por edificio, porque los productores no suben de nivel: un solar es un minuto y un banco una
hora, y eso no cambia nunca. El arco que dibujan es el de una primera sesión:

```
  0:00  se gana la primera celda del anillo 1
  0:01  placa solar — un minuto, porque es lo primero que construye cualquiera
  0:06  pozo
  0:21  huerto, y con él ya hay caudal para sostener un banco
  0:21  se lanza el banco: una hora. Es la primera vez que el juego dice «vete a hacer algo»,
        y lo que hay que hacer es asediar
  1:21  banco en marcha, y con su primer cobro el primer nivel de taller
```

En los talleres el número es el del primer nivel y de ahí crece a `GAME_BUILD_GROWTH` (1,22): nivel
10 unos 48 minutos, nivel 20 unas seis horas, unas 32 horas de obra para llevar un chasis del 1 al
20. Más suave que el coste, que crece a 1,35, y eso reparte la partida sin que las dos curvas se
pisen: al principio manda el reloj y al final manda el dinero.

### Los ocho

Cinco ayudan a conquistar y tres existen porque ahora hay tiempo de obra. Lo que hace cada uno está
en `support.py`, junto a sus números; aquí solo están los planos. Tres cosas que se ven en la tabla:

* **Ninguno sube de nivel** (`max_level = 1`), igual que los productores. Su estrategia es cuántos
  pones y dónde.
* **Los de efecto global son únicos** — arsenal, búnker y silo de cargas. Sin niveles que limiten,
  la estrategia óptima de un efecto acumulable sería poner quince.
* **Todos consumen caudal**, y ahí está su precio real: el margen que se comen es margen que no
  tienen los bancos, y menos bancos son talleres más lentos. Una batería pide 120 de energía a la
  hora, o sea dos placas solares, o sea que cuesta tres celdas y no una.
"""

from django.db import migrations, models

# Segundos de obra de lo que ya existía. Los talleres llevan el del primer nivel.
TIMES = {
    'solar': 60,
    'pozo': 300,
    'huerto': 900,
    'banco': 3600,
    'raso': 480,
    'cryo': 480,
    'mortero': 480,
    'zumbador': 480,
    'rodillo': 480,
    'remachadora': 480,
}

# Consumos, escritos por hora para poder leerlos, y convertidos al pasar.
PER_HOUR = 3600


def rate(per_hour):
    return f'{per_hour / PER_HOUR:.4f}'


WORKS = [
    # (clave, nombre, descripción, coste, consumo/h, segundos, único, orden)
    ('almacen', 'Almacén', 'Dobla el silo de los bancos que tenga pegados. Un banco lleno '
     'desperdicia producción, y la obra te obliga a irte.',
     '600', {'energy': 20}, 2700, False, 50),
    ('grua', 'Grúa', 'Una cuadrilla más: otra obra a la vez. No acelera nada, construye en '
     'paralelo.',
     '900', {'energy': 40, 'food': 20}, 7200, False, 55),
    ('depuradora', 'Depuradora', 'Baja un 20 % el consumo de los edificios que tenga pegados. '
     'Crecer sin conquistar.',
     '1400', {'energy': 60}, 10800, False, 60),
    ('bunker', 'Búnker', 'Tus asedios empiezan con un 25 % más de terreno que perder. Gana los '
     'que perdías por poco.',
     '2200', {'food': 60}, 10800, True, 80),
    ('arsenal', 'Arsenal', 'Tus asedios empiezan con más presupuesto: unos tres autómatas más en '
     'el tablero.',
     '2500', {'energy': 50, 'food': 40}, 10800, True, 85),
    ('vigia', 'Torre de vigía', 'Ve siete celdas a la redonda, niebla incluida, y marca las '
     'máquinas enterradas que haya dentro.',
     '1600', {'energy': 70}, 14400, False, 90),
    ('cargas', 'Silo de cargas', 'Fabrica una carga de demolición cada cuatro horas y guarda '
     'tres. En un asedio se gasta una.',
     '3000', {'energy': 80, 'water': 50}, 18000, True, 95),
    ('bateria', 'Batería de sitio', 'Bombardea una celda enemiga a dos de distancia y la ablanda '
     'un anillo entero. Gasta munición mientras dispara.',
     '4000', {'energy': 120}, 21600, False, 100),
]


def raise_works(apps, schema_editor):
    BuildingBlueprint = apps.get_model('marsform', 'BuildingBlueprint')

    for key, seconds in TIMES.items():
        BuildingBlueprint.objects.filter(key=key).update(build_seconds=seconds)

    for key, name, description, cost, upkeep, seconds, unique, order in WORKS:
        BuildingBlueprint.objects.update_or_create(
            key=key,
            defaults={
                'name': name,
                'description': description,
                'kind': 'support',
                # No producen nada. `produces` nulo es lo que hace que no tengan ni tasa ni silo, y
                # de paso lo que los saca del contador de monedas del mapa.
                'produces': None,
                'base_build_cost': {'money': cost},
                'base_upgrade_cost': {},
                'base_upkeep': {res: rate(per_hour) for res, per_hour in upkeep.items()},
                'base_capacity': '0',
                'base_rate': '0',
                'unique': unique,
                'max_level': 1,
                'order': order,
                'build_seconds': seconds,
            },
        )


def raze_works(apps, schema_editor):
    BuildingBlueprint = apps.get_model('marsform', 'BuildingBlueprint')
    Parcel = apps.get_model('marsform', 'Parcel')
    keys = [key for key, *_ in WORKS]
    # Las parcelas que tuvieran uno se quedan vacías: al bajar, esos edificios no existen.
    Parcel.objects.filter(blueprint__key__in=keys).update(
        blueprint=None, level=0, pending_level=0, ready_at=None)
    BuildingBlueprint.objects.filter(key__in=keys).delete()


class Migration(migrations.Migration):

    dependencies = [
        ('marsform', '0023_obra'),
    ]

    operations = [
        migrations.AlterField(
            model_name='buildingblueprint',
            name='kind',
            field=models.CharField(
                choices=[('producer', 'Productor'), ('soldier', 'Soldado'),
                         ('support', 'Apoyo')],
                default='producer', max_length=20),
        ),
        migrations.RunPython(raise_works, raze_works),
    ]
