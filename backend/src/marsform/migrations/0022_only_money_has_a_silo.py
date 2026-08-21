"""Solo el dinero tiene silo.

La economía de capacidad — migración `0020` — convirtió energía, agua y comida en caudal: se
producen y se consumen a la vez y no se acumulan. Pero se quedó con el `base_capacity` de cada
productor puesto, y eso dejó tres cosas mintiendo a la vez:

* El panel de la parcela enseñaba **«En el silo: 0 / 600»** en una placa solar, que es una barra de
  progreso de algo que no puede avanzar.
* El mapa le ponía **contador de monedas encima** a solares, pozos y huertos, porque el contador
  aparece donde hay silo.
* Y se podían **«cobrar» pulsándolos**, por lo mismo. Cobrar cero, pero cobrar.

Un silo a cero no es un silo vacío: es un concepto que ya no existe en ese edificio. Así que la
capacidad pasa a ser cero en todo lo que no produce dinero, y las tres cosas se caen solas — el panel
esconde el silo cuando la capacidad es cero, el contador solo se dibuja donde hay silo, y
`collectsOnClick` mira exactamente eso.

Es el residuo típico de un cambio de modelo: se cambió lo que el número *significa* y se olvidó
apagar los sitios donde el número viejo seguía teniendo un valor plausible.
"""

from decimal import Decimal

from django.db import migrations


def drop_silos(apps, schema_editor):
    BuildingBlueprint = apps.get_model('marsform', 'BuildingBlueprint')
    Parcel = apps.get_model('marsform', 'Parcel')

    flowing = BuildingBlueprint.objects.exclude(produces='money')
    # Y lo que tuvieran guardado dentro se va con el silo: eran unidades de un recurso que ya no se
    # puede tener, así que dejarlas sería dejar una deuda que nadie puede cobrar.
    Parcel.objects.filter(blueprint__in=flowing).update(stored=Decimal('0'))
    flowing.update(base_capacity=Decimal('0'))


def restore_silos(apps, schema_editor):
    """Los silos vuelven con sus capacidades originales, que son las de la migración 0003."""
    BuildingBlueprint = apps.get_model('marsform', 'BuildingBlueprint')
    for key, capacity in (('solar', '600'), ('pozo', '700'), ('huerto', '900')):
        BuildingBlueprint.objects.filter(key=key).update(base_capacity=Decimal(capacity))


class Migration(migrations.Migration):

    dependencies = [
        ('marsform', '0021_producers_do_not_level'),
    ]

    operations = [
        migrations.RunPython(drop_silos, restore_silos),
    ]
