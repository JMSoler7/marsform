from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [('marsform', '0041_fuera_el_interruptor_de_incursiones')]

    operations = [
        migrations.AddField(
            model_name='player',
            name='colonos_con_casa',
            field=models.PositiveIntegerField(
                default=0,
                help_text='De los colonos, los que no ocupan plaza: los que trajo la terraformación'),
        ),
    ]
