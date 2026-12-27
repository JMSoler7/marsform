/**
 * La obra de conquista, del lado del cliente.
 *
 * El servidor manda el trabajo hecho y **el ritmo por segundo**, y aquí se extrapola entre
 * sincronizaciones — exactamente como el silo de un banco en `game/economy.js`. Es lo que hace que
 * la barra se mueva sola sin preguntar cada segundo, con el servidor siendo la autoridad de lo que
 * de verdad lleva hecho.
 *
 * Nada de esto decide nada: si el cliente y el servidor discrepan, gana el servidor en la siguiente
 * petición y la barra da un salto pequeño. La alternativa —pedir el estado cada segundo— es una
 * petición por segundo por frente abierto para mover un píxel.
 */

import { bugsResponded, cellPhases } from './locks'

/** Cuánto trabajo lleva hecha una obra ahora mismo, contando lo que ha avanzado desde la sync. */
export function liveProgress(operation) {
  if (!operation) return 0
  const done = Number(operation.progress ?? 0)
  const rate = Number(operation.rate ?? 0)
  const since = operation._syncedAt ? (Date.now() - operation._syncedAt) / 1000 : 0
  return Math.min(Number(operation.total ?? 0), done + rate * since)
}

/** De 0 a 1. */
export function liveShare(operation) {
  const total = Number(operation?.total ?? 0)
  if (!(total > 0)) return 0
  return Math.min(1, liveProgress(operation) / total)
}

/** En qué fase va ahora mismo, extrapolando igual que la barra. */
export function livePhase(operation) {
  const done = liveProgress(operation)
  const phases = operation?.phases ?? []
  return phases.find((phase) => done < Number(phase.to)) ?? phases[phases.length - 1] ?? null
}

/** Lo que le queda a la obra, en segundos, o `null` si con esta brigada no puede terminar. */
export function liveLeft(operation) {
  if (!operation || operation.eta == null) return null
  const since = operation._syncedAt ? (Date.now() - operation._syncedAt) / 1000 : 0
  return Math.max(0, Number(operation.eta) - since)
}

/**
 * **Lo que le queda a cada fase**, en segundos, con la brigada que hay puesta ahora.
 *
 * Devuelve una entrada por fase: `{ key, seconds, rate, done }`. `seconds` es `null` cuando su
 * oficio no está en la obra — no hay tiempo que dar, hay una máquina que mandar — y `0` cuando la
 * fase ya está cumplida.
 *
 * ### Por qué también las que no han empezado
 *
 * El panel tenía **un** reloj: lo que quedaba de obra entera. Y con eso, la pregunta que un jugador
 * se hace mirando una obra de veinte minutos no tiene respuesta: *¿de quién es la culpa?* Con el
 * tiempo por fase se ve de un vistazo que la limpieza son dos minutos y el desescombro diecisiete,
 * y eso convierte la espera en una decisión — subir el Rodillo, o mandar otro.
 *
 * ### La aritmética, y por qué está aquí
 *
 * Cada fase la trabaja **su oficio y nadie más** (`operations.machine_yield`), así que el ritmo de
 * una fase es la suma de lo que rinden las máquinas de ese oficio que están en esta obra. La fórmula
 * de lo que rinde una máquina es la misma que usa el mapa de calor —`(1 + (serie-1)·paso)·factor`,
 * de `config.conquest`— y se calcula en el cliente por lo mismo: cambia con cada `+` y con cada
 * `mín`, y pedirla al servidor sería una petición por pulsación para mover un número.
 *
 * Lo que **no** cuenta, igual que `operations.eta`: los contratiempos. Son trabajo que puede no
 * ocurrir, y una estimación que incluye lo que quizá no pase no es una estimación.
 */
export function phaseTimes(operation, config) {
  const phases = operation?.phases ?? []
  if (phases.length === 0) return []
  const step = Number(config?.conquest?.yield_step ?? 0.4)
  const verb = Number(config?.conquest?.verb_factor ?? 2)
  // El ritmo por oficio de **esta** obra. `machine.yield` no sirve: el servidor lo manda ya en cero
  // para todo el que no es de la fase de ahora, que es justo lo que aquí hay que estimar.
  const rates = new Map()
  ;(operation.machines ?? []).forEach((machine) => {
    if (!machine.role) return
    const one = (1 + (Number(machine.level ?? 1) - 1) * step) * verb
    rates.set(machine.role, (rates.get(machine.role) ?? 0) + one)
  })
  const done = liveProgress(operation)
  return phases.map((phase) => {
    const from = Number(phase.from ?? 0)
    const to = Number(phase.to ?? 0)
    const left = Math.max(0, to - Math.max(done, from))
    const rate = rates.get(phase.role) ?? 0
    if (left <= 0) return { key: phase.key, seconds: 0, rate, done: true }
    return {
      key: phase.key,
      seconds: rate > 0 ? Math.round(left / rate) : null,
      rate,
      done: false,
    }
  })
}

/**
 * **Cuántas de las celdas marcadas se pueden abrir ahora**, y por qué no las demás.
 *
 * > «Si selecciono más de una celda con ctrl, el programa debe calcular, con las unidades
 * > disponibles, hasta cuántas celdas puedo iniciar la obra.»
 *
 * Ésta es esa cuenta, y se hace en el cliente porque tiene que contestar **mientras el jugador
 * marca**: cada Ctrl+clic cambia la respuesta, y una petición por clic para saber cuántas caben es
 * una petición por clic. La regla que simula es la del servidor, que es una sola frase: **abrir una
 * obra manda una máquina de cada oficio que la celda pide** (ver `views._open_operation`). Así que
 * se recorre la lista en el orden del jugador —su orden *es* su prioridad— restando plazas.
 *
 * Devuelve `{ ok, no }` con las celdas repartidas y, en las que no entran, el motivo: `crew` si la
 * brigada se ha agotado, `fronts` si se llega al tope de obras abiertas. Dos motivos y no uno porque
 * el remedio es distinto: traer máquinas de vuelta, o terminar una obra.
 *
 * El servidor vuelve a hacer esta cuenta al abrir y él es quien manda; esto es para que el botón
 * pueda decir «abre 4 de 7» antes de pulsarlo.
 */
export function planFronts(marks, player, config, seed) {
  const free = new Map()
  ;(player?.soldiers ?? []).forEach((soldier) => {
    free.set(soldier.role, (free.get(soldier.role) ?? 0) + slotsFree(soldier))
  })
  const cap = Number(player?.fronts ?? config?.conquest?.fronts ?? 3)
  let room = Math.max(0, cap - (player?.operations ?? []).length)
  const ok = []
  const no = []
  ;(marks ?? []).forEach((cell) => {
    if (room <= 0) {
      no.push({ ...cell, why: 'fronts' })
      return
    }
    // Un oficio por fase, sin repetir: dos fases del mismo oficio las hace la misma máquina — que
    // es lo que hace el servidor al reclutar.
    const roles = [...new Set(cellPhases(cell.x, cell.y, config, seed, bugsResponded(player, config, cell.x, cell.y))
      .map((p) => p.role))]
    if (roles.length === 0 || roles.some((role) => (free.get(role) ?? 0) < 1)) {
      no.push({ ...cell, why: 'crew' })
      return
    }
    roles.forEach((role) => free.set(role, free.get(role) - 1))
    room -= 1
    ok.push(cell)
  })
  return { ok, no }
}

/** La obra abierta en esta celda, si la hay. */
export function operationAt(player, x, y) {
  return (player?.operations ?? []).find((op) => op.x === x && op.y === y) ?? null
}

/** Todas las obras abiertas, en el orden en el que se abrieron. */
export function fronts(player) {
  return player?.operations ?? []
}

/**
 * Cuántas plazas de este taller están libres.
 *
 * Sale del parque y no de la obra porque una máquina puede estar repartida entre varios frentes:
 * lo que decide si se puede poner otra es cuántas hay fuera **en total**. Ver `Soldier.busy_count`.
 */
export function slotsFree(soldier) {
  return Math.max(0, Number(soldier?.slots ?? 0) - Number(soldier?.out ?? 0))
}

/** Cuántas copias de este taller hay en esta obra. */
export function onSite(operation, soldierId) {
  return (operation?.machines ?? []).filter((machine) => machine.soldier === soldierId).length
}

/**
 * El nombre de un oficio, para las frases del panel.
 *
 * Los seis roles ya tienen nombre de chasis en el parque —Trípode, Nevera, Oruga…— pero un
 * requisito no habla de un chasis, habla de **lo que hace falta saber hacer**. «Pide ojos» se
 * entiende sin haber encontrado todavía el Zumbador; «pide un Zumbador» no.
 */
/**
 * **Lo que rinde cavando un autómata de esta serie**, por segundo.
 *
 * En el modo obra un autómata no dispara: cava, y su cifra es ésta —lineal, un paso por serie— y no
 * el daño, que es la del asedio. Vive aquí y no dentro de un panel porque ahora la piden dos: la
 * tarjeta del taller, que dice la de ahora y la del siguiente, y la tabla de la escalera, que dice
 * las veinte. Si cada una la calculara por su cuenta, la tabla acabaría contradiciendo a la tarjeta
 * que tiene dos centímetros encima.
 */
export function workYield(level, config) {
  const step = Number(config?.conquest?.yield_step ?? 0.4)
  return (1 + (Number(level ?? 1) - 1) * step).toFixed(1)
}

export const TRADES = {
  scout: { verb: 'prospectar', name: 'ojos', chassis: 'Zumbador', plural: 'Zumbadores' },
  mortar: { verb: 'romper', name: 'artillería', chassis: 'Oruga', plural: 'Orugas' },
  shooter: { verb: 'escoltar', name: 'escolta', chassis: 'Trípode', plural: 'Trípodes' },
  roller: { verb: 'allanar', name: 'peso', chassis: 'Rodillo', plural: 'Rodillos' },
  freezer: { verb: 'enfriar', name: 'frío', chassis: 'Nevera', plural: 'Neveras' },
  mender: { verb: 'remachar', name: 'remaches', chassis: 'Remachadora', plural: 'Remachadoras' },
}

export function tradeName(role) {
  return TRADES[role]?.name ?? role
}

export function tradeChassis(role) {
  return TRADES[role]?.chassis ?? role
}

/** «Trípode» o «Trípodes», según cuántos. */
export function chassisCount(role, count) {
  return count === 1 ? tradeChassis(role) : TRADES[role]?.plural ?? role
}

/**
 * Lo que le quedaría a la obra con estas máquinas, en segundos, o `null` si se quedaría parada. Es
 * lo que se enseña **antes** de mover una: la misma cuenta por fases que `phaseTimes`.
 */
export function leftWith(operation, config, machines) {
  const times = phaseTimes({ ...operation, machines }, config)
  if (times.some((entry) => entry.seconds == null)) return null
  return times.reduce((sum, entry) => sum + entry.seconds, 0)
}

/** Las máquinas de la obra con una más de este taller. */
export function withOne(operation, soldier) {
  return [...(operation.machines ?? []),
    { soldier: soldier.id, role: soldier.role, level: soldier.level }]
}

/** Las máquinas de la obra sin una de este taller: la última que llegó, como hace el servidor. */
export function withoutOne(operation, soldierId) {
  const machines = [...(operation.machines ?? [])]
  const at = machines.map((machine) => machine.soldier).lastIndexOf(soldierId)
  if (at >= 0) machines.splice(at, 1)
  return machines
}

/** Los oficios que la obra todavía pide: los de sus fases sin cumplir. */
export function rolesLeft(operation) {
  const done = liveProgress(operation)
  return new Set((operation.phases ?? [])
    .filter((phase) => done < Number(phase.to ?? 0))
    .flatMap((phase) => phase.needs ?? []))
}

/**
 * De qué otra obra se traería una máquina de este taller: la que más tiene. `null` si no hay
 * ninguna fuera de `target`.
 */
export function donorFor(operations, target, soldierId) {
  return (operations ?? [])
    .filter((one) => (one.x !== target.x || one.y !== target.y) && onSite(one, soldierId) > 0)
    .sort((a, b) => onSite(b, soldierId) - onSite(a, soldierId))[0] ?? null
}
