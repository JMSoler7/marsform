"""Los edificios de recursos dejan de subir de nivel.

### El argumento, que no es de números

Había **dos formas de aumentar la producción**: conquistar una celda y poner otro edificio, o subir
de nivel uno que ya tienes. Y subir de nivel era estrictamente más fácil: se paga y ya está,
mientras conquistar pide un asedio, que pide autómatas mejores, que piden dinero.

Cuando hay dos caminos al mismo sitio y uno es más fácil, el otro deja de jugarse. Es exactamente
la trampa en la que ya cayeron los talleres antes de hacerlos únicos, en espejo: allí extender era
más fácil que mejorar y el nivel era adorno; aquí mejorar era más fácil que extender y la conquista
se volvía opcional. La gracia del juego es conquistar celdas para construir más, así que la forma de
que eso sea la gracia es que sea **la única** forma.

Se implementa con un `max_level = 1`: `cost_at` deja de ofrecer precio, `next_upgrade_cost` viaja en
nulo y el botón de subir desaparece solo. Cero código nuevo.

### La consecuencia, que se decidió no arreglar

Los niveles de banco eran lo que hacía crecer el ingreso **exponencialmente**, y el coste de subir un
taller crece exponencialmente también. Al quitarlos, el ingreso pasa a crecer con el número de
bancos — o sea, con las celdas conquistadas — y eso es aproximadamente lineal. Medido con
`manage.py balance`, con seis bancos:

```
 taller     coste   con niveles de banco   sin ellos
      5     1.883         0,2 h              0,4 h
     10     8.445         0,8 h              2,0 h
     15    37.867         3,4 h              8,8 h
     20   169.795        15,4 h             39,3 h
```

La primera versión de esta migración bajaba el coste de subir un taller del 35 % al 25 % por nivel
para que el último nivel no costara cuarenta horas. **Se ha revertido a propósito**: la decisión de
producto es que una partida larga está bien, y con eso encima la cifra deja de ser un muro y pasa a
ser el techo de una progresión de meses.

Y hay una razón de diseño para preferirla alta, no solo de gusto: **cuarenta horas con seis bancos
son veinte con doce y diez con veinticuatro.** El jugador tiene la palanca en la mano todo el rato, y
esa palanca es conquistar. Con el coste bajo, el último nivel se alcanzaba sin necesitar más terreno
y el juego se quedaba sin razón para seguir empujando; con el coste alto, cada nivel que cuesta
demasiado tiempo es una invitación a ir a por más celdas. El grindeo largo no es la penalización: es
lo que mantiene el bucle girando.

"""

from decimal import Decimal

from django.db import migrations

WORKSHOPS = ('raso', 'cryo', 'mortero', 'zumbador', 'rodillo', 'remachadora')

# El coste de subir un taller, por nivel. Alto a propósito: ver el encabezado.
WORKSHOP_COST_GROWTH = Decimal('1.35')


def flatten(apps, schema_editor):
    BuildingBlueprint = apps.get_model('marsform', 'BuildingBlueprint')
    Parcel = apps.get_model('marsform', 'Parcel')

    producers = BuildingBlueprint.objects.exclude(key__in=WORKSHOPS)
    producers.update(max_level=1, base_upgrade_cost={})
    BuildingBlueprint.objects.filter(key__in=WORKSHOPS).update(
        level_growth=WORKSHOP_COST_GROWTH)

    # Las colonias que ya tenían productores subidos se bajan a nivel 1, sin devolver nada.
    #
    # No es una decisión de diseño, es limpieza: se parte de partidas nuevas, así que esto solo
    # existe para que una base de desarrollo no quede con parcelas en un nivel que el blueprint ya
    # no admite. Devolver el gasto sería imposible de calcular — el precio ha cambiado dos veces por
    # el camino — y no hace falta.
    Parcel.objects.filter(blueprint__in=producers, level__gt=1).update(level=1)


def unflatten(apps, schema_editor):
    """Los niveles vuelven, pero no lo que se cobró: el precio de subir se perdió al vaciarlo."""
    BuildingBlueprint = apps.get_model('marsform', 'BuildingBlueprint')
    BuildingBlueprint.objects.exclude(key__in=WORKSHOPS).update(max_level=10)
    BuildingBlueprint.objects.filter(key__in=WORKSHOPS).update(level_growth=Decimal('1.35'))


class Migration(migrations.Migration):

    dependencies = [
        ('marsform', '0020_capacity_economy'),
    ]

    operations = [
        migrations.RunPython(flatten, unflatten),
    ]
