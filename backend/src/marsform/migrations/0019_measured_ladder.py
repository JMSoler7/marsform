"""La curva de daño, separada de la del coste — y la escalera del trípode, medida.

Esta migración no la pidió el diseño: la pidió `manage.py balance` la primera vez que se ejecutó.

### Lo que se vio

La tabla salió así, y las dos últimas palabras se repetían:

```
 nivel     daño  plazas  anillo
     1     2.00       1       2
     2     2.70       1       2  ← muro
     3     3.64       1       2  ← muro
     4     4.92       1       2  ← muro
     5     6.64       2      12  ← salto
```

Tres niveles seguidos que el jugador paga —351, 474 y 640 monedas— y que no le abren **ni una
celda**. Y después uno que le abre diez anillos de golpe. Exactamente lo contrario de una escalera.

### Por qué pasaba

Una máquina dispara **una vez por tick** y el daño se acumula en el objetivo, así que lo que mata
es `min(1, daño / vida)` bichos por tick. En cuanto el daño iguala la vida de un bicho, subirlo más
no mata a nadie más: sobra, y se tira. Y la vida de un bicho crece con la raíz de la defensa de la
celda — un 12 % por anillo — mientras el daño crecía un 35 % por nivel. El daño se despegaba en el
nivel 5 y de ahí al 20 la mitad de la escalera era decoración.

Con una sola máquina de alcance 2 hay además un techo que el daño no puede tocar: **el anillo 2**.
Lo que no cubre su alcance no lo dispara nunca, y se cuela.

### Los dos arreglos

1. **`power_growth`, separado de `level_growth`.** El coste de subir un taller sigue creciendo un
   35 % por nivel, que es el grindeo de dinero que el diseño quiere que duela; el daño crece un
   20 %, lo justo para no despegarse nunca de la vida del bicho. Compartían un número por
   elegancia y costaba media escalera.
2. **Dos escalones de alcance en el trípode**, en los niveles 3 y 12. No estaban en el diseño y
   son los que arreglan el techo: con alcance 3 una sola máquina cubre bastante camino como para
   llegar al anillo 4, así que los niveles 3 y 4 dejan de ser un muro.

### Cómo quedó

Progreso en los veinte niveles, medido en celdas tomables de los anillos 1 a 16:

```
 nivel  daño  alc  plz  obj  anillo   celdas
     1  2.00    2    1    1       2   14/64
     2  2.40    2    1    1       2   15/64
     3  2.88    3    1    1       4   27/64
     4  3.46    3    1    1       4   31/64
     5  4.15    3    2    1      11   49/64
    ...
    10 10.32    3    2    2      17   64/64
```

Los saltos de los niveles 5 y 15 siguen ahí y se quedan: **son el diseño**. «Al nivel 5, dos
autómatas» tiene que ser un momento que se recuerde. Lo que ya no hay son niveles que no se noten.
"""

from decimal import Decimal

from django.db import migrations, models

POWER_GROWTH = Decimal('1.2')

# El trípode con los dos escalones de alcance que pidió la medición. Los demás chasis ya subían
# por su propio eje - alcance, cadencia, frío - así que solo cambia su curva de daño.
TRIPODE = {
    '3': {'reach': 3},
    '5': {'slots': 2},
    '10': {'targets': 2},
    '12': {'reach': 4},
    '15': {'slots': 3},
    '20': {'targets': 3},
}

CHASSIS = ('raso', 'cryo', 'mortero', 'zumbador', 'rodillo', 'remachadora')


def measure(apps, schema_editor):
    SoldierType = apps.get_model('marsform', 'SoldierType')
    SoldierType.objects.filter(key__in=CHASSIS).update(power_growth=POWER_GROWTH)
    SoldierType.objects.filter(key='raso').update(milestones=TRIPODE)


def unmeasure(apps, schema_editor):
    SoldierType = apps.get_model('marsform', 'SoldierType')
    # Al bajar, el daño vuelve a crecer como el coste, que es de donde venía.
    SoldierType.objects.filter(key__in=CHASSIS).update(power_growth=Decimal('1.35'))
    SoldierType.objects.filter(key='raso').update(milestones={
        '5': {'slots': 2}, '10': {'targets': 2}, '15': {'slots': 3}, '20': {'targets': 3},
    })


class Migration(migrations.Migration):

    dependencies = [
        ('marsform', '0018_workshops_and_ladders'),
    ]

    operations = [
        migrations.AddField(
            model_name='soldiertype',
            name='power_growth',
            field=models.DecimalField(
                decimal_places=3, default=Decimal('1.2'), max_digits=6,
                help_text='Lo que multiplica el daño cada nivel'),
        ),
        migrations.RunPython(measure, unmeasure),
    ]
