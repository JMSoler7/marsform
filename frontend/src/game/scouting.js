/**
 * La niebla y el explorador, del lado del cliente (`docs/diseno.md` §13).
 *
 * Quién está en la niebla lo dice el servidor (`player.niebla`); aquí solo se pregunta. Las
 * partidas sin niebla traen `null`, y entonces no hay celda que lo esté.
 */

import { cellKey } from './city'

/** Las celdas que no están en la niebla, o `null` si la partida no tiene. */
export function knownCells(player) {
  const cells = player?.niebla?.conocidas
  return cells ? new Set(cells.map(([x, y]) => cellKey(x, y))) : null
}

export function inFog(known, x, y) {
  return !!known && !known.has(cellKey(x, y))
}

/** Si a (x, y) puede ir un explorador: está en la niebla y toca una celda que no. */
export function canScout(known, x, y) {
  if (!inFog(known, x, y)) return false
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      if (!inFog(known, x + dx, y + dy)) return true
    }
  }
  return false
}

/** El explorador que va hacia (x, y), con los segundos que le quedan ahora, o `null`. */
export function scoutAt(player, x, y) {
  const trip = (player?.niebla?.exploradores ?? []).find((one) => one.x === x && one.y === y)
  if (!trip) return null
  const since = player._syncedAt ? (Date.now() - player._syncedAt) / 1000 : 0
  return { ...trip, left: Math.max(0, trip.left - since) }
}

/** Si no queda ninguna sonda libre, los segundos hasta que vuelve la primera; si queda, `null`. */
export function probeWait(player) {
  const trips = player?.niebla?.exploradores ?? []
  if (trips.length === 0 || trips.length < player.niebla.plazas) return null
  const since = player._syncedAt ? (Date.now() - player._syncedAt) / 1000 : 0
  return Math.max(0, Math.min(...trips.map((one) => one.left)) - since)
}

/** Lo que tardaría un explorador en ir a (x, y). La misma cuenta que `motor/niebla.py`. */
export function scoutSeconds(x, y, parcels, username, config) {
  const wall = [config?.origin ?? { x: 0, y: 0 }]
  parcels?.forEach((parcel) => { if (parcel.owner === username) wall.push(parcel) })
  const distance = Math.min(...wall.map((c) => Math.max(Math.abs(x - c.x), Math.abs(y - c.y))))
  const scout = config?.scout
  if (!scout) return null
  const [origin] = wall
  const ring = Math.max(Math.abs(x - origin.x), Math.abs(y - origin.y))
  const grown = scout.min_seconds * Number(scout.ring_growth) ** Math.max(0, ring - 1)
  return Math.max(scout.min_seconds,
    Math.min(scout.max_seconds, Math.floor(grown * Math.max(1, distance))))
}
