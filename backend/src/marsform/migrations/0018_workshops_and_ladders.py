"""El taller único, la escalera de hitos y los depósitos del mapa.

Es el cambio de forma más grande que ha tenido el juego, y se resume en una frase: **el ejército
deja de crecer ocupando terreno y crece mejorando**.

### Qué había

Un taller por parcela. Querer dos trípodes era conquistar dos celdas y levantar dos talleres, y
subirlos de nivel era una alternativa cara y peor: comparado con «otra parcela, otro autómata», un
tramo de daño no compite. Así que el juego premiaba extender y el nivel era decoración.

### Qué hay

1. **Los talleres son únicos.** Uno por chasis y colonia. La única forma de tener más ejército es
   subir el que ya tienes.
2. **Los niveles alternan daño con habilidades.** Cada chasis tiene su escalera en
   `SoldierType.milestones`: tramos que suben el daño y saltos que cambian *qué hace* — otra
   máquina en el tablero, dos objetivos a la vez, un radio más de frío. Un tramo de daño no se
   recuerda; «al nivel 5, dos autómatas» sí.
3. **Los chasis se encuentran, no se compran.** Por el mapa hay depósitos con una máquina medio
   enterrada, y tomar esa celda desbloquea su taller. Los avanzados están más lejos, así que el
   orden de desbloqueo lo dicta la geometría y no una lista de requisitos. Ver
   `terrain.cache_key` y `GAME_CACHE_BANDS`.
4. **El techo sube a 20.** La escalera necesita sitio: el último hito del trípode está en el 20.

Y de todo eso sale el bucle que se buscaba: para llegar a un depósito hay que empujar anillos, para
empujar anillos hacen falta autómatas mejores, para mejorarlos hace falta dinero, y el dinero solo
lo dan los bancos. **Construir economía pasa a ser el camino a la conquista** en vez de un adorno.

### Sobre las escaleras concretas

Los hitos no son los mismos para los seis, y no deberían serlo: subir el daño de una nevera no
significa nada porque su daño es cero. Cada chasis mejora en su propio eje —
la nevera enfría más y más lejos, el mortero afina su cadencia, el explorador presta más alcance —
y todos ganan plazas, que es el eje común.
"""

import django.db.models.deletion
from django.db import migrations, models

# Cada chasis: sus hitos y hasta dónde llega su taller.
#
# `slots` es el eje común - más máquinas en el tablero - y cada uno tiene además el suyo. Los
# niveles de los saltos van escalonados entre chasis a propósito: si los seis dieran plaza en el 5,
# subir cualquiera sería la misma decisión.
LADDERS = {
    # El Trípode, la escalera de referencia. Es la que el jugador aprende primero, así que sus
    # saltos son los más limpios: más máquinas, y más bichos por disparo.
    'raso': {
        '5': {'slots': 2},
        '10': {'targets': 2},
        '15': {'slots': 3},
        '20': {'targets': 3},
    },
    # La Nevera no hace daño, así que su escalera va toda por el frío y el alcance. El salto del 7
    # es el que más cambia una partida: pasar de doblar a triplicar el tiempo de cruzar convierte
    # un pasillo largo en una trampa.
    'cryo': {
        '4': {'reach': 3},
        '7': {'chill_factor': '3'},
        '10': {'slots': 2},
        '14': {'chill_ticks': 6},
        '18': {'reach': 4},
    },
    # La Oruga mejora afinando la cadencia y ensanchando el radio. Es la única que puede acabar
    # cubriendo media pantalla, y por eso su primer salto es el más tardío.
    'mortero': {
        '4': {'cadence': 5},
        '8': {'splash': 2},
        '11': {'slots': 2},
        '15': {'cadence': 4},
        '19': {'splash': 3},
    },
    # El Zumbador no pega nunca: lo que sube es cuánto alcance presta y a cuánta distancia. Un
    # zumbador de nivel 17 cubre un cuadrante entero del tablero.
    'zumbador': {
        '5': {'spot': 2},
        '9': {'reach': 4},
        '13': {'slots': 2},
        '17': {'reach': 5},
    },
    # El Rodillo sube por el alcance, que en su caso es cuántas casillas de camino tapona. Del 1
    # al 6 pasa de aplastar lo pegado a aplastar dos casillas, que es el doble de camino cubierto.
    'rodillo': {
        '6': {'reach': 2},
        '11': {'slots': 2},
        '16': {'slots': 3},
    },
    # La Remachadora sube por la cadencia: a nivel 13 recose cada dos rondas, que es lo que
    # convierte una fuga tolerable en una fuga irrelevante.
    'remachadora': {
        '5': {'cadence': 3},
        '9': {'slots': 2},
        '13': {'cadence': 2},
        '17': {'slots': 3},
    },
}

WORKSHOP_KEYS = tuple(LADDERS)
# El techo de los talleres. Veinte, porque el último hito del trípode está en el 20 y una escalera
# cuyo último escalón no se puede alcanzar es una escalera que miente.
WORKSHOP_MAX_LEVEL = 20


def raise_ladders(apps, schema_editor):
    SoldierType = apps.get_model('marsform', 'SoldierType')
    BuildingBlueprint = apps.get_model('marsform', 'BuildingBlueprint')

    for key, milestones in LADDERS.items():
        SoldierType.objects.filter(key=key).update(milestones=milestones)

    # Únicos, y con sitio para la escalera.
    BuildingBlueprint.objects.filter(key__in=WORKSHOP_KEYS).update(
        unique=True, max_level=WORKSHOP_MAX_LEVEL)

    # Las colonias que ya existen: el trípode nace desbloqueado — `Player.knows` lo exime — pero
    # cualquier otro taller que ya tengan construido se les apunta. Quitarles con una migración
    # algo que habían levantado con las reglas de antes sería cobrarles el cambio de diseño.
    Player = apps.get_model('marsform', 'Player')
    Parcel = apps.get_model('marsform', 'Parcel')
    for player in Player.objects.all():
        keys = sorted(set(Parcel.objects.filter(
            owner=player, level__gte=1, blueprint__key__in=WORKSHOP_KEYS,
        ).values_list('blueprint__key', flat=True)))
        if keys:
            player.unlocked = keys
            player.save(update_fields=['unlocked'])


def drop_ladders(apps, schema_editor):
    apps.get_model('marsform', 'SoldierType').objects.filter(
        key__in=WORKSHOP_KEYS).update(milestones={})
    apps.get_model('marsform', 'BuildingBlueprint').objects.filter(
        key__in=WORKSHOP_KEYS).update(unique=False, max_level=10)


class Migration(migrations.Migration):

    dependencies = [
        ('marsform', '0017_automatas'),
    ]

    operations = [
        migrations.AddField(
            model_name='player',
            name='unlocked',
            field=models.JSONField(
                blank=True, default=list,
                help_text='Claves de blueprint desbloqueadas por conquista'),
        ),
        migrations.AddField(
            model_name='buildingblueprint',
            name='unique',
            field=models.BooleanField(
                default=False, help_text='Si la colonia solo puede tener uno de estos'),
        ),
        migrations.AddField(
            model_name='soldiertype',
            name='milestones',
            field=models.JSONField(
                blank=True, default=dict,
                help_text='{"5": {"slots": 2}} — qué gana y en qué nivel'),
        ),
        # De uno-a-uno a varios: un taller de nivel 5 planta dos copias de su máquina.
        migrations.AlterField(
            model_name='siegeunit',
            name='soldier',
            field=models.ForeignKey(
                on_delete=django.db.models.deletion.CASCADE, related_name='deployments',
                to='marsform.soldier'),
        ),
        migrations.RunPython(raise_ladders, drop_ladders),
    ]
