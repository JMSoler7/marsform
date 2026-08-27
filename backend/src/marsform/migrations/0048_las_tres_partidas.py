"""Las tres partidas por cuenta.

Solo esquema: la ranura nace con `default=1` y `active=True`, así que **la colonia que ya existía se
queda tal cual, en la ranura 1 y jugándose** — sin una migración de datos que la mueva. Que es lo que
se pidió, y además es lo correcto: una migración de datos que toca la única partida de la única
cuenta de un servidor de desarrollo es más riesgo que valor.

`user` pasa de `OneToOneField` a `ForeignKey`, o sea que Postgres tira la restricción única de la
columna y la sustituye por la de (usuario, ranura). Nada más cambia de forma.
"""

from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):

    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
        ('marsform', '0047_la_ficha_de_la_cochera'),
    ]

    operations = [
        migrations.AlterModelOptions(
            name='player',
            options={'ordering': ('user_id', 'slot')},
        ),
        migrations.AddField(
            model_name='player',
            name='active',
            field=models.BooleanField(default=True, help_text='Si es la partida que esta cuenta está jugando ahora'),
        ),
        migrations.AddField(
            model_name='player',
            name='slot',
            field=models.IntegerField(default=1, help_text='La ranura de partida: 1, 2 o 3'),
        ),
        migrations.AlterField(
            model_name='player',
            name='user',
            field=models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, to=settings.AUTH_USER_MODEL),
        ),
        migrations.AlterUniqueTogether(
            name='player',
            unique_together={('user', 'slot')},
        ),
    ]
