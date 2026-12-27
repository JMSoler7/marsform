/**
 * Qué pasa al pulsar una celda.
 *
 * Vive aquí y no dentro de `GamePage` porque son decisiones acopladas - qué pestaña
 * mostrar y si hay que abrir la consola - y tenerlas en un sitio es lo
 * que permite razonarlas juntas: la consola se abre exactamente cuando la celda pone un botón
 * en pantalla, y no cada vez que el jugador toca el mapa.
 */

export const CELL = {
  /** Suelo libre: se conquista. El panel trae el terreno, el botín y el botón de abrir la obra. */
  FREE: 'free',
  /** Parcela propia sin construir: el panel trae el catálogo para arrastrar. */
  BUILD: 'build',
  /** El Núcleo: la subvención. */
  ORIGIN: 'origin',
  /** Un edificio propio, o terreno de otro. Se mira, no se pulsa. */
  MANAGE: 'manage',
}

/** Qué clase de celda es esta, desde el punto de vista de lo que se puede hacer con ella. */
export function cellAction(parcel, { username, origin, x, y }) {
  if (origin && x === origin.x && y === origin.y) return CELL.ORIGIN
  if (!parcel?.owner) return CELL.FREE
  if (parcel.owner !== username) return CELL.MANAGE
  // **Una celda con obra en marcha no es un solar.** Su nivel es cero hasta que la cuadrilla
  // termina, así que caía en el catálogo: pulsabas el edificio que estabas levantando y el panel te
  // ofrecía construir *otro*, que además el servidor rechaza. Lo que hay que ver ahí es la obra —
  // cuánto le queda, acelerarla, cancelarla— y eso vive en la vista de parcela.
  return parcel.level < 1 && !parcel.building ? CELL.BUILD : CELL.MANAGE
}

/**
 * Si al pulsar esta celda hay que **abrir el catálogo**.
 *
 * Solo un solar tuyo, porque es la única celda cuya pregunta es «¿qué pongo aquí?». Y abre la
 * consola además de cambiar de sección: un catálogo detrás de un asa no sirve de nada.
 *
 * Aquí había una sola función, `opensPanel`, que contestaba «¿hay que abrir la consola?» para las
 * cuatro clases de celda que traían un botón. Se ha partido en dos porque **la consola dejó de ser
 * el sitio donde se ve una celda**: lo que hacían el suelo libre y el Núcleo era abrir la
 * pestaña de parcela, y eso ahora es un popup que se abre solo (ver `ParcelPopup`). Con una sola
 * función, pulsar una celda libre abría de par en par el catálogo de construcción — un menú que no
 * tiene nada que ver con conquistar — encima del mapa que estabas mirando.
 */
export function opensCatalogue(action) {
  return action === CELL.BUILD
}

/**
 * Si al pulsar esta celda sale su popup.
 *
 * Todas menos el solar: el solar ya contesta con el catálogo, y su popup no diría más que «parcela
 * tuya, nivelada y sin construir» al lado del menú que se acaba de abrir para llenarla.
 */
export function opensDetail(action) {
  return !!action && action !== CELL.BUILD
}
