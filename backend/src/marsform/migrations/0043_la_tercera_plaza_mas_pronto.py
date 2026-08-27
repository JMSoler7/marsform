"""La tercera plaza del Trípode baja del nivel 5 al 3, y la cuarta del 15 al 12.

### Por qué

Se midió la primera hora de una colonia con un robot (`tests_hour.py`) y salió esto: sesenta celdas
conquistadas, cuarenta placas solares, diecisiete bancos… y **el taller en serie 3 desde el
minuto diez**. La progresión de la primera hora era horizontal: más terreno, más ladrillo, la
misma máquina.

Las plazas son lo único que cambia el ritmo de verdad —dos máquinas en una obra la acaban en la
mitad de tiempo, y tres abren un segundo frente— y estaban en el nivel 5, o sea a cuatro ascensos
del tutorial. El tour acaba enseñando el primer ascenso, así que a dos ascensos de ahí tiene que
haber algo que se note: **la tercera plaza**. La cuarta baja al 12 por la misma razón, para que
el tramo medio no se quede sin hito.

No cambia el techo —el Trípode sigue llegando a cuatro plazas— ni la escalera del precio. Lo que
cambia es **cuándo** llega la primera de esas dos, que es lo que decide si la primera hora se siente
como progresar o como rellenar celdas.

### Cómo se mueve

Se mueven **solo las plazas de esos dos niveles**, dejando el resto de la ficha donde está. La
primera versión de esta migración reescribía la tabla entera y se llevó por delante el hito del
nivel 1 —`{'slots': 2}`, las dos plazas de salida del Trípode— porque era una entrada que *solo*
tenía plazas. Un Trípode con una sola plaza rompe el tutorial en su cuarto paso, así que la lección
se queda escrita aquí: **mover una cosa no es reescribir la tabla**.
"""

from django.db import migrations

# De qué nivel a qué nivel. El resto de cada entrada —alcance, objetivos— no se toca.
MOVES = (('5', '3'), ('15', '12'))


def sooner(apps, schema_editor):
    _shift(apps, MOVES)


def later(apps, schema_editor):
    _shift(apps, tuple((dst, src) for src, dst in MOVES))


def _shift(apps, moves):
    SoldierType = apps.get_model('marsform', 'SoldierType')
    raso = SoldierType.objects.filter(key='raso').first()
    if raso is None:
        return
    table = {level: dict(gains) for level, gains in (raso.milestones or {}).items()}
    for src, dst in moves:
        gains = table.get(src)
        if not gains or 'slots' not in gains:
            continue
        slots = gains.pop('slots')
        if not gains:
            table.pop(src)
        table.setdefault(dst, {})['slots'] = slots
    raso.milestones = table
    raso.save(update_fields=['milestones'])


class Migration(migrations.Migration):

    dependencies = [
        ('marsform', '0042_el_ejemplo_del_coste'),
    ]

    operations = [
        migrations.RunPython(sooner, later),
    ]
