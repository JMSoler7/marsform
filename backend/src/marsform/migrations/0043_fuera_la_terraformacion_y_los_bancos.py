"""Fuera los edificios de terraformar y los bancos (#830), devolviendo lo que costaron.

Cada uno se quita y su celda queda libre. Las monedas de construirlo y mejorarlo vuelven a la cartera
y las reservas que pidieran sus mejoras, a su planeta, aunque pasen del techo. También pasa a la
cartera lo que un banco o la subvención tuvieran sin cobrar. La gente que trajeron los umbrales se
queda, y sigue sin ocupar plazas.

La lista y las reglas van escritas aquí, no leídas del catálogo: la migración devuelve lo de ese día.
"""
from decimal import ROUND_HALF_UP, Decimal

from django.db import migrations

RETIRADOS = (
    'calefactor', 'extractor', 'condensador', 'invernadero', 'huerto_exterior',
    'banco', 'recolector', 'almacen')
RESERVAS = ('hielo', 'metales', 'minerales')
# El primer nivel cuya subida pedía reservas.
RESERVAS_DESDE_NIVEL = 6


def _sumar(total, costes, factor=Decimal('1'), claves=('money', *RESERVAS)):
    for clave in claves:
        if clave in (costes or {}):
            total[clave] = total.get(clave, Decimal('0')) + (
                Decimal(str(costes[clave])) * factor).quantize(Decimal('1'), rounding=ROUND_HALF_UP)


def pagado(parcela):
    """Lo que costó llegar a como está, con la obra en marcha: `{'money': …, 'metales': …}`."""
    plano = parcela.blueprint
    niveles = max(parcela.level, parcela.pending_level or 0)
    total = {}
    if niveles < 1:
        return total
    a_medias = parcela.level < 1 and parcela.obra_coste is not None
    _sumar(total, parcela.obra_coste if a_medias else plano.base_build_cost)
    for nivel in range(1, niveles):
        claves = ('money', *RESERVAS) if nivel + 1 >= RESERVAS_DESDE_NIVEL else ('money',)
        _sumar(total, plano.base_upgrade_cost, plano.level_growth ** nivel, claves)
    return total


def retirar(apps, schema_editor):
    Parcel = apps.get_model('marsform', 'Parcel')
    Player = apps.get_model('marsform', 'Player')
    Planeta = apps.get_model('marsform', 'Planeta')
    BuildingBlueprint = apps.get_model('marsform', 'BuildingBlueprint')
    db = schema_editor.connection.alias

    monedas, material = {}, {}
    for parcela in Parcel.objects.using(db).filter(
            blueprint__key__in=RETIRADOS).select_related('blueprint'):
        if parcela.owner_id is not None:
            vuelve = pagado(parcela)
            # Solo el banco guardaba monedas en su celda.
            sin_cobrar = parcela.stored if parcela.blueprint.key == 'banco' else Decimal('0')
            monedas[parcela.owner_id] = (
                monedas.get(parcela.owner_id, Decimal('0'))
                + vuelve.pop('money', Decimal('0')) + sin_cobrar)
            if vuelve and parcela.planeta_id is not None:
                suyo = material.setdefault(parcela.planeta_id, {})
                for clase, cantidad in vuelve.items():
                    suyo[clase] = suyo.get(clase, Decimal('0')) + cantidad
        parcela.blueprint = None
        parcela.attached_to = None
        parcela.level = parcela.pending_level = 0
        parcela.ready_at = parcela.obra_coste = None
        parcela.obra_segundos = 0
        parcela.stored = Decimal('0')
        parcela.save(using=db)

    for player in Player.objects.using(db).all():
        player.money += monedas.get(player.pk, Decimal('0')) + player.stipend
        player.stipend = Decimal('0')
        player.colonos_con_casa = min(
            player.colonos, sum(int(n) for n in (player.gente_de_umbrales or {}).values()))
        player.save(using=db, update_fields=['money', 'stipend', 'colonos_con_casa'])

    for planeta in Planeta.objects.using(db).filter(pk__in=material):
        for clase, cantidad in material[planeta.pk].items():
            setattr(planeta, clase, getattr(planeta, clase) + cantidad)
        planeta.save(using=db, update_fields=list(material[planeta.pk]))

    # El catálogo no borra lo que deja de estar en su fichero.
    BuildingBlueprint.objects.using(db).filter(key__in=RETIRADOS).delete()


class Migration(migrations.Migration):

    dependencies = [('marsform', '0042_player_colonos_con_casa')]

    operations = [migrations.RunPython(retirar, migrations.RunPython.noop)]
