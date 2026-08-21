"""What a cell of the map is worth, worked out from where it sits.

A cell's defence grows exponentially with its ring, so the eight easy cells around the
centre run out and the frontier hardens by itself. It depends only on the cell and never
on who is attacking, which keeps it honest when two players want the same ground.

That number is the cell's difficulty in the abstract. What it actually means in a fight -
how big the board is, how many attackers come, how strong they are - is siege.py.
"""

from decimal import ROUND_HALF_UP, Decimal

from django.conf import settings

ZERO = Decimal('0')
# Defence is reported to one decimal: enough to watch a chipped cell recovering, few
# enough digits to read on a map tile.
STEP = Decimal('0.1')


def cell_hash(x, y):
    """A stable pseudo-random 32-bit number for a cell.

    Deliberately plain arithmetic - no xor, no negative operands, nothing above 2^53 -
    because the frontend recomputes this exact value to shade the map and JavaScript has
    to land on the same number. Python's % already returns a non-negative remainder; the
    JS side has to force that by hand. See frontend/src/game/terrain.js.
    """
    return ((x % 65536) * 1103515245 + (y % 65536) * 12820163 + 1013904223) % 4294967296


def cell_variation(x, y):
    """This cell's own multiplier on its ring's defence, in [1-spread, 1+spread].

    What makes a ring worth reading instead of just crossing: some cells are soft spots
    and some are strongpoints, so the player chooses where to push.
    """
    spread = settings.GAME_DEFENCE_SPREAD
    return 1 - spread + 2 * spread * (Decimal(cell_hash(x, y)) / Decimal(4294967296))


def cell_ring(x, y):
    """Chebyshev distance from the origin: ring 1 is the eight cells touching it."""
    return max(abs(x), abs(y))


def in_world(x, y):
    """Si esta celda existe.

    El mapa es finito: un cuadrado de lado `2·GAME_WORLD_RADIUS + 1` centrado en el módulo de
    aterrizaje. Fuera de ahí no hay celdas — no «hay celdas imposibles», no hay celdas — y esta
    función es la única autoridad sobre eso. La API pregunta aquí antes de dejar asediar, mirar o
    construir, y el cliente tiene su gemela en `frontend/src/game/terrain.js`.

    El radio sale de medir hasta dónde llega una colonia con todo al tope; ver el bloque del
    sector en `settings/common.py`.
    """
    return cell_ring(x, y) <= settings.GAME_WORLD_RADIUS


def world_cells():
    """Cuántas celdas tiene el sector, contando la del módulo.

    Es el denominador del progreso de la partida — «312 de 10.200» — y por tanto la razón por la
    que el mapa es finito: sin un total no hay porcentaje, y sin porcentaje no hay final.
    """
    side = 2 * settings.GAME_WORLD_RADIUS + 1
    return side * side


def is_boss(x, y):
    """Si esta celda es un nido de jefe.

    Uno por bloque de `GAME_BOSS_BLOCK` celdas de lado, y *dónde* dentro del bloque lo decide el
    hash del propio bloque. Los dos motivos de hacerlo así:

    * **Reparto sin retícula.** Un jefe cada N celdas exactas se ve como cuadrícula en cuanto
      hay tres en pantalla. Con el hueco elegido por hash quedan a distancias irregulares pero
      sin dejar zonas enormes vacías, que es lo que pasaría eligiendo cada celda por su cuenta.
    * **Cero almacenamiento.** Como todo lo demás del mapa, sale de las coordenadas, así que el
      cliente lo calcula igual - ver `isBossCell` en frontend/src/game/terrain.js - y no hace
      falta sembrar filas para saber dónde están los nidos.

    Un bloque cuyo jefe caiga por debajo de `GAME_BOSS_MIN_RING` se queda sin jefe, y está bien:
    el bloque del centro es precisamente el que no tiene que tener uno.
    """
    if cell_ring(x, y) < settings.GAME_BOSS_MIN_RING:
        return False
    block = settings.GAME_BOSS_BLOCK
    bx, by = x // block, y // block
    spot = boss_spot(bx, by, block)
    return (x - bx * block, y - by * block) == spot


def boss_spot(bx, by, block):
    """Qué hueco de un bloque ocupa su jefe, como (dx, dy).

    El hash se pasa **dos veces**. `cell_hash` es un congruencial lineal, así que aplicado a
    coordenadas de bloque - que van de uno en uno - sus bits bajos avanzan de forma regular y
    los jefes salían alineados en diagonales visibles. Rebotarlo sobre sí mismo rompe eso: con
    una pasada los 25 huecos se usaban a rachas, con dos se usan los 25 por igual.
    """
    seed = cell_hash(bx * 31 + 7, by * 17 + 3)
    mixed = cell_hash(seed % 65536, (seed // 65536) % 65536)
    return mixed % block, (mixed // block) % block


def cache_cell(seed, band):
    """La única celda del mapa donde está la máquina perdida de esta banda, para esta colonia.

    ### Una sola, y por qué depende de tu semilla

    Hay **una** máquina perdida por chasis. No una por bloque: una. Encontrarla es el juego, y una
    señal repetida no se busca, se tropieza.

    Dónde está lo decide la semilla de la colonia y no el mapa a secas. Eso nació para que dos
    colonias no se pelearan por la misma celda, y el multijugador se ha ido — este juego es de un
    jugador — pero la semilla se queda, porque ahora hace algo mejor: **cada partida esconde las
    máquinas en otro sitio**. La búsqueda no se aprende de memoria de una partida a la siguiente.

    Y la ficción sale gratis y encaja: no son restos de nadie, son **piezas del propio convoy**,
    las que se desviaron en la entrada. Por eso hay una de cada y por eso están cerca del sitio
    donde aterrizaste.

    ### Cómo se elige

    Del hash de la semilla de la colonia: primero el anillo dentro de la banda y después la
    posición en el perímetro de ese anillo. Cero almacenamiento — como todo el mapa — y el cliente
    calcula lo mismo, que es lo que le permite dibujar la máquina en la celda exacta en la que el
    servidor la va a dar.
    """
    lo, hi, _ = band
    mixed = cell_hash(seed * 61 + 17, lo * 97 + 13)
    ring = lo + mixed % max(1, hi - lo + 1)
    step = cell_hash(mixed % 65536, ring * 31 + 7) % max(1, 8 * ring)
    return ring_cell(ring, step)


def ring_cell(ring, step):
    """La celda número `step` del perímetro de `ring`, dando la vuelta desde la esquina noreste.

    El recorrido concreto da igual mientras sea el mismo en los dos lados de la red: lo único que
    tiene que cumplir es cubrir el anillo entero y una sola vez, para que ninguna celda pueda
    quedar fuera del sorteo.
    """
    if ring <= 0:
        return 0, 0
    side = 2 * ring
    step %= 8 * ring
    if step < side:
        return ring, -ring + step
    if step < side * 2:
        return ring - (step - side), ring
    if step < side * 3:
        return -ring, ring - (step - side * 2)
    return -ring + (step - side * 3), -ring


def cache_key(x, y, seed):
    """Qué chasis guarda esta celda para esta colonia, o `None`.

    La banda la decide el anillo de la celda, así que qué chasis está a qué distancia es estable
    para todo el mundo — el mapa se puede leer — y solo cambia *cuál* de las celdas de esa banda
    lo tiene. Ver `cache_cell`.
    """
    ring = cell_ring(x, y)
    for band in settings.GAME_CACHE_BANDS:
        lo, hi, chassis = band
        if lo <= ring <= hi:
            return chassis if cache_cell(seed, band) == (x, y) else None
    return None


def boss_reward(x, y):
    """Lo que suelta un jefe *además* del botín normal. Hoy, nada.

    El gancho está puesto y devuelve `None` a propósito. Las candidatas que tiene sentido
    considerar cuando se diseñe la pelea, por si sirve de punto de partida:

    * un blueprint que no se pueda construir de otra forma;
    * un nivel gratis para un puesto ya levantado;
    * capacidad de almacén central, que hoy no tiene forma de crecer;
    * despejar la niebla de un radio grande alrededor del jefe.

    Lo que no debería ser: recursos a secas. Eso ya lo hace `Parcel.loot()`, y un jefe que solo
    paga más monedas es una celda normal con otro número.
    """
    return None


def cell_defence(x, y):
    """Full defence of a cell before any damage. Zero at the origin, which is neutral."""
    ring = cell_ring(x, y)
    if ring < 1:
        return ZERO
    strength = settings.GAME_DEFENCE_BASE * (settings.GAME_DEFENCE_GROWTH ** (ring - 1))
    if is_boss(x, y):
        strength *= settings.GAME_BOSS_DEFENCE
    return (strength * cell_variation(x, y)).quantize(STEP, rounding=ROUND_HALF_UP)
