"""Las cocheras se amplían: cinco niveles, una plaza cada uno, a ×3 el precio.

> «Quizás deberíamos poder ampliar las cocheras (exponencialmente supongo)?»

**Por qué.** El tope de plazas de una colonia madura dejó de ser una decisión y pasó a ser una pared.
Medida la partida que lo pidió: los seis talleres con **sus ocho cocheras cada uno** —el tope que pone
la geometría—, 58 plazas, y una renta de 201.871 monedas a la hora contra una cochera de 2.200, o sea
cuatro segundos de renta. La geometría era el único freno, y un freno que no se puede empujar con
nada no es una elección: es el final de una escalera.

**Qué compran las plazas de más.** Alcance, no anchura, y por eso ampliarlas es sano. Con esa
brigada, una celda del anillo 40 pide 5,6 h y una del 50, 39 h; doblando las plazas, 2,8 h y 19,5 h.
El tope de frentes (`GAME_OPERATION_FRONTS`) sigue limitando cuántas obras hay abiertas a la vez, así
que las plazas no multiplican las celdas conquistadas: acortan la que estás haciendo. Es la
diferencia entre extenderse y llegar más lejos, y lo que faltaba era lo segundo.

**El precio, a ×3 y no a ×1,8.** La curva de los productores (×1,8) daría un nivel 5 a 23.000
monedas: siete minutos de esa renta, o sea nada. A ×3 la escalera es 2.200 · 6.600 · 19.800 · 59.400 ·
178.200 — el último nivel de **una** cochera es casi una hora de renta, y llenar un taller de ocho
cocheras al tope son 2,1 M, siete horas. Eso ya es un sumidero.

**Y el caudal sube con el nivel** (`output_growth` 1,6 sobre el consumo, que es lo que esta columna
hace en un edificio de apoyo): las plazas se pagan también con lo que de verdad escasea en esta
economía, que no es el dinero.

### Lo que esto rompe, a propósito

`0043` y su prueba `test_a_support_building_still_has_a_single_level` fijaban lo contrario: que los de
apoyo no suben, «porque sus números están calibrados contra cosas concretas… una escalera ahí no es
una mejora, es mover la frontera por la puerta de atrás». Mover esa frontera es **ahora mismo lo que
se quiere**, y con los ojos abiertos: el freno que queda es el tope de frentes y el caudal, no la
aritmética de las ocho casillas. La prueba se queda para los otros nueve.
"""
from django.db import migrations

GARAGE = 'cochera'

NEW = {
    'max_level': 5,
    'base_upgrade_cost': {'money': '2200'},
    'level_growth': '3.000',
}

OLD = {
    'max_level': 1,
    'base_upgrade_cost': {},
    'level_growth': '1.600',
}

CARD_NEW = ('Se pone pegada a un taller y pasa a ser parte de él: cada nivel le da una plaza más '
            '—una máquina más a la vez— y se muda con él. Apilan: ocho casillas alrededor.')
CARD_OLD = ('Se pone pegada a un taller y pasa a ser parte de él: le da una plaza más —una máquina '
            'más a la vez— y se muda con él. Apilan: el tope son las ocho casillas de alrededor.')


def widen(apps, schema_editor):
    apps.get_model('marsform', 'BuildingBlueprint').objects.filter(key=GARAGE).update(
        description=CARD_NEW, **NEW)


def narrow(apps, schema_editor):
    """Y al revés, con las cocheras ampliadas devueltas al nivel 1.

    Sin esto, deshacer la migración dejaría cocheras de nivel 4 en un plano cuyo techo es 1: plazas
    que el jugador pagó y que ninguna pantalla podría volver a explicar.
    """
    apps.get_model('marsform', 'Parcel').objects.filter(
        blueprint__key=GARAGE, level__gt=1).update(level=1)
    apps.get_model('marsform', 'BuildingBlueprint').objects.filter(key=GARAGE).update(
        description=CARD_OLD, **OLD)


class Migration(migrations.Migration):

    dependencies = [
        ('marsform', '0053_la_depuradora_y_la_bateria_se_explican'),
    ]

    operations = [
        migrations.RunPython(widen, narrow),
    ]
