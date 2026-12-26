from django.db import migrations, models


class Migration(migrations.Migration):
    """Se quita la faena (decisión #320): lo trabajado se queda como suelo madurado."""

    dependencies = [
        ('marsform', '0023_remove_exploracion_soldier'),
    ]

    operations = [
        migrations.RenameField(model_name='parcel', old_name='faenas', new_name='madurado'),
        migrations.AlterField(
            model_name='parcel',
            name='madurado',
            field=models.PositiveSmallIntegerField(default=0, help_text='Los pasos que ha madurado su suelo. Ver `motor.terraformacion`'),
        ),
        migrations.RemoveField(model_name='planeta', name='faena_lista_en'),
        migrations.AddField(
            model_name='planeta',
            name='suelo_desde',
            field=models.DateTimeField(blank=True, null=True),
        ),
    ]
