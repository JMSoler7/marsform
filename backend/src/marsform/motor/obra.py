"""El avance de una obra de conquista: fases, contratiempos y máquinas que sobran.

Las reglas (qué fases tiene una celda, cuánto rinde una máquina) están en `operations.py`; aquí está
lo que le pasa a **una obra concreta** con el tiempo.

### Qué tiene que tener la obra

* `needs()`: qué roles pide cada fase (`operations.requirements` de su celda).
* `phase_list()`: las fases de la celda, en orden (`operations.phases_for`).
* `defence`, `haste` y `trabajo`: lo que se congeló al abrirla.
* `progress`, `lost` y `advanced_at`: lo hecho, lo perdido y hasta cuándo está contado.
* `setbacks`: la lista que da `operations.setbacks`.

La **brigada** es una lista de `(oficio, nivel)`, y `ajustes` un objeto con las `GAME_*`.
"""

from decimal import ROUND_DOWN, Decimal

from .. import operations

ZERO = Decimal('0')
CENTS = Decimal('0.01')


def total(obra, *, ajustes):
    """El trabajo que cuesta la celda entera, en máquina-segundos.

    Con la prisa de la apertura ya aplicada, que es lo que hace que la primera conquista de una
    partida dure un minuto y no cinco. Ver `GAME_OPERATION_HASTE`. Las obras abiertas con la
    colonia ya grande, o con un umbral del planeta que las acorta, traen el suyo apuntado (ver
    `trabajo_al_abrir`).
    """
    if obra.trabajo is not None:
        return obra.trabajo
    return (operations.work_total(obra.defence, ajustes)
            / (obra.haste or Decimal('1'))).quantize(CENTS)


def trabajo_al_abrir(x, y, defensa, celdas, *, prisa, factor, ajustes):
    """Lo que hay que apuntar como `trabajo` al abrir una obra en (x, y).

    `factor` es el del planeta (`planeta.factor_obras`). Se congela aquí, así que una obra abierta
    antes de cruzar el umbral sigue con lo suyo. `None`: el trabajo sale de la defensa y la prisa.
    """
    trabajo = operations.trabajo_de_horas(x, y, defensa, celdas, ajustes=ajustes)
    if factor == 1:
        return trabajo
    if trabajo is None:
        trabajo = operations.work_total(defensa, ajustes) / (prisa or Decimal('1'))
    return (trabajo * factor).quantize(CENTS)


def phase(obra, *, ajustes):
    """En qué fase va la obra."""
    return operations.phase_of(obra.progress, total(obra, ajustes=ajustes), obra.phase_list())


def blocked_by(obra, brigada, *, ajustes):
    """Los roles que le faltan a la fase de ahora. Lista vacía si la obra puede avanzar.

    Lista y no uno: la limpieza puede pedir dos cosas —la escolta siempre, y la máquina que pida
    el nido— y decir solo una haría que el jugador trajera el Rodillo y siguiera sin entender por
    qué la obra no se mueve.
    """
    return operations.missing(
        obra.needs(), phase(obra, ajustes=ajustes), {role for role, _ in brigada})


def rate(obra, brigada, *, ajustes):
    """Lo que rinde la brigada en la fase de ahora, por segundo. Cero si está bloqueada."""
    if blocked_by(obra, brigada, ajustes=ajustes):
        return ZERO
    return operations.brigade_rate(brigada, phase(obra, ajustes=ajustes), ajustes)


def eta(obra, brigada, *, ajustes):
    """Segundos hasta terminar con esta brigada, o `None` si no puede terminar."""
    return operations.eta(
        obra.progress, total(obra, ajustes=ajustes), brigada, obra.needs(), obra.phase_list(),
        ajustes)


def advance(obra, brigada, now, *, ajustes):
    """Contar el trabajo hecho desde la última vez. Devuelve si la obra ha terminado.

    Cambia `progress`, `lost`, `setbacks` y `advanced_at` en memoria.

    Se avanza **por tramos y no de una multiplicación**, y las dos razones son de honestidad:

    1. **El ritmo cambia con la fase** — la misma brigada rinde otra cosa en la brecha que en la
       limpieza, porque el oficio dobla en su fase — así que una regla de tres sobre el elapsed
       daría de más o de menos en cuanto una obra cruce un cambio de fase sin que nadie mire.
    2. **Los contratiempos se cruzan en un punto del trabajo**, no en un momento del reloj. Con
       una sola multiplicación, una pestaña cerrada media hora se saltaría los cuatro.

    Y por eso el resultado no depende de cada cuánto se llame: llamarlo cien veces en un minuto
    da lo mismo que llamarlo una vez al minuto, que es la propiedad que hace que se pueda colgar
    del tick de cualquier petición.
    """
    elapsed = Decimal(str(max(0.0, (now - obra.advanced_at).total_seconds())))
    obra.advanced_at = now
    work = total(obra, ajustes=ajustes)
    if elapsed <= 0:
        return obra.progress >= work

    needs = obra.needs()
    phases = obra.phase_list()
    names = {role for role, _ in brigada}
    left = elapsed
    # Tope de vueltas: cuatro fases y cuatro contratiempos son ocho fronteras, y el doble por
    # si un contratiempo devuelve la obra al principio de su fase. Un bucle sin tope aquí sería
    # un cuelgue del servidor a merced de un redondeo.
    for _ in range(24):
        if left <= 0 or obra.progress >= work:
            break
        current = operations.phase_of(obra.progress, work, phases)
        if operations.missing(needs, current, names):
            # Bloqueada: el tiempo pasa y no se hace nada. Es el coste de no traer la llave.
            break
        speed = operations.brigade_rate(brigada, current, ajustes)
        if speed <= 0:
            break
        start, end = next(
            (a, b) for key, a, b in operations.bands(work, phases) if key == current
        )
        # La frontera siguiente: el final de la fase, o el contratiempo que quede por cruzar.
        stop = end
        hit = None
        for setback in obra.setbacks:
            if setback['done'] or setback['phase'] != current:
                continue
            mark = start + (end - start) * Decimal(setback['at'])
            if obra.progress < mark <= stop:
                stop = mark
                hit = setback
        need = stop - obra.progress
        done = speed * left
        if done < need:
            obra.progress += done
            break
        obra.progress = stop
        left -= need / speed
        if hit is not None:
            hit['done'] = True
            if hit['needs'] in names:
                continue
            # Sin la máquina que pedía, se rehace un tramo. **Resta progreso y no suma total**:
            # sumando total, las fases se estirarían y el jugador vería moverse la fase en la
            # que está, que es la única cifra que estaba mirando.
            cost = (end - start) * Decimal(hit['extra'])
            hit['paid'] = True
            back = min(cost, obra.progress - start)
            obra.progress -= back
            obra.lost += back
    obra.progress = min(work, obra.progress).quantize(CENTS, rounding=ROUND_DOWN)
    return obra.progress >= work


def ayuda(obra, brigada, *, ajustes):
    """Hasta dónde llega el progreso si el autómata ayuda ahora, sin tocar la obra.

    Quita `GAME_HELP_SHARE` del trabajo que queda, pero no pasa del comienzo de una fase cuyo oficio
    no está en la brigada: ayudar no abre cerraduras. Con la fase de ahora bloqueada, no avanza.
    """
    work = total(obra, ajustes=ajustes)
    target = obra.progress + ((work - obra.progress) * ajustes.GAME_HELP_SHARE).quantize(
        CENTS, rounding=ROUND_DOWN)
    needs = obra.needs()
    names = {role for role, _ in brigada}
    for key, start, end in operations.bands(work, obra.phase_list()):
        if end > obra.progress and operations.missing(needs, key, names):
            target = min(target, max(start, obra.progress))
            break
    return max(target, obra.progress)


def ayudar(obra, brigada, *, ajustes):
    """Aplicar la ayuda. Devuelve qué parte del trabajo que quedaba se ha quitado, de 0 a 1.

    Cambia `progress` y `setbacks` en memoria. Los contratiempos que caían en el trabajo quitado ya
    no ocurren: ese trabajo no se hace.
    """
    work = total(obra, ajustes=ajustes)
    target = ayuda(obra, brigada, ajustes=ajustes)
    if target <= obra.progress:
        return ZERO
    share = (target - obra.progress) / (work - obra.progress)
    for key, start, end in operations.bands(work, obra.phase_list()):
        for setback in obra.setbacks:
            if setback['phase'] != key or setback['done']:
                continue
            if obra.progress < start + (end - start) * Decimal(setback['at']) <= target:
                setback['done'] = True
    obra.progress = target
    return share


def roles_left(obra, *, ajustes):
    """Los oficios que esta obra **todavía** necesita, en orden de fase.

    De aquí salen tres cosas que tenían que estar de acuerdo o el panel mentiría: a quién se
    manda a casa al acabar su fase (`sobran`), a quién lista la brigada, y a quién manda
    el botón de «todo». Una fase cumplida no pide nada.
    """
    phases = obra.phase_list()
    keys = [one['key'] for one in phases]
    at = operations.phase_of(obra.progress, total(obra, ajustes=ajustes), phases)
    rest = keys[keys.index(at):] if at in keys else keys
    needs = obra.needs()
    return list(dict.fromkeys(
        role for key in rest for role in needs.get(key, [])
    ))


def sobran(obra, brigada, *, ajustes):
    """Qué máquinas ya no hacen falta aquí, como posiciones dentro de `brigada`.

    Una obra de anillo 8 tiene enfriado, brecha y limpieza. Cuando el enfriado acaba, la Nevera
    que lo hizo se queda de pie: su plaza ocupada, sin poder mandarla a otro frente, y la única
    forma de recuperarla era acordarse de traerla a mano. Eso convertía cada cambio de
    fase en una tarea administrativa — y la que más duele, porque las plazas de un chasis que
    acabas de desenterrar son una o dos.

    Así que al terminar su fase **vuelven solas**. Que es además lo que la ficción dice: la
    Nevera vino a enfriar el túnel, el túnel está frío, se va.

    **Y solo las que ya no hacen falta aquí.** La regla es fina a propósito:

    * si el oficio lo pide alguna fase que **queda**, se queda (una máquina puede tener dos
      turnos en la misma celda);
    * y si no, se va — tanto si su fase ya pasó como si esta celda nunca la pidió.

    La segunda mitad era una excepción hasta que las máquinas dejaron de rendir fuera de su fase
    (ver `operations.machine_yield`): una «voluntaria» aportaba la mitad, así que echarla habría
    sido quitarle al jugador una jugada. Ahora no aporta nada, así que dejarla ahí solo sería
    tenerle una plaza secuestrada.
    """
    still = set(roles_left(obra, ajustes=ajustes))
    return [index for index, (role, _) in enumerate(brigada) if role not in still]
