from decimal import Decimal

from django.conf import settings
from django.contrib.auth.hashers import make_password
from django.db import migrations, models

DEV_USERNAME = 'admin'
DEV_PASSWORD = 'admin'


def create_dev_superuser(apps, schema_editor):
    """Give a freshly loaded dev database a usable admin account.

    Guarded by DEBUG: a well-known password must never be seeded into a real
    deployment, so with DEBUG off this is a no-op and `make django-create-superuser`
    stays the way in.
    """
    if not settings.DEBUG:
        return

    User = apps.get_model(settings.AUTH_USER_MODEL)
    if User.objects.filter(username=DEV_USERNAME).exists():
        return

    # No Player row on purpose: the views create one on first use, with the current
    # starting balances. Creating it here would freeze whatever the defaults happened
    # to be at this point in migration history.
    User.objects.create(
        username=DEV_USERNAME,
        password=make_password(DEV_PASSWORD),
        is_staff=True,
        is_superuser=True,
        is_active=True,
    )


def delete_dev_superuser(apps, schema_editor):
    User = apps.get_model(settings.AUTH_USER_MODEL)
    User.objects.filter(username=DEV_USERNAME, is_superuser=True).delete()


class Migration(migrations.Migration):

    dependencies = [
        ('marsform', '0004_upkeep_and_origin'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.AddField(
            model_name='player',
            name='stipend',
            field=models.DecimalField(
                decimal_places=2, default=Decimal('0'), max_digits=20,
                help_text='Origin stipend accrued but not yet claimed',
            ),
        ),
        migrations.RunPython(create_dev_superuser, delete_dev_superuser),
    ]
