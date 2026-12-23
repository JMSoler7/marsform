"""**La arena**: el autómata humanoide, sus piezas, y la pelea que se juega a mano.

### Qué es esto y por qué existe

Hasta aquí el juego tenía un solo verbo —esperar— y una sola presión —el terreno—, y las dos se
habían agotado: sobran celdas, el nivel no hacía nada, y la conquista era una barra. Lo que falta no
es más economía: es **algo que se juegue**.

La respuesta es un personaje. No otra máquina de terreno —de esas hay seis y son intercambiables—
sino **un humanoide**, uno solo, con nombre, nivel y cuatro piezas que se mejoran una a una. Las
máquinas cavan; el autómata pelea. Y donde pelea es en las celdas que esconden algo: un chasis, una
grúa, un cofre. Esas ya no se toman con una obra, se toman **a mano**.

### Las cuatro piezas, y qué compra cada una

Cada pieza es un eje de una decisión, y son cuatro para que la decisión exista: con dos, la respuesta
óptima se calcula la primera vez y no se vuelve a pensar.

| pieza | qué da | qué se siente |
| --- | --- | --- |
| cabeza | **salud** | aguantas más rondas antes de tener que retirarte |
| coraza | **defensa** (un % de lo que te pegan) | los golpes pequeños dejan de contar |
| manos | **daño** | cada bicho muere en menos golpes, o sea que llegan menos a la vez |
| piernas | **velocidad**, y a partir del nivel 3 **correr** | puedes desengancharte y reagruparte |

Las piezas se pagan **solo con monedas**, y no es pereza: en este juego los componentes son *caudal*
—se producen y se consumen a la vez, no hay nada almacenado que gastar— así que lo único que se puede
cobrar es dinero (ver `Player.wallet`). Y encaja con lo que hacía falta: el excedente de monedas ya
tenía dónde caer en la escalera de los productores, y ahora tiene dónde caer en algo que se juega.

### El nivel del autómata

Sube con lo que pelea, no con lo que se compra: las piezas son dinero y el nivel es **historia**. Da
un empujón pequeño a todo (`LEVEL_BONUS` por nivel) y es el sitio donde encaja lo que venga después
—desbloquear tramos de pieza, mañas, una segunda unidad— sin tener que inventar otra moneda.

### La dificultad, y lo que está previsto

`spec` saca la pelea de **las coordenadas de la celda**, como todo en este mapa: el anillo decide el
tramo (`TIER_RING` anillos por tramo) y el tramo decide cuántas oleadas, cuántos bichos y de qué
casta. Hoy está calibrado flojo a propósito —lo que se está probando es el gameplay, no la curva— y
el sitio donde apretar es una constante: `TIER_RING` más pequeño, `WAVE_HEALTH`/`WAVE_DAMAGE` más
grandes. Lo que **no** hay que tocar para eso es nada del cliente: la arena dibuja lo que el servidor
le manda.

### Quién simula, y por qué no el servidor

El resto del juego es autoritativo en el servidor —el reloj, las obras, la economía— y esto no puede
serlo: es acción en tiempo real con WASD, y para validarla habría que mandar la entrada del jugador
sesenta veces por segundo y simularla dos veces. Así que **la pelea se juega en el cliente** y el
servidor conserva lo que importa: qué está en juego (`open_arena` decide la celda, las oleadas y el
premio) y qué pasa después (`settle_arena` da la celda, el botín y la experiencia). Un jugador que
quiera hacerse trampas puede; este juego es de un jugador y no hay nadie a quien engañar salvo a sí
mismo. Lo que no puede es inventarse un premio que la celda no tenía.
"""

from decimal import Decimal

from django.conf import settings

from . import terrain

# ── las piezas ───────────────────────────────────────────────────────────────

PARTS = ('head', 'armour', 'hands', 'legs')
PART_NAMES = {
    'head': 'Cabeza',
    'armour': 'Coraza',
    'hands': 'Manos',
    'legs': 'Piernas',
}
PART_MAX = 10
# Lo que cuesta el primer ascenso de cada pieza, y cuánto se multiplica por nivel. Cuatro precios
# distintos para que el orden en el que se sube sea una decisión y no una fila: la cabeza es lo más
# caro porque la salud es lo que más se nota, y las piernas lo más barato porque su regalo —correr—
# llega pronto y cambia cómo se juega, no cuánto aguantas.
PART_PRICE = {'head': 900, 'armour': 700, 'hands': 800, 'legs': 600}
PART_GROWTH = Decimal('1.55')

# ── lo que sale de las piezas ────────────────────────────────────────────────
#
# Las cifras se leen en **casillas de arena** y en segundos, que es la unidad en la que el cliente
# dibuja: así lo que dice el panel y lo que se siente con las teclas son el mismo número.
HEALTH_BASE = 60
HEALTH_PER_HEAD = 22
DAMAGE_BASE = 6
DAMAGE_PER_HAND = 3
# Un 3,5 % por nivel de coraza, con tope. El tope existe porque una defensa que se acerque al 100 %
# convierte la arena en un paseo, y porque un porcentaje es lo único de aquí que puede romper el
# juego con un número grande.
ARMOUR_STEP = 0.035
ARMOUR_CAP = 0.42
SPEED_BASE = 2.6
SPEED_PER_LEG = 0.22
# Correr: el regalo de las piernas, y llega en el nivel 3 para que la tercera compra sea la que
# cambia cómo se juega y no solo cuánto. Sin coste ni barra de aguante — una mecánica que se gestiona
# es una mecánica más, y aquí la decisión tiene que estar en el taller, no en el dedo.
SPRINT_AT = 3
SPRINT_FACTOR = 1.55
# El alcance y la cadencia del golpe. El autómata **pega solo** a lo que tenga a tiro: el jugador
# lleva el movimiento, que es donde está el juego — esquivar, agrupar, retirarse. Con un botón de
# golpear, la respuesta óptima es machacarlo siempre y deja de ser una decisión.
REACH = 0.95
SWING_SECONDS = 0.8
# Lo que da el nivel, por nivel y a las dos cifras que se notan.
LEVEL_BONUS = Decimal('0.04')
XP_PER_LEVEL = 120
LEVEL_CAP = 20

# ── la pelea ─────────────────────────────────────────────────────────────────
#
# Cuántos anillos hace un tramo de dificultad. **Es la constante de la escalada.**
#
# Y va **atada al radio del sector**: los tramos tienen que repartirse por el mapa que hay. Con el
# sector en 50 esto era 8 —seis tramos en cincuenta anillos— y al recortar el sector a 20 se quedaba
# en tres tramos alcanzables de seis, o sea la mitad de la escalada de la arena inaccesible sin que
# nada lo dijera. Cuatro anillos por tramo devuelve los cinco tramos al mapa: el primero en casa y el
# último en el borde. Si el radio se vuelve a mover, esto se mueve con él.
TIER_RING = 4
TIER_CAP = 6
WAVE_HEALTH = Decimal('1.35')
WAVE_DAMAGE = Decimal('1.22')
# Las castas, por tramo: lo que aparece a partir de cada tramo. Es el arte que ya existe en el
# cliente (`render/fighters.CASTES`), así que la arena no estrena ni un bicho.
CASTE_LADDER = (
    (1, 'milicia'),
    (1, 'corredor'),
    (2, 'soldado'),
    (3, 'zapador'),
    (4, 'bruto'),
)
# El tamaño de la arena, en casillas. Un rectángulo apaisado porque la pantalla lo es, y con sitio
# para correr: si el recinto es pequeño, las piernas no compran nada y la tercera pieza deja de
# significar algo.
ARENA_W = 26
ARENA_H = 15


def part_cost(part, level):
    """Lo que cuesta llevar esta pieza **de `level` a `level` + 1**, en monedas."""
    base = Decimal(PART_PRICE[part])
    return int((base * PART_GROWTH ** (level - 1)).quantize(Decimal('1')))


def level_of(xp):
    """El nivel del autómata: sube con lo que pelea."""
    return max(1, min(LEVEL_CAP, 1 + int(xp) // XP_PER_LEVEL))


def stats(robot):
    """Lo que el autómata **es** ahora mismo, con sus piezas y su nivel.

    Un solo sitio que lo calcula, y viaja entero al cliente (`serialize_robot`): el panel del taller y
    la arena tienen que estar de acuerdo hasta el decimal, porque el jugador compara lo que compró con
    lo que siente. Dos fórmulas parecidas en dos lenguajes es la forma más segura de que un día no lo
    estén.
    """
    boost = 1 + float(LEVEL_BONUS) * (robot.level - 1)
    return {
        'health': round((HEALTH_BASE + HEALTH_PER_HEAD * robot.head) * boost),
        'damage': round((DAMAGE_BASE + DAMAGE_PER_HAND * robot.hands) * boost, 1),
        'armour': round(min(ARMOUR_CAP, ARMOUR_STEP * robot.armour), 3),
        'speed': round(SPEED_BASE + SPEED_PER_LEG * robot.legs, 2),
        'sprint': SPRINT_FACTOR if robot.legs >= SPRINT_AT else 1.0,
        'reach': REACH,
        'swing': SWING_SECONDS,
    }


def tier_at(x, y):
    """El tramo de dificultad de una celda: del anillo, como todo el mapa.

    Cerca de casa, fácil; lejos, no. Es la única regla de escalada que el juego necesita hoy, y
    apretarla es cambiar `TIER_RING` — no hay ni una cifra de dificultad guardada en ninguna parte.
    """
    return max(1, min(TIER_CAP, 1 + terrain.cell_ring(x, y) // TIER_RING))


def castes_for(tier):
    """Las castas que pueden salir en este tramo, en orden de aparición."""
    return [name for at, name in CASTE_LADDER if at <= tier]


def spec(x, y, seed):
    """**Lo que hay dentro de esta celda**: las oleadas, con su gente y sus cifras.

    Determinista y sin estado: sale del anillo (el tramo) y del hash de la celda (la mezcla), así que
    la misma celda ofrece siempre la misma pelea — se puede perder, aprender y volver, que es lo que
    hace que una arena sea una prueba y no una tirada de dados.
    """
    tier = tier_at(x, y)
    ladder = castes_for(tier)
    rounds = 2 + tier // 2
    health = Decimal(12) * WAVE_HEALTH ** (tier - 1)
    damage = Decimal(4) * WAVE_DAMAGE ** (tier - 1)
    waves = []
    for number in range(rounds):
        # La mezcla de la oleada sale del hash con la ronda dentro: dos celdas del mismo anillo
        # traen la misma dificultad y **no** la misma pelea.
        roll = terrain.cell_hash(x * 61 + seed % 4096, y * 37 + 4100 + number * 7)
        crowd = 3 + tier + number
        picks = []
        for slot in range(crowd):
            caste = ladder[(roll >> (slot % 8)) % len(ladder)]
            picks.append(caste)
        waves.append({
            'number': number + 1,
            'castes': picks,
            'health': round(float(health), 1),
            'damage': round(float(damage), 1),
            'speed': round(1.5 + 0.07 * tier, 2),
        })
    return {
        'tier': tier,
        'width': ARENA_W,
        'height': ARENA_H,
        'waves': waves,
    }


def prize(parcel, spec_data):
    """Las monedas y la experiencia de más que paga una arena, además de lo que ya paga la celda.

    Lo que la celda esconde —un chasis, una grúa— lo da `views._take_cell`, que es el camino
    compartido con la obra: ganar una celda tiene que pagar lo mismo se gane como se gane. Esto es el
    **cofre**: lo que se lleva uno por haber peleado en vez de esperar.
    """
    tier = spec_data['tier']
    coins = (parcel.loot() * Decimal(settings.GAME_ARENA_LOOT) * tier).quantize(Decimal('1'))
    return {
        'coins': coins,
        'xp': int(settings.GAME_ARENA_XP) * tier,
    }
