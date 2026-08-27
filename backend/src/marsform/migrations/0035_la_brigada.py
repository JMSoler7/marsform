"""La brigada: dos tablas para conquistar sin tablero.

Tomar una celda deja de ser un tower defence y pasa a ser una **obra**: máquinas plantadas en el
sitio, cuatro fases, contratiempos y el reloj corriendo. El porqué y el cómo están en
`operations.py`; aquí solo está el estado que hay que guardar, que resulta ser poquísimo.

* **`Operation`** — la obra. Lo único que avanza es `progress`, en máquina-segundos; la fase, lo que
  falta y lo que queda salen de esa cifra. `defence` se congela al abrir, por la misma razón que un
  asedio congela su tablero: el plan no se mueve bajo el jugador.
* **`OperationUnit`** — una plaza de taller puesta en una obra. Una fila por máquina y no por
  taller, igual que `SiegeUnit`, porque un taller de nivel 5 pone dos y puede repartirlas entre dos
  frentes. Eso es la decisión del modelo.

**No borra nada del asedio.** `Siege` y `SiegeUnit` siguen en pie, con sus columnas y sus datos, y
`GAME_CONQUEST_MODE` decide por qué puerta se entra. Una partida a medias en modo asedio sigue
jugándose; el interruptor solo cierra la puerta de arrancar uno nuevo.
"""

from decimal import Decimal
from django.db import migrations, models
import django.db.models.deletion
import django.utils.timezone


class Migration(migrations.Migration):

    dependencies = [
        ('marsform', '0034_recolector_y_hallazgos'),
    ]

    operations = [
        migrations.CreateModel(
            name='Operation',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('defence', models.DecimalField(decimal_places=2, max_digits=20)),
                ('progress', models.DecimalField(decimal_places=2, default=Decimal('0'), max_digits=20)),
                ('lost', models.DecimalField(decimal_places=2, default=Decimal('0'), max_digits=20)),
                ('setbacks', models.JSONField(blank=True, default=list)),
                ('advanced_at', models.DateTimeField(default=django.utils.timezone.now)),
                ('outcome', models.CharField(blank=True, default='', max_length=12)),
                ('started_at', models.DateTimeField(default=django.utils.timezone.now)),
                ('finished_at', models.DateTimeField(blank=True, null=True)),
                ('parcel', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='operations', to='marsform.parcel')),
                ('player', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='operations', to='marsform.player')),
            ],
            options={
                'ordering': ('started_at', 'id'),
            },
        ),
        migrations.CreateModel(
            name='OperationUnit',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('joined_at', models.DateTimeField(default=django.utils.timezone.now)),
                ('operation', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='units', to='marsform.operation')),
                ('soldier', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='sites', to='marsform.soldier')),
            ],
            options={
                'ordering': ('id',),
            },
        ),
    ]
