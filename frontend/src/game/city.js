/**
 * The shape of a colony on the map: which cells it holds, how far past them it can see,
 * and whether a given cell is on its frontier.
 *
 * Everything here is derived from the parcels the map already carries - there is no extra
 * request behind it. The rule it encodes is the server's (see `Player.touches_colony`):
 * land can only be taken next to land you already hold, which is what keeps the city one
 * connected thing the wall can enclose.
 */

export const cellKey = (x, y) => `${x},${y}`

// How far past its own ground the colony can see, in cells. One ring of that is the
// frontier it can actually attack and the second is what it is about to be able to
// attack; past that the map is not yet the player's problem, so it stays under fog.
export const SIGHT = 2

/** The cells `username` holds, as a Set of "x,y" keys. */
export function ownedCells(parcels, username) {
  const owned = new Set()
  parcels.forEach((parcel, key) => {
    if (parcel.owner && parcel.owner === username) owned.add(key)
  })
  return owned
}

/** Every cell within `radius` of the colony, Chebyshev - so the rest can be fogged. */
export function seenCells(owned, radius = SIGHT) {
  const seen = new Set()
  owned.forEach((key) => {
    const [x, y] = key.split(',').map(Number)
    for (let dx = -radius; dx <= radius; dx++) {
      for (let dy = -radius; dy <= radius; dy++) seen.add(cellKey(x + dx, y + dy))
    }
  })
  return seen
}

/**
 * Las celdas que una torre de vigía tiene a la vista, con su radio propio.
 *
 * La vigía es el único edificio del juego cuyo efecto es **saber**. No pelea y no ablanda nada:
 * levanta la niebla de siete celdas a la redonda, y con ella las máquinas enterradas que haya
 * dentro — que es el problema que resuelve. Hay una máquina por chasis en todo el sector y
 * encontrarla es mirar debajo de cada piedra: la gracia la primera vez y un peaje la segunda. Esto
 * no quita la búsqueda, la convierte en una inversión.
 *
 * Se calcula en el cliente y no viaja del servidor porque la niebla **es** del cliente: el servidor
 * no oculta nada del mapa, solo lo dibuja tapado. Ver `render/fog.js`.
 */
export function watchtowerVision(parcels, username, radius, into = new Set()) {
  if (!(radius > 0)) return into
  parcels.forEach((parcel) => {
    if (parcel.owner !== username) return
    if (parcel.blueprint !== 'vigia' || (parcel.level ?? 0) < 1) return
    for (let dx = -radius; dx <= radius; dx++) {
      for (let dy = -radius; dy <= radius; dy++) {
        into.add(cellKey(parcel.x + dx, parcel.y + dy))
      }
    }
  })
  return into
}

/*
 * Aquí vivían `originHolder` y `wallOwners`.
 *
 * `originHolder` decidía **de qué colonia** es el Núcleo cuando dos lo rodean — el que más celdas
 * vecinas tuviera, empates por nombre — y `wallOwners` agrupaba el mapa por dueño para poder pintar
 * una muralla de cada color. Las dos se han ido con el multijugador: hay una colonia, es la tuya, y
 * no hace falta un desempate. Cuándo entra en el recinto lo dice `nucleoEncerrado`.
 */

/**
 * Si el Núcleo, en `origin`, entra en el recinto: solo cuando ninguna de sus ocho vecinas tiene
 * candado, es decir, cada una es tuya o toca tu colonia. Mientras tanto queda fuera y el muro pasa
 * entre él y tus celdas, para que no parezca una frontera desde la que ya se puede crecer (#852).
 */
export function nucleoEncerrado(owned, origin) {
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      if (!dx && !dy) continue
      const x = origin.x + dx
      const y = origin.y + dy
      if (!owned.has(cellKey(x, y)) && !touchesColony(owned, x, y)) return false
    }
  }
  return true
}

/**
 * Whether (x, y) touches the colony, diagonals included.
 *
 * Diagonals count because refusing them would leave the map full of cells that can be
 * seen, are cheap, and cannot be taken for a reason nobody would guess. The wall around a
 * diagonal join is an odd shape, and that is the price.
 */
export function touchesColony(owned, x, y) {
  // Mirrors the server's exemption in `Player.touches_colony`: a colony holding nothing has
  // no frontier, and refusing it every cell would leave it with no move at all.
  if (owned.size === 0) return true
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      if ((dx || dy) && owned.has(cellKey(x + dx, y + dy))) return true
    }
  }
  return false
}

/**
 * Las celdas que se pueden atacar: conocidas (`known`, sin las de la niebla), sin dueño, que no son el
 * Núcleo y que tocan la colonia.
 */
export function atacables(owned, origin, known) {
  const core = cellKey(origin.x, origin.y)
  return [...known]
    .filter((key) => key !== core && !owned.has(key))
    .map((key) => {
      const [x, y] = key.split(',').map(Number)
      return { x, y }
    })
    .filter(({ x, y }) => touchesColony(owned, x, y))
}

/**
 * Si el ratón, sobre `cell`, está cerca de la muralla: encima de una celda atacable (`targets`, sus
 * claves) o de una del recinto (`enclosed`) pegada a una de fuera, esquinas incluidas.
 */
export function cercaDeLaMuralla(cell, targets, enclosed) {
  if (!cell) return false
  const key = cellKey(cell.x, cell.y)
  if (targets.has(key)) return true
  if (!enclosed.has(key)) return false
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      if (!enclosed.has(cellKey(cell.x + dx, cell.y + dy))) return true
    }
  }
  return false
}
