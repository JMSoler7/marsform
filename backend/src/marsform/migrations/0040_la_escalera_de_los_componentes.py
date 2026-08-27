"""La economía pasa a ser **la escalera de los componentes**: uno por chasis.

### Lo que había, y por qué no valía

Un pozo regaba un huerto que alimentaba un banco. Tres eslabones cuyo único final era dinero, con el
orden forzado por el propio consumo y sin una sola decisión dentro: siempre se construían los tres,
siempre en el mismo orden, y a partir de ahí agua y comida no volvían a significar nada.

### Lo que hay ahora

Cada chasis tiene **su componente y su fábrica** (`GAME_COMPONENT_LADDER`), y el taller de un chasis
consume el suyo **y los de todos los anteriores**. Como el consumo sube 1,35 por serie, subir un
Trípode obliga tarde o temprano a ampliar la fábrica de piezas, y montar una Remachadora pide la
cadena entera en pie. Eso convierte «qué construyo ahora» en la pregunta del juego: otro banco, o la
fábrica que deja subir el taller.

    chasis        componente      fábrica                  desbloquea
    ────────────────────────────────────────────────────────────────────
    Trípode       piezas          Fábrica de piezas        abierta (es el de aterrizaje)
    Nevera        refrigerante    Planta de refrigerante   al desenterrar la Nevera
    Oruga         explosivos      Fábrica de explosivos    al desenterrar la Oruga
    Zumbador      ópticas         Taller óptico            al desenterrar el Zumbador
    Rodillo       hidráulica      Planta hidráulica        al desenterrar el Rodillo
    Remachadora   remaches        Forja de remaches        al desenterrar la Remachadora

La electricidad se queda como estaba: la consume todo, y el banco solo consume electricidad — así el
tutorial sigue siendo dos celdas (placa y banco) y no arrastra una fábrica.

### Lo que se borra

El **pozo de hielo** y el **huerto** salen del catálogo, y con ellos los recursos agua y comida. Las
parcelas que tuvieran uno se quedan **vacías**: el edificio ya no existe, y dejar una fila apuntando
a un plano borrado es peor que una parcela libre. El dinero no se devuelve: bajar y subir esta
migración no es una jugada.

Los edificios de apoyo que comían agua o comida pasan a comer electricidad, y tres de ellos pasan a
pedir además un componente que les pega: el silo de cargas quiere explosivos, y la cochera y el
arsenal quieren piezas.
"""

from django.db import migrations

RATE = 4  # decimales con los que se guardan las tasas por segundo


def _rate(per_hour):
    """De «por hora», que es como se piensa, a «por segundo», que es como se guarda."""
    return f'{per_hour / 3600:.4f}'


# ── las fábricas ─────────────────────────────────────────────────────────────
#
# `rate` es lo que produce a nivel 1, por hora. Cuarenta a la hora dan para cuatro talleres de serie
# 1 consumiendo su propio componente (diez cada uno) u ocho consumiéndolo como componente anterior
# (cinco). Sube 1,4 por nivel, un poco por delante del 1,35 del consumo: ampliar la fábrica gana a
# subir el taller, que es lo que hace que ampliarla sea una jugada y no un impuesto.
#
# El consumo de la fábrica es electricidad y, de la segunda en adelante, un poco del componente
# anterior: la cadena de suministro existe pero no ahoga.
FACTORIES = (
    # key, nombre, produce, precio, subida, reloj, orden, descripción, consumo extra
    ('piezas', 'Fábrica de piezas', 'parts', 200, 260, 45, 21,
     'Chapa, tornillería y engranajes. Es lo que mantiene en pie un Trípode, y lo primero que '
     'pide cualquier taller.', None),
    ('refrigerante', 'Planta de refrigerante', 'coolant', 350, 450, 60, 22,
     'Salmuera fría a presión. Sin ella una Nevera es un armario.', 'parts'),
    ('explosivos', 'Fábrica de explosivos', 'blast', 500, 640, 75, 23,
     'Cargas conformadas para abrir suelo. La Oruga las gasta a puñados.', 'coolant'),
    ('opticas', 'Taller óptico', 'optics', 650, 830, 90, 24,
     'Lentes y sensores calibrados. Es lo que hace que un Zumbador vea lo que nadie ve.', 'blast'),
    ('hidraulica', 'Planta hidráulica', 'fluid', 800, 1020, 105, 25,
     'Aceite y pistones para lo que tiene que empujar de verdad. El Rodillo se bebe esto.',
     'optics'),
    ('remaches', 'Forja de remaches', 'rivets', 950, 1210, 120, 26,
     'Remaches en caliente y varilla de soldadura. Con esto la Remachadora arregla lo que el '
     'planeta rompe.', 'fluid'),
)

# ── el consumo de los talleres ───────────────────────────────────────────────
#
# Electricidad como siempre (no se toca: es la que ya estaba medida), más los componentes. El propio
# a diez por hora y los anteriores a cinco: el peso está en el suyo, y la cola de los de antes es lo
# que hace que un taller profundo pida la cadena entera sin que la cadena sea un muro.
OWN = 10.0
BEFORE = 5.0

CHASSIS = (
    ('raso', 'parts', 22.0),
    ('cryo', 'coolant', 34.0),
    ('mortero', 'blast', 40.0),
    ('zumbador', 'optics', 20.0),
    ('rodillo', 'fluid', 52.0),
    ('remachadora', 'rivets', 36.0),
)

# ── el resto del catálogo ────────────────────────────────────────────────────
#
# Lo que comía agua o comida pasa a comer electricidad, y tres piden componente. Por hora.
UPKEEP = {
    'banco': {'energy': 40.0},
    'almacen': {'energy': 20.0},
    'grua': {'energy': 50.0},
    'recolector': {'energy': 50.0},
    'depuradora': {'energy': 60.0},
    'vigia': {'energy': 70.0},
    'bunker': {'energy': 50.0},
    'cochera': {'energy': 50.0, 'parts': 5.0},
    'arsenal': {'energy': 60.0, 'parts': 5.0},
    'cargas': {'energy': 80.0, 'blast': 10.0},
    'bateria': {'energy': 120.0},
}

# Lo que había antes de esto, para que bajar la migración devuelva el catálogo a su sitio. Se guarda
# tal cual estaba en la base de datos, en tasas por segundo.
BEFORE_UPKEEP = {
    'banco': {'food': '0.0083', 'energy': '0.0069'},
    'almacen': {'energy': '0.0056'},
    'grua': {'food': '0.0056', 'energy': '0.0111'},
    'recolector': {'energy': '0.0139'},
    'depuradora': {'energy': '0.0167'},
    'vigia': {'energy': '0.0194'},
    'bunker': {'food': '0.0167'},
    'cochera': {'food': '0.0083', 'energy': '0.0111'},
    'arsenal': {'food': '0.0111', 'energy': '0.0139'},
    'cargas': {'water': '0.0139', 'energy': '0.0222'},
    'bateria': {'energy': '0.0333'},
    'raso': {'energy': '0.0061'},
    'cryo': {'energy': '0.0094'},
    'mortero': {'energy': '0.0111'},
    'zumbador': {'energy': '0.0056'},
    'rodillo': {'energy': '0.0144'},
    'remachadora': {'energy': '0.0100'},
}

# El pozo y el huerto, como estaban, para poder volver a ponerlos.
GONE = (
    ('pozo', 'Pozo de hielo', '💧', 'water',
     'Derrite hielo del subsuelo para sacar agua. Funde hielo con electricidad.',
     {'money': '280'}, {'money': '360'}, {'energy': '0.0083'}, '0.0139', 40, 20),
    ('huerto', 'Huerto', '🌱', 'food',
     'Invernadero hidropónico. Riega con agua y da comida.',
     {'money': '250'}, {'money': '320'}, {'water': '0.0111'}, '0.0125', 75, 30),
)


def climb(apps, schema_editor):
    BuildingBlueprint = apps.get_model('marsform', 'BuildingBlueprint')
    Parcel = apps.get_model('marsform', 'Parcel')

    # 1. Las fábricas. Los números de crecimiento son los de un productor cualquiera: la escalera
    #    del nivel no es lo que esto viene a cambiar.
    for key, name, produces, cost, upgrade, seconds, order, description, extra in FACTORIES:
        upkeep = {'energy': _rate(30.0)}
        if extra:
            upkeep[extra] = _rate(BEFORE)
        BuildingBlueprint.objects.update_or_create(
            key=key,
            defaults={
                'name': name,
                'icon': '',
                'description': description,
                'kind': 'producer',
                'produces': produces,
                'soldier_type': None,
                'base_build_cost': {'money': str(cost)},
                'base_upgrade_cost': {'money': str(upgrade)},
                'base_upkeep': upkeep,
                'base_capacity': '0',
                'base_rate': _rate(40.0),
                'level_growth': '1.600',
                'output_growth': '1.400',
                'unique': False,
                'build_seconds': seconds,
                'max_level': 10,
                'order': order,
            },
        )

    # 2. Los talleres: su electricidad de siempre más la cola de componentes.
    ladder = [resource for _key, resource, _power in CHASSIS]
    for index, (key, resource, power) in enumerate(CHASSIS):
        upkeep = {'energy': _rate(power)}
        for earlier in ladder[:index]:
            upkeep[earlier] = _rate(BEFORE)
        upkeep[resource] = _rate(OWN)
        BuildingBlueprint.objects.filter(key=key).update(base_upkeep=upkeep)

    # 3. El resto del catálogo, sin agua ni comida.
    for key, table in UPKEEP.items():
        BuildingBlueprint.objects.filter(key=key).update(
            base_upkeep={res: _rate(per_hour) for res, per_hour in table.items()})

    # 4. Y fuera el pozo y el huerto. Las parcelas que tuvieran uno quedan vacías.
    doomed = BuildingBlueprint.objects.filter(key__in=('pozo', 'huerto'))
    Parcel.objects.filter(blueprint__in=doomed).update(
        blueprint=None, level=0, pending_level=0, ready_at=None, stored=0)
    doomed.delete()


def descend(apps, schema_editor):
    BuildingBlueprint = apps.get_model('marsform', 'BuildingBlueprint')
    Parcel = apps.get_model('marsform', 'Parcel')

    for key, table in BEFORE_UPKEEP.items():
        BuildingBlueprint.objects.filter(key=key).update(base_upkeep=table)

    for (key, name, icon, produces, description, cost, upgrade, upkeep, rate,
         seconds, order) in GONE:
        BuildingBlueprint.objects.update_or_create(
            key=key,
            defaults={
                'name': name,
                'icon': icon,
                'description': description,
                'kind': 'producer',
                'produces': produces,
                'soldier_type': None,
                'base_build_cost': cost,
                'base_upgrade_cost': upgrade,
                'base_upkeep': upkeep,
                'base_capacity': '0',
                'base_rate': rate,
                'level_growth': '1.600',
                'output_growth': '1.400',
                'unique': False,
                'build_seconds': seconds,
                'max_level': 10,
                'order': order,
            },
        )

    factories = BuildingBlueprint.objects.filter(
        key__in=[key for key, *_ in FACTORIES])
    Parcel.objects.filter(blueprint__in=factories).update(
        blueprint=None, level=0, pending_level=0, ready_at=None, stored=0)
    factories.delete()


class Migration(migrations.Migration):

    dependencies = [
        ('marsform', '0039_el_reloj_de_obra_en_segundos'),
    ]

    operations = [
        migrations.RunPython(climb, descend),
    ]
