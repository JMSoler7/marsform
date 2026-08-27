"""La cartera de aterrizaje sube a 2.000: el tour se pagaba, pero se pagaba justo.

El porqué está en `Player.money`. Con 1.400 la suma salía —la cadena 1.350, el ascenso 567, el botín
712— y dejaba 195 monedas de margen, que se las come cualquier cosa que el jugador compre por su
cuenta mientras hace el tutorial. Y lo que había al otro lado del margen no era ir un poco justo:
era el paso de «sube el taller» convertido en cuarenta minutos mirando el banco.

La prueba que lo vigila cambió a la vez, y es la parte que importa: antes sumaba precios contra la
cartera y decía que 1.400 bastaba mientras el juego se atascaba. Ahora **juega el tour** —toma las
cuatro celdas con la brigada, construye la cadena en ellas— y mira la cartera al final.

**No toca las partidas en marcha.** Un `default` solo se aplica al crear una fila, así que las
colonias que ya existen se quedan con el dinero que tengan; la cifra nueva la ven las que aterricen
—y las que se reinicien, que leen el default.
"""

from decimal import Decimal
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('marsform', '0037_la_cartera_de_aterrizaje'),
    ]

    operations = [
        migrations.AlterField(
            model_name='player',
            name='money',
            field=models.DecimalField(decimal_places=2, default=Decimal('2000'), max_digits=20),
        ),
    ]
