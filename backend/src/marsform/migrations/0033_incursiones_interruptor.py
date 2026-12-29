from django.conf import settings
from django.db import migrations, models

from marsform import terrain

# La regla con la que se veía hasta aquí, fija: la de hoy en `motor.niebla` puede cambiar.
VECINAS = 1
ALCANCE_DE_VIGIA = 3


def alrededor(celdas, pasos):
    lado = range(-pasos, pasos + 1)
    return {(x + dx, y + dy) for x, y in celdas for dx in lado for dy in lado}


def guardar_lo_visto(apps, schema_editor):
    """Las incursiones nacen encendidas y ganar terreno deja de despejar: lo que cada partida ya ve
    se apunta, en todos sus planetas."""
    Planeta = apps.get_model('marsform', 'Planeta')
    Parcel = apps.get_model('marsform', 'Parcel')
    x0, y0 = settings.GAME_ORIGIN
    for world in Planeta.objects.filter(partida__con_niebla=True).iterator():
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
        ('marsform', '0032_incursion_zonadeniebla_incursionautomata_and_more'),
    ]

    operations = [
        migrations.AddField(
            model_name='player',
            name='con_incursiones',
            field=models.BooleanField(default=True, help_text='Si la niebla se despeja con incursiones'),
        ),
        migrations.RunPython(guardar_lo_visto, migrations.RunPython.noop),
    ]
