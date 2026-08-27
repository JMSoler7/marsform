"""El consumo de los productores crece más despacio que su producción: 1,18 contra 1,4.

### Lo que estaba roto, medido

Subir de nivel un productor era **estrictamente peor** que poner otro:

    poner otro banco        700 monedas por 720/h de renta   →   0,97 monedas por renta
    subirlo a serie 2     1.440 monedas por 288/h más        →   5,0  monedas por renta
    ... y a serie 8                                          →  12,7  monedas por renta
    renta por unidad de luz, en todos los niveles            →  18,0  (idéntica)

Cinco a trece veces más caro por unidad de renta, y exactamente igual de eficiente — porque el
consumo crecía con la misma curva que la producción. Lo único que un nivel ahorraba era una parcela,
y una parcela no cuesta dinero: conquistarla **paga**. Así que la respuesta correcta era siempre
extenderse, y media escalera de los productores era decoración.

### Lo que hace esto

Le da al consumo su propia curva, más suave. Con la salida a 1,4 y el consumo a 1,18, un banco de
serie 8 renta lo que diez de serie 1 y bebe lo que tres, **en una celda en vez de en diez**. Y como
alimentar diez bancos son siete placas —o sea siete celdas más— la cuenta de la sprawl se ve entera:

    diez bancos de serie 1   7.200/h de renta   400/h de luz   ~17 celdas
    un banco de serie 8      7.590/h de renta   133/h de luz     ~3 celdas

El sumidero de dinero no se toca: el precio sigue creciendo 1,6, así que **extenderse sigue siendo
más barato por moneda** y subir es más barato por celda y por caudal. Ésa es la decisión, y ahora
existe en los dos sentidos en vez de tener una sola respuesta.

### Solo los productores

Un taller es único —no hay «poner otro»— así que su escalera no compite con nada y su consumo
creciente es justo lo que obliga a ampliar la fábrica de su componente. Los de apoyo tampoco lo
llevan: no producen nada que comparar. Nulo quiere decir «como la producción».
"""

from django.db import migrations

# Los que se pueden repetir en la ciudad, o sea los que tenían el problema.
PRODUCERS = ('solar', 'banco', 'piezas', 'refrigerante', 'explosivos', 'opticas',
             'hidraulica', 'remaches')

GENTLE = '1.180'


def gentler(apps, schema_editor):
    BuildingBlueprint = apps.get_model('marsform', 'BuildingBlueprint')
    BuildingBlueprint.objects.filter(key__in=PRODUCERS).update(upkeep_growth=GENTLE)


def as_before(apps, schema_editor):
    BuildingBlueprint = apps.get_model('marsform', 'BuildingBlueprint')
    BuildingBlueprint.objects.filter(key__in=PRODUCERS).update(upkeep_growth=None)


class Migration(migrations.Migration):

    dependencies = [
        ('marsform', '0044_el_campo_del_consumo'),
    ]

    operations = [
        migrations.RunPython(gentler, as_before),
    ]
