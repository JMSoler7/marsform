/**
 * **El mapa de calor: cuánto me costaría cada celda.**
 *
 * ### Qué contesta, y por qué hacía falta
 *
 * Al pasar por encima de una celda libre, el mapa le ponía un marco de color: verde «fácil», ámbar
 * «media», rojo «difícil». Y esa escala salía de `config.siege.hold_per_power` — o sea de cuánto
 * terreno aguanta el ejército en **un tablero de asedio**. Con la conquista convertida en obras,
 * ese número no dice nada de nada: una celda no se gana peleando, se termina trabajando.
 *
 * Lo que ahora importa de una celda son dos cosas, y las dos se pueden calcular en el cliente:
 *
 * 1. **¿Puedo?** Cada fase pide su oficio y sin él no avanza. Si a la celda le falta un chasis que
 *    la colonia no tiene, no hay tiempo que estimar: es un muro hasta que lo desentierres.
 * 2. **¿Cuánto?** Con lo que tengo en casa, cuántos segundos. Y ésa es la cifra honesta, porque la
 *    misma celda cuesta la mitad con el doble de plazas.
 *
 * Todo sale de las coordenadas y del parque, como el resto del paisaje: la defensa de la celda, sus
 * fases con su peso (`config.conquest.phases`), el trabajo por punto de defensa
 * (`config.conquest.work`) y el rendimiento de una máquina (`yield_step`, `verb_factor`). Cero
 * peticiones, así que se puede pintar el mapa entero cada fotograma.
 *
 * ### Lo que **no** cuenta, a propósito
 *
 * * **La prisa de la apertura.** Divide el trabajo por doce en las primeras celdas, y meterla aquí
 *   pintaría de verde medio mapa justo cuando el jugador está aprendiendo a leerlo. El calor dice
 *   lo que cuesta una celda **en el juego**, no en el tutorial.
 * * **Los contratiempos.** Son trabajo de más que puede no ocurrir, y una estimación que incluya lo
 *   que quizá no pase no es una estimación. Es la misma regla que sigue `operations.eta`.
 * * **Las máquinas que ya están en otro frente.** El ritmo se calcula con las **plazas libres**: lo
 *   que el jugador quiere saber es qué puede empezar ahora, no qué podría si recogiera todo.
 */

import { bugsResponded, cellPhases } from './locks'
import { cellDefence } from './terrain'

/** Los tramos del color, en segundos de obra con la brigada de ahora. */
export const BANDS = [
  { max: 60, key: 'rapida', color: '#3E9E5A', label: 'menos de un minuto' },
  { max: 240, key: 'media', color: '#A8A02E', label: 'unos minutos' },
  { max: 900, key: 'larga', color: '#C07A1E', label: 'un cuarto de hora' },
  { max: Infinity, key: 'lenta', color: '#A83E28', label: 'mucho' },
]

/** Los mismos colores cuando las obras ya duran horas. Ver `longWorks`. */
export const LONG_BANDS = [
  { max: 3600, key: 'rapida', color: '#3E9E5A', label: 'menos de una hora' },
  { max: 2 * 3600, key: 'media', color: '#A8A02E', label: 'una o dos horas' },
  { max: 4 * 3600, key: 'larga', color: '#C07A1E', label: 'de dos a cuatro horas' },
  { max: Infinity, key: 'lenta', color: '#A83E28', label: 'más de cuatro horas' },
]

/** Si la colonia ya es tan grande que conquistar dura horas. */
function longWorks(player, config) {
  const long = config?.conquest?.long
  return long != null && Number(player?.parcels_owned ?? 0) > Number(long.cells)
}

/** La escala que toca: la de minutos o la de horas. */
export function heatBands(player, config) {
  return longWorks(player, config) ? LONG_BANDS : BANDS
}

/**
 * El trabajo de una celda entera, en máquina-segundos. Espejo de `operations.work_total` y, con la
 * colonia ya grande, de `operations.trabajo_de_horas`.
 */
function cellWork(x, y, { config, player, origin }) {
  return baseWork(x, y, { config, player, origin }) * workFactor(player?.planeta)
}

/** Lo que acortan las obras los umbrales del planeta ya cruzados. Ver `planeta.factor_obras`. */
function workFactor(planet) {
  return (planet?.metas ?? [])
    .filter((goal) => goal.conseguido)
    .reduce((factor, goal) => factor * Number(goal.efecto?.duracion_obras ?? 1), 1)
}

function baseWork(x, y, { config, player, origin }) {
  const defence = cellDefence(x, y, config, origin)
  if (!longWorks(player, config)) return Number(config?.conquest?.work ?? 60) * defence
  const { min_seconds: min, max_seconds: max } = config.conquest.long
  const ring = 1 + Math.log(defence / Number(config.defence.base))
    / Math.log(Number(config.defence.growth))
  const far = Math.min(1, Math.max(0, (ring - 1) / Math.max(1, Number(config.world.radius) - 1)))
  return (min + (max - min) * far) * Number(config.conquest.verb_factor ?? 2)
}

/**
 * El color de una celda que pide algo que no tienes. Ni verde ni rojo: **apagada**.
 *
 * Los cuatro tramos van más oscuros y saturados de lo que pedía el ojo en una muestra suelta, y es
 * por cómo se usa: son manchas grandes sobre arena clara y roca oscura, y los tonos pastel de la
 * primera versión **blanqueaban el mapa** — el planeta desaparecía debajo de un velo lechoso. Un
 * color oscuro al 20 % tiñe; uno claro al 20 % vela.
 */
export const LOCKED_COLOUR = '#3B3743'

/** Lo que rinde una máquina de este taller en su fase, por segundo. Ver `operations.machine_yield`. */
export function machinePace(soldier, config) {
  const step = Number(config?.conquest?.yield_step ?? 0.4)
  const verb = Number(config?.conquest?.verb_factor ?? 2)
  return (1 + (Number(soldier.level ?? 1) - 1) * step) * verb
}

/**
 * Lo que rinde la colonia **por oficio y por segundo**, contando solo plazas libres.
 *
 * Una sola vuelta al parque, y de ahí sale el ritmo de cualquier celda: cada fase la trabaja su
 * oficio y nadie más (ver `operations.machine_yield`), así que el ritmo de una fase es el de su
 * oficio y ya está.
 */
export function colonyPace(player, config) {
  const pace = new Map()
  ;(player?.soldiers ?? []).forEach((soldier) => {
    const free = Math.max(0, Number(soldier.slots ?? 0) - Number(soldier.out ?? 0))
    if (free < 1) return
    pace.set(soldier.role, (pace.get(soldier.role) ?? 0) + machinePace(soldier, config) * free)
  })
  return pace
}

/**
 * El calor de una celda: `{ seconds, missing }`.
 *
 * `missing` son los oficios que la celda pide y la colonia no puede poner ahora mismo; con alguno,
 * `seconds` es `null` — no hay estimación que dar, hay una máquina que buscar.
 */
export function cellHeat(x, y, { config, player, seed, pace, origin }) {
  const phases = cellPhases(x, y, config, seed, bugsResponded(player, config, x, y))
  if (phases.length === 0) return { seconds: null, missing: [] }
  const rates = pace ?? colonyPace(player, config)
  const work = cellWork(x, y, { config, player, origin })
  const total = phases.reduce((sum, phase) => sum + Number(phase.weight ?? 1), 0) || 1

  const missing = []
  let seconds = 0
  phases.forEach((phase) => {
    const rate = rates.get(phase.role) ?? 0
    if (rate <= 0) { missing.push(phase.role); return }
    seconds += (work * Number(phase.weight ?? 1)) / total / rate
  })
  return missing.length > 0
    ? { seconds: null, missing }
    : { seconds: Math.round(seconds), missing }
}

/** El tramo de color que le toca a una estimación. */
export function heatBand(seconds, bands = BANDS) {
  return bands.find((band) => seconds <= band.max) ?? bands[bands.length - 1]
}
