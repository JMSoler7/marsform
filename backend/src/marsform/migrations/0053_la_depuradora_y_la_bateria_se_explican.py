"""Las dos fichas que nadie entendía dicen lo que hacen.

> «Aprovecha para mirar porque no tengo ni idea de para qué sirve la depuradora ni la batería del
> sitio.»

Lo dice el dueño del juego, así que la ficha no está comunicando: son las dos únicas edificaciones
cuyo efecto no se ve en el mapa ni en un contador, y las dos lo decían en su jerga.

**La depuradora** decía «baja un 20 % el consumo de los edificios que tenga pegados». Le faltaba lo
único que hay que saber antes de pagar 1.400 monedas: qué es «pegados» (las ocho casillas de alrededor,
diagonales incluidas — ver `support.adjacent`) y para qué sirve ahorrar caudal (para levantar otro edificio sin conquistar otra celda, que es
la moneda cara de este juego).

**La batería de sitio** hablaba de bombardear «una celda enemiga» y de «ablandarla», que es lenguaje
del tower defence — y la conquista es una obra desde hace cuarenta migraciones. Lo que hace de verdad
es **acortar la obra** de la celda a la que apunta: la defensa de una celda es su trabajo (ver
`operations.work_total`), así que un 20 % menos de defensa es un 20 % menos de obra. Y las tres
cifras que la convierten en una decisión —cuatro horas para el efecto completo, dos celdas de
alcance, 120 monedas por hora de fuego— no estaban.

Solo texto. Es la única pantalla donde el jugador lee la regla **antes** de gastar las monedas.
"""
from django.db import migrations

OLD = {
    'depuradora': ('Baja un 20 % el consumo de los edificios que tenga pegados. Crecer sin '
                   'conquistar.'),
    'bateria': ('Bombardea una celda enemiga a dos de distancia y la ablanda un anillo entero. '
                'Gasta munición mientras dispara.'),
}

NEW = {
    'depuradora': ('Los edificios de las ocho casillas de alrededor consumen un 20 % menos. Es '
                   'caudal que no hay que producir: crecer sin conquistar otra celda.'),
    'bateria': ('Apunta a una celda libre a dos casillas y su obra pide menos trabajo: un 20 % '
                'menos tras cuatro horas de fuego. Cuesta 120 monedas por hora, así que hay que '
                'elegir qué celda lo merece.'),
}


def retell(apps, schema_editor):
    plans = apps.get_model('marsform', 'BuildingBlueprint')
    for key, text in NEW.items():
        plans.objects.filter(key=key).update(description=text)


def untell(apps, schema_editor):
    plans = apps.get_model('marsform', 'BuildingBlueprint')
    for key, text in OLD.items():
        plans.objects.filter(key=key).update(description=text)


class Migration(migrations.Migration):

    dependencies = [
        ('marsform', '0052_el_barrido'),
    ]

    operations = [
        migrations.RunPython(retell, untell),
    ]
