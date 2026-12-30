/**
 * Qué pasa al pulsar una celda (#831): todas abren su ficha. Ya no hay solares que llenar, así que
 * una celda tuya es el taller de una máquina o terreno asegurado.
 */
export const CELL = {
  /** Suelo libre: se conquista. */
  FREE: 'free',
  /** El Núcleo. */
  ORIGIN: 'origin',
  /** Una celda tuya. Se mira. */
  MANAGE: 'manage',
}

/** Qué clase de celda es esta, desde el punto de vista de lo que se puede hacer con ella. */
export function cellAction(parcel, { origin, x, y }) {
  if (origin && x === origin.x && y === origin.y) return CELL.ORIGIN
  return parcel?.owner ? CELL.MANAGE : CELL.FREE
}

/** Si al pulsar esta celda sale su ficha: siempre que haya celda. */
export function opensDetail(action) {
  return !!action
}
