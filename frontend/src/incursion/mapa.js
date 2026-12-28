/** PROTOTIPO. El cañón de la incursión: una cadena de salas y pasos, y cómo se anda por ella. */
const { hypot, min, max } = Math

/** x, z y medio ancho. El 0 es la salida; el último, el nido; el 10, el desvío con el recambio. */
export const NODOS = [
  [0, 0, 7], [15, 0, 5.5], [25, -8, 5], [40, -10, 10], [54, -2, 5], [61, 9, 5], [76, 12, 11],
  [90, 4, 5], [99, -7, 5.5], [117, -10, 14.5], [42, -30, 7],
]
export const ARISTAS = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 8], [8, 9], [3, 10]]
export const SALIDA = NODOS[0]
export const NIDO = NODOS[9]
export const DESVIO = NODOS[10]
export const TUNELES = [[42, -16.5], [70, 19], [83, 15.5]]
/** Por dónde sale la horda del nido mientras se pone la carga. */
export const GRIETAS = [[129, -10], [118, -22], [119, 2.5]]

/** Lo que falta para la pared (negativo dentro) y el punto del eje del que cuelga. */
export function pared(x, z) {
  let d = Infinity; let px = 0; let pz = 0
  for (const [i, j] of ARISTAS) {
    const [ax, az, ar] = NODOS[i]; const [bx, bz, br] = NODOS[j]
    const dx = bx - ax; const dz = bz - az
    const t = max(0, min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)))
    // El paso se estrecha entre sala y sala.
    const r = ar + (br - ar) * t - Math.sin(t * Math.PI) * 1.2
    const cx = ax + dx * t; const cz = az + dz * t
    const q = hypot(x - cx, z - cz) - r
    if (q < d) { d = q; px = cx; pz = cz }
  }
  return { d, px, pz }
}

/** Devuelve a `o` dentro del cañón, a `r` de la pared. */
export function encierra(o, r) {
  for (let k = 0; k < 2; k++) {
    const p = pared(o.x, o.z)
    if (p.d <= -r) return
    const l = hypot(p.px - o.x, p.pz - o.z) || 1
    o.x += ((p.px - o.x) / l) * (p.d + r); o.z += ((p.pz - o.z) / l) * (p.d + r)
  }
}

/** Si se puede ir en línea recta sin tocar pared. */
export function recto(x0, z0, x1, z1, r = 0.5) {
  const n = Math.ceil(hypot(x1 - x0, z1 - z0) / 1.5)
  for (let i = 1; i < n; i++) if (pared(x0 + ((x1 - x0) * i) / n, z0 + ((z1 - z0) * i) / n).d > -r) return false
  return true
}

// Lo que hay de nodo a nodo por dentro.
const D = NODOS.map((_, i) => NODOS.map((__, j) => (i === j ? 0 : Infinity)))
for (const [i, j] of ARISTAS) D[i][j] = D[j][i] = hypot(NODOS[i][0] - NODOS[j][0], NODOS[i][1] - NODOS[j][1])
NODOS.forEach((_, k) => NODOS.forEach((__, i) => NODOS.forEach((___, j) => { D[i][j] = min(D[i][j], D[i][k] + D[k][j]) })))

/** Hacia dónde andar para llegar de `a` a `b`: a `b` mismo si se ve, o al nodo que mejor lleva. */
export function rumbo(a, b) {
  if (recto(a.x, a.z, b.x, b.z)) return [b.x, b.z]
  let fin = 0; let m = Infinity
  NODOS.forEach(([x, z], i) => { const q = hypot(x - b.x, z - b.z); if (q < m && recto(x, z, b.x, b.z, 0.1)) { m = q; fin = i } })
  let mejor = null; m = Infinity
  NODOS.forEach(([x, z], i) => {
    const q = hypot(x - a.x, z - a.z)
    if (q < 1.5 && i !== fin) return
    const c = q + D[i][fin]
    if (c < m && recto(a.x, a.z, x, z, 0.1)) { m = c; mejor = [x, z] }
  })
  if (mejor) return mejor
  const p = pared(a.x, a.z)
  return [p.px, p.pz]
}
