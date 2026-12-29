/** Lo que comparten el horno (`scripts/horno.js`) y el mapa para que las imágenes encajen. */

/** Una casilla del mapa, en unidades del 3D. */
export const CELDA = 4.6
/** Cuántas casillas mide una unidad de la partida en los muros a medias. */
export const ESCALA_TRAMOS = 0.8 / 24
/** Hacia dónde está la colonia: izquierda, arriba, derecha y abajo, como giro de la partida. */
export const GIROS = [0, Math.PI / 2, Math.PI, -Math.PI / 2]
/** A qué alturas hay imagen de un tramo; la última es el tramo cerrado. */
export const ALTURAS = [0.25, 0.5, 0.75, 1]
