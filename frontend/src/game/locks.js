/**
 * Qué máquina pide cada celda, calculado en el cliente.
 *
 * ### Por qué se calcula aquí
 *
 * Una celda tiene **las fases que su anillo ha abierto**, y cada fase pide su máquina — ver el
 * bloque de `operations.PHASES`. Así que el mapa tiene zonas que no se pueden tomar hasta encontrar
 * cierto chasis, y una puerta que solo se ve pulsando la celda no es una zona: es una sorpresa. Para
 * que el mapa pueda marcarlas hay que saberlo de cada celda visible en cada fotograma, y eso no se
 * pregunta al servidor.
 *
 * Así que se calcula igual que se calcula la defensa, el nido de jefe o la máquina enterrada: **de
 * las coordenadas**. Lo único que hace falta del servidor es la tabla de guarniciones, que viaja en
 * `/config/` con lo que pide cada una — la tabla es del servidor y el sorteo se repite aquí, que es
 * lo contrario de duplicar el diseño. Son las del cuerpo que se mira: al cambiar de cuerpo se vuelve
 * a pedir `/config/`.
 *
 * Cuando los bichos responden al planeta, la guarnición sorteada se cambia por otra según
 * `config.conquest.response`: de ahí el `withPlants` de estas funciones (ver `bugsResponded`).
 *
 * ### Las dos mitades tienen que caer en la misma celda
 *
 * Lo del anillo es una comparación. Lo que hay que repetir con cuidado es el **sorteo de la
 * guarnición**, que decide qué fase fuerza un rasgo: si esa aritmética se separara de la del
 * servidor, el mapa marcaría una celda con la llave de otra — la clase de fallo que no se nota
 * mirando y arruina una partida entera.
 *
 * Y la escalera de fases está puesta de forma que **la máquina de una banda se puede alcanzar con
 * las de las bandas anteriores**: para llegar al Rodillo del anillo 10 hacen falta Nevera y Oruga,
 * que están en el 5 y el 7. Lo comprueba `test_no_phase_arrives_before_its_machine`.
 */

import { cellKey } from './city'
import { cacheKey, cellHash, cellRing } from './terrain'

/** El salto del sorteo de guarnición, el mismo que `bichos._cell_pick(x, y, 907, n)`. */
const SALT = 907

/**
 * Lo poco que se recuerda: qué pide cada celda ya calculada.
 *
 * Sale de las coordenadas y de la configuración, así que no cambia nunca dentro de una partida —
 * pero el mapa lo pregunta por cada celda libre a la vista, sesenta veces por segundo. Con la
 * caché, la segunda vez es una búsqueda en un mapa.
 */
let memo = new Map()
let stampConfig = null
let stampSeed = null

/**
 * Si en (x, y) toca la guarnición de después de que los bichos respondieran al planeta. La celda con
 * obra abierta conserva la de cuando se abrió; las demás miran si el umbral está cruzado.
 */
export function bugsResponded(player, config, x, y) {
  const open = (player?.operations ?? []).find((one) => one.x === x && one.y === y)
  if (open) return Boolean(open.con_plantas)
  const threshold = config?.conquest?.response?.umbral
  return (player?.planeta?.umbrales ?? []).some((one) => one.key === threshold)
}

/**
 * Los roles que hace falta llevar para poder tomar esta celda, sin contar la escolta.
 *
 * Vacío quiere decir «con Trípodes basta», que es el caso de la apertura entera y de los puntos
 * blandos de cualquier anillo.
 */
export function cellNeeds(x, y, config, seed, withPlants = false) {
  const rosters = config?.conquest?.rosters
  if (!rosters?.length) return []
  // La caché se tira si cambia la partida o la configuración, que es lo único que puede cambiar la
  // respuesta: dos cuerpos pueden tener las mismas cuentas, así que se compara la configuración.
  if (config !== stampConfig || seed !== stampSeed) {
    memo = new Map()
    stampConfig = config
    stampSeed = seed
  }
  const key = `${x},${y},${withPlants}`
  const known = memo.get(key)
  if (known) return known

  const needs = pick(x, y, config, seed, withPlants)
  memo.set(key, needs)
  return needs
}

/**
 * **Las fases de esta celda**, en orden de trabajo y con su peso.
 *
 * La pieza de la que salen las dos preguntas que el mapa hace de cada celda: qué máquinas pide
 * (`cellNeeds`) y cuánto tardaría la brigada de ahora (`game/heat.js`). Las dos tienen que salir de
 * la misma lista o el candado y el color se contradirían.
 */
export function cellPhases(x, y, config, seed, withPlants = false) {
  const phases = config?.conquest?.phases ?? []
  if (phases.length === 0) return []
  const ring = cellRing(x, y, config?.origin)
  // Las fases que su rasgo fuerza, aunque su anillo no las traiga. Una celda con hallazgo la
  // defiende La Guardia, que no trae rasgos: ahí solo cuenta el anillo.
  const forced = cacheKey(x, y, config, seed) ? [] : forcedBy(x, y, config, withPlants)
  return phases.filter((phase) => ring >= Number(phase.ring) || forced.includes(phase.key))
}

function pick(x, y, config, seed, withPlants) {
  return cellPhases(x, y, config, seed, withPlants).map((phase) => phase.role)
}

/**
 * Las fases que fuerza la guarnición de esta celda, sorteada con el hash del servidor.
 *
 * El sorteo es el mismo que `bichos.pick_roster`: las guarniciones cuyo `min_ring` alcanza este
 * anillo, y entre ésas la que diga `cell_hash(x + 907, y + 907·7) % cuántas`. El orden de la lista
 * **es** parte del cálculo, y por eso viaja en orden.
 */
function forcedBy(x, y, config, withPlants) {
  const rosters = config?.conquest?.rosters ?? []
  if (rosters.length === 0) return []
  const ring = cellRing(x, y, config?.origin)
  const pool = rosters.filter((roster) => ring >= Number(roster.min_ring))
  const eligible = pool.length > 0 ? pool : [rosters[0]]
  const index = cellHash(x + SALT, y + SALT * 7) % eligible.length
  let roster = eligible[index]
  const response = config?.conquest?.response
  if (withPlants && response) {
    const table = ring <= Number(response.anillo_cercano) ? response.cerca : response.lejos
    const key = table[roster.key] ?? roster.key
    roster = rosters.find((one) => one.key === key) ?? roster
  }
  return roster.forces ?? []
}

/**
 * Lo que a esta colonia le falta para poder tomar esta celda.
 *
 * `have` son los oficios que la colonia sabe hacer — los roles de sus talleres. Se pregunta con los
 * talleres y no con las máquinas libres a propósito: lo que el mapa marca es «esto está cerrado
 * hasta que encuentres la máquina», no «esto está cerrado hasta que la traigas de vuelta del otro
 * frente». Lo segundo lo dice el panel de la obra, que es donde se decide.
 */
export function cellLocked(x, y, config, seed, have, withPlants = false) {
  return cellNeeds(x, y, config, seed, withPlants).filter((role) => !have.has(role))
}

/**
 * Dónde va la chapa de cada máquina que falta: **una por máquina**, en la celda cerrada de `cells`
 * más cercana al Núcleo (a igual distancia, la de menor x y luego menor y).
 *
 * De cada celda cuenta la primera máquina que le falta, así que dos chapas nunca caen en la misma.
 * Devuelve un mapa de `cellKey` a rol.
 */
export function lockMarks(cells, config, origin, lockedAt) {
  const far = ({ x, y }) => (x - origin.x) ** 2 + (y - origin.y) ** 2
  const marked = new Set()
  const marks = new Map()
  const nearest = [...cells].sort((a, b) => far(a) - far(b) || a.x - b.x || a.y - b.y)
  nearest.forEach(({ x, y }) => {
    const [role] = lockedAt(x, y)
    if (!role || marked.has(role)) return
    marked.add(role)
    marks.set(cellKey(x, y), role)
  })
  return marks
}
