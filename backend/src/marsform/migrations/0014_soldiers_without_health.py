"""Los soldados dejan de tener vida.

Lo que se pierde en un asedio es **el terreno que controlas**, no gente. La cabeza de puente
tiene control y el control decide si la celda cae; los soldados son torretas que se colocan,
disparan y vuelven enteras.

Con eso se va toda la convalecencia: puntos de vida, curación por segundo, relevo para una
colonia sin suministro, y el préstamo de vida al frente que se devolvía al volver. Era la
mitad de la plomería del ejército y no decidía ninguna partida - un asedio perdido ya costaba
tiempo porque la celda se recupera sola, y encima cobraba una segunda espera por los heridos.

Tres columnas fuera:

* `SoldierType.health` — la vida base de un tipo de soldado.
* `Soldier.health` — sus puntos de vida actuales, que eran su único estado propio. Sin ella un
  soldado es una fila con un puesto, y todo lo que es se lee del parcel.
* `SiegeUnit.health` — la vida que se llevaba al tablero.
"""

from django.db import migrations


class Migration(migrations.Migration):

    dependencies = [
        ('marsform', '0013_soldier_posts'),
    ]

    operations = [
        migrations.RemoveField(model_name='soldier', name='health'),
        migrations.RemoveField(model_name='siegeunit', name='health'),
        migrations.RemoveField(model_name='soldiertype', name='health'),
    ]
