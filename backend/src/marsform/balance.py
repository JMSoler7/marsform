"""El banco de pruebas de la dificultad.

### Por qué existe

«Que conquistar una parcela se sienta difícil, pero no desmesurado» es un requisito real y no se
puede cumplir a ojo. La curva depende de cinco cosas que se multiplican entre sí — la defensa del
anillo, la presión que la convierte en vida, la forma de la oleada, el daño del autómata y cuántas
plazas tiene su taller — y cambiar cualquiera mueve todas las demás. Sin medirlo, ajustar un número
es apostar.

Así que esto juega asedios de verdad. **El mismo motor, los mismos tableros, las mismas oleadas**
que un jugador: nada de una fórmula que aproxime el combate, porque la fórmula sería lo que hay que
comprobar. Lo único simulado es el jugador, y se simula el jugador *competente* — planta todo lo que
tiene lo más lejos posible del camino sin perderlo de vista — porque la pregunta es si una celda es
tomable, no si se puede jugar mal.

### Qué contesta

- `frontier(level)` — hasta qué anillo llega un taller de este nivel. La cifra que define el ritmo.
- `grid()` — la tabla entera de nivel × anillo, con el control que queda. Es donde se ve si la
  curva sube suave o tiene un muro.
- `wallet_time(level)` — cuánto tarda una colonia en pagar el siguiente nivel. La otra mitad del
  «se siente difícil»: no basta con que sea posible, tiene que costar.

Se usa desde `manage.py balance` para mirarla, y desde `tests.py` para que un cambio de números que
rompa la curva salte en rojo en vez de descubrirse jugando.
"""

from decimal import Decimal

from django.conf import settings

from . import siege as engine
from . import terrain

# Cuánto control hay que conservar para que la celda sea tuya. El mismo umbral que el juego.
HOLD = settings.GAME_SIEGE_HOLD


def competent_spots(board, reach, count):
    """Dónde planta sus máquinas un jugador que sabe lo que hace.

    Dos reglas, y las dos salen de la geometría del alcance.

    1. **Se planta lo más cerca del camino que el tablero deje.** Aquí había una distancia mínima de
       2 casillas, justificada con que «un atacante solo golpea lo que tiene pegado» — y eso no
       existe: un atacante no golpea a un autómata, no tiene vida que quitarle. Era un resto de
       cuando los soldados tenían vida.

       Mientras el alcance fue un cuadrado la regla no costaba nada, y está medido: `2R+1` casillas
       de camino cubiertas tanto desde distancia 1 como desde distancia R, y la frontera idéntica
       con y sin ella. Con el alcance circular sí cuesta —lo cubierto es `2√(r²−d²)`, así que
       acercarse cubre más— y por eso se ha ido: mantenerla habría hecho que el jugador simulado
       midiera por debajo de lo que un jugador puede hacer.
    2. **Se reparten a lo largo del recorrido, no se apilan.** Cobertura por conjuntos, con la
       estrategia codiciosa de siempre: cada máquina va donde cubra más camino de lo que todavía
       no cubre nadie. Apilarlas donde más se cruza el camino es el error clásico del jugador
       nuevo — a un atacante bajo fuego durante todo el trayecto le da tiempo a morir mucho antes
       de llegar — así que un simulador que apilara mediría el techo del jugador malo.

    Los empates van por coordenada para que dos ejecuciones den el mismo plan: todo el motor está
    escrito sin dados y medir con dados no mediría nada.
    """
    route = [tuple(cell) for cell in board['route']]
    candidates = []
    for x in range(board['width']):
        for y in range(board['height']):
            if not engine.placeable(board, x, y):
                continue
            # Todo lo legal que vea algo de camino, **sin distancia mínima**. Y en línea recta, que
            # es como mide el combate desde que el alcance es un círculo. Como las dos posiciones se
            # desplazan medio al centro de su casilla, medir por índices da lo mismo.
            watched = frozenset(
                cell for cell in route
                if engine.distance(x, y, cell[0], cell[1]) <= float(reach)
            )
            if watched:
                candidates.append((x, y, watched))

    # Sin ni un sitio seguro y con alcance, se juega lo que haya: es lo que haría un jugador, y
    # dejar la lista vacía haría que el tablero pareciera invencible cuando solo es incómodo.
    if not candidates:
        return [
            (x, y)
            for x in range(board['width']) for y in range(board['height'])
            if engine.placeable(board, x, y)
        ][:count]

    chosen = []
    covered = set()
    while len(chosen) < count and candidates:
        best = max(
            candidates,
            key=lambda c: (len(c[2] - covered), len(c[2]), -c[0], -c[1]),
        )
        chosen.append((best[0], best[1]))
        covered |= best[2]
        candidates.remove(best)
        # Cuando ya está cubierto todo el camino, lo que queda es doblar fuego donde más pasa
        # gente: se reinicia la cuenta y la siguiente vuelve a elegir por cobertura absoluta.
        if covered >= set(route):
            covered = set()
    return chosen


def fighters_for(power, reach, count, role='shooter', targets=1, cadence=1, splash=0,
                 board=None):
    """Las máquinas de un plantel, ya colocadas en el tablero."""
    spots = competent_spots(board, reach, count)
    return [
        {
            # **Al centro de la casilla.** Las posiciones son continuas desde la colocación libre, y
            # `competent_spots` razona por casillas: mandar el par entero pone la máquina en la
            # esquina, media casilla más lejos de donde el jugador la pondría. Eso le costó dos
            # anillos al nivel 2 en la primera medición después del cambio.
            'id': index + 1, 'x': x + 0.5, 'y': y + 0.5,
            'power': Decimal(power), 'reach': reach, 'role': role,
            'cadence': cadence, 'splash': splash, 'targets': targets,
        }
        for index, (x, y) in enumerate(spots)
    ]


def play_cell(x, y, power, reach=Decimal('3'), count=1, targets=1, guarded=False):
    """Juega un asedio completo contra esta celda y devuelve el control que queda.

    Las tres oleadas seguidas, arrastrando el control de una a la siguiente, que es como se juega
    de verdad: una celda no se pierde en la primera oleada, se pierde por acumulación.

    `guarded` juega la celda **como si escondiera algo**: La Bóveda y la Guardia. Es un parámetro y
    no una consulta al mapa porque dónde está cada hallazgo depende de la semilla de la partida, y
    lo que hay que medir no es una partida concreta: es si la pelea del jefe se puede ganar al nivel
    en el que el juego la pone delante. Ver `manage.py balance --guarded`.
    """
    board = engine.build_board(x, y, guarded)
    ring = terrain.cell_ring(x, y)
    waves = engine.plan_waves(
        terrain.cell_defence(x, y), ring, board['entries'], x, y, guarded)
    units = fighters_for(power, reach, count, targets=targets, board=board)
    if not units:
        return Decimal('0')

    control = settings.GAME_SIEGE_CONTROL
    for wave in waves:
        result = engine.simulate_wave(board, wave, units, control)
        control = result['control']
        if control <= 0:
            break
    return control


def ring_sample(ring, samples=6):
    """Unas cuantas celdas de un anillo, repartidas.

    Un anillo no es uniforme — `cell_variation` le da a cada celda su propio multiplicador, que es
    lo que hace que haya puntos blandos que buscar — así que medir una sola celda mide su suerte.
    Se muestrea el anillo y se informa del peor y del mejor caso.
    """
    cells = []
    step = max(1, (8 * ring) // samples)
    index = 0
    for dx in range(-ring, ring + 1):
        for dy in range(-ring, ring + 1):
            if max(abs(dx), abs(dy)) != ring:
                continue
            if index % step == 0:
                cells.append((dx, dy))
            index += 1
    return cells[:samples]


# ── por qué el daño de sobra no vale nada, y qué se hace con eso ──────────────
#
# El hallazgo que sacó este banco de pruebas la primera vez que se ejecutó, y que cambió el
# diseño de la escalera entera:
#
# Una máquina dispara **una vez por tick** y el daño se acumula en el objetivo. Así que lo que
# mata no es su daño, es `min(1, daño / vida) × objetivos` bichos por tick. En cuanto el daño
# iguala la vida de un bicho, **subirlo más no mata a nadie más**: sobra, y se tira.
#
# Con la primera configuración eso pasaba en el nivel 5. Los niveles 2, 3 y 4 abrían cero anillos
# — el jugador pagaba y no notaba nada — y el 5 abría diez de golpe, porque el hito de plazas
# duplica los disparos por tick, que es lo único que de verdad sube el techo. La tabla lo decía
# con dos palabras repetidas: «muro, muro, muro, salto».
#
# La causa: la vida de un bicho crece con la raíz de la defensa de la celda — o sea `1,12` por
# anillo — y el daño crecía a `1,35` por nivel. El daño se despegaba y a partir de ahí la escalera
# era decoración.
#
# **El arreglo es separar dos curvas que compartían un número.** El coste de subir un taller sigue
# creciendo a `level_growth` (1,35): eso es el grindeo de dinero, y tiene que doler. El daño crece
# a `power_growth`, mucho más despacio, lo justo para no despegarse nunca de la vida del bicho. Así
# cada tramo de daño mata algo más y cada hito de plazas u objetivos sube el techo, que es
# exactamente la alternancia que el diseño pedía.


# El crecimiento del daño por nivel. Ver el bloque de arriba para por qué no es el mismo número
# que el del coste.
POWER_GROWTH = Decimal('1.2')


def cell_power(level, base=Decimal('2'), growth=POWER_GROWTH):
    """El daño de una máquina cuyo taller está en este nivel."""
    return (Decimal(base) * Decimal(growth) ** (level - 1)).quantize(Decimal('0.01'))


def milestone_at(level, ladder, key, default=1):
    """El valor de `key` en este nivel, según una escalera `{nivel: {clave: valor}}`.

    Devuelve entero: sirve para plazas y objetivos, que se cuentan. Los radios no —son decimales
    desde que el alcance es un círculo— y para ésos está `reach_at`.
    """
    value = default
    for at in sorted(int(k) for k in ladder):
        if at <= level and key in ladder[str(at)]:
            value = ladder[str(at)][key]
    return int(value)


def reach_at(level, ladder=None, key='raso'):
    """El radio de alcance de este nivel, en casillas y con decimal."""
    value = base_reach(key)
    for at in sorted(int(k) for k in (ladder or {})):
        if at <= level and 'reach' in ladder[str(at)]:
            value = Decimal(str(ladder[str(at)]['reach']))
    return value


def base_reach(key='raso'):
    """El radio de alcance de nivel 1 de un chasis, leído de la base de datos.

    Estaba cableado a 2 en dos sitios, y con el alcance cuadrado eso era cierto por casualidad. Al
    pasar a círculos el radio base subió a 3 y el jugador simulado se quedó midiendo con el 2 viejo
    — peleaba con un tercio menos de alcance del que tiene, y el nivel 1 dejó de poder tomar el
    primer anillo. Se lee, como la escalera y como el daño.
    """
    from .models import SoldierType
    kind = SoldierType.objects.filter(key=key).first()
    return Decimal('3') if kind is None else Decimal(kind.reach)


def chassis_ladder(key='raso'):
    """La escalera real de un chasis, leída de la base de datos.

    Se lee y no se copia: el banco de pruebas tiene que medir **la configuración que se va a
    jugar**, no una copia de ella que se queda vieja en cuanto alguien toca una migración. Es la
    diferencia entre una herramienta y un adorno.
    """
    from .models import SoldierType
    kind = SoldierType.objects.filter(key=key).first()
    if kind is None:
        return {}, Decimal('2')
    return dict(kind.milestones or {}), Decimal(kind.power)


def slots_at(level, ladder=None):
    """Cuántas máquinas pone un taller de este nivel."""
    return milestone_at(level, ladder or {}, 'slots')


def targets_at(level, ladder=None):
    """A cuántos bichos pega a la vez."""
    return milestone_at(level, ladder or {}, 'targets')


def frontier(level, max_ring=30, ladder=None, base=Decimal('2'),
             growth=Decimal('1.2'), guarded=False, **kwargs):
    """Hasta qué anillo llega un taller de este nivel.

    El anillo más alto en el que **todas** las celdas muestreadas se pueden tomar. Se exige todas
    y no la mejor a propósito: un anillo del que solo se puede tomar una celda de seis no es un
    anillo conquistado, es un punto blando, y la frontera solo avanza cuando la colonia puede
    empujar por donde le convenga.
    """
    power = cell_power(level, base, growth)
    count = slots_at(level, ladder)
    targets = targets_at(level, ladder)
    reach = reach_at(level, ladder)
    reached = 0
    for ring in range(1, max_ring + 1):
        if all(
            play_cell(x, y, power, reach=reach, count=count, targets=targets,
                      guarded=guarded) >= HOLD
            for x, y in ring_sample(ring)
        ):
            reached = ring
        else:
            break
    return reached


def winnable(level, rings, ladder=None, base=Decimal('2'), growth=None, samples=6,
             guarded=False):
    """Cuántas de las celdas muestreadas de `rings` se pueden tomar en este nivel.

    La segunda métrica, y hace falta porque `frontier` **miente por lo bajo**: exige que se pueda
    tomar el anillo entero, así que un nivel que convierte tres celdas duras de seis en tomables
    aparece como «muro» cuando en realidad ha abierto media frontera. Un anillo no es uniforme —
    `cell_variation` le da a cada celda su propio multiplicador — y esa irregularidad es
    precisamente el terreno donde el jugador nota que ha mejorado antes de poder empujar el anillo
    completo.
    """
    power = cell_power(level, base, growth or POWER_GROWTH)
    count = slots_at(level, ladder)
    targets = targets_at(level, ladder)
    reach = reach_at(level, ladder)
    won = 0
    total = 0
    for ring in rings:
        for x, y in ring_sample(ring, samples):
            total += 1
            if play_cell(x, y, power, reach=reach, count=count, targets=targets,
                         guarded=guarded) >= HOLD:
                won += 1
    return won, total


def grid(levels=range(1, 21), rings=range(1, 21), ladder=None,
         base=Decimal('2'), growth=Decimal('1.2')):
    """La tabla entera: para cada nivel y anillo, el control que queda en el peor caso.

    Es la vista que hace visible la forma de la curva. Lo que se busca es una diagonal ancha —
    cada nivel abre uno o dos anillos — y lo que hay que cazar son los saltos: un nivel que abra
    seis anillos de golpe es un hito mal puesto, y uno que no abra ninguno es un nivel que el
    jugador paga y no nota.
    """
    rows = []
    for level in levels:
        power = cell_power(level, base, growth)
        count = slots_at(level, ladder)
        targets = targets_at(level, ladder)
        row = []
        for ring in rings:
            worst = min(
                play_cell(x, y, power, count=count, targets=targets)
                for x, y in ring_sample(ring, samples=4)
            )
            row.append(worst)
        rows.append({'level': level, 'power': power, 'slots': count,
                     'targets': targets, 'control': row})
    return rows


def upgrade_cost(level, key='raso'):
    """Lo que cuesta pasar de `level` a `level + 1`, en monedas.

    Leído del blueprint y no cableado: el precio base y su crecimiento cambian con las
    migraciones — la economía de capacidad los movió de golpe al fundir los recursos en monedas —
    y un banco de pruebas con el número copiado mediría una partida que ya no se juega.
    """
    from .models import BuildingBlueprint
    blueprint = BuildingBlueprint.objects.filter(key=key).first()
    if blueprint is None:
        return Decimal('0')
    return blueprint.cost_at(level).get('money', Decimal('0')).quantize(Decimal('1'))


def wallet_time(level, banks=1, bank_level=1):
    """Segundos de juego para pagar el nivel siguiente **solo con los bancos**.

    La otra mitad de «se siente difícil»: que una celda sea tomable no basta, el nivel que la hace
    tomable tiene que costar. Y es la mitad que el jugador nota como *ritmo*, así que un número
    aquí vale más que una intuición.

    ### Lo que este número NO cuenta, y el error que costó

    No cuenta el botín. Y el botín es la entrada dominante: una celda del anillo 23 paga 27.745
    monedas, que son treinta y siete horas de un banco de nivel 1. Durante toda una revisión de
    balance esta función fue la única cifra de dinero que la tabla enseñaba, así que el informe
    decía «treinta y nueve horas para pagar el nivel 20» mientras en la partida real ese nivel se
    pagaba con una celda. De ahí salió que sobrara el dinero sin que ninguna medición lo dijera.

    Así que esto es **el suelo**: lo que tarda una colonia que no conquista nada. Lo que entra de
    verdad lo dice `loot_at`, y la tabla del comando enseña las dos al lado — una sola de las dos
    cifras no es una medición, es media.

    Dos palancas, no una: cuántos bancos hay y **de qué nivel**. La segunda volvió a existir cuando
    los productores abrieron escalera; antes de eso este parámetro estuvo un tiempo midiendo un
    escenario imposible, que es peor que no medir.
    """
    from .models import BuildingBlueprint
    bank = BuildingBlueprint.objects.filter(key='banco').first()
    if bank is None:
        return None
    rate = Decimal(banks) * bank.rate_at(bank_level)
    if rate <= 0:
        return None
    return int(upgrade_cost(level) / rate)


def loot_at(ring, samples=12):
    """Lo que paga una celda media de este anillo, en monedas.

    La entrada de verdad de la economía, y la que faltaba en la tabla. Se muestrea el anillo porque
    `GAME_DEFENCE_SPREAD` da a cada celda su propio multiplicador: una sola celda no representa a
    su anillo, y la peor y la mejor se llevan un 30 % entre ellas.
    """
    total = Decimal('0')
    perimeter = 8 * ring
    for step in range(samples):
        x, y = terrain.ring_cell(ring, (step * perimeter) // samples)
        total += terrain.cell_defence(x, y) * settings.GAME_CONQUEST_LOOT
    return (total / samples).quantize(Decimal('1'))
