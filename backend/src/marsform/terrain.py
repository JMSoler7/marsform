"""What a cell of the map is worth, worked out from where it sits.

A cell's defence grows exponentially with its ring, so the eight easy cells around the
centre run out and the frontier hardens by itself. It depends only on the cell and never
on who is attacking, which keeps it honest when two players want the same ground.

That number is the cell's difficulty in the abstract. What it actually means in a fight -
what waits inside its game - is motor/muralla.py.
"""

from collections import Counter
from decimal import ROUND_HALF_UP, Decimal
from functools import lru_cache

from django.conf import settings

from . import catalogo
from .motor import niebla, planeta

ZERO = Decimal('0')
# Entre dos talleres, contando la diagonal como 1: así sus 3×3 no comparten huecos (§24).
SEPARACION_DE_TALLERES = 3
# Defence is reported to one decimal: enough to watch a chipped cell recovering, few
# enough digits to read on a map tile.
STEP = Decimal('0.1')
# Las clases de yacimiento y sus frecuencias en cada cuerpo (cifras provisionales).
YACIMIENTOS = catalogo.leer_yacimientos()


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


def world_radius(cuerpo=planeta.MARTE):
    """El radio del sector de este cuerpo, en anillos.

    El de Marte lo manda `GAME_WORLD_RADIUS`; el de los demás, el `radio` de `catalogo/planeta.json`.
    """
    if cuerpo == planeta.MARTE:
        return settings.GAME_WORLD_RADIUS
    return planeta.CUERPOS[cuerpo]['radio']


def in_world(x, y, cuerpo=planeta.MARTE):
    """Si esta celda existe en este cuerpo.

    El mapa es finito: un cuadrado de lado `2·radio + 1` centrado en el módulo de aterrizaje (ver
    `world_radius`). Fuera de ahí no hay celdas — no «hay celdas imposibles», no hay celdas — y esta
    función es la única autoridad sobre eso. La API pregunta aquí antes de dejar asediar, mirar o
    construir, y el cliente tiene su gemela en `frontend/src/game/terrain.js`.

    El radio de Marte sale de medir hasta dónde llega una colonia con todo al tope; ver el bloque
    del sector en `settings/common.py`.
    """
    return cell_ring(x, y) <= world_radius(cuerpo)


def world_cells(cuerpo=planeta.MARTE):
    """Cuántas celdas tiene el sector de este cuerpo, contando la del módulo.

    Es el denominador del progreso de la partida — «312 de 10.200» — y por tanto la razón por la
    que el mapa es finito: sin un total no hay porcentaje, y sin porcentaje no hay final.
    """
    side = 2 * world_radius(cuerpo) + 1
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


def cache_cell(seed, band, index=0, orden=0):
    """Dónde cae el hallazgo número `index` de esta banda, para esta colonia.

    ### Depende de tu semilla, y por qué

    Nació para que dos colonias no se pelearan por la misma celda, y el multijugador se ha ido —
    este juego es de un jugador — pero la semilla se queda, porque ahora hace algo mejor: **cada
    partida esconde las cosas en otro sitio**. La búsqueda no se aprende de memoria de una partida
    a la siguiente.

    Y la ficción sale gratis y encaja: no son restos de nadie, son **piezas del propio convoy**,
    las que se desviaron en la entrada. Por eso están cerca de donde aterrizaste.

    ### Cómo se elige

    Del hash de la semilla: primero el anillo dentro de la banda y después la posición en el
    perímetro de ese anillo. Cero almacenamiento — como todo el mapa — y el cliente calcula lo
    mismo, que es lo que le permite dibujar el hallazgo en la celda exacta en la que el servidor lo
    va a dar.

    `index` entró cuando una banda dejó de guardar una sola cosa: hay cuatro grúas y tres vigías
    repartidas, y cada copia necesita su propio sorteo. Va **mezclado en el hash y no sumado al
    paso**, para que las copias no salgan en fila en el mismo anillo.

    Esto **no** garantiza que dos hallazgos no caigan en la misma celda; de eso se encarga
    `cache_map`, que es lo único que hay que llamar desde fuera.
    """
    lo, hi = band[0], band[1]
    # `orden` es el puesto de la banda en la lista: sin él, dos bandas con los mismos anillos (hay
    # cinco del 13 al 20) sacaban la misma celda y sus talleres salían en fila (#831).
    mixed = cell_hash(seed * 61 + 17, lo * 97 + 13 + index * 1009 + orden * 7919)
    ring = lo + mixed % max(1, hi - lo + 1)
    step = cell_hash(mixed % 65536, ring * 31 + 7 + index * 71) % max(1, 8 * ring)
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


def cache_map(seed):
    """Todo lo que hay enterrado en el mapa de esta colonia: `{(x, y): clave}`.

    ### Por qué el mapa entero de golpe y no celda por celda

    Los talleres dependen unos de otros: cada uno tiene que dejar sitio a su 3×3 (§24), así que no
    se puede saber dónde cae uno sin saber dónde han caído los anteriores. Se recorren las bandas en
    orden, y una celda que no vale empuja el sorteo un paso por el perímetro hasta encontrar sitio;
    si su anillo está lleno, se prueba en los demás de la banda. Determinista, así que el cliente
    calcula exactamente lo mismo (`cacheMap` en frontend/src/game/terrain.js) y puede dibujar el
    destello donde el servidor lo va a dar.

    Una celda vale si (`_cabe`) su 3×3 entero está dentro del sector, no pisa el Núcleo ni el 3×3
    de otro taller, contando el del aterrizaje.

    Memoizado: se pregunta por cada celda de la pantalla y por fotograma, y la respuesta solo cambia
    cuando cambia la partida.
    """
    return _repartir(seed, settings.GAME_WORLD_RADIUS, settings.GAME_CACHE_BANDS)


@lru_cache(maxsize=64)
def _repartir(seed, radio, bandas):
    found = {}
    ocupadas = [niebla.celda_de_aterrizaje(ajustes=settings)]
    for orden, band in enumerate(bandas):
        lo, hi, key = band[0], band[1], band[2]
        count = band[3] if len(band) > 3 else 1
        # Ni en el borde del sector: le faltarían huecos.
        tope = min(hi, radio - 1)
        for index in range(count):
            x, y = cache_cell(seed, (lo, max(lo, tope)), index, orden)
            cell = _sitio(x, y, lo, tope, radio, ocupadas)
            if cell is not None:
                found[cell] = key
                ocupadas.append(cell)
    return found


def _sitio(x, y, lo, hi, radio, ocupadas):
    """La primera celda que vale dando la vuelta desde (x, y): primero su anillo, después los demás
    de la banda y, si no, hacia fuera. `None` solo en un sector en el que no cabe."""
    ring = cell_ring(x, y)
    de_la_banda = [lo + (ring - lo + k) % (hi - lo + 1) for k in range(max(0, hi - lo + 1))]
    for r in [*de_la_banda, *range(max(lo, hi + 1), radio)]:
        start = _step_of(ring, x, y) * r // ring
        for step in range(8 * r):
            cell = ring_cell(r, start + step)
            if _cabe(cell, radio, ocupadas):
                return cell
    return None


def _cabe(cell, radio, ocupadas):
    """Si un taller en `cell` tiene sus ocho huecos y no los comparte con ningún otro."""
    x, y = cell
    ox, oy = settings.GAME_ORIGIN
    return (cell_ring(x, y) < radio
            and max(abs(x - ox), abs(y - oy)) > 1
            and all(max(abs(x - a), abs(y - b)) >= SEPARACION_DE_TALLERES for a, b in ocupadas))


def _step_of(ring, x, y):
    """La posición de (x, y) en el perímetro de su anillo: la inversa de `ring_cell`.

    Hace falta para poder decir «la siguiente celda dando la vuelta» cuando dos hallazgos chocan.
    Recorrer el anillo entero comparando sería más corto de escribir y cuadrático en el radio, y
    esto se llama desde el bucle de dibujo.
    """
    if ring <= 0:
        return 0
    side = 2 * ring
    if x == ring and y != ring:
        return y + ring
    if y == ring:
        return side + (ring - x)
    if x == -ring:
        return side * 2 + (ring - y)
    return side * 3 + (x + ring)


def is_guarded(x, y, seed):
    """Si esta celda esconde algo, y por tanto la defiende un jefe.

    Es la misma pregunta que `cache_key` con otro nombre, y tiene nombre propio porque son dos
    cosas distintas para quien llama: una es «qué me llevo si la tomo» y la otra «contra qué peleo».
    Que hoy coincidan es una decisión de diseño y no una identidad — el día que haya jefes sin
    premio, o premios sin jefe, esto es el único sitio donde hay que decirlo.

    Lo que cambia en una celda guardada es la partida (ver `motor.muralla`), **no la defensa**.
    """
    return cache_key(x, y, seed) is not None


def buried_keys():
    """Las claves de plano que **no se construyen**: se encuentran por el mapa.

    Sale de `GAME_CACHE_BANDS` y no de una columna en la base de datos, y eso es el diseño: añadir
    una banda es lo único que hace falta para que un edificio deje de estar en el menú y empiece a
    estar enterrado. Con una columna aparte habría dos sitios que dicen lo mismo, y el día que
    discreparan el juego ofrecería en la tienda algo que además regala.
    """
    return frozenset(band[2] for band in settings.GAME_CACHE_BANDS)


def has_chest(x, y, seed):
    """Si esta celda esconde un **cofre**: monedas de más, y sin hallazgo dentro.

    Los hallazgos —chasis, grúas, vigías— son pocos y están donde el diseño quiere (ver
    `GAME_CACHE_BANDS`). Los cofres van aparte: una de cada `GAME_CHEST_ODDS` celdas, repartidas
    por todo el sector, para que siempre haya un premio a mano sin tener que gastar un hallazgo. Se
    abren al terminar la obra de su celda (ver `models.Parcel.chest_value`).

    Sale del hash con la semilla dentro, como todo: cero almacenamiento, y el cliente calcula lo mismo
    para poder dibujar la marca en la celda exacta en la que el servidor la va a dar.

    Nunca en el anillo 1 —es el patio de casa, y la primera hora ya tiene su propio guion— y nunca
    donde hay un hallazgo: dos premios en la misma celda es uno que no existe.
    """
    if cell_ring(x, y) < 2:
        return False
    if cache_key(x, y, seed) is not None:
        return False
    odds = max(2, int(settings.GAME_CHEST_ODDS))
    # **El hash, rebotado sobre sí mismo**, y no es paranoia: con una sola pasada `cell_hash` es
    # lineal en x y en y, así que el resto módulo 14 también lo es y los cofres salían **en
    # diagonales perfectas** por todo el sector. No se veía celda a celda — se vio la primera vez que
    # se dibujó el mapa entero en pequeño (`WorldMap`), y era una retícula de puntos rojos.
    #
    # Es el mismo arreglo, y por el mismo motivo, que ya llevaban los nidos de jefe: ver
    # `boss_offset`. Rebotar el número mezcla los bits altos con los bajos y rompe la periodicidad.
    mixed = cell_hash(x * 73 + seed % 8192, y * 41 + 977)
    return cell_hash(mixed % 65536, (mixed // 65536) % 65536) % odds == 0


def cache_key(x, y, seed):
    """Qué guarda esta celda para esta colonia, o `None`.

    La banda la decide el anillo, así que **qué** está a qué distancia es estable para todo el
    mundo — el mapa se puede leer, y la progresión es la misma partida tras partida — y solo cambia
    *cuál* de las celdas de esa banda lo tiene. Ver `cache_map`.
    """
    return cache_map(seed).get((x, y))


def yacimientos_de(cuerpo):
    """El reparto de este cuerpo, con cada `por_mil` ya en número: lo que recibe el cliente."""
    return {
        **YACIMIENTOS,
        'clases': [{**clase, 'por_mil': clase['por_mil'][cuerpo]} for clase in YACIMIENTOS['clases']],
    }


def yacimiento(x, y, seed, cuerpo=planeta.MARTE):
    """La clase de yacimiento que hay bajo esta celda (`'hielo'`, `'metales'`...), o `None`.

    Como mucho uno por celda. Sale de las coordenadas y la semilla, sin filas en la base, y el
    cliente lo calcula igual: `yacimiento` en frontend/src/game/terrain.js. No cambia la defensa,
    el botín ni los hallazgos.
    """
    if cell_ring(x, y) < 1 or not in_world(x, y, cuerpo):
        return None
    return _garantizados(seed, cuerpo).get((x, y)) or _natural(x, y, seed, cuerpo)


def _natural(x, y, seed, cuerpo=planeta.MARTE):
    """El yacimiento que le toca a la celda por sorteo, sin contar la garantía."""
    # Tres pasadas del hash, y la semilla entra en la segunda: sumada a la coordenada, dos semillas
    # darían el mismo mapa desplazado.
    mixed = cell_hash(x * 97 + 11, y * 89 + 5)
    mixed = cell_hash(mixed % 65536 + seed % 65536, mixed // 65536)
    mixed = cell_hash(mixed % 65536, mixed // 65536)
    roll = mixed * 1000 // 4294967296
    tope = 0
    for clase in YACIMIENTOS['clases']:
        tope += clase['por_mil'][cuerpo]
        if roll < tope:
            return clase['key']
    return None


@lru_cache(maxsize=64)
def _garantizados(seed, cuerpo=planeta.MARTE):
    """Los yacimientos que se ponen a mano para que no falte ninguna clase cerca: `{(x, y): key}`.

    Si el sorteo no ha dejado una clase en los anillos 1 a `anillo_cercano`, se pone en una celda
    vacía de esa zona elegida por la semilla. Si no quedara ninguna vacía, en una de una clase que
    esté repetida, para no dejar a otra sin la suya.
    """
    cerca = [
        ring_cell(ring, step)
        for ring in range(1, YACIMIENTOS['anillo_cercano'] + 1)
        for step in range(8 * ring)
    ]
    hay = {cell: _natural(*cell, seed, cuerpo) for cell in cerca}
    puestos = {}
    for index, clase in enumerate(YACIMIENTOS['clases']):
        if clase['key'] in hay.values():
            continue
        libres = [cell for cell in cerca if hay[cell] is None]
        if not libres:
            cuantos = Counter(hay.values())
            libres = [cell for cell in cerca if cuantos[hay[cell]] > 1]
        mixed = cell_hash(seed * 61 + 17, 4001 + index * 1009)
        mixed = cell_hash(mixed % 65536, mixed // 65536)
        cell = libres[mixed * len(libres) // 4294967296]
        hay[cell] = puestos[cell] = clase['key']
    return puestos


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
