"""El dinero deja de sobrar: la escalera de los productores paga lo que cuesta.

### Lo que se midió

La sospecha, dicha por quien juega: «tengo la sensación de que con unos cuantos bancos te sobrará
dinero». Y sobra, pero la causa no es que los bancos renten mucho: es que **no hay nada que valga la
pena comprar**. Medido con los números de antes, para un banco:

    poner otro banco        700 monedas por 720/h de renta   →  se paga en 0,97 h
    subir uno de 1 a 2    1.440 monedas por  288/h más       →  se paga en 5,0  h   (5x peor)
    subir uno de 9 a 10  61.848 monedas por 4.250/h más      →  se paga en 14,6 h  (15x peor)

O sea: la escalera de los productores era una trampa que además **empeoraba con cada nivel**, porque
el precio subía a 1,6 y la producción a 1,4. Un jugador que hiciera la cuenta una vez no volvía a
subir un productor nunca, y el dinero se le acumulaba sin destino. La 0045 arregló la mitad —el
consumo, o sea la eficiencia por caudal— y dejó intacta la mitad que se nota: la renta por moneda.

### Lo que se cambia, y por qué esos números

Tres curvas y un precio de entrada, solo en los **productores**:

    producción  1,4  → 1,75      «que a cambio la ganancia de recursos sea superior»
    precio      1,6  → 1,8       «que el coste de subir sea algo más exponencial»
    consumo     1,18 → 1,25      un nivel sigue comprando eficiencia, pero no gratis
    primer ascenso  × 0,55       el escalón de entrada, que es el que se compara con «pon otro»

La clave es que el precio suba **un pelo más** que la producción (1,8 contra 1,75) en vez de mucho
más (1,6 contra 1,4). Con eso el tiempo en que un nivel se paga a sí mismo se queda **plano**:

    subir de 1 a 2     891 monedas por   540/h más   →  1,7 h   (contra 5,0 h)
    subir de 5 a 6   9.353 monedas por 5.065/h más   →  1,8 h
    subir de 9 a 10 98.187 monedas por 47.500/h más  →  2,1 h   (contra 14,6 h)

El recorte del primer ascenso es lo que baja la escalera entera: `cost_at` la escala desde ahí, así
que multiplicar ese número por 0,55 mueve los diez niveles a la vez. Sin él la curva ya era plana
—3,0 h arriba y abajo— pero se quedaba en el triple de lo que cuesta expandirse, y con un triple de
diferencia el jugador que hace la cuenta una vez sigue sin subir nada nunca. Con la mitad de
diferencia la decisión es de verdad: expandirse rinde antes, subir no pide terreno.

Y las tres cosas que se pedían salen de ahí:

* **Expandirse sigue siendo lo barato**: un edificio nuevo se paga en una hora y un nivel en dos. La
  celda no cuesta monedas, cuesta obra y terreno — así que conquistar sigue siendo el primer impulso.
* **Subir compensa**: dos horas a cualquier altura. Nunca es una trampa, y es lo único que crece sin
  pedir terreno, que es lo que importa cuando la frontera está lejos.
* **El dinero no sobra**: el precio del siguiente nivel es siempre del orden de dos horas de la renta
  que da, así que hay dónde meterlo mientras quede escalera — y hay ocho productores con diez
  niveles cada uno.

Los talleres no se tocan. Un taller es único, así que su escalera no compite con «pon otro»; su
precio y su curva de potencia son otra conversación (ver `models.BuildingBlueprint.level_growth`).
"""
from decimal import Decimal

from django.db import migrations

OLD = {'output': Decimal('1.4'), 'price': Decimal('1.6'), 'upkeep': Decimal('1.18'),
       'entry': Decimal('1') / Decimal('0.55')}
NEW = {'output': Decimal('1.75'), 'price': Decimal('1.8'), 'upkeep': Decimal('1.25'),
       'entry': Decimal('0.55')}


def apply(numbers):
    def run(apps, schema_editor):
        producers = apps.get_model('marsform', 'BuildingBlueprint').objects.filter(kind='producer')
        producers.update(
            output_growth=numbers['output'],
            level_growth=numbers['price'],
            upkeep_growth=numbers['upkeep'],
        )
        # El primer ascenso, uno a uno: es un diccionario de recursos y cada productor tiene el
        # suyo. Se redondea a decenas porque un precio de juego es una cifra que se lee, no un
        # resultado de multiplicar — 891 se lee peor que 890 y no cambia nada.
        for blueprint in producers:
            price = blueprint.base_upgrade_cost or {}
            blueprint.base_upgrade_cost = {
                resource: str(int((Decimal(str(amount)) * numbers['entry'] / 10).quantize(
                    Decimal('1')) * 10))
                for resource, amount in price.items()
            }
            blueprint.save(update_fields=['base_upgrade_cost'])
    return run


class Migration(migrations.Migration):

    dependencies = [
        ('marsform', '0049_un_planeta_por_partida'),
    ]

    operations = [
        migrations.RunPython(apply(NEW), apply(OLD)),
    ]
