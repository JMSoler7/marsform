"""El alcance pasa a ser un círculo.

### Qué estaba mal

El alcance se medía en distancia de Chebyshev: un cuadrado. Y eso tenía una consecuencia que nadie
había mirado — **daba igual a qué distancia del camino te pusieras**. Un cuadrado de lado `2R+1`
cubre `2R+1` casillas de camino tanto desde distancia 1 como desde distancia R, así que acercarse no
compraba nada y alejarse no costaba nada. Con la colocación en casillas eso no se notaba porque casi
no había dónde elegir; con la colocación libre habría sido una decisión falsa.

Con un círculo de radio `r` a distancia `d`, lo cubierto es `2√(r²−d²)`: acercarse cubre más. Y no
hace falta inventar ningún castigo por acercarse, porque el castigo es el tablero — pegarse al camino
solo se puede donde el tablero deja, y en eso los tres son muy distintos (La Serpiente tiene 3
casillas legales a distancia 1; El Desfiladero, 19).

### La conversión

Para cubrir lo mismo desde la misma distancia hace falta `r = √(d² + (R+½)²)`, que para el alcance 2
da 2,69 midiendo pegado y 3,20 midiendo a distancia 2. **`r = R + 1`** cae dentro de ese rango en
toda la escalera, así que es la regla: alcance 2 → radio 3, 3 → 4, 4 → 5, 5 → 6.

Dos excepciones, y las dos por geometría:

* **El rodillo** se planta *sobre* el camino, o sea a distancia 0, donde el equivalente es `R + ½`:
  desde encima, un cuadrado cubre `2R+1` y un círculo `2r`. Sumarle 1 como a los demás lo habría
  hecho un 33 % más ancho de gratis.
* **La salpicadura del mortero y la del rodillo** son áreas y no longitudes, así que van a `R·1,4`
  —el 1,41 de la diagonal— que es lo que hace falta para seguir cogiendo las ocho vecinas de una
  casilla.

`spot`, lo que un explorador **regala** de alcance, se queda igual: es una suma de casillas de radio,
y una casilla de radio sigue siendo una casilla de radio.

### Y hay que volver a medir

Esto es una conversión para arrancar, no un resultado. Con la distancia al camino pasando a decidir
algo, la escalera entera hay que volver a medirla — y las galerías de los tres tableros, que se
dibujaron cuando la distancia era irrelevante.
"""

from decimal import Decimal

from django.db import migrations, models

SPLASH = Decimal('1.4')


def circle(apps, schema_editor):
    SoldierType = apps.get_model('marsform', 'SoldierType')
    for kind in SoldierType.objects.all():
        # El rodillo dispara desde encima del camino; los demás, desde un lado.
        step = Decimal('0.5') if kind.role == 'roller' else Decimal('1')
        kind.reach = Decimal(kind.reach) + step
        kind.splash = (Decimal(kind.splash) * SPLASH).quantize(Decimal('0.1'))
        milestones = {}
        for at, gains in (kind.milestones or {}).items():
            grown = dict(gains)
            if 'reach' in grown:
                grown['reach'] = str(Decimal(str(grown['reach'])) + step)
            if 'splash' in grown:
                grown['splash'] = str(
                    (Decimal(str(grown['splash'])) * SPLASH).quantize(Decimal('0.1')))
            milestones[at] = grown
        kind.milestones = milestones
        kind.save(update_fields=['reach', 'splash', 'milestones'])


def square(apps, schema_editor):
    SoldierType = apps.get_model('marsform', 'SoldierType')
    for kind in SoldierType.objects.all():
        step = Decimal('0.5') if kind.role == 'roller' else Decimal('1')
        kind.reach = Decimal(kind.reach) - step
        kind.splash = (Decimal(kind.splash) / SPLASH).quantize(Decimal('1'))
        milestones = {}
        for at, gains in (kind.milestones or {}).items():
            shrunk = dict(gains)
            if 'reach' in shrunk:
                shrunk['reach'] = int(Decimal(str(shrunk['reach'])) - step)
            if 'splash' in shrunk:
                shrunk['splash'] = int(
                    (Decimal(str(shrunk['splash'])) / SPLASH).quantize(Decimal('1')))
            milestones[at] = shrunk
        kind.milestones = milestones
        kind.save(update_fields=['reach', 'splash', 'milestones'])


class Migration(migrations.Migration):

    dependencies = [
        ('marsform', '0030_cochera'),
    ]

    operations = [
        migrations.AlterField(
            model_name='soldiertype',
            name='reach',
            field=models.DecimalField(
                decimal_places=1, default=Decimal('3'), max_digits=4,
                help_text='Radio de alcance en casillas, en línea recta'),
        ),
        migrations.AlterField(
            model_name='soldiertype',
            name='splash',
            field=models.DecimalField(
                decimal_places=1, default=Decimal('0'), max_digits=4,
                help_text='Radio de explosión en casillas'),
        ),
        migrations.RunPython(circle, square),
    ]
