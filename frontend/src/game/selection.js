/**
 * Qué pasa al pulsar una celda.
 *
 * Vive aquí y no dentro de `GamePage` porque son tres decisiones acopladas - qué pestaña
 * mostrar, si hay que abrir la consola y si se recolecta sola - y tenerlas en un sitio es lo
 * que permite razonarlas juntas: la consola se abre exactamente cuando la celda pone un botón
 * en pantalla, y no cada vez que el jugador toca el mapa.
 */

export const CELL = {
  /** Suelo libre: se conquista. El panel trae el terreno, el botín y el botón de asedio. */
  SIEGE: 'siege',
  /** Parcela propia sin construir: el panel trae el catálogo para arrastrar. */
  BUILD: 'build',
  /** El Núcleo: subvención y mercado. */
  ORIGIN: 'origin',
  /** Un edificio propio, o terreno de otro. Se mira, no se pulsa. */
  MANAGE: 'manage',
}

/** Qué clase de celda es esta, desde el punto de vista de lo que se puede hacer con ella. */
export function cellAction(parcel, { username, origin, x, y }) {
  if (origin && x === origin.x && y === origin.y) return CELL.ORIGIN
  if (!parcel?.owner) return CELL.SIEGE
  if (parcel.owner !== username) return CELL.MANAGE
  return parcel.level < 1 ? CELL.BUILD : CELL.MANAGE
}

/**
 * Si al pulsar esta celda hay que abrir la consola.
 *
 * Solo cuando la celda trae algo que pulsar. Abrirla en cualquier clic pisaría al jugador que
 * la ha cerrado a propósito para ver el mapa; no abrirla nunca deja el botón de «iniciar
 * asedio» escondido detrás de un asa, que es el problema que esto resuelve.
 */
export function opensPanel(action) {
  return action === CELL.SIEGE || action === CELL.BUILD || action === CELL.ORIGIN
}

/**
 * Si al pulsarla se recolecta sola.
 *
 * **Solo un banco**, porque es lo único que acumula: los demás edificios producen un caudal que se
 * consume en el momento y no tienen nada dentro que sacar. Se reconoce por tener silo — `capacity`
 * mayor que cero — y no por su clave, para que un productor futuro que acumule funcione sin tocar
 * esto.
 *
 * Y es **la única forma de cobrar** que hay: no hay botón que los cobre todos. De ahí sale la
 * primera decisión de urbanismo del juego — un banco en la esquina del mapa es un viaje de cámara
 * cada vez que se llena, así que tenerlos juntos y cerca del Núcleo vale algo.
 */
export function collectsOnClick(parcel, action, username) {
  // La propiedad se comprueba aquí y no solo en la acción: MANAGE cubre también el terreno de
  // otra colonia, y sin este filtro pulsar la parcela de un vecino intentaría cobrar su silo.
  return action === CELL.MANAGE
    && parcel?.owner === username
    && parcel?.level >= 1
    && Number(parcel?.capacity ?? 0) > 0
}
