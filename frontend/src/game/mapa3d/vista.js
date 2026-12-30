/**
 * La cámara del mapa en 3D, en cuentas: de la pantalla a la casilla y al revés. Sin three.js, porque
 * lo usan también la entrada (`MapCanvas`) y las marcas que van encima (`marcas.js`).
 *
 * Todo en casillas. La cámara mira a un punto del suelo desde el sur y desde arriba, como en la
 * batalla, y se acerca lo justo para que en ese punto una casilla mida `tile` píxeles de ancho: así
 * el zoom vale lo mismo que en el mapa en 2D.
 */

/** Lo que mide una casilla en unidades del 3D. */
export const CS = 4.4
export const FOV = 32
const TAN = Math.tan((FOV * Math.PI) / 360)
const LARGO = Math.hypot(0.76, 0.65)
/** Hacia dónde está la cámara desde lo que mira: arriba y al sur. */
export const MY = 0.76 / LARGO
export const MZ = 0.65 / LARGO

export function vista(w, h, tile) {
  // A qué distancia está la cámara, y el foco en píxeles.
  const lejos = h / (2 * TAN * tile)
  const f = tile * lejos
  return {
    lejos,
    /** Lo que hay bajo el píxel (sx, sy), a `alto` del suelo, contado desde lo que se mira. */
    aSuelo(sx, sy, alto = 0) {
      const v = (sy - h / 2) / f
      const y = (v * (lejos - alto * MY) + alto * MZ) / (MY + v * MZ)
      return { x: ((sx - w / 2) / f) * (lejos - alto * MY - y * MZ), y }
    },
    /** Dónde cae en la pantalla el punto (dx, dy), contado igual. `k`: píxeles por casilla ahí. */
    aPantalla(dx, dy, alto = 0) {
      const k = f / (lejos - alto * MY - dy * MZ)
      return { x: w / 2 + dx * k, y: h / 2 - (alto * MZ - dy * MY) * k, k }
    },
  }
}

/** Las casillas que se ven con la cámara en (cx, cy), con `margen` de más por cada lado. */
export function casillasVistas(lente, w, h, cx, cy, margen = 1) {
  const esquinas = [[0, 0], [w, 0], [0, h], [w, h]].map(([x, y]) => lente.aSuelo(x, y))
  const xs = esquinas.map((e) => cx + e.x)
  const ys = esquinas.map((e) => cy + e.y)
  return {
    startX: Math.floor(Math.min(...xs)) - margen,
    endX: Math.floor(Math.max(...xs)) + margen,
    startY: Math.floor(Math.min(...ys)) - margen,
    // Lo alto de un edificio asoma aunque su casilla quede por debajo del borde.
    endY: Math.floor(Math.max(...ys)) + margen + 1,
  }
}
