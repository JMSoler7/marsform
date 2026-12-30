from django.conf import settings
from django.db import migrations

from marsform import terrain

# La regla con la que veían las partidas que tenían apagadas las incursiones, fija aquí.
VECINAS = 1
ALCANCE_DE_VIGIA = 3


def alrededor(celdas, pasos):
    lado = range(-pasos, pasos + 1)
    return {(x + dx, y + dy) for x, y in celdas for dx in lado for dy in lado}


def guardar_lo_visto(apps, schema_editor):
    """Quedan solo las incursiones: a quien las tenía apagadas se le apunta como visto todo lo que
    veía, en todos sus planetas. Cambiar de forma no tapa nunca nada."""
    Planeta = apps.get_model('marsform', 'Planeta')
    Parcel = apps.get_model('marsform', 'Parcel')
    x0, y0 = settings.GAME_ORIGIN
    worlds = Planeta.objects.filter(partida__con_niebla=True, partida__con_incursiones=False)
    for world in worlds.iterator():
        rows = {(p.x, p.y): p for p in Parcel.objects.filter(planeta=world).select_related('blueprint')}
        own = [p for p in rows.values() if p.owner_id == world.partida_id]
        towers = [
            (p.x, p.y) for p in own
            if p.blueprint_id and p.blueprint.key == 'vigia' and p.level >= 1]
        seen = (
            alrededor([(x0, y0), (x0, y0 + 1), *((p.x, p.y) for p in own)], VECINAS)
            | alrededor(towers, ALCANCE_DE_VIGIA))
        seen = {(x, y) for x, y in seen if terrain.in_world(x, y, world.cuerpo)}
        Parcel.objects.filter(
            pk__in=[p.pk for cell, p in rows.items() if cell in seen]).update(reconocida=True)
        Parcel.objects.bulk_create([
            Parcel(planeta=world, x=x, y=y, reconocida=True) for x, y in sorted(seen - set(rows))])


class Migration(migrations.Migration):

    dependencies = [
        ('marsform', '0040_conquistas_a_pie'),
    ]

    operations = [
        migrations.RunPython(guardar_lo_visto, migrations.RunPython.noop),
        migrations.RemoveField(model_name='player', name='con_incursiones'),
    ]
