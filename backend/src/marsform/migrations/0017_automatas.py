"""Los autómatas: la colonia deja de mandar personas y manda máquinas.

Ver `docs/automatas.md`. El resumen es que **el modelo ya describía autómatas y los llamaba
soldados**: no tienen puntos de vida, vuelven enteros de todos los asedios, su nivel vive en el
edificio y su alcance no sube al subirlos de nivel. Ninguna de esas cuatro cosas describe a una
persona; las cuatro describen una herramienta. Así que esto no cambia una regla, cambia el
nombre de lo que las reglas ya decían.

Y de paso resuelve la pregunta incómoda que el jugador se hacía al ganar un asedio imposible —
¿cómo es que no ha muerto nadie? — porque no había nadie: la colonia son once personas y ninguna
sale de la muralla.

**Tres rebautizados.** El raso pasa a Trípode, la criotorreta a Nevera y el mortero a Oruga. Las
claves no se tocan: `raso` está en `bootstrap.STARTING_POST`, en las pruebas y en tres
migraciones anteriores, así que renombrarla sería una migración de datos con riesgo a cambio de
nada que se vea. Lo que el jugador lee es `name` y `description`.

**Tres nuevos, y con ellos tres roles.** Los tres estaban propuestos en el documento y los tres
tuvieron que cambiar respecto a la propuesta, porque la propuesta pedía cosas que este motor no
tiene:

* **Zumbador** — el documento lo quería despejando niebla, que es una habilidad del mapa y no del
  tablero, así que en el asedio no habría hecho nada. Aquí es un **puesto de observación**: da un
  punto de alcance a todo lo amigo que tenga dentro de su radio. No pega, y aun así puede ser la
  unidad más rentable del tablero, porque el alcance es lo que decide quién dispara.

* **Rodillo** — el documento decía «tapona la casilla y hay que matarlo», y eso pide puntos de
  vida, que es exactamente la invariante que sostiene todo el asedio. Lo que hace en su lugar:
  alcance 1, mucha pegada, golpea a **todo** lo que tiene pegado a la vez, y es el único que
  puede plantarse *en* el camino. La decisión de colocación es la misma - te pones en medio del
  paso - sin que nada tenga que poder morir.

* **Remachadora** — el documento la quería reparando autómatas y muralla, y en un tablero donde
  nada tiene vida no hay nada que reparar. Repara lo único que sí se rompe: **el control de la
  cabeza de puente**. Cada cuatro rondas devuelve lo que un bicho drena en tres, con tope en el
  control con el que empezó el asedio.

Los tres se pisan con los tres de antes a propósito: en un tablero solo caben tantas posiciones
buenas, y el presupuesto no da para llevarlos todos.
"""

from decimal import Decimal

from django.db import migrations, models

# ── los tres que ya existían, rebautizados ────────────────────────────────────

RENAMES = {
    'raso': dict(
        name='Trípode',
        description=(
            'Tres patas, una torreta y una óptica. Dispara a lo más cercano a dos casillas y '
            'aguanta ahí lo que haga falta. Es la medida contra la que se leen los demás.'
        ),
    ),
    'cryo': dict(
        name='Nevera',
        description=(
            'La purga del circuito de refrigeración, sobre orugas. No hace daño: enfría lo que '
            'tiene a tiro y le dobla el tiempo de cruzar. Vale lo que deja matar a los demás.'
        ),
    ),
    'mortero': dict(
        name='Oruga',
        description=(
            'Un tren de rodaje con un tubo corto encima. Cada seis rondas revienta la casilla '
            'con más bichos y lo que tenga al lado. Arrasa hordas, raspa a un pesado solo.'
        ),
    ),
}

POST_RENAMES = {
    'raso': dict(
        name='Taller del Trípode',
        description=(
            'Donde se monta y se repasa un Trípode. Una parcela, un taller, un autómata: el '
            'terreno es el límite del parque.'
        ),
    ),
    'cryo': dict(
        name='Taller de la Nevera',
        description=(
            'El taller de una Nevera. Bebe agua y luz para mantener el compresor cargado.'
        ),
    ),
    'mortero': dict(
        name='Taller de la Oruga',
        description=(
            'El taller de una Oruga. Caro de levantar y de alimentar: lo que cuesta es la '
            'munición.'
        ),
    ),
}

# ── los tres nuevos ───────────────────────────────────────────────────────────

SCOUT = dict(
    key='zumbador',
    name='Zumbador',
    icon='',
    description=(
        'Dron de prospección con las ópticas al suelo. No pega: da una casilla más de alcance '
        'a todo lo tuyo que tenga en su radio. Ponlo donde se junten dos o tres.'
    ),
    power=Decimal('0'),
    role='scout',
    cadence=1,
    splash=0,
    # Su alcance **es** su radio de observación, no su alcance de tiro. Tres casillas: lo justo
    # para cubrir un rincón del tablero y no medio tablero.
    reach=3,
    deploy_cost=Decimal('45'),
    order=40,
)

ROLLER = dict(
    key='rodillo',
    name='Rodillo',
    icon='',
    description=(
        'Compactadora de obra. Alcance de una casilla, pero machaca todo lo que tiene pegado a '
        'la vez, y es el único que se planta en medio del camino: ahí pasan todos.'
    ),
    power=Decimal('9'),
    role='roller',
    cadence=1,
    splash=0,
    reach=1,
    deploy_cost=Decimal('70'),
    order=50,
)

MENDER = dict(
    key='remachadora',
    name='Remachadora',
    icon='',
    description=(
        'Un brazo articulado que recose la cabeza de puente. Cada cuatro rondas devuelve algo '
        'del terreno que se está escapando, hasta donde estaba al empezar. No mata: alarga.'
    ),
    # Cuatro y medio cada cuatro ticks contra un drenaje de 1,5 por tick y por bicho: le gana a
    # un bicho sentado en el objetivo y pierde contra dos. Eso la deja siendo una prórroga y no
    # un empate infinito, que es lo que tenía que ser.
    power=Decimal('4.5'),
    role='mender',
    cadence=4,
    splash=0,
    reach=1,
    deploy_cost=Decimal('55'),
    order=60,
)

SCOUT_POST = dict(
    key='zumbador',
    name='Taller del Zumbador',
    icon='',
    description=(
        'El taller de un Zumbador. Barato de levantar: es medio chasis y dos rotores. Lo que '
        'cuesta son las ópticas, y esas ya venían con la nave.'
    ),
    kind='soldier',
    produces=None,
    base_build_cost={'money': '190', 'energy': '90'},
    base_upgrade_cost={'money': '240', 'energy': '110'},
    base_upkeep={'energy': '0.06'},
    base_capacity=Decimal('0'),
    base_rate=Decimal('0'),
    level_growth=Decimal('1.35'),
    max_level=10,
    order=38,
)

ROLLER_POST = dict(
    key='rodillo',
    name='Taller del Rodillo',
    icon='',
    description=(
        'El taller de un Rodillo. Toda la chapa que la colonia puede reunir, encima de un '
        'chasis de obra. Come luz y repuestos como si no hubiera mañana.'
    ),
    kind='soldier',
    produces=None,
    base_build_cost={'money': '420', 'energy': '180'},
    base_upgrade_cost={'money': '500', 'energy': '210'},
    base_upkeep={'energy': '0.13'},
    base_capacity=Decimal('0'),
    base_rate=Decimal('0'),
    level_growth=Decimal('1.35'),
    max_level=10,
    order=39,
)

MENDER_POST = dict(
    key='remachadora',
    name='Taller de la Remachadora',
    icon='',
    description=(
        'El taller de una Remachadora. Lo que gasta es material: chapa, remaches y el agua del '
        'circuito de soldadura.'
    ),
    kind='soldier',
    produces=None,
    base_build_cost={'money': '300', 'water': '120', 'energy': '100'},
    base_upgrade_cost={'money': '370', 'water': '150'},
    base_upkeep={'energy': '0.08', 'water': '0.05'},
    base_capacity=Decimal('0'),
    base_rate=Decimal('0'),
    level_growth=Decimal('1.35'),
    max_level=10,
    order=40,
)

NEW = ((SCOUT, SCOUT_POST), (ROLLER, ROLLER_POST), (MENDER, MENDER_POST))


def rebrand(apps, schema_editor):
    SoldierType = apps.get_model('marsform', 'SoldierType')
    BuildingBlueprint = apps.get_model('marsform', 'BuildingBlueprint')

    # Los rebautizados: solo texto, y con `filter().update()` para que una base a la que le
    # falte una de las tres filas no reviente la migración.
    for key, fields in RENAMES.items():
        SoldierType.objects.filter(key=key).update(**fields)
    for key, fields in POST_RENAMES.items():
        BuildingBlueprint.objects.filter(key=key).update(**fields)

    # Los nuevos. `update_or_create` sobre la clave, igual que en 0015: una base que ya los
    # tenga - de un fixture o de un despliegue a medias - se queda con una fila, no con dos.
    for spec, post in NEW:
        kind, _ = SoldierType.objects.update_or_create(key=spec['key'], defaults=spec)
        BuildingBlueprint.objects.update_or_create(
            key=post['key'], defaults=dict(post, soldier_type=kind))


def unbrand(apps, schema_editor):
    """Vuelve a los nombres de antes y se lleva las tres unidades nuevas.

    Los textos que se restauran son los de 0009 y 0015 al pie de la letra, para que bajar y
    volver a subir la migración deje la base como estaba y no en un tercer estado intermedio.
    """
    SoldierType = apps.get_model('marsform', 'SoldierType')
    BuildingBlueprint = apps.get_model('marsform', 'BuildingBlueprint')

    keys = [spec['key'] for spec, _ in NEW]
    BuildingBlueprint.objects.filter(key__in=keys).delete()
    SoldierType.objects.filter(key__in=keys).delete()

    SoldierType.objects.filter(key='raso').update(
        name='Soldado raso',
        description='Infantería básica. Nunca muere: vuelve herido y se recupera en el cuartel.',
    )
    SoldierType.objects.filter(key='cryo').update(
        name='Criotorreta',
        description=(
            'No hace daño: congela a los bichos que tiene a tiro y les dobla el tiempo de '
            'cruzar cada casilla. Vale lo que deja matar a los demás, así que va al principio '
            'del camino.'
        ),
    )
    SoldierType.objects.filter(key='mortero').update(
        name='Mortero',
        description=(
            'Cada seis rondas suelta un pepinazo donde más bichos hay y revienta todo lo que '
            'esté al lado. Arrasa hordas, apenas raspa a un pesado solo. Alcance largo: quiere '
            'estar lejos.'
        ),
    )
    BuildingBlueprint.objects.filter(key='raso').update(
        name='Soldado raso',
        description=(
            'Un soldado y su puesto. Dispara en línea a 2 casillas y no muere nunca: vuelve '
            'herido y se recupera aquí. Subir el nivel le sube el daño y la vida.'
        ),
    )
    BuildingBlueprint.objects.filter(key='cryo').update(
        name='Puesto criogénico',
        description=(
            'El puesto de una criotorreta. Bebe agua y luz para mantener el compresor en marcha.'
        ),
    )
    BuildingBlueprint.objects.filter(key='mortero').update(
        name='Puesto de mortero',
        description=(
            'El puesto de un mortero. Caro de levantar y de alimentar: lo que cuesta es la '
            'munición.'
        ),
    )


class Migration(migrations.Migration):

    dependencies = [
        ('marsform', '0016_levels_and_siege_economy'),
    ]

    operations = [
        migrations.AlterField(
            model_name='soldiertype',
            name='role',
            field=models.CharField(
                choices=[('shooter', 'Tirador'), ('freezer', 'Criogénica'),
                         ('mortar', 'Mortero'), ('scout', 'Explorador'),
                         ('roller', 'Rodillo'), ('mender', 'Remachadora')],
                default='shooter', help_text='Qué hace en el tablero', max_length=12),
        ),
        migrations.RunPython(rebrand, unbrand),
    ]
