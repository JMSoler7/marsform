"""Los productores suben de nivel. Es el sumidero que la economía no tenía.

### El problema, medido

Con `GAME_CONQUEST_LOOT`, cada celda tomada paga su defensa por cuarenta, y la defensa crece un
25 % por anillo. Así que el ingreso es exponencial en el anillo. Contra eso, esto era todo lo que
había que comprar:

```
  construir uno de cada edificio          19.750
  la escalera entera de un taller        518.507
  y nada más: max_level = 1 en los trece edificios que no son taller
```

La cuenta, con `botín acumulado` contra `todo lo que se puede comprar`, para un jugador que toma
una décima parte del disco que domina:

```
  nivel  anillo      entra      puede gastar     de sobra
      5      12      76.083            58.510        ×1,3
     10      19     672.801            77.256        ×8,7
     15      25   3.613.444           161.318       ×22,4
     20      31  17.606.463           538.257       ×32,7
```

De ahí venía «a mínimo que juegas un rato, te sobra el dinero». No era el botín: era que **el único
sumidero que escalaba con la partida era la escalera de los talleres**, y todo lo demás era un gasto
fijo y diminuto — la batería, el edificio más caro del juego, cuesta 4.000, menos que una sola celda
del anillo 13.

### Lo que cambia

Los cuatro productores suben hasta el nivel 10, con precio de subida y con la salida creciendo más
despacio que el precio. Con eso, subir a tope la mezcla de una colonia cuesta **más** que todo lo que
esa colonia ha saqueado, en todos los tramos:

```
  nivel  anillo   celdas   botín (1/10 disco)   botín ÷ escalera
      5      12       62               74.792              ×0,02
     10      19      152              660.412              ×0,06
     15      25      260            3.609.474              ×0,20
     20      31      396           17.290.488              ×0,64
```

### Las tres decisiones, y por qué

**1 · El precio crece 1,6 y la salida 1,4.** Con una sola curva —que es lo que había— un nivel daba
exactamente lo que costaba, y entonces la escalera no es un sumidero: es un cambio de moneda. Con el
precio por delante, cada nivel rinde menos por moneda que el anterior, así que el dinero tiene dónde
caer sin que la producción se desmande. El último nivel multiplica la producción por 20,7 y cuesta
68,7 veces el primero.

**2 · El consumo crece con la salida, no con el precio.** Un pozo de nivel 8 bebe tanta luz por gota
de agua como uno de nivel 1. Si el consumo creciera más despacio, subir sería estrictamente mejor que
extenderse y la reja del caudal —lo que hace que la colonia tenga forma— se disolvería.

**3 · Techo en 10, no en 15.** Con 15 la escalera absorbe de sobra, pero el último nivel multiplica
la producción por 111: una sola placa alimentando la colonia entera borra la razón de conquistar para
producir. Con 8 la escalera se queda corta justo al final (×1,67 en el nivel 20). Diez absorbe en
todos los tramos y el último nivel sigue siendo una cifra que se entiende.

### Lo que NO sube de nivel, y no es pereza

Los nueve edificios de apoyo se quedan en nivel 1. Sus números no son calibración suelta: cada uno
tiene un invariante escrito al lado en `support.py`, y subirlos rompería justo eso.

- **Batería** (`BATTERY_CEILING = 0,20`): el techo es *un anillo exacto*, porque 1 / 1,25 = 0,8. Con
  dos anillos movería la frontera, y la frontera es el juego.
- **Arsenal** (`ARSENAL_LEVELS = 2`): con presupuesto de sobra se llena el tablero y la colocación
  deja de ser una decisión. Está documentado en `levels.siege_funds`.
- **Silo de cargas** (`MAGAZINE_STOCK = 3`): una carga por asedio es un momento; una cada dos
  oleadas es una torreta más y borra la colocación.
- **Cochera** (`GARAGE_SLOTS = 1`): medido — las seis puestas mueven la frontera del anillo 52 al
  53. Escalarlo amenaza el borde del sector.
- **Grúa** (`CREW_EACH = 1`): la cuadrilla única **es** el reloj de la colonia. Comprar cuadrillas
  con dinero es comprar el ritmo del juego.
- **Búnker**, **depuradora**, **almacén**, **vigía**: los tres primeros aflojan la reja del caudal o
  el margen del asedio, que es lo mismo que mover la frontera por otro camino; la vigía solo da
  información y escalarla sería inofensivo, pero un edificio de apoyo que sube de nivel y ocho que
  no es peor de explicar que nueve que no.

El sumidero que sí queda abierto para el juego tardío es `rush_price`: se mide contra
`cost_at(level)`, así que apurar la obra de un nivel 9 cuesta tres veces lo que cuesta el nivel. Ése
es el que convierte dinero en tiempo, y es el que no está limitado por la cuadrilla.
"""

from decimal import Decimal

from django.db import migrations, models

# Lo que cuesta la primera subida, y de ahí crece con `level_growth`. Proporcional al coste de obra
# igual que en los talleres, donde el raso construye por 320 y sube por 420.
PRODUCERS = {
    'solar': {'upgrade': '160'},
    'pozo': {'upgrade': '360'},
    'huerto': {'upgrade': '320'},
    'banco': {'upgrade': '900'},
}
MAX_LEVEL = 10
OUTPUT_GROWTH = Decimal('1.4')


def open_the_ladder(apps, schema_editor):
    blueprints = apps.get_model('marsform', 'BuildingBlueprint')
    # Primero, un no-op para todo lo que había: con la salida igual al precio, cada plano se
    # comporta exactamente como se comportaba. Así el cambio de verdad es solo el de abajo, y
    # ningún taller ni edificio de apoyo se mueve por debajo de la mesa.
    for blueprint in blueprints.objects.all():
        blueprint.output_growth = blueprint.level_growth
        blueprint.save(update_fields=['output_growth'])

    for key, numbers in PRODUCERS.items():
        blueprints.objects.filter(key=key).update(
            max_level=MAX_LEVEL,
            base_upgrade_cost={'money': numbers['upgrade']},
            output_growth=OUTPUT_GROWTH,
        )


def close_the_ladder(apps, schema_editor):
    blueprints = apps.get_model('marsform', 'BuildingBlueprint')
    # Los productores vuelven a ser de un solo nivel y sin precio de subida. Las parcelas que ya
    # hubieran subido se quedan por encima de su techo, que es lo que pasa siempre al bajar un
    # tope: el juego no ofrece más niveles y no hay nada que devolver.
    blueprints.objects.filter(key__in=PRODUCERS).update(
        max_level=1, base_upgrade_cost={})


class Migration(migrations.Migration):

    dependencies = [
        ('marsform', '0032_colocacion_libre'),
    ]

    operations = [
        migrations.AddField(
            model_name='buildingblueprint',
            name='output_growth',
            field=models.DecimalField(
                decimal_places=3, default=Decimal('1.4'),
                help_text='Multiplicador por nivel de producción, silo y consumo', max_digits=6),
        ),
        migrations.RunPython(open_the_ladder, close_the_ladder),
    ]
