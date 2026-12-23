/**
 * Qué pasa al pulsar una celda.
 *
 * Vive aquí y no dentro de `GamePage` porque son tres decisiones acopladas - qué pestaña
 * mostrar, si hay que abrir la consola y si se recolecta sola - y tenerlas en un sitio es lo
 * que permite razonarlas juntas: la consola se abre exactamente cuando la celda pone un botón
 * en pantalla, y no cada vez que el jugador toca el mapa.
 */

export const CELL = {
  /** Suelo libre: se conquista. El panel trae el terreno, el botín y el botón de abrir la obra. */
  FREE: 'free',
  /** Parcela propia sin construir: el panel trae el catálogo para arrastrar. */
  BUILD: 'build',
  /** El Núcleo: subvención y mercado. */
  ORIGIN: 'origin',
  /** Un edificio propio, o terreno de otro. Se mira, no se pulsa. */
  MANAGE: 'manage',
  /**
   * Suelo libre que **esconde algo**: se pelea con el autómata, no se trabaja.
   *
   * Es la única clase de celda que abre otra pantalla, y por eso es su propia acción: lo que hay que
   * decidir ahí no es «mando la brigada» sino «bajo yo». Ver `arena.py` y `ArenaScreen`.
   */
  ARENA: 'arena',
}

/** Qué clase de celda es esta, desde el punto de vista de lo que se puede hacer con ella. */
export function cellAction(parcel, { username, origin, x, y, arena = false }) {
  if (origin && x === origin.x && y === origin.y) return CELL.ORIGIN
  if (!parcel?.owner) return arena ? CELL.ARENA : CELL.FREE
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
 * el sitio donde se ve una celda**: lo que hacía el suelo libre, el Núcleo y la arena era abrir la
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

/**
 * Si al pulsarla se cobra **la subvención del Núcleo**.
 *
 * Misma regla que la de arriba —cobrar es pulsar lo que cobra— aplicada al único sitio que
 * acumulaba monedas y no se podía pulsar: el módulo de aterrizaje. Su subvención se cobraba con un
 * botón dentro del panel, así que era la única moneda del mapa que había que ir a buscar a un menú
 * mientras las de los bancos se recogían de la propia ciudad. Y encima es la primera que existe: la
 * subvención corre desde el segundo cero, antes de que haya un banco que enseñe la regla.
 *
 * El botón del panel se queda —es donde se lee la cifra exacta, con su tope— pero deja de ser el
 * único camino, igual que pasó con el recolector.
 */
export function claimsOnClick(action, waiting) {
  return action === CELL.ORIGIN && Number(waiting ?? 0) >= 1
}

/**
 * La clave del recolector. Aquí y no en el componente porque la decide esta capa: quién cobra
 * la colonia al pulsarlo es una decisión de «qué pasa al pulsar una celda», que es este fichero.
 */
export const HARVESTER = 'recolector'

/**
 * Si al pulsarla se cobra **toda la colonia**.
 *
 * El recolector tenía su acción escondida en un botón dentro de su propio panel, y eso le quitaba
 * justo lo que lo hace un premio: la comodidad. Con el panel había que pulsar la celda, esperar la
 * consola y pulsar otra vez, o sea tres gestos para ahorrar los de ir banco por banco. Pulsando el
 * edificio es **uno**, que es lo que la regla de `collectsOnClick` ya hace con cada banco: cobrar
 * es pulsar el edificio que cobra.
 *
 * El botón del panel se queda —es donde se lee la cifra exacta antes de decidir— pero deja de ser
 * el único camino.
 */
export function harvestsOnClick(parcel, action, username) {
  return action === CELL.MANAGE
    && parcel?.owner === username
    && parcel?.level >= 1
    && parcel?.blueprint === HARVESTER
}
