"""El reloj de obra baja de horas a segundos.

### La cuenta que no cuadraba

El bucle vivo de este juego es tomar una celda, y eso dura **entre veinte segundos y cinco minutos**.
El reloj de obra medía en otra escala: un banco eran sesenta minutos, una batería seis horas, y la
grúa —la que da la segunda cuadrilla, o sea la que convierte el reloj en una decisión— dos horas.
Dos relojes de universos distintos en la misma pantalla, y el largo no compraba ninguna decisión:
con una sola cuadrilla no eliges entre dos obras, haces cola.

Y la expansión ya se paga dos veces sin esto. Tomar la celda cuesta máquina-segundos y dinero; el
edificio cuesta dinero otra vez. El reloj era un tercer peaje sobre la misma decisión.

### Lo que se conserva

Todo lo que el reloj hacía por el diseño:

* **la cuadrilla sigue siendo una** (`GAME_CREWS`, +1 por grúa), así que construir sigue siendo una
  secuencia y no una lista de la compra — que es el único trabajo que este número tenía;
* **el andamio se sigue viendo** en el mapa, y acelerar y cancelar siguen valiendo para algo;
* **la curva por nivel no se toca** (`GAME_BUILD_GROWTH`, 1,22): subir un banco a nivel 10 sigue
  siendo una obra de diez minutos, que es tiempo de partida en marcha y no de aprender.

Lo que se va es la espera que pedía cerrar el juego y volver mañana.
"""

from django.db import migrations

# Nivel 1, en segundos. Los tres tramos son deliberados: la economía se levanta en lo que dura una
# conquista, los talleres cuestan un poco más porque son ejército, y el apoyo que cambia lo que
# puedes hacer —bombardear, ver lejos, guardar cargas— es lo más caro de reloj sin salirse de los
# cuatro minutos.
TIMES = {
    'solar': 15,
    'pozo': 40,
    'huerto': 75,
    'banco': 150,
    # Los talleres de los autómatas. No se construyen desde el menú —se desentierran— pero su obra
    # existe igual cuando caen, y su ascenso usa esta misma cifra.
    'raso': 60,
    'cryo': 60,
    'mortero': 60,
    'zumbador': 60,
    'rodillo': 60,
    'remachadora': 60,
    # Apoyo ligero: no cambian lo que puedes hacer, ordenan lo que ya haces.
    'almacen': 90,
    'grua': 120,
    'recolector': 120,
    # Y el apoyo que sí cambia lo que puedes hacer.
    'bunker': 150,
    'depuradora': 150,
    'arsenal': 180,
    'cochera': 180,
    'vigia': 180,
    'cargas': 210,
    'bateria': 240,
}

# Lo que había antes, para que bajar la migración devuelva el mapa a su sitio.
BEFORE = {
    'solar': 60,
    'pozo': 300,
    'huerto': 900,
    'banco': 3600,
    'raso': 480,
    'cryo': 480,
    'mortero': 480,
    'zumbador': 480,
    'rodillo': 480,
    'remachadora': 480,
    'almacen': 2700,
    'grua': 7200,
    'recolector': 7200,
    'bunker': 10800,
    'depuradora': 10800,
    'arsenal': 10800,
    'cochera': 14400,
    'vigia': 14400,
    'cargas': 18000,
    'bateria': 21600,
}


def shrink(apps, schema_editor):
    _apply(apps, TIMES)


def grow(apps, schema_editor):
    _apply(apps, BEFORE)


def _apply(apps, table):
    BuildingBlueprint = apps.get_model('marsform', 'BuildingBlueprint')
    for key, seconds in table.items():
        BuildingBlueprint.objects.filter(key=key).update(build_seconds=seconds)


class Migration(migrations.Migration):

    dependencies = [
        ('marsform', '0038_la_cartera_con_margen'),
    ]

    operations = [
        migrations.RunPython(shrink, grow),
    ]
