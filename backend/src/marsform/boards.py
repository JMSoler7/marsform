"""Los tableros de asedio, dibujados a mano.

Antes el tablero se generaba: tamaño por anillo, escombros repartidos al azar con una
comprobación de conectividad, y la ruta salía de un BFS cuesta abajo. El resultado era que
**todos los tableros se jugaban igual** - la ruta acabab siendo casi siempre una línea
hacia el centro, y el escombro aleatorio produce manchas amorfas, no circuitos con carácter.
Con una sola clase de atacante y una sola de soldado, eso deja una única jugada dominante:
plantar a todos a distancia exactamente 2 del camino y repartirlos. Resuelto el puzle una
vez, está resuelto para siempre.

Así que se invierte el planteamiento: **pocos tableros, bien diseñados, y la dificultad la
ponen los mobs.** El jugador aprende tres arenas y lo que cambia es lo que sale de ellas, que
es como funciona un tower defence que aguanta cien partidas.

Cada arquetipo enseña una lección distinta, y las tres lecciones son incompatibles entre sí -
lo que es bueno en una es malo en otra:

* **La Serpiente** premia repartir a lo largo de un camino larguísimo, y tiene dos clases de
  hueco: una galería fina cuyas nueve casillas cubren *dos* tramos del recorrido, y una gruesa de
  dieciocho que cubren uno. Elegir quién se lleva las buenas es el tablero.
* **Las Pinzas** obliga a elegir: dos frentes que solo convergen al final, y un puñado de
  huecos que cubren los dos a cambio de dejarlos llegar cerca.
* **El Desfiladero** invierte todo: camino cortísimo, y solo cuatro puestos - alcobas
  selladas que ningún atacante puede pisar - desde los que se dispara a través del muro.
* **La Bóveda** es la cuarta y no entra en el sorteo: es la de las celdas que esconden algo. Tres
  brechas, y la roca forra los corredores de dos en dos, así que no se puede plantar a distancia 2
  de la ruta como en las otras tres — lo más cerca es 3, y eso parte la cobertura por la mitad.

Ese último se apoya en una regla que conviene tener presente: **no hay línea de visión.**
`_nearest` mide distancia Chebyshev y nada más, así que un muro protege al soldado pero no
frena su disparo. Es la convención del género (en Bloons las torres disparan por encima de
todo) y es lo que hace que «detrás de la pared» sea la jugada correcta.

Notación de las plantillas:

    #  roca: bloquea el paso y no se puede colocar nada encima
    .  suelo abierto: se puede pisar y se puede colocar
    E  entrada de los atacantes
    O  el objetivo, donde plantas la cabeza de puente
"""

# ─────────────────────────────────────────── A · La Serpiente
#
# Un camino plegado, de esquina a esquina, con **dos galerías de clase distinta** entre los
# pliegues. Es el tablero que enseña las reglas: hay sitio seguro, y no todos los sitios seguros
# valen lo mismo.
#
# * **La galería fina (y3), de una fila.** Está a distancia 2 del tramo de arriba *y* del de abajo,
#   así que un autómata ahí cubre **dos tramos** del recorrido y no recibe un solo golpe. Son nueve
#   casillas y son las mejores del tablero: la primera decisión de este tablero es quién se las
#   lleva.
# * **La galería gruesa (y7-y8), de dos filas.** Cada fila cubre un solo tramo — el de arriba o el
#   de abajo — así que valen la mitad. Pero son dieciocho.
#
# ### Por qué son de clases distintas, medido
#
# Antes las dos galerías eran finas, y el tablero estaba **tapado a 16 casillas legales pase lo que
# pase con el alcance**: con los pliegues a una fila de distancia, todo lo legal cae a distancia
# exactamente 2, así que subir el alcance de una máquina no abría ni un hueco más. Y dieciséis es
# poco: un ejército de final de partida son quince máquinas, o sea que este tablero era el techo del
# juego entero.
#
# La galería gruesa lo sube a 22 sin tocar nada más. Y la fina se queda fina a propósito: engordar
# las dos daba 30 huecos y **se llevaba por delante la lección**, porque con tres filas de separación
# ninguna cubre dos tramos y el sitio bueno deja de existir. Un tablero con más sitio y sin decisión
# no es un tablero mejor.
#
# ### Lo que no se podía hacer
#
# Duplicar la resolución —celdas más pequeñas, tablero más grande, misma forma— era la idea de
# partida y no cabe: el camino son 36 casillas y un bruto tarda **3 ticks en cada una**, o sea 108
# de los 160 de `MAX_WAVE_TICKS`. Al doble, los bichos lentos no llegarían nunca y la oleada se
# «ganaría» por agotamiento del reloj. Por eso la galería crece **hacia dentro** y el camino se
# queda donde estaba: lo que hacía falta era sitio, no distancia.
SERPIENTE = [
    '#############',
    'E...........#',
    '###########.#',
    '##..........#',
    '###########.#',
    '#...........#',
    '#.###########',
    '#..........##',
    '#..........##',
    '#.###########',
    '#.....O######',
    '#############',
]

# ─────────────────────────────────────────── B · Las Pinzas
#
# Dos entradas enfrentadas y dos arcos que no se tocan hasta el final: el de la izquierda
# rodea por arriba, el de la derecha por abajo, y ambos entran en la plaza del objetivo por
# lados distintos.
#
# Cubrir los dos arcos desde lejos exige partir el ejército en dos. Hay huecos - (7,3) es el
# mejor - que cubren un tramo de cada arco a la vez, pero están pegados a la plaza, así que
# comprarlos significa dejar que lleguen casi hasta el final antes de recibir fuego.
#
# Las galerías de y1 e y9 son espacio de colocación al que los atacantes nunca suben: son más
# largas que la ruta, así que el camino más corto las ignora.
PINZAS = [
    '#############',
    '#...........#',
    '#.#########.#',
    '#.........#.#',
    '#.###.#####.#',
    'E.###.O.###.E',
    '#.#####.###.#',
    '#.#.........#',
    '#.#########.#',
    '#...........#',
    '#############',
]

# ─────────────────────────────────────────── C · El Desfiladero
#
# Un campo abierto, un pasillo de una casilla, y la plaza del objetivo detrás. El camino es
# la mitad de largo que en la Serpiente, así que la ventana para hacer daño es corta.
#
# Y solo hay cuatro puestos buenos: las cuatro alcobas de y2 e y6, que están **selladas** -
# ningún atacante puede llegar a ellas - a distancia 2 del pasillo. Un soldado en una alcoba
# cubre cuatro casillas del desfiladero y es intocable. El resto del ejército tiene que
# plantarse en el campo abierto y comer golpes.
#
# La colocación aquí no es «repartir»: es decidir quién se lleva las cuatro alcobas.
DESFILADERO = [
    '###############',
    '#......########',
    '#......#.#.#..#',
    '#......####...#',
    'E...........O.#',
    '#......####...#',
    '#......#.#.#..#',
    '#......########',
    '###############',
]

# ─────────────────────────────────────────── D · La Bóveda
#
# **El tablero de las celdas guardadas**, y el único que no entra en el sorteo: le toca a la celda
# que esconde algo — un chasis, una grúa, una vigía, el recolector. Ver `terrain.is_guarded`.
#
# ### Qué lo hace duro, y qué no
#
# No tener pocos huecos. Eso sería un tope al ejército, y un tope amuralla: el jugador que llega al
# anillo veinte con dieciséis máquinas no podría plantarlas y la celda pasaría de difícil a
# imposible. Aquí hay treinta y seis huecos legales, más que en La Serpiente.
#
# Lo que lo hace duro es **a qué distancia está el hueco más cercano al camino**. En las otras tres
# arenas se puede plantar a distancia 2 de la ruta; aquí la roca forra los corredores de dos en dos,
# así que lo más cerca que se puede estar es **3**. Y eso es todo, porque con alcance circular la
# cuerda que un círculo mete sobre un pasillo recto cae rapidísimo con la distancia: a 2 son siete
# casillas de ruta, a 3 son cinco. Medido con la misma herramienta que diseñó las otras tres —
# cobertura de los quince mejores huecos, que es el daño que un ejército puede poner sobre el
# camino:
#
# ```
#   Serpiente      215      ruta 36   1 brecha
#   Pinzas         116      ruta 21   2 brechas
#   Bóveda         111      ruta 21   3 brechas
#   Desfiladero    105      ruta 13   1 brecha
# ```
#
# Está en la familia de las dos duras, no más allá: la Bóveda es «el Desfiladero, pero por tres
# lados».
#
# ### Dos clases de hueco, que es lo que la hace un tablero y no un castigo
#
# La primera versión no tenía alcobas: todo estaba a distancia 3 o más, `top15` daba 88, y el banco
# de pruebas lo cazó — la frontera de una celda guardada se quedaba **clavada en el anillo 9 durante
# los niveles 5 al 9** y luego saltaba siete de golpe. Cuatro niveles que el jugador paga y no nota
# delante de un jefe: exactamente el «muro» que `manage.py balance` existe para encontrar.
#
# Las seis alcobas lo arreglan, y lo arreglan por la razón buena: son **pocas** y están a distancia
# 2, así que un ejército pequeño encuentra dónde agarrarse y uno grande no puede aprovecharlas más
# de seis veces. Es la misma estructura que la galería fina de La Serpiente — la primera decisión
# del tablero es quién se lleva las buenas — y es lo que convierte «duro» en «hay que pensarlo».
#
# ### Tres brechas
#
# Y ésa es la segunda mitad. Con la colocación **congelada después de la primera oleada**, tres
# frentes convierten concentrar en una apuesta: lo que se pone mirando al norte no sirve al este, y
# a partir de la oleada 2 ya no se puede mover. Es lo que hace que la guarnición de la Guardia
# —que concentra la vida en pocos cuerpos— duela de verdad aquí y no en La Serpiente.
BOVEDA = [
    '#######E#######',
    '#....##.##....#',
    '#....##.##....#',
    '#.....#.#.....#',
    '###.###.###.###',
    '#######.#######',
    'E......O......E',
    '###############',
    '###.#######.###',
    '#....#####....#',
    '#....#####....#',
    '#....#####....#',
    '###############',
]

# Las tres que entran en el sorteo de una celda normal. La Bóveda **no está aquí** a propósito: no
# se sortea, se asigna.
ARCHETYPES = (
    {'key': 'serpiente', 'name': 'La Serpiente', 'rows': SERPIENTE},
    {'key': 'pinzas', 'name': 'Las Pinzas', 'rows': PINZAS},
    {'key': 'desfiladero', 'name': 'El Desfiladero', 'rows': DESFILADERO},
)

# La arena de las celdas guardadas.
VAULT = {'key': 'boveda', 'name': 'La Bóveda', 'rows': BOVEDA}


def parse_template(rows):
    """Convierte una plantilla en la forma que espera el resto del motor.

    Devuelve las mismas claves que devolvía el generador procedimental, así que ni el
    simulador ni el cliente notan el cambio: solo dejan de recibir laberintos aleatorios y
    empiezan a recibir circuitos.
    """
    height = len(rows)
    width = len(rows[0])
    for index, row in enumerate(rows):
        if len(row) != width:
            raise ValueError(f'La fila {index} mide {len(row)} y no {width}')

    rubble, entries, centre = [], [], None
    for y, row in enumerate(rows):
        for x, char in enumerate(row):
            if char == '#':
                rubble.append([x, y])
            elif char == 'E':
                entries.append([x, y])
            elif char == 'O':
                centre = [x, y]
            elif char != '.':
                raise ValueError(f'Carácter desconocido {char!r} en ({x}, {y})')

    if centre is None:
        raise ValueError('La plantilla no tiene objetivo (O)')
    if not entries:
        raise ValueError('La plantilla no tiene ninguna entrada (E)')

    return {
        'width': width,
        'height': height,
        'centre': centre,
        'entries': entries,
        'rubble': rubble,
    }
