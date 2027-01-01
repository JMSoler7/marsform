/**
 * **El manifiesto del convoy**: qué se perdió al aterrizar y dónde está.
 *
 * ### Por qué existe
 *
 * Se midió la primera hora de una colonia (`tests_hour.py`) y el resultado fue un círculo: sesenta
 * celdas conquistadas en anillo, cuarenta placas solares, y **ninguna máquina nueva**. No porque
 * estuvieran lejos —la primera está a cinco celdas y se toma en dos minutos— sino porque no había
 * ninguna razón para ir hacia ella en vez de hacia cualquier otro lado. Conquistar sin destino es
 * rellenar celdas.
 *
 * Las máquinas se dibujan en el mapa cuando su celda se conoce (ver `MapCanvas`; a través de la
 * niebla solo la segunda), pero eso solo
 * sirve si el jugador mira ahí. Esto es lo que le dice **que mire**: la lista de lo que falta, a
 * cuántas celdas y en qué dirección, para saber adónde ir.
 *
 * ### Y encaja con la ficción
 *
 * Las máquinas enterradas son piezas del propio convoy, las que se desviaron en la entrada. Una
 * colonia sabe lo que traía en el manifiesto: lo que no sabe es en qué duna acabó cada cosa. Así
 * que
 * esto no regala información que el mundo debiera esconder — la niebla sigue tapando de quién es
 * una
 * celda y qué hay construido — sino que enseña lo que la colonia ya sabría.
 */

import { WORKSHOP_ROLE } from '../render/buildings'
import { cacheMap } from './terrain'

/**
 * **Los talleres por encontrar** (#831): un taller es una máquina, y hay cuatro por chasis repartidos
 * por el mapa. Su silueta se ve a través de la niebla; es lo único que la niebla deja ver, con los
 * nidos. Los que ya son tuyos —donde vive una de tus máquinas— no salen.
 */
export function talleresPerdidos(config, player) {
  const bands = config?.caches?.bands ?? []
  const seed = player?.map_seed
  if (bands.length === 0 || seed == null) return []
  const mios = new Set((player?.soldiers ?? []).map((one) => `${one.x},${one.y}`))
  const out = []
  cacheMap(config.caches, Number(seed)).forEach((key, cell) => {
    if (!WORKSHOP_ROLE[key] || mios.has(cell)) return
    const [x, y] = cell.split(',').map(Number)
    out.push({ key, role: WORKSHOP_ROLE[key], x, y })
  })
  return out
}

/** Los ocho rumbos, para poder decir «al noreste» en vez de «en (4, -5)». */
const COMPASS = [
  { name: 'al norte', dx: 0, dy: -1 },
  { name: 'al noreste', dx: 1, dy: -1 },
  { name: 'al este', dx: 1, dy: 0 },
  { name: 'al sureste', dx: 1, dy: 1 },
  { name: 'al sur', dx: 0, dy: 1 },
  { name: 'al suroeste', dx: -1, dy: 1 },
  { name: 'al oeste', dx: -1, dy: 0 },
  { name: 'al noroeste', dx: -1, dy: -1 },
]

/** El rumbo de una celda vista desde el Núcleo. */
export function bearing(x, y, origin) {
  const dx = x - (origin?.x ?? 0)
  const dy = y - (origin?.y ?? 0)
  if (dx === 0 && dy === 0) return 'aquí mismo'
  let best = COMPASS[0]
  let score = -Infinity
  const norm = Math.hypot(dx, dy)
  COMPASS.forEach((point) => {
    const dot = (dx * point.dx + dy * point.dy) / (norm * Math.hypot(point.dx, point.dy))
    if (dot > score) {
      score = dot
      best = point
    }
  })
  return best.name
}

/**
 * Lo que queda por desenterrar, de lo más cerca a lo más lejos.
 *
 * `walls` son las celdas de la colonia, para medir desde la frontera y no desde el centro: lo que
 * el
 * jugador quiere saber es cuánto le falta **desde donde está**, y su ciudad crece.
 */
export function convoy({ config, player, parcels, origin }) {
  const bands = config?.caches?.bands ?? []
  const seed = player?.map_seed
  if (bands.length === 0 || seed == null) return []

  const mine = []
  parcels?.forEach((parcel) => {
    if (parcel.owner === player?.username) mine.push(parcel)
  })

  const out = []
  cacheMap(config.caches, Number(seed)).forEach((key, cell) => {
    const [x, y] = cell.split(',').map(Number)
    if (parcels?.get(cell)?.owner) return
    // Distancia de rey desde la celda propia más cercana: son los pasos de conquista que faltan,
    // que es la unidad en la que se piensa la expansión.
    let steps = Infinity
    mine.forEach((parcel) => {
      steps = Math.min(steps, Math.max(Math.abs(parcel.x - x), Math.abs(parcel.y - y)))
    })
    out.push({ key, x, y, steps, bearing: bearing(x, y, origin) })
  })
  out.sort((a, b) => a.steps - b.steps)
  return out
}
