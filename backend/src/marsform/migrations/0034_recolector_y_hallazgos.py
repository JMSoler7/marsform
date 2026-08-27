"""El recolector, y tres edificios que dejan de comprarse para encontrarse.

### El recolector

Cobra **todos los bancos de golpe** al pulsarlo, y eso deshace a propósito una regla de este juego.

Cuando se quitó el botón de «Recolectar todo» del HUD el motivo era bueno, y sigue siendo bueno: con
un botón global, dónde estuvieran los bancos daba exactamente igual y la distribución de la colonia
no tenía ni una consecuencia. De ahí que cada banco lleve su contador encima y que cobrar sea ir al
banco — es la primera decisión de urbanismo que el juego tiene.

La excepción no es un cambio de opinión: es que **la comodidad se gana**. El juego enseña la regla
durante las primeras horas —los viajes de cámara, los bancos juntos cerca del Núcleo— y después, en
el anillo cinco, hay una celda con un recolector medio enterrado. Cambiar la regla por un asedio
concreto es una recompensa; tenerla desde el minuto uno era un descuido.

Y no tiene ningún número que calibrar, que es lo que le permite estar tan cerca del principio: no
mueve la frontera, no afloja el caudal y no toca el reloj de la obra. Lo único que quita son clics.

### La grúa y la vigía se entierran

Las dos salen del menú de construcción y pasan a estar repartidas por el mapa, tres de cada. No es
un cambio de sitio, es un cambio de moneda:

* **La grúa** era el edificio que se compraba para aflojar el reloj de la obra. Comprar cuadrillas
  con dinero es comprar el ritmo del juego — y el ritmo es lo que sostiene la mitad de las
  decisiones de la colonia. Ahora una cuadrilla más cuesta un asedio en una celda concreta, que es
  la moneda con la que se paga todo lo demás. Las tres están escalonadas (dos en los anillos 2-9 y
  una en el 12-18) para que el reloj se afloje por peldaños y no de golpe.
* **La vigía** ve siete celdas, no pelea y no baja ninguna defensa: lo que da es mapa. Que la
  coloque el sorteo y no el jugador convierte **mudarla** en una decisión, y la última está en el
  16-22 porque el mapa solo vale mientras quede mapa por ver.

Cuáles son enterradas no se guarda aquí: sale de `GAME_CACHE_BANDS`, y `terrain.buried_keys()` lo
lee. Añadir una banda es lo único que hace falta para que un edificio salga del menú — con una
columna aparte habría dos sitios diciendo lo mismo, y el día que discreparan el juego ofrecería en la
tienda algo que además regala.

### Lo que esta migración no borra

Las grúas y las vigías que una partida en curso ya tenga construidas **se quedan**. Siguen
funcionando exactamente igual: lo único que cambia es que no se pueden pedir más por catálogo.
"""

from django.db import migrations

PER_HOUR = 3600


def bury_the_harvester(apps, schema_editor):
    apps.get_model('marsform', 'BuildingBlueprint').objects.update_or_create(
        key='recolector',
        defaults={
            'name': 'Recolector',
            'description': 'Púlsalo y cobra todos los bancos de la colonia de una vez, sin ir '
                           'banco por banco. Enterrado por el mapa: no se construye.',
            'kind': 'support',
            'produces': None,
            # No se puede construir, pero el precio no es decorado: **mudarlo** cuesta una parte de
            # su obra (`GAME_RELOCATE_SHARE`) y apurarla se mide contra su coste. Un cero aquí haría
            # gratis las dos cosas.
            'base_build_cost': {'money': '1800'},
            'base_upgrade_cost': {},
            'base_upkeep': {'energy': f'{50 / PER_HOUR:.4f}'},
            'base_capacity': '0',
            'base_rate': '0',
            'unique': True,
            'max_level': 1,
            'order': 45,
            'build_seconds': 7200,
        },
    )


def dig_it_up(apps, schema_editor):
    Parcel = apps.get_model('marsform', 'Parcel')
    Parcel.objects.filter(blueprint__key='recolector').update(
        blueprint=None, level=0, pending_level=0, ready_at=None)
    apps.get_model('marsform', 'BuildingBlueprint').objects.filter(key='recolector').delete()


class Migration(migrations.Migration):

    dependencies = [
        ('marsform', '0033_escalera_de_productores'),
    ]

    operations = [
        migrations.RunPython(bury_the_harvester, dig_it_up),
    ]
