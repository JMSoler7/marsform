"""Los bichos: las castas, sus rasgos, las guarniciones y cuál defiende cada celda.

Vivían en `siege.py`, pero no son solo del asedio: la obra (`operations.py`) lee de aquí qué le va a
pedir cada celda. El asedio también importa de aquí, así que hay una sola copia.
"""

from decimal import Decimal

from .terrain import cell_hash

# Ticks an attacker takes to cross one cell, for the baseline caste. Also the unit of
# everything else here - a soldier fires once per tick. Las demás castas lo escalan; ver CASTES.
ENEMY_SPEED = 2


# ---------------------------------------------------------------- las castas

# Los tres tableros están dibujados a mano y una celda siempre da el mismo, así que se
# aprenden. Lo que no se repite es **lo que sale de ellos**: aquí está la variedad del juego.
#
# Una casta no es un enemigo nuevo con código nuevo. Son tres multiplicadores sobre el mismo
# bicho, y cada uno ataca una costumbre distinta del jugador:
#
# * `health` — cuánta vida le toca de la bolsa de la oleada. Un bruto se lleva la parte de
#   cuatro milicianos, así que llevarlo significa que vienen menos cuerpos.
# * `speed` — ticks en cruzar una casilla. Es el que de verdad duele: un corredor pasa por
#   delante de una torreta la mitad de veces, así que cobertura escasa y repartida - que
#   contra una horda es correcta - contra un enjambre es un colador.
# * `drain` — por cuánto multiplica el terreno que se lleva por cada tick sentado en la
#   cabeza de puente. Un zapador que se cuela cuesta el triple que un miliciano que se cuela,
#   y eso convierte una fuga tolerable en la derrota.
#
# Las claves son las mismas que las del arte del cliente (render/fighters.js: CASTES), que es
# lo que hace que el jugador pueda *ver* lo que viene sin leer un tooltip.
# `bounty` es lo que paga matarlo, en monedas del presupuesto del asedio - ver
# GAME_SIEGE_FUNDS_BASE. Va en cifras absolutas y no derivado de la vida a propósito: la vida de
# una oleada se reparte según la defensa de la celda, así que derivarlo haría que el mismo bicho
# pagara el triple en el anillo 12 y el presupuesto creciera con el anillo en vez de con el
# nivel. Aquí un tanque paga como un tanque en cualquier parte del mapa.
# ---------------------------------------------------------------- los rasgos

# **Una casta con rasgo es una cerradura, y el rasgo dice qué llave la abre.**
#
# Las cinco castas de arriba son tres multiplicadores cada una — vida, velocidad y drenaje — y con
# eso se puede castigar una costumbre del jugador, pero no se puede **pedirle una herramienta**. Y
# eso era el agujero grande del juego, medido: el banco de pruebas dice que un taller de Trípodes de
# nivel 5 llega al anillo 12 y de nivel 10 al 19, y por el camino no hay ni una celda que necesite
# otra cosa que Trípodes. Los otros cinco chasis son decoración: no abren nada, y como el daño de
# sobra no vale nada (ver el bloque de `balance.py`), tampoco suman gran cosa. De ahí sale que
# conquistar sea «sube el taller y pulsa», que es la definición de un paseo.
#
# Un rasgo arregla eso por el otro lado: no hace la celda más dura, la hace **distinta**, y la
# diferencia tiene respuesta concreta. Es la mecánica que sostiene un tower defence entero —el globo
# de plomo pide explosivos, el camuflado pide detección— y aquí las llaves ya existían todas antes
# de que existiera una sola cerradura.
#
# Tres reglas gobiernan los rasgos, y las tres son para que no se conviertan en un muro:
#
# 1. **Ninguno hace invulnerable a nada.** Todos son proporciones —media visión, medio daño, media
#    vida en las crías— así que una celda con rasgo se puede tomar con Trípodes de sobra a cambio de
#    empujar más tarde. La llave la ahorra, no la sustituye.
# 2. **Ninguno trae vida de más.** La ley de `plan_waves` sigue en pie: la defensa de la celda es la
#    vida que viene, y un rasgo solo cambia cómo se reparte y cómo se le pega. El número del informe
#    no miente.
# 3. **Cada uno tiene más de una respuesta.** Un rasgo con una sola llave es un peaje: si no la has
#    encontrado, el juego se para. Con dos o tres, es una decisión.

# El velo: **a un velado no se le acierta bien.** Un disparo que no venga señalado le hace esta
# fracción de su daño; con un Zumbador en el tablero, se lo hace entero — ver `_apply_spotters`,
# que explica por qué el destape es de tablero y no de radio.
#
# Y las otras dos respuestas son las que **no apuntan**: un mortero tira a una casilla y un rodillo
# aplasta lo que le toca, así que a los dos les da igual el velo. Tres llaves para una cerradura.
#
# ### Por qué es un impuesto al daño y no un recorte del alcance
#
# La primera versión decía «no se le puede apuntar de lejos»: solo se le podía disparar desde el
# 45 % del alcance. Es la regla más bonita de las dos —encaja con que el alcance sea todo el juego—
# y está medida y **descartada**, porque tiene un acantilado: una máquina plantada a dos casillas
# del camino no llega a 1,35, así que no puede tocar a un velado *nunca*, y un bicho que no se puede
# matar drena la cabeza de puente hasta que acaba la oleada. El banco de pruebas lo dijo en una
# línea — celdas con velo a 0,0 de control mientras las otras siete guarniciones dejaban 100 — y de
# regalo la curva se volvía no monótona: el nivel 12 perdía celdas que el 11 ganaba, porque la
# colocación caía medio paso más lejos.
#
# Un impuesto al daño no tiene acantilado: escala solo, se puede pagar con niveles si no hay llave,
# y la llave sigue valiendo lo mismo — el Zumbador casi triplica el daño de todo lo que cubre.
VEIL = 'velo'
VEIL_SHARE = Decimal('0.35')

# La coraza: **la mitad del disparo se queda en el blindaje.** Los estallidos —mortero y cargas— y
# el rodillo pasan de largo, que es la misma distinción de siempre: una bala pega en un punto y una
# onda pega en todo.
PLATE = 'coraza'
PLATE_RESIST = Decimal('0.4')

# La prole: **una nodriza se abre en dos crías donde caiga.**
#
# Y no trae vida de más: la vida que le asigna la oleada se reparte entre el cuerpo y las dos crías,
# `1 - 2 × BROOD_SHARE` para el cuerpo. Con un cuarto por cría, medio y medio.
#
# Lo que castiga es matar al final del recorrido: dos crías que nacen a dos casillas del objetivo
# llegan, y una nodriza reventada en la entrada suelta dos crías con todo el camino por delante. La
# respuesta es cobertura por delante y cualquier cosa que pegue a varios a la vez.
#
# Las crías no pagan recompensa. La de la nodriza ya paga por la familia entera; si pagaran, matar
# la misma vida daría más dinero por venir en nodrizas, y el presupuesto del asedio dejaría de
# depender del nivel para depender de la casta que le tocara a la celda.
BROOD = 'prole'
BROOD_COUNT = 2
BROOD_SHARE = Decimal('0.3')
BROOD_CASTE = 'corredor'
BROOD_BODY = Decimal('1') - BROOD_COUNT * BROOD_SHARE


def traits_of(caste):
    """Los rasgos de una casta, como tupla. Vacía si no tiene ninguno."""
    return tuple(CASTES.get(caste, {}).get('traits', ()))


CASTES = {
    'milicia': {'health': Decimal('1'), 'speed': ENEMY_SPEED, 'drain': Decimal('1'),
                'bounty': Decimal('6')},
    'corredor': {'health': Decimal('0.45'), 'speed': 1, 'drain': Decimal('1'),
                 'bounty': Decimal('4')},
    'soldado': {'health': Decimal('1.6'), 'speed': ENEMY_SPEED, 'drain': Decimal('1.2'),
                'bounty': Decimal('9')},
    'bruto': {'health': Decimal('3.6'), 'speed': 3, 'drain': Decimal('1.6'),
              'bounty': Decimal('22')},
    'zapador': {'health': Decimal('0.7'), 'speed': ENEMY_SPEED, 'drain': Decimal('3'),
                'bounty': Decimal('12')},
    # La reina, y solo sale en las celdas guardadas.
    #
    # Doce veces la vida de un miliciano en **un cuerpo**, y ahí está todo el diseño: la vida total
    # de la oleada no cambia —esa es la ley de `plan_waves`— pero repartida así, la mitad de la
    # oleada viene en una sola pieza. Y eso rompe la jugada que funciona en todos los demás
    # tableros, que es repartir cobertura fina a lo largo del camino: contra una reina, veinte
    # máquinas disparando cada una a un bicho distinto no matan a nadie. Hay que apilar fuego.
    #
    # Lenta a propósito, más que el bruto: es el contrapeso. Un cuerpo con la mitad de la oleada
    # dentro y velocidad de corredor no sería un jefe, sería una moneda al aire.
    #
    # Y drena cuatro, que es más que el zapador. Colarse una reina no es perder un trozo de
    # terreno: es perder la celda.
    'reina': {'health': Decimal('12'), 'speed': 5, 'drain': Decimal('4'),
              'bounty': Decimal('55')},

    # ── las tres con rasgo ──────────────────────────────────────────────────
    #
    # Cada una es una casta normal —sus tres multiplicadores— **más una cerradura**. Y las tres van
    # con el multiplicador comedido a propósito: el rasgo ya es lo que las hace difíciles, y una
    # casta que además pegue más fuerte sería dos cambios a la vez y no se podría medir ninguno.

    # El acechador: ligero y corriente, y **no se ve de lejos**.
    'velado': {'health': Decimal('0.9'), 'speed': ENEMY_SPEED, 'drain': Decimal('1'),
               'bounty': Decimal('10'), 'traits': (VEIL,)},
    # El acorazado: lento y con placas. Un cuerpo duro que además se come la mitad de cada bala.
    'acorazado': {'health': Decimal('1.8'), 'speed': 3, 'drain': Decimal('1.3'),
                  'bounty': Decimal('16'), 'traits': (PLATE,)},
    # La nodriza: lleva dos crías dentro, y la mitad de su vida es la de ellas.
    'nodriza': {'health': Decimal('2.4'), 'speed': 3, 'drain': Decimal('1.2'),
                'bounty': Decimal('18'), 'traits': (BROOD,)},
}

# Las guarniciones, escritas a mano igual que los tableros.
#
# Cada oleada es una **bolsa**: una lista de castas que se recorre en círculo para repartir los
# huecos, así que repetir una casta en la bolsa es su peso. Es la representación más simple que
# se puede leer de un tirón - se ve la composición sin calcular nada - y deja el diseño en datos
# en vez de en una fórmula.
#
# Tres bolsas por guarnición, una por oleada, porque la escalada dentro de un asedio es parte
# del diseño: la primera enseña de qué va, la tercera es la que hay que aguantar.
#
# `min_ring` es la puerta. Los dos primeros anillos son siempre Horda por la misma razón que
# son siempre La Serpiente: con un soldado y sin haber visto nunca un bicho no se puede leer
# una guarnición mixta.
#
# ── Y cada guarnición pide una máquina ──────────────────────────────────────
#
# `needs` es el chasis sin el cual **este nido no se puede vaciar**. No es una dificultad más: es una
# puerta, y con ella el mapa deja de ser un solo terreno donde todo se consigue esperando y pasa a
# ser **zonas que se abren al encontrar máquinas**.
#
# La razón por la que hacía falta está en el modelo de la obra: una obra no se puede perder, solo
# tardar, así que sin puertas el anillo 30 es el anillo 1 con siete horas de paciencia. El asedio
# tenía una frontera de verdad —había celdas que no se podían ganar— y al cambiar de modelo se
# perdió. Esto la devuelve, y la devuelve **en forma de contenido** en vez de en forma de muro: lo
# que te para no es un número, es que todavía no has encontrado la Nevera.
#
# Tres reglas la gobiernan:
#
# 1. **La Horda no pide nada**, y no tiene anillo mínimo. Es la guarnición del Trípode, la que
#    enseña el juego, y sigue saliendo en todos los anillos: siempre hay por dónde empujar aunque te
#    falten cuatro chasis. Los puntos blandos son eso.
# 2. **La llave se desentierra antes que la cerradura.** Cada `min_ring` está detrás de la banda de
#    `GAME_CACHE_BANDS` donde cae su máquina, y lo comprueba
#    `TraitTests.test_every_locked_roster_arrives_after_its_key`.
# 3. **La Guardia no pide nada**, aunque sea la más dura. Es la que defiende las celdas con hallazgo
#    —las que *contienen* las llaves— así que ponerle una puerta sería cerrar con llave la caja de
#    las llaves.
ROSTERS = (
    dict(
        key='horda', name='Horda', min_ring=0, needs=None,
        note='Milicia y nada más. Es la que enseña el tablero.',
        waves=(
            ('milicia',),
            ('milicia',),
            ('milicia', 'milicia', 'soldado'),
        ),
    ),
    # La Avanzada llena el hueco de los anillos 3 y 4, y existe por una razón medida: al poner una
    # llave detrás de cada guarnición, las de siempre se fueron hacia fuera y esos dos anillos se
    # quedaron con Horda y nada más — o sea, más fáciles que antes. Y eso mueve una cifra que el
    # diseño fija: `DifficultyTests.test_the_frontier_hardens_fast` exige que un taller de nivel 1 no
    # llegue a la banda del segundo chasis. Ésta es la respuesta: cuerpos más duros, **sin llave**,
    # porque en el anillo 3 la colonia solo tiene Trípodes y una puerta ahí sería un muro.
    dict(
        key='avanzada', name='Avanzada', min_ring=3, needs=None,
        note='Guerreros blindados, y un tanque en la última. Nada raro: solo más aguante del que '
             'un taller recién puesto puede batir.',
        waves=(
            ('milicia', 'soldado'),
            ('soldado', 'milicia'),
            # Con tanque, y no es adorno: es la pieza que hace que un taller de nivel 1 se quede en
            # el anillo 4, que es la cifra que el diseño fija. Medido, sin él llegaba al 5.
            ('soldado', 'soldado', 'bruto'),
        ),
    ),
    dict(
        key='enjambre', name='Enjambre', min_ring=5, needs='freezer',
        note='Corredores: van el doble de rápido, y no hay forma de barrerlos sin frío que los '
             'frene. Pide una Nevera.',
        waves=(
            ('corredor', 'milicia'),
            ('corredor', 'corredor', 'milicia'),
            ('corredor', 'corredor', 'corredor', 'soldado'),
        ),
    ),
    dict(
        key='falange', name='Falange', min_ring=7, needs='mortar',
        note='Cuerpos duros y quitina gruesa tapando la boca del nido. Sin algo que rompa, no se '
             'entra. Pide una Oruga.',
        waves=(
            ('soldado', 'milicia'),
            ('soldado', 'soldado', 'milicia'),
            ('soldado', 'soldado', 'bruto'),
        ),
    ),
    dict(
        key='zapa', name='Zapa', min_ring=9, needs='scout',
        note='Zapadores: cavan por debajo y no se ven venir. Sin ojos, la brigada trabaja a ciegas '
             'y no acaba. Pide un Zumbador.',
        waves=(
            ('zapador', 'corredor'),
            ('zapador', 'corredor', 'corredor'),
            ('zapador', 'zapador', 'corredor', 'soldado'),
        ),
    ),
    dict(
        key='ariete', name='Ariete', min_ring=12, needs='roller',
        note='Brutos: cuerpos enormes que hay que aplastar, y túneles anchos que hay que sellar. '
             'Pide un Rodillo.',
        waves=(
            ('bruto', 'soldado'),
            ('bruto', 'soldado', 'corredor'),
            ('bruto', 'bruto', 'soldado'),
        ),
    ),

    # ── las tres que piden una llave ────────────────────────────────────────
    #
    # Aquí se acababa la lista, y por eso el juego se acababa en el anillo nueve: a partir de ahí
    # todas las celdas traían una de estas cinco guarniciones, y las cinco se contestan con lo
    # mismo. Estas tres piden **algo que no sea otro Trípode**, y sus anillos de entrada están
    # puestos justo detrás de las bandas donde se desentierran sus llaves — ver `GAME_CACHE_BANDS`:
    # el Mortero cae entre el 5 y el 7, el Zumbador entre el 7 y el 9, el Rodillo entre el 10 y el
    # 12. Primero aparece la herramienta en el mapa, después la cerradura en la frontera.
    dict(
        key='velo', name='El Velo', min_ring=10, needs=None,
        note='Velados: no se les puede apuntar de lejos. Pide un Zumbador que los señale, '
             'o algo que no apunte — un Mortero o un Rodillo.',
        waves=(
            ('velado', 'milicia'),
            ('velado', 'velado', 'milicia'),
            ('velado', 'velado', 'soldado', 'corredor'),
        ),
    ),
    dict(
        key='coraza', name='La Coraza', min_ring=12, needs=None,
        note='Placas: la mitad de cada disparo se queda en el blindaje. Los estallidos y el '
             'Rodillo pasan de largo.',
        waves=(
            ('acorazado', 'milicia'),
            ('acorazado', 'soldado'),
            ('acorazado', 'acorazado', 'soldado'),
        ),
    ),
    dict(
        key='prole', name='La Prole', min_ring=14, needs=None,
        note='Nodrizas: cada una se abre en dos crías donde caiga. Mátalas lejos del objetivo, '
             'y mejor con algo que pegue a varios a la vez.',
        waves=(
            ('nodriza', 'milicia'),
            ('nodriza', 'corredor', 'milicia'),
            ('nodriza', 'nodriza', 'corredor'),
        ),
    ),
)

# ── la guardia ───────────────────────────────────────────────────────────────
#
# La guarnición de las celdas que esconden algo, y **no entra en el sorteo**: se asigna. Ver
# `terrain.is_guarded`.
#
# Las dos primeras oleadas son normales a propósito, y no por pereza: la primera es la que se juega
# sin saber nada, y una celda que empieza con la reina no se puede leer. La escalada dentro del
# asedio es la que cuenta la historia — se aguanta, se aguanta, y entonces sale.
#
# La bolsa de la tercera es un sexto de reina, y eso hace lo que hace por cómo `plan_waves` reparte:
# los pesos son la vida de cada casta, así que con `12` contra cinco de `1` la reina se lleva el
# **70 %** de la oleada en un cuerpo. Y como la bolsa es una proporción y no una cifra, la forma se
# conserva a cualquier escala: en el anillo cuatro sale una reina, en el veinte salen tres.
GUARD = dict(
    key='guardia', name='La Guardia', min_ring=0, needs=None,
    note='Escolta, presión, y una reina que trae la mitad de la oleada en un cuerpo.',
    waves=(
        ('milicia', 'soldado'),
        ('soldado', 'corredor', 'corredor'),
        ('reina', 'milicia', 'milicia', 'milicia', 'milicia', 'milicia'),
    ),
)


def _cell_pick(x, y, salt, count):
    """Una elección estable por celda, independiente de las otras elecciones de esa celda.

    `cell_hash` no lleva semilla a propósito - es la función que el cliente recalcula para
    pintar el terreno, y tiene que dar exactamente el mismo número - así que en vez de salarla,
    se la muestrea en otro punto del campo. Dos salt distintos son dos casillas distintas del
    mismo hash, y para repartir entre tres o cinco cosas eso es tan bueno como dos hashes.
    """
    return cell_hash(x + salt, y + salt * 7) % count


def pick_roster(x, y, ring, guarded=False):
    """Qué guarnición defiende esta celda. Determinista y estable para siempre.

    Del hash de la celda, no de la oleada ni del reloj: una celda que te echó vuelve a echarte
    con lo mismo, que es lo que permite volver con otra colocación en vez de con otra suerte.

    Una celda **guardada** no sortea: le toca la Guardia. Y `min_ring` no la filtra, porque el
    primer hallazgo está en el anillo dos y tiene que llevar reina igual que el último — si la
    guarnición del jefe dependiera del anillo, los tres primeros premios del juego serían celdas
    normales con un dibujo distinto.
    """
    if guarded:
        return GUARD
    eligible = [r for r in ROSTERS if ring >= r['min_ring']] or [ROSTERS[0]]
    return eligible[_cell_pick(x, y, 907, len(eligible))]
