"""La brigada: conquistar como una obra, no como una batalla.

### Por qué existe

Antes se conquistaba con un asedio, un tower defence, y un tower defence **te saca del mapa**: pulsas una celda, se funde a
negro, y apareces en un tablero de 13×11 que no tiene tu muralla, ni tus edificios, ni el nido que
llevabas veinte minutos mirando. Todo lo que la dirección artística construyó para que el sitio
importe se apaga justo en el instante en que se decide algo.

Así que aquí las máquinas dejan de ser un ejército y pasan a ser **una brigada**. Cada chasis es un
*oficio* —prospectar, romper, escoltar, allanar, enfriar, remachar— y tomar una celda es una
**obra** que ocurre en el mapa, en el sitio, con las máquinas encima y el reloj corriendo.

### Las cuatro fases, y qué decide cada una

    prospección → brecha → limpieza → consolidación

Cada fase tiene un **verbo**, que es el rol que la hace bien: la máquina de ese rol rinde el doble
en esa fase. Y algunas fases tienen además un **requisito**, que no es lo mismo: sin la máquina que
pide, la fase **no avanza**. Los requisitos no se inventan aquí — salen de los rasgos que la celda
ya tenía en las guarniciones de `bichos`, así que la cerradura del velo sigue siendo la del velo:

| rasgo de la celda | fase que bloquea | llave |
| --- | --- | --- |
| velo | prospección | Zumbador — es lo único que *ve* lo que hay ahí |
| coraza | brecha | Oruga — hay que romper antes de entrar |
| prole | consolidación | Rodillo — si no se sellan los túneles, se reinfesta |
| *siempre* | limpieza | Trípode — algo tiene que escoltar |

La limpieza pide escolta **siempre**, y eso es a propósito: es el único requisito que la colonia
tiene garantizado desde el aterrizaje (se aterriza con el Trípode), así que la apertura se juega con
lo que hay. Lo que escasea no es el chasis, son sus **plazas**: dos frentes abiertos y un solo
Trípode de nivel 1 ya es una decisión.

### Lo que hace que esto no sea un juego de esperar

Tres cosas, y las tres son de reparto y no de reflejos:

1. **Las máquinas son de un frente a la vez.** Una plaza ocupada en una obra no está en otra. Con
   varios frentes abiertos, la brigada se reparte y siempre hay algo que va despacio.
2. **Los contratiempos.** A mitad de fase, la celda pide una máquina concreta —un derrumbe pide
   Rodillo, una veta de gas pide Nevera, una avería pide Remachadora— y si no está en el sitio, la
   fase **cuesta más trabajo**. No hay reloj de reflejos: es un punto de control que se cruza mejor
   o peor. Y son deterministas, así que una celda siempre pide lo mismo: se pueden leer en el
   informe antes de empezar, y volver con la brigada correcta es la jugada.
3. **El trabajo se queda, pero se cura.** Abandonar una obra deja la defensa de la celda por donde
   iba —la misma regla que un asedio perdido, `Parcel.record_assault`— y desde ahí se regenera. Ir
   y volver funciona; ir y volver *tarde*, no.

### La configuración

Las funciones que dependen de una cifra reciben `ajustes`: un objeto con las `GAME_*`. Si no llega,
son los de Django; el motor (`motor/obra.py`) lo pasa siempre.

### Lo que NO hace

No ataca la colonia. La sensación de estar dentro del muro es que **dentro no pasa nada**: el
peligro está en la obra, fuera, y lo único que se pierde ahí es trabajo. Un modelo de incursiones
que llegaran a la ciudad existe como idea y está descartado a propósito.
"""

import math
from decimal import ROUND_DOWN, ROUND_HALF_UP, ROUND_UP, Decimal

from django.conf import settings

from . import bichos
from . import terrain
from .motor import planeta

ZERO = Decimal('0')
CENTS = Decimal('0.01')


# ── las fases ────────────────────────────────────────────────────────────────
#
# **Una celda no tiene cuatro fases: tiene las que su anillo haya abierto.**
#
# Ésta es la escalera del juego entero, y sustituye a la lista fija de cuatro. La idea es que cada
# fase pide **su** máquina —sin ella no avanza— así que el número de fases de una celda es el número
# de chasis que hace falta llevar, y eso es lo que bloquea zonas del mapa y obliga a salir a buscar:
#
#     anillo  fases                                                         chasis que pide
#      1-5    limpieza                                                      Trípode
#      6-7    enfriado · limpieza                                           + Nevera
#      8-9    enfriado · brecha · limpieza                                   + Oruga
#     10-12   prospección · enfriado · brecha · limpieza                     + Zumbador
#     13-16   ... · consolidación                                            + Rodillo
#      17+    ... · apuntalado                                              + Remachadora
#
# `ring` es el anillo desde el que la fase aparece, y **siempre va detrás de la banda donde se
# desentierra su chasis** (`GAME_CACHE_BANDS`): la Oruga cae entre el 5 y el 7, así que la brecha
# empieza en el 8. Lo comprueba `OperationTests.test_no_phase_arrives_before_its_machine`.
#
# `weight` es lo que pesa la fase, y las que hay en una celda **se normalizan**: una celda de una
# fase se lleva todo el trabajo en ella. El total no cambia — sigue siendo la defensa por
# `GAME_OPERATION_WORK` — lo que cambia es en cuántos tramos viene y quién puede hacerlos.
#
# El orden de la tupla es el orden en el que se trabajan, que no es el orden en el que aparecen:
# prospectar va primero cuando existe, y apuntalar antes de sellar.
PHASES = (
    dict(key='prospeccion', name='Prospección', role='scout', ring=10, weight=Decimal('1.5'),
         note='Leer el terreno: qué hay debajo y por dónde se entra.'),
    dict(key='enfriado', name='Enfriado', role='freezer', ring=6, weight=Decimal('1.5'),
         note='Los túneles hondos echan gas caliente. Sin enfriarlos no se puede bajar.'),
    dict(key='brecha', name='Brecha', role='mortar', ring=8, weight=Decimal('3'),
         note='Abrir el suelo y derribar la quitina que tapa la boca del nido.'),
    dict(key='limpieza', name='Limpieza', role='shooter', ring=0, weight=Decimal('4'),
         note='Vaciar el nido. Es la fase en la que se pelea, y la única que tiene toda celda.'),
    dict(key='apuntalado', name='Apuntalado', role='mender', ring=17, weight=Decimal('1.5'),
         note='Una galería de este tamaño se hunde encima de la brigada si no se apuntala.'),
    dict(key='consolidacion', name='Consolidación', role='roller', ring=13, weight=Decimal('1.5'),
         note='Sellar los túneles y allanar el suelo para que se pueda construir.'),
)

PHASE_KEYS = tuple(phase['key'] for phase in PHASES)

# La fase que bloquea cada rasgo, y con qué rol se desbloquea. Las claves de los rasgos son las de
# `bichos`: se leen de allí y no se copian, porque quien decide qué trae una celda es la guarnición.
LOCKS = {
    bichos.VEIL: ('prospeccion', 'scout'),
    bichos.PLATE: ('brecha', 'mortar'),
    bichos.BROOD: ('consolidacion', 'roller'),
}

# Aquí estaba `ESCORT`, el requisito de escolta en la limpieza. Se ha ido porque ya no es una
# excepción: **cada fase pide su oficio**, y la limpieza es la fase del Trípode. Y como toda celda
# tiene limpieza —es la única con `ring` cero— la escolta sigue siendo obligatoria en todas partes,
# que era lo que la regla decía.


# ── los contratiempos ────────────────────────────────────────────────────────
#
# Uno por fase, elegido por el hash de la celda, y uno por rol: los seis existen para que los seis
# chasis tengan un motivo de estar **en el sitio** y no solo de existir.
#
# Lo que cuesta no atenderlo es trabajo de más, nunca la obra entera: un contratiempo es un peaje,
# y un peaje que se puede pagar es lo que separa un problema de un muro.
#
# **Y una celda solo puede pedir chasis que ya pedía.** Ver `setbacks`: el sorteo se hace entre los
# contratiempos cuyo rol es el de alguna fase de la celda, no entre los seis. Sin eso, una celda de
# anillo 1 —una fase, limpieza, la que el Trípode hace— sacaba una veta de gas a mitad de obra y
# pedía una Nevera que la colonia no encontrará hasta el anillo 5: un peaje que no se puede pagar
# **es** un muro, y encima uno que no se ve venir. La escalera de las fases ya dice qué hace falta
# para cada celda, y los contratiempos tienen que hablar el mismo idioma.
SETBACKS = (
    dict(key='derrumbe', name='Derrumbe', needs='roller',
         note='El túnel se ha hundido. Sin un Rodillo que lo allane, hay que rodearlo.'),
    dict(key='gas', name='Veta de gas', needs='freezer',
         note='Gas caliente en la brecha. Sin una Nevera que la enfríe, se trabaja a ratos.'),
    dict(key='averia', name='Avería', needs='mender',
         note='Una máquina se ha atascado. Sin remaches, se pierde lo que llevaba hecho.'),
    dict(key='eclosion', name='Eclosión', needs='shooter',
         note='Ha eclosionado una puesta dentro de la obra. Sin escolta, se rehace el tramo.'),
    dict(key='basalto', name='Roca madre', needs='mortar',
         note='Basalto macizo. Sin nada que lo rompa, se pica a mano.'),
    dict(key='polvareda', name='Polvareda', needs='scout',
         note='El polvo lo tapa todo. Sin ojos, la brigada trabaja a ciegas.'),
)


def cell_traits(x, y, guarded=False, con_plantas=False, cuerpo=planeta.MARTE):
    """Los rasgos que trae esta celda, leídos de su guarnición.

    De `bichos.pick_roster` y no de una tabla nueva: **es la misma celda**. Lo que en el asedio era
    «esta oleada trae velados» aquí es «esta celda no se puede prospectar sin ojos», y las dos
    lecturas tienen que salir del mismo sitio o el mapa contaría dos cosas distintas del mismo
    terreno.
    """
    roster = roster_of(x, y, guarded, con_plantas, cuerpo)
    return tuple(dict.fromkeys(
        trait for caste in {c for bag in roster['waves'] for c in bag}
        for trait in bichos.traits_of(caste)
    ))


def roster_of(x, y, guarded=False, con_plantas=False, cuerpo=planeta.MARTE):
    """La guarnición de la celda, para que el informe pueda nombrarla igual que antes."""
    return bichos.pick_roster(x, y, terrain.cell_ring(x, y), guarded, con_plantas, cuerpo)


def roster_forces(roster):
    """Las fases que **fuerza** una guarnición por los rasgos que trae, tengan o no su anillo.

    Es la variedad dentro de un anillo: una celda velada trae prospección aunque su anillo no la
    traiga. Viaja en `/config/` porque el mapa la necesita para marcar celdas cerradas.
    """
    forced = []
    for caste in dict.fromkeys(c for bag in roster['waves'] for c in bag):
        for trait in bichos.traits_of(caste):
            if trait in LOCKS and LOCKS[trait][0] not in forced:
                forced.append(LOCKS[trait][0])
    return forced


def roster_needs(roster):
    """Todos los roles que pide una guarnición, sin contar la escolta.

    Dos fuentes en una lista: **su llave** —la máquina sin la que su nido no se vacía, ver
    `needs` en `bichos`— y **las cerraduras de sus rasgos**, que son las de las castas que trae. Se
    juntan aquí porque quien pregunta «¿qué me va a pedir esta celda?» no distingue entre las dos, y
    porque el cliente necesita la lista entera para poder marcar el mapa: es lo único de esto que
    viaja en `/config/`.
    """
    needs = []
    if roster.get('needs'):
        needs.append(roster['needs'])
    for caste in dict.fromkeys(c for bag in roster['waves'] for c in bag):
        for trait in bichos.traits_of(caste):
            if trait in LOCKS and LOCKS[trait][1] not in needs:
                needs.append(LOCKS[trait][1])
    return needs


def phases_for(x, y, guarded=False, con_plantas=False, cuerpo=planeta.MARTE):
    """Las fases que tiene **esta** celda, en el orden en el que se trabajan.

    Dos cosas las deciden:

    1. **El anillo.** Cada fase aparece a partir de su `ring`, y su `ring` va detrás de la banda
       donde se desentierra su chasis. Eso convierte «cuántas fases tiene una celda» en «cuántas
       máquinas hay que haber encontrado», que es la escalera del juego.
    2. **Los rasgos.** Una celda velada trae prospección aunque su anillo no la traiga todavía, una
       acorazada trae brecha y una con prole trae consolidación. Es lo que hace que dentro de un
       mismo anillo no todas las celdas pidan lo mismo — y lo que deja que un rasgo signifique algo
       cuando su fase ya venía puesta: entonces no añade nada, y la celda es la de siempre.
    """
    ring = terrain.cell_ring(x, y)
    traits = cell_traits(x, y, guarded, con_plantas, cuerpo)
    forced = {LOCKS[trait][0] for trait in traits if trait in LOCKS}
    return tuple(
        phase for phase in PHASES
        if ring >= phase['ring'] or phase['key'] in forced
    )


# Cómo se llama cada oficio en castellano, para las frases del servidor. El cliente tiene su propia
# tabla con nombres de chasis (`game/operations.js`): aquí hacen falta los pocos sitios en los que el
# servidor escribe una frase, y tenerlos en dos idiomas de datos distintos sería peor que repetirlos.
TRADES = {
    'shooter': 'escolta',
    'freezer': 'frío',
    'mortar': 'artillería',
    'scout': 'ojos',
    'roller': 'peso',
    'mender': 'remaches',
}

# Aquí y no en `bichos`, que no puede ver `LOCKS` ni `TRADES`: falla al arrancar igual.
bichos.comprobar_cerraduras(bichos.CUERPOS, LOCKS, TRADES)


def trade_name(role):
    """El nombre del oficio, o el propio rol si es uno que todavía no tiene nombre."""
    return TRADES.get(role, role)


def roles_needed(x, y, guarded=False, con_plantas=False, cuerpo=planeta.MARTE):
    """Los oficios que hacen falta para esta celda, **una vez cada uno y en orden de fase**.

    Es lo que se recluta al abrir una obra: una máquina de cada. Sale de `requirements` para que no
    haya dos definiciones de «qué pide esta celda», y se aplana con `dict.fromkeys` porque el orden
    de las fases es el orden en el que se trabaja — si falta alguien, el que falta primero es el que
    para la obra antes.
    """
    return list(dict.fromkeys(
        role for roles in requirements(x, y, guarded, con_plantas, cuerpo).values()
        for role in roles
    ))


def requirements(x, y, guarded=False, con_plantas=False, cuerpo=planeta.MARTE):
    """Qué hace falta en cada fase para que avance, como `{fase: [roles]}`.

    Una sola regla desde que las fases son variables: **cada fase pide su oficio**. La limpieza pide
    escolta, la brecha pide artillería, el enfriado pide frío. No hay una segunda lista de llaves
    por guarnición — la tenía, y era decir lo mismo dos veces: si una celda pide una Nevera, lo que
    pasa es que tiene fase de enfriado.

    Sigue siendo una lista por fase y no un rol, porque una fase forzada por un rasgo podría algún
    día pedir dos cosas, y el panel ya dibuja un candado por cada una.
    """
    phases = phases_for(x, y, guarded, con_plantas, cuerpo)
    return {phase['key']: [phase['role']] for phase in phases}


def setbacks(x, y, guarded=False, ajustes=settings, con_plantas=False, cuerpo=planeta.MARTE):
    """Los contratiempos de esta celda: uno por fase, con su punto de la fase.

    Deterministas por celda, como todo lo demás del planeta, y por dos razones. Una: el informe
    puede enseñarlos antes de empezar, así que volver con la brigada correcta es una jugada y no un
    premio de lotería. Y dos: una celda que te salió mal te sale mal igual, que es lo que hace que
    aprender sirva para algo.

    **El sorteo es entre los que la celda puede pagar**, que son los de los oficios de sus propias
    fases. Una celda de una sola fase pide lo que esa fase ya pedía —y por eso su contratiempo sale
    atendido: la máquina tiene que estar ahí para que la fase avance— así que en la apertura el
    contratiempo es lo que cuenta qué es un contratiempo, sin cobrar por la clase. Donde muerde es
    donde el reparto duele: tres fases son tres oficios, y con dos plazas por taller no caben los
    tres a la vez en la misma obra.

    `at` es la fracción de la fase en la que aparece, y nunca al principio ni al final: en el borde
    se cruzaría en el mismo tick que el cambio de fase y no se vería.
    """
    plan = []
    phases = phases_for(x, y, guarded, con_plantas, cuerpo)
    roles = {phase['role'] for phase in phases}
    # Si por lo que sea no cuadra ninguno, valen todos: quedarse sin contratiempos es preferible a
    # un `IndexError`, pero una celda sin fases no existe y esto no debería pasar nunca.
    pool = [one for one in SETBACKS if one['needs'] in roles] or list(SETBACKS)
    for index, phase in enumerate(phases):
        pick = bichos._cell_pick(x, y, 3001 + index * 13, len(pool))
        setback = pool[pick]
        at = Decimal('0.3') + Decimal(bichos._cell_pick(x, y, 3101 + index * 7, 5)) / 10
        plan.append({
            'phase': phase['key'],
            'key': setback['key'],
            'needs': setback['needs'],
            'at': str(at),
            'extra': str(ajustes.GAME_OPERATION_SETBACK),
            'done': False,
            'paid': False,
        })
    return plan


def setback_named(key):
    """La ficha de un contratiempo, para que el informe pueda escribir su frase."""
    return next((s for s in SETBACKS if s['key'] == key), None)


# ── el trabajo ───────────────────────────────────────────────────────────────

# ── el barrido ───────────────────────────────────────────────────────────────
#
# Cuántas celdas puede coger un barrido como mucho. No es una limitación técnica: es que un área de
# cuarenta celdas es media pantalla del mapa a cualquier zoom, y lo que el jugador tiene que poder
# ver de un barrido es **su forma** — el cerco, por dónde va, dónde acaba. Veinticuatro es lo que
# cabe leído.
SWEEP_CAP = 24


def sweep_cells(start, free, owned, cost_of, roles_of, takeable=None, cap=SWEEP_CAP):
    """**El área de un barrido**, creciendo desde `start` mientras haya máquinas.

    > «Que si clico con Alt me haga una introspección que comience por la celda que cliques y se
    > extienda por celdas adyacentes (yendo a la siguiente que pide menos recursos) hasta acabarse.»

    Ésta es esa introspección, y crece **de una en una** con tres criterios, en este orden:

    1. **La que más pegada esté al área.** Se cuentan los lados que ya tocan lo trazado y gana el que
       más tiene, así que las escotaduras y los agujeros se rellenan antes de alargarse — un hueco
       rodeado por los cuatro lados es lo primero que entra, y por eso el área nunca tiene agujeros.
    2. **La más cercana a la celda que se pulsó**, en pasos ortogonales. Éste es el criterio que hace
       que el resultado sea **un área cerrada** y no un reguero: sin él, entre candidatas igual de
       pegadas mandaba el precio, y como el precio baja hacia el Núcleo el barrido salía en fila por
       el anillo — «no puedes darme celdas sueltas», y con razón. Con la distancia, el área crece a
       anillos alrededor de donde se pulsó, y eso es un bloque.
    3. **Y entre las igual de pegadas y a la misma distancia, la más barata.** Que es lo que se pidió:
       el trabajo de la celda, que sale de su defensa. Manda la última porque las tres primeras
       deciden la *forma* y ésta decide la *dirección*: con dos lados iguales, se tira por el barato.

    Las candidatas son las celdas libres que tocan por un lado —sin diagonales— al área o a la
    colonia, con el anillo y la coordenada de desempate para que el resultado no dependa del orden en
    el que Python recorra un conjunto.

    Se para cuando la siguiente candidata no se puede cubrir: cada celda pide **una máquina de cada
    oficio de sus fases**, y `free` es lo que hay. El reparto de las que sobren no es asunto de aquí
    (ver `views.sweep_operations`): aquí se decide **hasta dónde llega**.

    Los argumentos son funciones a propósito —`cost_of`, `roles_of`, `takeable`, y `free` un
    diccionario que se consume— para que esto sea aritmética pura y se pueda probar sin base de datos
    ni jugador.

    **`takeable` decide qué celdas no se pueden coger**, y es distinto de `owned`: lo que es tuyo
    cuenta como camino a la muralla, y lo que `takeable` niega —una celda con obra abierta,
    el Núcleo, el borde del sector— **no cuenta ni como camino ni como celda**. La diferencia importó
    de verdad: filtrando las celdas vetadas *después* de crecer, el área salía con agujeros y con trozos
    sueltos al otro lado de ellos. Lo que no se puede coger tiene que estar fuera **durante** el
    crecimiento, o el área deja de ser un área.

    Devuelve la lista de celdas en el orden en el que entraron, que es el orden en el que se
    trabajarán: de la más barata a la más cara, o sea de dentro hacia fuera.
    """
    if not free:
        return []
    area = []
    seen = set()

    def edges(cell):
        x, y = cell
        return ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1))

    def affordable(cell):
        """Si las máquinas que quedan cubren esta celda. Consume las plazas si entra."""
        wanted = {}
        for role in roles_of(cell):
            wanted[role] = wanted.get(role, 0) + 1
        if any(free.get(role, 0) < count for role, count in wanted.items()):
            return False
        for role, count in wanted.items():
            free[role] -= count
        return True

    # La primera tiene que tocar la colonia: un área que empieza en el desierto no llega a la
    # muralla por ningún camino, y la colonia es un solo recinto.
    if start not in owned and not any(side in owned for side in edges(start)):
        return []
    if not free_ground(start, owned, takeable) or not affordable(start):
        return []
    area.append(start)
    seen.add(start)

    while len(area) < cap:
        inside = set(area)
        candidates = set()
        for cell in area:
            for side in edges(cell):
                if side in seen or side in owned:
                    continue
                candidates.add(side)
        candidates = [cell for cell in candidates if free_ground(cell, owned, takeable)]
        if not candidates:
            break

        def hugs(cell):
            """Cuántos lados de esta candidata ya son del área. Cuatro es un agujero."""
            return sum(1 for side in edges(cell) if side in inside)

        def near(cell):
            """Pasos ortogonales desde la celda que se pulsó. Es lo que compacta el área."""
            return abs(cell[0] - start[0]) + abs(cell[1] - start[1])

        # Pegada, cerca y barata, en ese orden. El desempate final es estable —anillo y coordenada—
        # para que el área no dependa de en qué orden recorra Python un conjunto.
        candidates.sort(key=lambda cell: (
            -hugs(cell), near(cell), cost_of(cell), max(abs(cell[0]), abs(cell[1])), cell))
        grew = False
        for cell in candidates:
            seen.add(cell)
            if affordable(cell):
                area.append(cell)
                grew = True
                break
        if not grew:
            # Ninguna de las candidatas cabe con lo que queda: el barrido ha acabado.
            break
    return area


def free_ground(cell, owned, takeable=None):
    """Si el barrido puede coger esta celda: no es tuya y no está vetada.

    Existe para que `sweep_cells` no tenga que saber nada del mapa: lo que le llega es el conjunto de
    lo que ya es tuyo y una función que dice qué está vetado. Ver el bloque de `sweep_cells`.
    """
    return cell not in owned and (takeable is None or takeable(cell))


def work_total(defence, ajustes=settings):
    """Cuánto trabajo cuesta la celda, en **máquina-segundos**.

    Proporcional a su defensa, que sigue siendo la única medida de lo dura que es una celda: la
    cifra del informe vale igual para un asedio que para una obra, y el mapa no tiene que cambiar
    de idioma. Una máquina de nivel 1 rinde 1 por segundo, así que esto son también «segundos de
    una máquina sola».
    """
    return (Decimal(defence) * ajustes.GAME_OPERATION_WORK).quantize(CENTS)


def trabajo_de_horas(x, y, defensa, celdas, ajustes=settings):
    """El trabajo de (x, y) en una colonia de `celdas` celdas, pasada la apertura.

    `None` hasta `GAME_OPERATION_SHORT_CELLS`: ahí vale `work_total` con su prisa. Con más, lo que
    cuenta es cuánto tarda **una máquina de nivel 1 de cada oficio** que la celda pide: de
    `GAME_OPERATION_MIN_SECONDS` en el anillo 1, multiplicados por `GAME_OPERATION_RING_GROWTH` en cada
    anillo, sin pasar de `..._MAX_SECONDS`. Como las
    fases se trabajan una detrás de otra y cada una la hace su oficio, el número de fases no cambia
    ese tiempo, y subir los talleres o mandar más máquinas lo acorta.

    La distancia se lee de la defensa entera de la celda, así que las blandas de un anillo tardan
    algo menos y las duras algo más, sin salirse nunca de los dos extremos. `defensa` es la que
    queda: lo ya derribado y lo que ablanda la batería se descuentan en proporción.
    """
    if celdas <= ajustes.GAME_OPERATION_SHORT_CELLS:
        return None
    entera = terrain.cell_defence(x, y)
    anillo = 1 + (math.log(entera / ajustes.GAME_DEFENCE_BASE)
                  / math.log(ajustes.GAME_DEFENCE_GROWTH))
    crece = float(ajustes.GAME_OPERATION_RING_GROWTH) ** max(0.0, anillo - 1)
    segundos = Decimal(str(min(
        float(ajustes.GAME_OPERATION_MAX_SECONDS), ajustes.GAME_OPERATION_MIN_SECONDS * crece)))
    # Lo que rinde una máquina de nivel 1 en su fase es el factor del oficio. Ver `machine_yield`.
    trabajo = segundos * ajustes.GAME_OPERATION_VERB_FACTOR
    return (trabajo * Decimal(defensa) / entera).quantize(CENTS)


# La cadena: los **tres** que hacen que una colonia se sostenga sola, en el orden en el que se
# pueden construir. La placa no consume nada, el banco bebe luz, y la fábrica de piezas bebe luz y
# da lo que el taller necesita para crecer. Con esos tres la colonia tiene todo lo que no puede
# faltar: electricidad, monedas y piezas.
#
# Eran cuatro —placa, pozo, huerto, banco— cuando el agua y la comida existían, y se quedaron en dos
# con la escalera de los componentes (ver `models.Resource`). La fábrica de
# piezas entró después, cuando el pañol del módulo se cerró: sin piezas de regalo, **subir el taller
# pide una fábrica**, así que la fábrica es el último eslabón de lo que hay que tener y el último
# paso del tour. Ver `GAME_ORIGIN_PARTS`.
#
# Vive aquí porque es lo que define «la apertura» para la prisa; el cliente tiene su propia copia
# para el tour, y las dos dicen lo mismo porque las dos describen la misma dependencia física.
CHAIN = ('solar', 'banco', 'piezas')


def learning(parcels, owned, ajustes=settings):
    """Si la colonia está todavía **en el tutorial**: le falta un eslabón de la cadena.

    Es el tramo de la apertura donde todo va con prisa, y se define por lo que hay en pie y no por
    un contador: mientras falte la placa, el banco o la fábrica de piezas, la colonia no se sostiene
    sola. El tope de celdas es el cinturón — una colonia que no construyera nunca nada no puede
    conquistar a ritmo de tutorial para siempre.

    Vive aparte porque **dos reglas distintas preguntan lo mismo**: la prisa del trabajo (`haste`,
    que después baja en rampa) y las obras instantáneas (`opening_build`, que no tienen rampa: la
    ficha del catálogo promete «al momento» solo mientras el tour lo explica).
    """
    standing = {
        parcel.blueprint.key for parcel in parcels
        if parcel.blueprint_id and parcel.level >= 1
    }
    return bool(set(CHAIN) - standing) and owned <= ajustes.GAME_OPERATION_OPENING


def haste(parcels, owned, ajustes=settings):
    """Por cuánto se divide el trabajo de una obra. Ver `GAME_OPERATION_HASTE` y `..._RAMP`.

    Uno es «sin prisa», el estado normal de una partida. Lo que hay antes son **dos tramos**:

    1. **El tutorial.** Mientras falte un eslabón de la cadena la colonia no se sostiene y está
       aprendiendo, así que el trabajo se divide por doce. La apertura se define por lo que hay en
       pie y no por un contador — con el tope de celdas como cinturón, para que una colonia que no
       construyera nunca nada no pudiera conquistar a ritmo de tutorial para siempre.
    2. **La rampa.** Y después no se vuelve al precio entero de golpe: se baja por tramos de celdas
       conquistadas. Esto lo pidió una medición, no una intuición — ver `tests_hour.py`: con el
       acantilado, la cuarta celda de una partida tardaba cinco segundos y la quinta setenta, justo
       cuando el jugador acaba de aprender a jugar y quiere jugar. La rampa cubre el primer viaje de
       verdad —ir a desenterrar la primera máquina, unas cinco o seis celdas— y se apaga cuando ya
       hay colonia.
    """
    if learning(parcels, owned, ajustes):
        return ajustes.GAME_OPERATION_HASTE
    for limit, divisor in ajustes.GAME_OPERATION_RAMP:
        if owned <= limit:
            return divisor
    return Decimal('1')


def opening_build(seconds, parcels, owned, ajustes=settings):
    """Lo que tarda una obra de construcción **en la apertura**: cero.

    La prisa de la apertura no puede ser solo de la conquista, y la cuenta lo dice: el tour del
    arranque pide cuatro celdas y cuatro edificios, y los edificios eran el poste largo: cuando esto
    se escribió una placa tardaba un minuto, un pozo cinco, un huerto quince y un banco **una
    hora**, con una sola cuadrilla y en fila. Setenta y ocho minutos para acabar el tutorial.

    La tabla entera bajó después a segundos —ver `docs/edificios-y-obra.md` 5.0— así que hoy la
    cadena en fila serían unos cinco minutos y no setenta y ocho. Sigue valiendo la pena: cinco
    minutos de barras siguen siendo más de lo que dura el resto del tour, y lo que se aprende
    mirando una barra es nada.

    Primero se dividió por la prisa y se le puso un tope de dos minutos. Y dos minutos por edificio
    siguen siendo ocho de reloj mirando una barra en la única parte del juego que hay que aprender,
    así que ahora **son instantáneos**: mientras la cadena no esté en pie, construir es pulsar y ya
    está. El aviso de que esto solo pasa ahora lo da el propio tour y la ficha del catálogo, que
    dice «al momento» en vez de un reloj.

    Con la cadena montada vuelven los relojes de siempre: el tiempo de obra es lo que hace que el
    ejército y la economía compitan por la misma cuadrilla, y eso es una tensión de partida en
    marcha y no de tutorial.

    **Y esto no tiene rampa.** La prisa del trabajo baja por tramos después del tutorial (ver
    `haste`), pero las obras instantáneas se cortan en seco al acabar la cadena: la ficha del
    catálogo dice «al momento» y el tour dice «esto solo pasa ahora», así que alargarlo a las doce
    primeras celdas convertiría las dos frases en una mentira a plazos. Se pregunta por `learning`
    y no por el divisor, que es lo que hace la diferencia.
    """
    return 0 if learning(parcels, owned, ajustes) else int(seconds)


def opening_upgrade(seconds, owned, post, level, ajustes=settings):
    """Lo que tarda **el ascenso que el tour pide**: cero.

    El último paso del tutorial es subir el taller del Trípode, y ese ascenso es una obra de nueve
    minutos. Con la cadena ya montada la prisa de la apertura (`haste`) está apagada —vive de que
    falte un eslabón— así que el tour se quedaba bloqueado mirando una barra justo en el paso final,
    después de haber hecho todo lo demás al momento. Nueve minutos es más de lo que dura el resto
    del tutorial entero.

    Así que se mide con otra regla, y sin tocar `haste`: es instantáneo el **primer ascenso de un
    puesto** mientras la colonia siga en la apertura. Las dos condiciones importan. `post`, porque
    ése es el ascenso del que habla el tour y no queremos regalar la cuadrilla a la economía.
    `level == 1`, porque el segundo ascenso del mismo taller ya es partida en marcha: el jugador
    sabe lo que compra y el tiempo de obra vuelve a ser lo que hace que el ejército y la economía se
    peleen por la misma cuadrilla.

    Lo que **no** cambia es el precio. La prisa de la apertura siempre ha sido de reloj y nunca de
    cartera: lo que se acorta es la espera de aprender, no lo que cuesta aprender.
    """
    if post and int(level) == 1 and owned <= ajustes.GAME_OPERATION_OPENING:
        return 0
    return int(seconds)


def bands(total, phases=PHASES):
    """Los tramos de trabajo de una celda, en absoluto: `[(fase, desde, hasta)]`.

    Los pesos se **normalizan sobre las fases que la celda tiene**: una celda de una sola fase se
    lleva todo el trabajo en ella. Es lo que permite que el número de fases cambie sin tocar el
    total — que sigue siendo la defensa por `GAME_OPERATION_WORK` — ni la economía.
    """
    total = Decimal(total)
    weight = sum((phase['weight'] for phase in phases), ZERO) or Decimal('1')
    marks = []
    running = ZERO
    for phase in phases:
        step = (total * phase['weight'] / weight).quantize(CENTS)
        marks.append((phase['key'], running, running + step))
        running += step
    # El último tramo se estira hasta el total, para que el redondeo no deje trabajo huérfano.
    if marks:
        key, start, _ = marks[-1]
        marks[-1] = (key, start, total)
    return marks


def phase_of(progress, total, phases=PHASES):
    """En qué fase va una obra con este progreso. La última si ya está terminada."""
    for key, _, end in bands(total, phases):
        if progress < end:
            return key
    return phases[-1]['key']


def phase_spec(key):
    return next(phase for phase in PHASES if phase['key'] == key)


def machine_yield(role, level, phase_key, ajustes=settings):
    """Lo que rinde una máquina en esta fase, por segundo. **Cero si no es la suya.**

    Cada fase la trabaja su oficio y nadie más: una Nevera no vacía un nido y un Trípode no enfría un
    túnel. Antes una máquina fuera de su fase rendía la mitad —el oficio doblaba en la suya— y eso
    hacía dos cosas mal:

    * **No se entendía.** El panel listaba las seis máquinas de la colonia en cualquier obra, y no
      había forma de saber cuáles servían para algo ahí. La versión buena de esa lista es la corta.
    * **Convertía cada obra en «manda todo lo que tengas».** Si todo suma, la decisión de reparto
      —que es el modelo entero— se reduce a llenar el frente que tengas delante.

    Con cero fuera de su fase, lo que decide una obra es **traer los oficios que la celda pide**, y
    llevar más máquinas del oficio que toca es lo que la acelera. Ver `phases_for`.

    Lo que queda igual es la escalera del taller: una máquina de nivel 10 rinde 4,6 veces una recién
    montada, así que subir el taller sigue comprando ritmo. Y el ×2 del oficio se queda dentro del
    número —era la calibración con la que se midió `GAME_OPERATION_WORK`— así que una brigada
    completa tarda hoy lo mismo que ayer: lo único que desaparece es la ayuda a medias de quien no
    tenía nada que hacer ahí.
    """
    if phase_spec(phase_key)['role'] != role:
        return ZERO
    base = Decimal('1') + (Decimal(level) - 1) * ajustes.GAME_OPERATION_YIELD_STEP
    return (base * ajustes.GAME_OPERATION_VERB_FACTOR).quantize(CENTS)


def brigade_rate(roles, phase_key, ajustes=settings):
    """Lo que rinde la brigada entera en esta fase. `roles` es `[(rol, nivel)]`."""
    return sum(
        (machine_yield(role, level, phase_key, ajustes) for role, level in roles), ZERO)


def eta(progress, total, roles, needs, phases=PHASES, ajustes=settings):
    """Segundos que le quedan a la obra con esta brigada, o `None` si está bloqueada.

    Se recorre tramo a tramo porque **el ritmo cambia con la fase**: la misma brigada rinde otra
    cosa en la brecha que en la limpieza, así que una regla de tres sobre el total mentiría justo
    en las obras largas, que son las que importan. No cuenta los contratiempos: son trabajo de más
    que puede no ocurrir, y una estimación que incluya lo que quizá no pase no es una estimación.
    """
    left = ZERO
    have = {role for role, _ in roles}
    for key, start, end in bands(total, phases):
        if end <= progress:
            continue
        rate = brigade_rate(roles, key, ajustes)
        if missing(needs, key, have):
            return None
        if rate <= 0:
            return None
        left += (end - max(start, Decimal(progress))) / rate
    # **Redondeando hacia arriba.** Truncando, una obra a la que le quedan cuatro décimas dice
    # «cero»
    # — y el cliente, que arma una sincronización justo para cuando termine, la pedía antes de que
    # el
    # servidor la hubiera cerrado y tenía que volver a preguntar. Un segundo de más no engaña a
    # nadie; un cero que no es cero, sí.
    return int(left.to_integral_value(rounding=ROUND_UP))


def missing(needs, phase, have):
    """Los roles que le faltan a esta fase, de los que pide. Vacío si puede avanzar."""
    return [role for role in needs.get(phase, ()) if role not in have]
