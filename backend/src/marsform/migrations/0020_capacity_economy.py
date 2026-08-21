"""Los recursos dejan de ser monedas y pasan a ser capacidad.

### Qué había

Cuatro recursos que funcionaban igual: se producían, se acumulaban en un silo, se recolectaban a un
almacén central y se gastaban. Con eso encima había doscientas líneas de simulación de escasez —
existencias por silo, un punto fijo que apagaba los edificios sin suministro, un horizonte de
agotamiento para partir el tick por donde algo se acababa — y una lámpara ámbar en el mapa avisando
de lo que se había parado.

### Qué hay

**Solo el dinero se guarda.** Energía, agua y comida son *caudal*: se producen y se consumen a la
vez, y de ellas solo importa una cosa — si la producción cubre el consumo. Los indicadores enseñan
producción y consumo por hora, y no hay un número absoluto que mirar porque no hay nada que
acumular.

Y la regla que lo hace un juego: **un edificio que no se puede sostener no se puede construir.** En
vez de dejarlo levantar y castigar después apagándolo, no se deja levantar. La misma información
llega antes, sin castigo, y la colonia no puede entrar en déficit nunca — cada edificio que existe
se comprobó antes de existir. De ahí que se vaya toda la maquinaria de escasez: no simulaba un
estado posible.

### Qué cambia en los datos

1. **Los precios pasan a ser solo dinero.** Un precio en agua no significa nada si el agua no se
   guarda. Se convierte uno a uno: lo que costaba 100 de agua pasa a costar 100 monedas más.
2. **Las tasas se redondean a cifras legibles por hora.** Se enseñan por hora, así que 0,4 por
   segundo — «1440 a la hora» — era una cifra elegida para una pantalla que ya no existe.
3. **Los talleres consumen solo energía.** Una máquina no come, y era la incoherencia que quedaba
   anotada como decisión abierta en `docs/automatas.md` §9.1. Con los recursos convertidos en
   caudal, arreglarla dejó de ser un cambio de equilibrio: es la misma comprobación.
4. **El Núcleo produce energía.** El módulo de aterrizaje trae su reactor, y sin eso una colonia
   recién aterrizada no podría sostener ni el taller con el que llega: estaría en déficit desde el
   primer segundo y no podría construir nada. Es el suelo del que sale todo lo demás.
5. **Fuera las columnas de energía, agua y comida del jugador**, y con ellas el mercado de comida:
   vender existencias que no existen no quiere decir nada.
"""

from decimal import Decimal

from django.db import migrations

HOUR = Decimal('3600')


def per_hour(amount):
    """Una tasa por hora, guardada por segundo con la precisión de la columna."""
    return (Decimal(amount) / HOUR).quantize(Decimal('0.0001'))


# Las cifras del juego, escritas **por hora**, que es como se leen en pantalla y como se piensan.
#
# La cadena se sostiene igual que antes — luz para sacar agua, agua para el huerto, comida para el
# banco — y lo que cambia es que ahora cada eslabón es una condición y no una compra: sin margen de
# agua no hay huerto, y no hay forma de tener uno parado.
ECONOMY = {
    'solar':   {'money': 120, 'rate': 60,  'upkeep': {}},
    'pozo':    {'money': 280, 'rate': 50,  'upkeep': {'energy': 30}},
    'huerto':  {'money': 250, 'rate': 45,  'upkeep': {'water': 40}},
    # El banco se queda con su tasa de siempre en monedas por segundo: es lo único que se acumula,
    # su cifra no se enseña por hora, y de ella depende la curva de dinero que mide
    # `manage.py balance`. Cambiarla aquí habría movido el ritmo de la partida entera.
    'banco':   {'money': 700, 'rate': None, 'upkeep': {'food': 30, 'energy': 25}},
}

# Los talleres: solo energía, y más cuanto más pesada es la máquina.
WORKSHOP_POWER = {
    'raso': 22,
    'cryo': 34,
    'mortero': 40,
    'zumbador': 20,
    'rodillo': 52,
    'remachadora': 36,
}


def to_capacity(apps, schema_editor):
    BuildingBlueprint = apps.get_model('marsform', 'BuildingBlueprint')

    for blueprint in BuildingBlueprint.objects.all():
        spec = ECONOMY.get(blueprint.key)
        power = WORKSHOP_POWER.get(blueprint.key)

        if spec is not None:
            blueprint.base_build_cost = {'money': str(spec['money'])}
            blueprint.base_upkeep = {
                key: str(per_hour(value)) for key, value in spec['upkeep'].items()
            }
            if spec['rate'] is not None:
                blueprint.base_rate = per_hour(spec['rate'])
        elif power is not None:
            blueprint.base_upkeep = {'energy': str(per_hour(power))}
        else:
            # Cualquier otra cosa: se dobla el precio a monedas uno a uno y se deja como está.
            blueprint.base_upkeep = {
                key: value for key, value in (blueprint.base_upkeep or {}).items()
                if key == 'energy'
            }

        # Los precios, a monedas. Uno a uno: lo que costaba cien de agua cuesta cien monedas más.
        for field in ('base_build_cost', 'base_upgrade_cost'):
            raw = getattr(blueprint, field) or {}
            total = sum(Decimal(str(v)) for v in raw.values())
            setattr(blueprint, field, {'money': str(total.quantize(Decimal('1')))} if total else {})

        blueprint.save(update_fields=[
            'base_build_cost', 'base_upgrade_cost', 'base_upkeep', 'base_rate'])


def back_to_stock(apps, schema_editor):
    """No se puede volver: los precios en agua y comida se perdieron al fundirlos en monedas.

    Se deja explícito en vez de fingir un reverso. Una migración irreversible que dice que lo es se
    puede planificar; una que finge un reverso que no restaura nada se descubre en producción.
    """
    raise NotImplementedError(
        'los precios en recursos se fundieron en monedas y no se pueden separar')


class Migration(migrations.Migration):

    dependencies = [
        ('marsform', '0019_measured_ladder'),
    ]

    operations = [
        migrations.RemoveField(model_name='player', name='energy'),
        migrations.RemoveField(model_name='player', name='water'),
        migrations.RemoveField(model_name='player', name='food'),
        migrations.RunPython(to_capacity, back_to_stock),
    ]
