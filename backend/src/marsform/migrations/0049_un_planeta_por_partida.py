"""Cada partida, su mapa.

La celda pasa de ser global —una fila por coordenada para todo el servidor— a pertenecer a **una
partida**. Sin esto las tres ranuras no son jugables: todas aterrizan en la casilla de debajo del
Núcleo y todas tienen que encerrarlo, así que la segunda no tiene dónde caer. El porqué largo está
en `models.Parcel`.

### Qué hace con lo que ya hay

* **Las celdas con dueño** pasan al mundo de su dueño. Es un reparto sin pérdida: cada colonia se
  lleva su ciudad tal cual.
* **Las celdas libres a las que apunta un asedio o una obra** pasan al mundo de quien las está
  atacando, porque si desaparecieran se llevarían por delante el asalto en marcha (`CASCADE`).
* **El resto de las celdas libres se borran.** Suena fuerte y no lo es: una celda libre solo guarda
  el daño de un asalto que no llegó a tomarla, que **se cura solo con el tiempo** — y el juego las
  crea de nuevo en cuanto alguien las mira (`get_or_create`). Es el mismo criterio con el que
  `reset_game` las pone a cero al empezar de nuevo: son suelo, no estado.

Y la unicidad pasa de (x, y) a (partida, x, y), que es el cambio que permite que dos partidas tengan
las dos su propia casilla (0, 1).
"""
from django.db import migrations, models
import django.db.models.deletion


def hand_out_the_world(apps, schema_editor):
    Parcel = apps.get_model('marsform', 'Parcel')
    Siege = apps.get_model('marsform', 'Siege')
    Operation = apps.get_model('marsform', 'Operation')

    Parcel.objects.filter(owner__isnull=False).update(game=models.F('owner'))

    # Las celdas atacadas: no tienen dueño y no se pueden borrar sin borrar el asalto.
    for model in (Siege, Operation):
        for fight in model.objects.select_related('parcel').all():
            if fight.parcel_id and fight.parcel.game_id is None:
                Parcel.objects.filter(pk=fight.parcel_id).update(game=fight.player_id)

    Parcel.objects.filter(game__isnull=True).delete()


def take_it_back(apps, schema_editor):
    """Al revés no hay nada que hacer: la columna se va con el campo, y las celdas borradas eran
    suelo que el juego vuelve a crear solo."""


class Migration(migrations.Migration):

    dependencies = [
        ('marsform', '0048_las_tres_partidas'),
    ]

    operations = [
        migrations.AddField(
            model_name='parcel',
            name='game',
            field=models.ForeignKey(
                blank=True, null=True, on_delete=django.db.models.deletion.CASCADE,
                related_name='cells', to='marsform.player',
                help_text='La partida a cuyo mundo pertenece esta celda'),
        ),
        migrations.RunPython(hand_out_the_world, take_it_back),
        migrations.AlterUniqueTogether(
            name='parcel',
            unique_together={('game', 'x', 'y')},
        ),
    ]
