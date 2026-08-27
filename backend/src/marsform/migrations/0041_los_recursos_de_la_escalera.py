"""Los recursos nuevos en la lista de `produces`, que es lo que Django guarda de `Resource`.

Agua y comida se van; entran los seis componentes de la escalera. Es solo la lista de opciones del
campo —en Postgres las `choices` no son una restricción, así que no toca ni un dato— pero tiene que
existir: sin ella el modelo y la migración dejarían de contar la misma historia, y `makemigrations`
lo pediría en el peor momento, que es el de otra persona.

El porqué de todo esto está en `0040_la_escalera_de_los_componentes`.
"""

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('marsform', '0040_la_escalera_de_los_componentes'),
    ]

    operations = [
        migrations.AlterField(
            model_name='buildingblueprint',
            name='produces',
            field=models.CharField(blank=True, choices=[('energy', 'Electricidad'), ('parts', 'Piezas'), ('coolant', 'Refrigerante'), ('blast', 'Explosivos'), ('optics', 'Ópticas'), ('fluid', 'Hidráulica'), ('rivets', 'Remaches'), ('money', 'Monedas')], default='energy', help_text='Null for buildings that produce nothing', max_length=20, null=True),
        ),
    ]
