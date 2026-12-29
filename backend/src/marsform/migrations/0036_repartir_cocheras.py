"""Las cocheras dejan de dar autómatas y pasan a dar una mejora (#704).

Cada cochera de un taller pasa a ser una mejora, con el nivel que tenía y sin repetir, las de más
nivel primero. Las que sobran se quitan devolviendo lo que costaron, y su celda queda libre. Las que
no son de ningún taller se quedan como están. A quien le cambia algo se le deja un aviso.

Las cifras van escritas aquí, no leídas del catálogo: la migración reparte lo que había ese día.
"""
from decimal import ROUND_HALF_UP, Decimal

from django.db import migrations

ORDEN = ['blindaje', 'cadencia', 'doble', 'recarga', 'carga']
SOLO_TRIPODE = ('cadencia', 'doble')
# Los niveles de taller que daban una tercera máquina y ya no la dan.
PIERDEN_PLAZA = {'rodillo': 16, 'remachadora': 17}


def _monedas(costes, factor=Decimal('1')):
    return (Decimal(str((costes or {}).get('money', 0))) * factor).quantize(
        Decimal('1'), rounding=ROUND_HALF_UP)


def pagado(cochera):
    """Las monedas que costó llegar a como está, con la obra en marcha."""
    plano = cochera.blueprint
    niveles = max(cochera.level, cochera.pending_level or 0)
    if niveles < 1:
        return Decimal('0')
    total = _monedas(plano.base_build_cost)
    if cochera.level < 1 and cochera.obra_coste is not None:
        total = _monedas(cochera.obra_coste)
    return total + sum(
        (_monedas(plano.base_upgrade_cost, plano.level_growth ** nivel)
         for nivel in range(1, niveles)), Decimal('0'))


def repartir(apps, schema_editor):
    Parcel = apps.get_model('marsform', 'Parcel')
    Player = apps.get_model('marsform', 'Player')
    db = schema_editor.connection.alias

    cocheras = Parcel.objects.using(db).filter(blueprint__key='cochera').select_related(
        'blueprint', 'attached_to__blueprint')
    por_taller, avisos = {}, {}
    for cochera in cocheras.order_by('x', 'y', 'pk'):
        if cochera.owner_id is None:
            continue
        avisos.setdefault(cochera.owner_id, {'quitadas': 0, 'devuelto': Decimal('0')})
        taller = cochera.attached_to
        if taller is not None and taller.blueprint_id is not None:
            por_taller.setdefault(taller.pk, []).append(cochera)

    for suyas in por_taller.values():
        chasis = suyas[0].attached_to.blueprint.key
        libres = [m for m in ORDEN if chasis == 'raso' or m not in SOLO_TRIPODE]
        suyas.sort(key=lambda c: (-c.level, -(c.pending_level or 0), c.x, c.y))
        for cochera, mejora in zip(suyas, libres):
            cochera.mejora = mejora
            cochera.save(using=db, update_fields=['mejora'])
        for cochera in suyas[len(libres):]:
            aviso = avisos[cochera.owner_id]
            aviso['quitadas'] += 1
            aviso['devuelto'] += pagado(cochera)
            cochera.blueprint = None
            cochera.attached_to = None
            cochera.level = cochera.pending_level = 0
            cochera.ready_at = cochera.obra_coste = None
            cochera.obra_segundos = 0
            cochera.stored = Decimal('0')
            cochera.save(using=db)

    for chasis, nivel in PIERDEN_PLAZA.items():
        for owner in Parcel.objects.using(db).filter(
                blueprint__key=chasis, level__gte=nivel, owner__isnull=False,
        ).values_list('owner_id', flat=True):
            avisos.setdefault(owner, {'quitadas': 0, 'devuelto': Decimal('0')})

    for player in Player.objects.using(db).filter(pk__in=avisos):
        aviso = avisos[player.pk]
        player.money += aviso['devuelto']
        player.aviso_cocheras = {
            'quitadas': aviso['quitadas'], 'devuelto': str(aviso['devuelto'])}
        player.save(using=db, update_fields=['money', 'aviso_cocheras'])


class Migration(migrations.Migration):

    dependencies = [('marsform', '0035_mejoras_de_cochera')]

    operations = [migrations.RunPython(repartir, migrations.RunPython.noop)]
