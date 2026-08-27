"""The battle for a cell: land a foothold and hold it.

Conquering by defending sounds backwards, so here is the fiction that makes it fit. You
put down a foothold in the middle of the cell and the garrison counterattacks in waves.
Hold enough of the ground through all of them and it is yours.

Five rules shape the whole thing.

**The server simulates, the client animates.** A wave is resolved here in one pass and
returned as a frame-by-frame log the browser plays back. There is exactly one
implementation of combat, so there is nothing to keep in sync - no second physics engine
in JavaScript quietly disagreeing about a rounding step. The cost is that you cannot
retarget mid-wave; the decisions happen between waves, which is where a tower defence
keeps them anyway.

**Nothing ends abruptly.** There is no base to blow up. Attackers that reach the foothold
grind down your *control* of the cell, and every wave always plays out. You are never
knocked out mid-fight - you just end up holding too little ground to claim the place, and
the damage you dealt stays behind for the next attempt.

**Range is the whole skill.** Attackers only strike what is next to them, while soldiers
shoot further. A soldier placed off the route never takes a hit; one parked on the route
gets mauled. So the game is reading the board and covering the ways in.

**The board is a design, not a roll.** There are three hand-drawn arenas - see boards.py -
and a cell always gets the same one. Difficulty does *not* come from the arena any more: it
comes from what walks out of it. A player who has learned the three circuits still has to
read the wave.

**Deterministic.** Same cell, same board, same route, forever: it is all derived from the
cell's coordinates. No dice anywhere, so a plan that worked is a plan, not luck.
"""

import math
from decimal import ROUND_DOWN, ROUND_HALF_UP, Decimal

from django.conf import settings

from . import support
from .boards import ARCHETYPES, VAULT, parse_template
from .terrain import cell_hash, cell_ring

ZERO = Decimal('0')
STEP = Decimal('0.1')

# Waves are always three, and each carries a bigger share of the force than the last.
WAVE_SHARES = (Decimal('0.2'), Decimal('0.32'), Decimal('0.48'))

# How a wave's strength is split between how many attackers come and how tough each one is.
#
# This is the most important number here. Soldiers only shoot two cells, so at most a
# couple of dozen of them can ever cover one spot - which puts a hard ceiling on damage per
# tick no matter how big the army is. Pour a wave's strength into a few enormous attackers
# and cells stop being winnable at any price. Split it into a horde instead and the answer
# becomes "bring more soldiers and spread them out", which is a real answer.
#
# So attacker count and attacker health both grow as the square root of the wave's
# strength: numbers rise to keep them killable, toughness rises to keep the horde countable.
HEALTH_SPLIT = Decimal('2')
MIN_PER_WAVE = 3
# Past this the frames get heavy and the board unreadable, so extra strength goes into
# health instead. That is also the wall that makes the far frontier want better soldiers
# rather than more of the same.
MAX_PER_WAVE = 32

# Ticks a wave takes to walk in, however many are in it. Fixed rather than a gap per
# attacker, so a horde arrives as a horde instead of a queue an hour long.
SPAWN_WINDOW = 40

# Ticks an attacker takes to cross one cell, for the baseline caste. Also the unit of
# everything else here - a soldier fires once per tick. Las demás castas lo escalan; ver CASTES.
ENEMY_SPEED = 2

# Hard stop on a wave, for the case where the player has nothing that can shoot: without
# it the attackers would sit on the foothold forever and the log would never close.
MAX_WAVE_TICKS = 160

MIN_ENEMY_HEALTH = Decimal('6')

# El frío de una criogénica: cuántos ticks aguanta después de salir de su alcance, y por cuánto
# multiplica el tiempo que un bicho tarda en cruzar una casilla.
#
# Que persista unos ticks es lo que hace que la unidad valga la pena: si el efecto muriera al
# salir del alcance, una criogénica solo serviría dentro de su propio cuadro y no habría razón
# para pensar dónde ponerla. Con estela, colocarla al principio del recorrido ralentiza el resto
# del camino, que es la decisión interesante.
CHILL_TICKS = 3
CHILL_FACTOR = 2

# Los dos son solo el **punto de partida**: una nevera con taller subido trae su propio factor y
# su propia estela en `chill_factor` y `chill_ticks`, que es la forma que tiene esa unidad de
# mejorar - no pega, así que subirle el daño no significaría nada. Ver `SoldierType.abilities_at`.

# Cuánto alcance regala un explorador a lo que tiene dentro de su radio.
#
# Uno, y no dos. Una casilla de alcance es enorme en este tablero: el área que cubre un tirador
# pasa de nueve casillas a veinticinco, así que un explorador bien puesto vale más que la unidad
# que se deja en casa por llevarlo. Con dos, dejaría de haber decisión.
SPOT_BONUS = 1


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

# Suelo de vida por bicho, para que repartir entre muchos corredores no acabe en atacantes de
# una décima que mueren de mirarlos.
MIN_CASTE_HEALTH = Decimal('2')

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


# ---------------------------------------------------------------- the arena

def neighbours(x, y, width, height):
    """Four-way only. Diagonal moves through the corner of a rock read as cheating when
    you are trying to work out where a route goes."""
    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        nx, ny = x + dx, y + dy
        if 0 <= nx < width and 0 <= ny < height:
            yield nx, ny


def distance_field(board, rubble):
    """Steps from every open cell to the foothold, by breadth-first search.

    Attackers walk downhill on this, which is what makes rubble matter: it does not slow
    them down, it moves where they will be.
    """
    width, height = board['width'], board['height']
    start = tuple(board['centre'])
    field = {start: 0}
    queue = [start]
    head = 0
    while head < len(queue):
        x, y = queue[head]
        head += 1
        for cell in neighbours(x, y, width, height):
            if cell in field or cell in rubble:
                continue
            field[cell] = field[(x, y)] + 1
            queue.append(cell)
    return field


# Los primeros anillos son siempre La Serpiente.
#
# No es una concesión, es el diseño: una colonia aterriza con *un* soldado, y Las Pinzas
# tiene dos entradas. Un hombre no puede cubrir dos arcos, así que ese tablero es
# matemáticamente imposible para el ejército de apertura - lo comprobó la suite entera al
# cambiar los tableros, con la apertura pasando de ganar cuatro celdas a perderlas.
#
# Así que las arenas se desbloquean empujando la frontera: los dos primeros anillos enseñan
# las reglas en el tablero que las enseña, y a partir de ahí aparecen las tres.
LEARNING_RINGS = 2


def pick_archetype(x, y, guarded=False):
    """Qué arena le toca a una celda. Estable para siempre: el jugador puede aprenderla.

    Una celda guardada juega en La Bóveda, siempre, y también en los anillos de aprendizaje: si el
    primer hallazgo cayera en La Serpiente, la única celda del juego que tiene que sentirse distinta
    se jugaría en el tablero que el jugador acaba de aprender.
    """
    if guarded:
        return VAULT
    if cell_ring(x, y) <= LEARNING_RINGS:
        return ARCHETYPES[0]
    return ARCHETYPES[cell_hash(x, y) % len(ARCHETYPES)]


def build_board(x, y, guarded=False):
    """La arena de una celda.

    Ya no se genera: se elige entre las cuatro dibujadas a mano. La dificultad de la celda no
    está aquí - está en la fuerza que `plan_waves` saca de su defensa - y eso es
    deliberado. Un tablero que cambia con el anillo obliga a leer un laberinto nuevo cada
    vez y nunca llegas a dominar ninguno; unos pocos tableros fijos se aprenden, y entonces la
    pregunta interesante pasa a ser qué viene dentro de la oleada.

    Tres entran en el sorteo y la cuarta se asigna: **una celda guardada juega en La Bóveda**. Es la
    excepción que confirma la regla — el jugador puede aprenderse las cuatro, y saber de antemano
    cuál le toca es parte de decidir si va.
    """
    archetype = pick_archetype(x, y, guarded)
    board = parse_template(archetype['rows'])
    board['ring'] = cell_ring(x, y)
    board['archetype'] = archetype['key']
    board['archetype_name'] = archetype['name']

    rubble = {tuple(cell) for cell in board['rubble']}
    # La ruta viaja con el tablero. Sale de información pública, el jugador tiene que leerla
    # para decidir dónde plantarse, y mandarla es mejor que un segundo buscador de caminos en
    # el navegador que podría discrepar en silencio de este.
    board['paths'] = walked_paths(board, rubble)
    # El conjunto sigue viajando: es lo que define la franja de peligro y la miniatura del
    # informe, y derivarlo dos veces en el cliente daría dos versiones de la misma verdad.
    board['route'] = sorted({tuple(cell) for path in board['paths'] for cell in path})
    board['route'] = [list(cell) for cell in board['route']]
    # Y la ruta como polilínea, que es por donde caminan los bichos. El conjunto de casillas se
    # queda porque todavía decide dónde **no** se puede plantar; ver `placeable`.
    board['track'] = [track_of(path) for path in board['paths']]
    return board


def track_of(path):
    """Un recorrido de casillas, convertido en **polilínea de puntos**.

    El punto de una casilla es su centro, y el sistema de coordenadas es el mismo que el de las
    casillas: la casilla (i, j) ocupa [i, i+1) × [j, j+1) y su centro es (i+½, j+½). Así una
    posición continua y una casilla se miden en las mismas unidades y «alcance 3» sigue queriendo
    decir tres casillas.

    Los pasos son ortogonales —`neighbours` no da diagonales— así que **cada segmento mide
    exactamente 1**, y la distancia recorrida por un bicho es su índice a lo largo de la lista. Eso
    es lo que hace que el movimiento continuo salga casi gratis: no hay longitudes de arco que
    acumular.
    """
    return [[x + 0.5, y + 0.5] for x, y in (tuple(cell) for cell in path)]


def tracks_of(board):
    """Las polilíneas de un tablero, una por entrada.

    Se leen del tablero si están, y si no se derivan. La derivación no es comodidad: los asedios
    que estaban en marcha antes de esto tienen su tablero **congelado** en la base de datos sin
    `track`, y `_replay_wave` los vuelve a simular. Sin este respaldo, una partida a medias se
    rompería al cargar.
    """
    if board.get('track'):
        return [[list(point) for point in line] for line in board['track']]
    paths = board.get('paths')
    if not paths:
        rubble = {tuple(cell) for cell in board.get('rubble', [])}
        paths = walked_paths(board, rubble)
    return [track_of(path) for path in paths]


def walked_paths(board, rubble):
    """El recorrido de cada entrada hasta el objetivo, **en orden**.

    En orden y no como conjunto porque el cliente dibuja el camino como una curva, y para
    curvar hace falta saber por dónde va: con un conjunto de casillas solo se puede pintar
    cuadrados, que es exactamente lo que hacía que el tablero se viera cuadriculado.
    """
    field = distance_field(board, rubble)
    paths = []
    for entry in board['entries']:
        x, y = entry
        walk = [[x, y]]
        for _ in range(board['width'] * board['height']):
            step = _downhill(x, y, board['width'], board['height'], field, rubble)
            if step is None:
                break
            x, y = step
            walk.append([x, y])
        paths.append(walk)
    return paths


def walked_cells(board, rubble):
    """Every cell an attacker steps on, walking downhill from each entrance."""
    return {tuple(cell) for path in walked_paths(board, rubble) for cell in path}


# ---------------------------------------------------------------- the attackers

# Aquí vivía `enemy_power(ring)`: cuánto «pegaba» un atacante, creciendo con el anillo. Se
# calculaba, se guardaba en cada bicho y viajaba en la grabación y en el informe — y **no hacía
# nada**. Un atacante no golpea a un autómata: no tiene vida que quitarle. Lo único que hace un
# bicho es drenar terreno cuando llega a la cabeza de puente, y eso lo decide `GAME_SIEGE_DRAIN`
# por el `drain` de su casta.
#
# Era un resto del diseño en el que los soldados tenían puntos de vida, y sobrevivió a ese diseño
# escondido en un campo que nadie leía. Se ha ido antes de tocar la geometría, porque balancear
# contra un número que no existe es la forma más callada de perder el tiempo.


def wave_shape(strength):
    """How many attackers a wave's strength buys, and how tough each one is.

    Both grow as the square root of the strength, for the reason spelled out at
    HEALTH_SPLIT: a wave has to stay killable by an army that can only concentrate so much
    fire on one place at a time.
    """
    count = int((strength / HEALTH_SPLIT).sqrt().to_integral_value(rounding=ROUND_HALF_UP))
    count = max(MIN_PER_WAVE, min(MAX_PER_WAVE, count))
    return count, max(MIN_ENEMY_HEALTH, strength / count)


def plan_waves(defence, ring, entries, x=0, y=0, guarded=False):
    """The whole attacking force, wave by wave.

    Its total health is the cell's defence turned into something you can shoot at, so the
    number on the map stays the one measure of how hard a cell is. Las castas **no lo
    cambian**: reparten esa misma bolsa de vida de otra forma. Un ariete de 40 de defensa y una
    horda de 40 de defensa traen exactamente 40 de vida que disparar; lo que cambia es en
    cuántos cuerpos viene, a qué velocidad y lo que cuesta que se cuele uno. Por eso el número
    del poste sigue siendo honesto aunque el enemigo sea otro.

    Y eso vale también para las celdas guardadas. Un jefe **no trae más vida**: trae la misma
    repartida de la peor forma posible —el 70 % de la última oleada en un cuerpo— así que la
    dificultad que el informe promete sigue siendo verdad. Subirle la defensa habría sido más fácil
    y habría sido mentira: una celda con el doble de defensa no es un jefe, es una celda tres
    anillos más lejos, y encima habría podido dejar un chasis fuera de alcance.
    """
    total = Decimal(defence) * settings.GAME_SIEGE_PRESSURE
    roster = pick_roster(x, y, ring, guarded)
    waves = []
    identifier = 0

    for index, share in enumerate(WAVE_SHARES):
        count, _ = wave_shape(total * share)
        bag = roster['waves'][min(index, len(roster['waves']) - 1)]
        # La bolsa se recorre en círculo, y arranca en un punto que depende de la celda y de la
        # oleada: dos celdas con la misma guarnición no ponen al bruto en el mismo hueco, así
        # que no llegan en el mismo orden. Sigue siendo determinista.
        offset = (_cell_pick(x, y, 911, len(bag)) + index) % len(bag)
        castes = [bag[(slot + offset) % len(bag)] for slot in range(count)]

        # El reparto de la vida es proporcional a los multiplicadores presentes, así que el
        # total de la oleada se conserva sea cual sea la mezcla.
        weights = [CASTES[caste]['health'] for caste in castes]
        budget = total * share
        weight_sum = sum(weights, ZERO)

        wave = []
        for slot, caste in enumerate(castes):
            spec = CASTES[caste]
            health = max(MIN_CASTE_HEALTH, budget * spec['health'] / weight_sum)
            wave.append({
                'id': identifier,
                'caste': caste,
                # La vida **entera** de la ranura, crías incluidas. Es lo que hace que la cifra del
                # informe siga siendo la defensa de la celda: una nodriza no trae vida de más, la
                # trae repartida, y el reparto lo hace el motor con `BROOD_BODY`.
                'health': str(health.quantize(STEP, rounding=ROUND_HALF_UP)),
                # Los rasgos viajan con el bicho y no se buscan por casta al simular: un asedio
                # guardado antes de que existieran no trae ninguno, y así una partida a medias
                # sigue jugándose con las reglas con las que empezó.
                'traits': list(spec.get('traits', ())),
                'speed': spec['speed'],
                'drain': str(spec['drain']),
                'bounty': str(spec['bounty']),
                # Round-robin across the entrances, so more ways in means fighting on more
                # sides at once rather than a longer queue at one.
                'entry': slot % max(1, len(entries)),
                'delay': slot * SPAWN_WINDOW // count,
            })
            identifier += 1
        waves.append(wave)
    return waves


def force_summary(waves):
    """What the briefing shows: how many are coming and how much health they carry."""
    return [
        {
            'attackers': len(wave),
            'health': str(sum((Decimal(e['health']) for e in wave), ZERO)
                          .quantize(STEP, rounding=ROUND_HALF_UP)),
            # Qué castas vienen y cuántas de cada una, en el orden en el que salen. Es lo que
            # convierte «viene una oleada» en una decisión de colocación.
            'castes': [
                {'caste': caste, 'count': sum(1 for e in wave if e.get('caste') == caste)}
                for caste in dict.fromkeys(e.get('caste', 'milicia') for e in wave)
            ],
            # Lo que paga la oleada si se limpia entera, sin la prima de cierre. Es la mitad de
            # la aritmética que el jugador necesita para decidir si se guarda dinero.
            'bounty': str(sum((Decimal(e.get('bounty', '0')) for e in wave), ZERO)),
        }
        for wave in waves
    ]


# ---------------------------------------------------------------- the fight

# Los roles que sí pueden plantarse en el camino. Hoy solo el rodillo.
#
# La prohibición general sigue en pie y por el mismo motivo: un autómata en medio de la ruta no
# frena a nadie - `_downhill` solo mira los escombros - así que ocupar el camino era pedir
# cobertura gratis a cambio de nada, y el motor lo premiaba sin querer. El rodillo es la
# excepción **porque su alcance es 1**: ahí fuera no llega a nada, y en el camino golpea todo lo
# que le pasa por el lado pero de uno en uno. Se paga en riesgo lo que se gana en posición.
ON_ROUTE_ROLES = frozenset({'roller'})


def standable(board, x, y):
    """Si la casilla existe y está libre de obra: dentro del tablero, ni objetivo ni estructura.

    Separado de `placeable` porque quien valida un despliegue todavía no sabe **qué** va a
    plantar cuando comprueba esto - el rol sale del autómata elegido, y elegirlo es el paso
    siguiente - y estas tres son las que no dependen del rol.
    """
    if not (0 <= x < board['width'] and 0 <= y < board['height']):
        return False
    if [x, y] == board['centre']:
        return False
    return [x, y] not in board.get('rubble', [])


def placeable(board, x, y, role=None):
    """Si se puede plantar un autómata de este rol en esta casilla.

    Fuera del tablero, encima de una estructura o en el objetivo, nunca. Sobre el camino, solo
    los roles de `ON_ROUTE_ROLES`; para todo lo demás el camino **se cubre desde fuera**, que es
    de lo que va el juego.

    Ésta es la versión por casillas y se queda para lo que razona por casillas: el jugador simulado
    de `balance.py` y el dibujo de la arena. Lo que valida un despliegue de verdad es
    `spot_trouble`, que mide en continuo.
    """
    if not standable(board, x, y):
        return False
    if role in ON_ROUTE_ROLES:
        return True
    return [x, y] not in board.get('route', [])


# ── la colocación libre ──────────────────────────────────────────────────────
#
# Un autómata ya no ocupa una casilla: ocupa un punto, y el cliente lo engancha a octavos de casilla
# para que se sienta libre sin dejar de ser una cifra corta. Lo que impide que se apilen no es la
# rejilla, son estas dos medidas.

# Medio ancho del camino. Un punto más cerca de la polilínea que esto **está en el camino**, y ahí
# solo se plantan los roles de `ON_ROUTE_ROLES`. Medio, porque el camino pasa por el centro de las
# casillas que recorre y ocupa la casilla entera: la equivalencia exacta de la regla de antes.
TRACK_HALF = 0.5

# Separación mínima entre dos máquinas, de centro a centro. Es lo que se pedía: poder ponerlas muy
# juntas, con un límite. Y el límite se dibuja, porque un tope invisible es un error del servidor
# esperando a pasar.
#
# **0,8 y no 0,7**, y el número lo puso el dibujo. Con 0,7 dos máquinas en el mínimo legal se
# solapaban casi del todo en pantalla —un autómata ocupa 0,78 de casilla de ancho— y eso no se lee
# como «apretadas», se lee como una encima de otra. Con 0,8 se tocan y se distinguen, que es la
# imagen que la regla quiere producir.
FOOTPRINT = 0.8


def _to_segment(px, py, ax, ay, bx, by):
    """Distancia de un punto al segmento AB."""
    dx, dy = bx - ax, by - ay
    span = dx * dx + dy * dy
    if span <= 0:
        return distance(px, py, ax, ay)
    t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / span))
    return distance(px, py, ax + dx * t, ay + dy * t)


def track_distance(board, x, y):
    """A qué distancia del camino está un punto, en casillas.

    Es la medida que sustituye a «esta casilla es ruta»: con posiciones continuas, estar en el camino
    es estar a menos de `TRACK_HALF` de la polilínea.
    """
    best = float('inf')
    for line in tracks_of(board):
        if len(line) == 1:
            best = min(best, distance(x, y, line[0][0], line[0][1]))
            continue
        for index in range(len(line) - 1):
            here, there = line[index], line[index + 1]
            best = min(best, _to_segment(x, y, here[0], here[1], there[0], there[1]))
    return best


def spot_trouble(board, x, y, role=None, taken=()):
    """Qué impide plantar aquí, o None si no impide nada.

    Devuelve el motivo y no un booleano porque cada «no» tiene su frase, y una colocación rechazada
    sin explicación en un tablero donde ya se puede pulsar en cualquier punto es un misterio.

    `taken` son las posiciones ya ocupadas, para la separación mínima.
    """
    if not (0 <= x <= board['width'] and 0 <= y <= board['height']):
        return 'Eso está fuera del tablero'

    cell = [int(x), int(y)]
    if cell == board['centre']:
        return 'Ahí está tu cabeza de puente'
    if cell in board.get('rubble', []):
        return 'Ahí hay roca'

    far = track_distance(board, x, y)
    if role in ON_ROUTE_ROLES:
        if far > TRACK_HALF:
            return 'Éste va en el camino: por ahí pasan todos'
    elif far <= TRACK_HALF:
        return 'Encima del camino no: se cubre desde fuera'

    for other in taken:
        if distance(x, y, float(other[0]), float(other[1])) < FOOTPRINT:
            return 'Demasiado pegado a otro autómata'
    return None


def distance(ax, ay, bx, by):
    """Distancia en línea recta, en casillas. **Es la del combate.**

    Antes el combate medía en Chebyshev —el máximo de las dos diferencias, o sea un cuadrado— y eso
    tenía una consecuencia que nadie había mirado: **daba igual a qué distancia del camino te
    pusieras**. Un cuadrado de lado `2R+1` cubre `2R+1` casillas de camino tanto desde distancia 1
    como desde distancia R, así que acercarse no compraba nada y alejarse no costaba nada.
    Con un círculo, `2√(r²−d²)`: acercarse cubre más y alejarse cubre menos, y ahí aparece una
    decisión que el asedio no tenía.

    Chebyshev sigue existiendo para lo que sí es de casillas — quién es vecino de quién en el mapa
    del mundo, y qué casilla del tablero se puede pisar.
    """
    return math.hypot(ax - bx, ay - by)


def chebyshev(ax, ay, bx, by):
    """Distancia de rey: el máximo de las dos diferencias, o sea un cuadrado.

    **Ya no es la distancia del combate** — lo es `distance`, que mide en línea recta. Ésta se queda
    para lo que de verdad razona por casillas: elegir huecos en las pruebas, y la vecindad en el mapa
    del mundo, donde una celda vecina es una celda vecina y la diagonal cuenta igual.
    """
    return max(abs(ax - bx), abs(ay - by))


def _fighter(unit):
    """Un soldado listo para simular: como llega, con el daño en Decimal y en el sitio exacto.

    Llega en texto porque el diccionario se guarda en JSON cuando el soldado entra en caliente
    - ver `SiegeUnit.to_fighter` - y la conversión se hace aquí, una vez, en vez de en cada
    resta de vida.

    La posición que llega **es** el punto, en las mismas unidades que las de los bichos: la casilla
    (i, j) ocupa [i, i+1) y su centro es (i+½, j+½). Aquí se sumaba medio para convertir una casilla
    en su centro, y se cayó solo cuando las unidades pasaron a guardarse en continuo.
    """
    return {
        **unit,
        'x': float(unit['x']),
        'y': float(unit['y']),
        'power': Decimal(unit['power']),
        'base_reach': unit['reach'],
    }


def _spot_of(unit):
    """Cuánto alcance regala este explorador. `SPOT_BONUS` si su taller no dice otra cosa."""
    return int(Decimal(unit.get('spot', SPOT_BONUS)))


def _apply_spotters(fighters):
    """Reparte el alcance que regalan los exploradores.

    Se recalcula desde `base_reach` en cada pasada y no se suma sobre el alcance de ahora, que es
    la forma de que dos exploradores no apilen el bonus y de que llamarlo dos veces - pasa, cada
    vez que entra un refuerzo - dé el mismo resultado que llamarlo una.

    Las unidades no se mueven, así que esto no es trabajo por tick: solo cuando la lista cambia.
    """
    scouts = [f for f in fighters if f.get('role') == 'scout']
    # **El velo se levanta para todo el tablero, y el alcance sigue siendo de radio.** Dos reglas
    # para la misma máquina, y la diferencia entre ellas se midió:
    #
    # Con el destape por radio —solo veía a los velados quien estuviera dentro del círculo del
    # explorador— la llave **empeoraba la pelea**. La razón es la colocación: un plantel competente
    # se reparte a lo largo del camino (ver `balance.competent_spots`), así que un explorador de
    # radio 3 cubre a una máquina de las tres, y a cambio se ha gastado un tercio del fuego. El
    # banco de pruebas lo dijo sin ambigüedad: celdas del Velo que un plantel de tiradores dejaba
    # en 91 y 100 de control caían a 0 al cambiar un tirador por el Zumbador.
    #
    # Una llave que empeora la cerradura no es una llave. Y la que funciona es además la que se
    # explica en una línea: **un Zumbador en el tablero destapa la oleada entera.** Es lo que hace
    # un explorador — dice dónde están, y eso no tiene radio, tiene radio *el alcance que presta*.
    sighted = bool(scouts)
    for fighter in fighters:
        fighter['sighted'] = sighted
        base = float(fighter['base_reach'])
        # Un explorador no le presta alcance a una alambrada: el alambre enfría lo que lo pisa, y
        # «lo que lo pisa» es su casilla y ninguna más. Un alambre con radio sería otra cosa.
        if fighter.get('role') in ('scout', 'wire'):
            fighter['reach'] = base
            continue
        # El mejor de los que lo cubren, no la suma: dos exploradores no apilan, pero uno de
        # taller subido presta más que uno recién montado.
        gift = max(
            (_spot_of(scout) for scout in scouts
             if distance(fighter['x'], fighter['y'],
                         scout['x'], scout['y']) <= float(scout['base_reach'])),
            default=0,
        )
        fighter['reach'] = float(base) + float(gift)


def _bite(enemy, power, direct=True, sighted=False):
    """Le quita vida a un bicho, con sus rasgos puestos.

    `direct` es la distinción que gobierna las dos corazas: **una bala pega en un punto y una onda
    pega en todo lo que tiene alrededor**, así que las placas paran lo primero y no lo segundo, y a
    un velado no se le puede fallar con algo que no le apuntaba. Un disparo de tirador es directo;
    un estallido de mortero, una carga de demolición y el peso de un rodillo no lo son.

    `sighted` es si hay un explorador en el tablero. Solo importa contra el velo, y lo pone
    `_apply_spotters` una vez por reparto y no una vez por disparo.

    Está aquí y no repartido por las cinco ramas de `simulate_wave` porque un sitio donde se resta
    vida sin pasar por esto es un rasgo que no se aplica, y eso no se ve leyendo: se descubre
    balanceando contra una regla que no existe.
    """
    if direct:
        traits = enemy.get('traits', ())
        if PLATE in traits:
            power = power * (Decimal('1') - PLATE_RESIST)
        if VEIL in traits and not sighted:
            power = power * VEIL_SHARE
    enemy['health'] -= power


def _brood_of(parent, first_id):
    """Las crías de una nodriza, en el punto donde ha caído.

    Nacen con la parte de la vida que la oleada le asignó a la nodriza y que su cuerpo no llevaba
    —ver `BROOD_SHARE`— y **en su carril y su punto del recorrido**, que es lo que hace que matarla
    pronto o tarde sea una decisión y no un detalle.
    """
    spec = CASTES[BROOD_CASTE]
    return [
        {
            'id': first_id + n,
            'lane': parent['lane'], 'at': parent['at'],
            'x': parent['x'], 'y': parent['y'],
            'health': parent['born'] * BROOD_SHARE,
            'born': parent['born'] * BROOD_SHARE,
            'speed': int(spec['speed']), 'chill': 0, 'chill_factor': Decimal('1'),
            'caste': BROOD_CASTE, 'drain': spec['drain'],
            # Sin recompensa: la de la nodriza paga por la familia. Ver `BROOD`.
            'bounty': ZERO,
            'traits': (),
        }
        for n in range(BROOD_COUNT)
    ]


def simulate_wave(board, wave, units, control, joins=(), ceiling=None, charges=(),
                  wires=()):
    """Play one wave out and return every tick of it.

    Los soldados disparan y los atacantes caminan. Nada más: **un atacante no pega a un
    soldado**, porque un soldado no tiene vida que quitarle. Lo único en juego es el control
    del terreno, que se drena cuando alguien llega al objetivo.

    Eso convierte el asedio en un tower defence limpio - torretas contra una carrera - y
    elimina de paso el efecto raro que tenía la regla anterior: un soldado plantado en el
    camino era un tapón que frenaba la oleada, y ahora ni se puede plantar ahí.

    `joins` son los refuerzos que entran **en caliente**, cada uno con el tick en el que se
    plantó: `[{'tick': n, 'unit': {...}}]`. Es lo que hace posible desplegar a mitad de oleada
    sin romper nada de lo anterior - la oleada sigue siendo una función pura de sus argumentos,
    así que rehacerla con un refuerzo más da los mismos ticks hasta el refuerzo y otros después.
    Ver `Siege.joins`.
    """
    # Las polilíneas por las que caminan los bichos, una por entrada. Aquí se calculaba el campo
    # de distancias y cada bicho daba un paso de casilla cuesta abajo en cada tick suyo; ahora la
    # ruta ya viene resuelta y lo único que avanza es **cuánto ha recorrido**.
    tracks = tracks_of(board)
    if not tracks:
        tracks = [[[c + 0.5 for c in board['centre']]]]

    pending = [dict(spec) for spec in wave]
    active = []
    # Las alambradas entran como combatientes desde el tick cero: no se despliegan a mitad de
    # oleada, se dejan puestas antes. Con id negativo para que no puedan chocar con el de una
    # unidad, que es lo que los fotogramas usan para decir quién ha disparado a quién.
    fighters = [_fighter(unit) for unit in units] + [
        {
            'id': -(index + 1), 'x': int(wire[0]) + 0.5, 'y': int(wire[1]) + 0.5,
            'role': 'wire', 'power': ZERO, 'reach': 0, 'base_reach': 0,
            'cadence': 1, 'splash': 0, 'targets': 1,
            'chill_factor': support.WIRE_FACTOR, 'chill_ticks': support.WIRE_TICKS,
        }
        for index, wire in enumerate(wires)
    ]
    _apply_spotters(fighters)
    reinforcements = sorted(
        ({'tick': int(j['tick']), 'unit': j['unit']} for j in joins),
        key=lambda j: j['tick'],
    )
    # Las cargas de demolición: una explosión en un tick y una casilla. Entran por la misma puerta
    # que los refuerzos — un apunte con su tick y la oleada rehecha desde ahí — porque son la misma
    # clase de cosa: un suceso que el jugador provoca a mitad de grabación. Ver `Siege.blasts`.
    demolitions = sorted(
        ({'tick': int(c['tick']), 'x': int(c['x']) + 0.5, 'y': int(c['y']) + 0.5,
          'power': Decimal(str(c['power'])), 'splash': int(c.get('splash', 1))}
         for c in charges),
        key=lambda c: c['tick'],
    )
    control = Decimal(control)
    # El siguiente identificador libre, para las crías. Las nodrizas fabrican bichos a mitad de
    # oleada y los fotogramas hablan por identificador — quién ha disparado a quién — así que una
    # cría con el número de otro bicho haría que el cliente pintara el trazador contra el objetivo
    # equivocado. Se cuenta desde el máximo de la oleada y no desde su longitud: los identificadores
    # son globales al asedio, no al bolsillo de esta oleada.
    next_id = max((int(spec['id']) for spec in wave), default=0) + 1
    # El tope del remache: hasta donde estaba al empezar el asedio, que con un búnker no es cien.
    # Ver `Siege.ceiling`.
    limit = Decimal(settings.GAME_SIEGE_CONTROL if ceiling is None else ceiling)
    leaked = ZERO
    earned = ZERO
    frames = []

    for tick in range(MAX_WAVE_TICKS):
        # Los refuerzos entran al principio de su tick, así que disparan ya en ese mismo tick.
        joined = False
        while reinforcements and reinforcements[0]['tick'] <= tick:
            fighters.append(_fighter(reinforcements.pop(0)['unit']))
            joined = True
        # Un refuerzo cambia el reparto de alcance: si el que entra es un explorador, sube el de
        # los que ya estaban, y si entra dentro del radio de uno, sube el suyo.
        if joined:
            _apply_spotters(fighters)
        for spec in [s for s in pending if s['delay'] <= tick]:
            pending.remove(spec)
            lane = min(int(spec['entry']), len(tracks) - 1)
            track = tracks[lane]
            traits = tuple(spec.get('traits') or ())
            born = Decimal(spec['health'])
            active.append({
                'id': spec['id'],
                # Por dónde va: el carril y cuánto lleva recorrido de él, en casillas. La posición
                # se deriva de esos dos, y es lo único que hace falta para moverse por una ruta
                # fija — ni campo de distancias, ni contador de casilla.
                'lane': lane,
                'at': 0.0,
                'x': track[0][0],
                'y': track[0][1],
                # Lo que lleva el cuerpo. Una nodriza solo trae la mitad encima: la otra mitad
                # son sus crías, y salen cuando el cuerpo cae. Ver `BROOD_BODY`.
                'health': born * BROOD_BODY if BROOD in traits else born,
                # La vida que la oleada le asignó, que no es la que le queda: es de aquí de donde
                # salen las crías, y hay que recordarla porque al morir la otra es cero o menos.
                'born': born,
                'traits': traits,
                'speed': int(spec['speed']),
                'chill': 0,
                # Por cuánto le multiplica el tiempo de cruzar la nevera que lo tocó. Viaja en el
                # bicho y no en la nevera porque el frío persiste unos ticks después de salir del
                # alcance, así que cuando se aplica la nevera ya puede no estar mirándolo.
                'chill_factor': Decimal('1'),
                # Sieges started before las castas existían no traen ninguna de las dos, así
                # que el miliciano es el que rellena: una partida a medias no se rompe.
                'caste': spec.get('caste', 'milicia'),
                'drain': Decimal(spec.get('drain', '1')),
                # Lo que paga matarlo. Viaja con el bicho y no se busca en la especificación al
                # morir, porque el frame solo lleva ids y la lista de vivos es la única que
                # sabe quién era quién.
                'bounty': Decimal(spec.get('bounty', '0')),
            })

        shots = []
        blasts = []
        chilled = []
        mends = []

        # Las cargas, antes de que disparen las máquinas: lo que revienta una carga ya no hay que
        # matarlo otra vez, y así el tick de la explosión se lee como la explosión y no como una
        # ronda de tiros con una bomba encima.
        while demolitions and demolitions[0]['tick'] <= tick:
            charge = demolitions.pop(0)
            blasts.append([charge['x'], charge['y']])
            for enemy in active:
                if distance(charge['x'], charge['y'],
                            enemy['x'], enemy['y']) <= float(charge['splash']):
                    # Onda, no bala: las placas no la paran. Y no hace falta ver al bicho para que
                    # le pille la explosión, así que un velado tampoco se salva.
                    _bite(enemy, charge['power'], direct=False)
        for unit in fighters:
            role = unit.get('role', 'shooter')

            if role == 'scout':
                # No hace nada por su cuenta: lo suyo ya está repartido en `_apply_spotters`.
                # Existe en el tablero para ocupar una casilla y costar presupuesto.
                continue

            if role == 'mender':
                # Recose la cabeza de puente. Es la única unidad que empuja el marcador hacia
                # arriba, y por eso tiene tope: nunca por encima del control con el que empezó
                # el asedio, o remachar sería ganar terreno en vez de no perderlo. Y «el que
                # empezó» es del asedio y no la constante del juego: con un búnker son 125.
                if tick % unit.get('cadence', 1) != 0:
                    continue
                room = limit - control
                if room <= ZERO:
                    continue
                control += min(room, unit['power'])
                mends.append(unit['id'])
                continue

            if role == 'roller':
                # Aplasta **todo** lo que tiene pegado, no al más cercano. Es lo que hace que
                # valga plantarse en el camino: por ahí pasan de uno en uno, pero pasan todos.
                crushed = [
                    enemy for enemy in active
                    if distance(unit['x'], unit['y'], enemy['x'], enemy['y']) <= float(unit['reach'])
                ]
                for enemy in crushed:
                    # Peso y no disparo: pasa las placas, y no apunta a nadie, así que el velo
                    # tampoco le dice nada. Es la tercera llave del velo y la segunda de la coraza.
                    _bite(enemy, unit['power'], direct=False)
                shots.extend([unit['id'], enemy['id']] for enemy in crushed)
                continue

            if role in ('freezer', 'wire'):
                # Aura, no disparo: enfría a todo lo que tiene a tiro. No hace daño a nadie,
                # y por eso su valor es exactamente cuántos disparos ajenos habilita.
                #
                # El frío se queda con **el más fuerte** de los que lo alcanzan, no con el último
                # que pasó por el bucle: con dos neveras de talleres distintos, el orden de la
                # lista decidiría el efecto, y eso es una regla invisible.
                ticks = int(Decimal(unit.get('chill_ticks', CHILL_TICKS)))
                factor = Decimal(unit.get('chill_factor', CHILL_FACTOR))
                for enemy in active:
                    if distance(unit['x'], unit['y'], enemy['x'], enemy['y']) <= float(unit['reach']):
                        enemy['chill'] = max(enemy['chill'], ticks)
                        enemy['chill_factor'] = max(enemy['chill_factor'], factor)
                        chilled.append(enemy['id'])
                continue

            if role == 'mortar':
                if tick % unit.get('cadence', 1) != 0:
                    continue
                # Una bomba no apunta a nadie: cae en una casilla y revienta lo que haya alrededor,
                # así que ni el velo ni las placas le dicen nada. Es lo que hace del Mortero la
                # llave que abre las dos cerraduras a la vez.
                target = _best_blast(active, unit)
                if target is None:
                    continue
                bx, by = target
                blasts.append([bx, by])
                for enemy in active:
                    if distance(bx, by, enemy['x'], enemy['y']) <= float(unit.get('splash', 0)):
                        _bite(enemy, unit['power'], direct=False)
                continue

            # A los `targets` más cercanos, no solo al primero. Un solo objetivo era el único
            # caso posible antes de la escalera de hitos; ahora un trípode de nivel 10 reparte su
            # disparo entre dos bichos, que es un salto que se nota mucho más que otro tramo de
            # daño y no rompe nada: pega lo mismo a cada uno, así que su valor sube cuando hay
            # cola y no cuando hay un pesado solo.
            for target in _nearest(active, unit['x'], unit['y'], unit['reach'],
                                   int(unit.get('targets', 1))):
                _bite(target, unit['power'], sighted=bool(unit.get('sighted')))
                shots.append([unit['id'], target['id']])

        killed = [e for e in active if e['health'] <= 0]
        active = [e for e in active if e['health'] > 0]
        # Lo que pagan las bajas de este tick. Viaja en el frame además de en el total, para que
        # el cliente pueda hacer volar la cifra donde ha caído el bicho: sin eso el presupuesto
        # sube solo y el jugador no relaciona el número con lo que acaba de hacer.
        bounty = sum((Decimal(e.get('bounty', '0')) for e in killed), ZERO)
        earned += bounty

        # **Las crías.** Salen de la nodriza que acaba de caer, en su sitio y con su parte de la
        # vida, y entran en la lista de vivos antes de que se dibuje el fotograma: el cliente las
        # ve nacer en el mismo tick en el que muere la madre, que es lo que hace que se lea como
        # «se ha abierto» y no como «han aparecido dos bichos de la nada».
        for parent in killed:
            if BROOD not in parent.get('traits', ()):
                continue
            active.extend(_brood_of(parent, next_id))
            next_id += BROOD_COUNT

        for enemy in active:
            track = tracks[enemy['lane']]
            end = len(track) - 1
            if enemy['at'] >= end:
                # On the foothold: no base to destroy, just ground slipping away. The bite
                # is flat, not the attacker's damage - see GAME_SIEGE_DRAIN for why.
                bite = min(control, settings.GAME_SIEGE_DRAIN * enemy['drain'])
                control -= bite
                leaked += bite
                continue

            # **Una fracción de casilla por tick**, y no una casilla cada N ticks. Un bicho de
            # velocidad 2 avanza media casilla por tick y llega en los mismos ticks que antes; lo
            # que cambia es que ahora existen las posiciones intermedias, así que se ve andar en
            # vez de dar saltos. Y el frío deja de necesitar redondeos: divide el paso.
            factor = float(enemy['chill_factor']) if enemy['chill'] > 0 else 1.0
            enemy['at'] = min(end, enemy['at'] + 1.0 / (enemy['speed'] * factor))
            enemy['x'], enemy['y'] = _point_at(track, enemy['at'])

        for enemy in active:
            if enemy['chill'] > 0:
                enemy['chill'] -= 1

        # Los soldados no se mueven ni reciben daño, así que sus posiciones viajan una sola
        # vez con el estado del asedio y el frame solo lleva lo que cambia: los atacantes.
        frames.append({
            't': tick,
            'control': str(control.quantize(STEP, rounding=ROUND_DOWN)),
            'enemies': [
                {'i': e['id'], 'x': round(e['x'], 2), 'y': round(e['y'], 2), 'k': e['caste'],
                 'h': str(e['health'].quantize(STEP, rounding=ROUND_DOWN))}
                for e in active
            ],
            'shots': shots,
            'killed': [e['id'] for e in killed],
            # Quién va enfriado y dónde han caído las bombas, para que el cliente los dibuje.
            'chilled': sorted(set(chilled)),
            'blasts': blasts,
            # Quién ha remachado este tick, para que el cliente le saque las chispas. El
            # control ya viaja en el frame, pero un número que sube sin nada que lo explique se
            # lee como un fallo del marcador.
            'mends': mends,
            'bounty': str(bounty),
        })

        if not pending and not active:
            break

    return {
        'frames': frames,
        'control': control.quantize(STEP, rounding=ROUND_DOWN),
        'leaked': leaked.quantize(STEP, rounding=ROUND_DOWN),
        'earned': earned,
        'cleared': not pending and not active,
        # What is still standing when the tick cap runs out, so an overrun wave is not
        # quietly reported as a clean sweep.
        'survivors': len(active) + len(pending),
    }


def _point_at(track, at):
    """El punto de la polilínea a `at` casillas del principio.

    Los segmentos miden 1, así que la parte entera es el índice y la fracción es lo que falta por
    recorrer del segmento siguiente. Sin acumular longitudes de arco: eso es el regalo de que los
    pasos sean ortogonales.
    """
    end = len(track) - 1
    if at <= 0:
        return track[0][0], track[0][1]
    if at >= end:
        return track[end][0], track[end][1]
    index = int(at)
    slack = at - index
    here, there = track[index], track[index + 1]
    return (here[0] + (there[0] - here[0]) * slack,
            here[1] + (there[1] - here[1]) * slack)


def _best_blast(active, unit):
    """Dónde tira el mortero: la casilla ocupada por un bicho que pilla a más bichos.

    Determinista, y es una decisión de diseño, no una limitación. Todo el simulador está escrito
    sin dados - «mismo plan, mismo resultado, siempre» es lo que separa una plantilla de un
    sorteo - así que un mortero que cayera al azar rompería esa promesa y convertiría un asedio
    perdido en mala suerte. Apuntando a la concentración se ve igual de bombardeo y sigue siendo
    justo: empates por el identificador más bajo, para que sea repetible.
    """
    reach = unit['reach']
    splash = unit.get('splash', 0)
    best = None
    best_key = None
    for candidate in active:
        if distance(unit['x'], unit['y'], candidate['x'], candidate['y']) > reach:
            continue
        caught = sum(
            1 for other in active
            if distance(candidate['x'], candidate['y'], other['x'], other['y']) <= splash
        )
        key = (-caught, candidate['id'])
        if best_key is None or key < best_key:
            best, best_key = (candidate['x'], candidate['y']), key
    return best


def _nearest(candidates, x, y, reach, count=1):
    """Los `count` candidatos vivos más cercanos dentro del alcance, en orden.

    Los empates los rompe el identificador, así que la lista es la misma en cada reproducción de
    la misma oleada. Todo el simulador está escrito sin dados y esto no es la excepción: «mismo
    plan, mismo resultado» es lo que separa una plantilla de un sorteo.
    """
    reachable = [
        (distance(x, y, c['x'], c['y']), c['id'], c)
        for c in candidates if c['health'] > 0
    ]
    reachable = [entry for entry in reachable if entry[0] <= float(reach)]
    reachable.sort(key=lambda entry: (entry[0], entry[1]))
    return [entry[2] for entry in reachable[:max(1, count)]]


def _downhill(x, y, width, height, field, rubble):
    """One step closer to the foothold, preferring the lowest distance and then a fixed
    compass order so two attackers in the same spot always choose the same way."""
    here = field.get((x, y))
    best = None
    best_key = None
    for index, cell in enumerate(neighbours(x, y, width, height)):
        if cell in rubble:
            continue
        distance = field.get(cell)
        if distance is None or (here is not None and distance >= here):
            continue
        key = (distance, index)
        if best_key is None or key < best_key:
            best, best_key = cell, key
    return best
