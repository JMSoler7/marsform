"""El Trípode sale con dos plazas.

### El problema, medido

Con una sola máquina en el tablero **no hay problema de colocación**: se pone en el mejor hueco y ya
está. Y la ley de este juego es que la colocación *es* el juego, así que durante las primeras horas
—los cuatro primeros niveles del único taller que tienes— esa ley no se aplicaba.

El síntoma que se veía era otro, y era el dinero:

```
  taller 1, jugador 1    1 plaza    cuesta sacarla  40    presupuesto 120   sin gastar 80 (67 %)
  seis talleres a 20     15 plazas  cuesta sacarlas 865   presupuesto 975   sin gastar 110 (11 %)
```

Dos puertas para la misma cosa —cuántas máquinas hay en el tablero— sin calibrar entre sí: las
plazas ahogaban al principio y el presupuesto casi ajustaba al final. Cuando una puerta es mucho más
estrecha que la otra, la ancha es decoración.

### Lo que cambia, medido

Con `manage.py balance`, la frontera del Trípode antes y después:

```
 nivel   antes  después
     1       2        4
     2       2        4
     3       4        9
     4       4        9
     5      11       12
    10      17       19
    15      25       25
    20      31       31
```

Tres cosas que decidieron el cambio:

1. **Arregla el principio.** El anillo 4 en lugar del 2 desde el primer nivel, y con dos máquinas
   aparece la primera pregunta de verdad: ¿las junto para concentrar fuego o las reparto para cubrir
   más camino?
2. **No toca el final.** Nivel 15 y 20 dan lo mismo con tres plazas que con cuatro: al final del
   juego la plaza extra no vale nada porque el cuello de botella es el tablero —La Serpiente tiene
   16 huecos seguros y un ejército completo son 15 máquinas— y el daño de sobra no mata a nadie
   más. Eso importa porque **el radio del sector se midió con el ejército del final**: si esto
   hubiera movido el techo, habría habido que mover el borde del mundo.
3. **El salto más grande se hace más pequeño.** Antes el nivel 5 abría siete anillos de golpe;
   ahora el mayor es el 3, con cinco. Sigue habiendo momentos, y hay uno antes.

### Lo que no cambia, y por qué

El hito de alcance se queda en el nivel 3. Se midieron las cuatro posiciones —3, 4, 5 y 6— y las
tres últimas dan **exactamente la misma curva**: con dos plazas, lo que decide la frontera es el
daño cruzando la vida de un bicho, no el alcance. Moverlo habría sido tocar un número para nada.

Y solo el Trípode. Los otros cinco chasis llegan a un ejército que ya tiene dos o tres máquinas, así
que su primera plaza es una suma y no la diferencia entre tener juego y no tenerlo. Además, seis
chasis con una plaza más cada uno son seis máquinas que no caben en La Serpiente.
"""

from django.db import migrations

# La escalera del Trípode. Las plazas bajan un escalón — 2, 3 y 4 en vez de 1, 2 y 3 — y el resto
# se queda donde estaba.
TRIPODE = {
    '1': {'slots': 2},
    '3': {'reach': 3},
    '5': {'slots': 3},
    '10': {'targets': 2},
    '12': {'reach': 4},
    '15': {'slots': 4},
    '20': {'targets': 3},
}

BEFORE = {
    '3': {'reach': 3},
    '5': {'slots': 2},
    '10': {'targets': 2},
    '12': {'reach': 4},
    '15': {'slots': 3},
    '20': {'targets': 3},
}


def two_slots(apps, schema_editor):
    apps.get_model('marsform', 'SoldierType').objects.filter(key='raso').update(
        milestones=TRIPODE)


def one_slot(apps, schema_editor):
    apps.get_model('marsform', 'SoldierType').objects.filter(key='raso').update(
        milestones=BEFORE)


class Migration(migrations.Migration):

    dependencies = [
        ('marsform', '0027_cargas'),
    ]

    operations = [
        migrations.RunPython(two_slots, one_slot),
    ]
