/**
 * El cañón de una incursión: una cadena de salas y pasos, y cómo se anda por él. Sale de la semilla
 * de la zona: el mismo nido tiene siempre el mismo cañón, con los túneles en el mismo sitio, que es
 * lo que deja guardar cuáles están sellados.
 */
import { azar } from '../muralla/geometria.js'

const { hypot, min, max, sin, PI } = Math

/** x, z y medio ancho. El 0 es la salida. */
const LARGO = {
  nodos: [
    [0, 0, 7], [15, 0, 5.5], [25, -8, 5], [40, -10, 10], [54, -2, 5], [61, 9, 5], [76, 12, 11],
    [90, 4, 5], [99, -7, 5.5], [117, -10, 14.5], [42, -30, 7],
  ],
  aristas: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 8], [8, 9], [3, 10]],
  nido: 9,
  // El desvío, con blindaje de más.
  desvio: 10,
  // Los sitios de los túneles, `[nodo, dx, dz]`: un nido usa los primeros que le tocan.
  tuneles: [[3, 2, -6.5], [6, -6, 7], [6, 7, 3.5], [2, 0, -4], [8, 0, -5], [5, 1, 4.5]],
  // Los que duermen: `[nodo, dx, dz, radio, menudos, gordos]`.
  grupos: [
    [2, -3, 2, 3.5, 10, 0], [3, 1, 1, 6.5, 20, 4], [4, 3, 6, 3.5, 14, 3], [6, 1, -1, 7.5, 26, 7],
    [7, 4, -6, 3.5, 14, 5], [9, -1, 0, 9, 22, 7], [10, 0, 0, 4, 14, 5],
  ],
  emboscadas: [8, 5, 4, 2],
}
// El de la primera incursión.
const CORTO = {
  nodos: [[0, 0, 7], [14, 0, 5.5], [28, -5, 9], [41, 1, 5.5], [57, 2, 11.5]],
  aristas: [[0, 1], [1, 2], [2, 3], [3, 4]],
  nido: 4,
  desvio: null,
  tuneles: [[2, 0, -7], [3, 0, 4.5], [4, -3, 9], [1, 0, -4.5], [4, 5, -8], [2, 2, 7]],
  grupos: [[1, 6, -2, 3, 6, 0], [2, 1, 0, 6, 12, 2], [4, -2, 0, 7, 10, 2]],
  emboscadas: [2],
}

export function creaCanon(semilla, corto) {
  const plano = corto ? CORTO : LARGO
  const R = azar(semilla)
  const lado = R() < 0.5 ? -1 : 1
  const mueve = (n) => (R() - 0.5) * 2 * n
  const fijos = [0, plano.nido, plano.desvio]
  const nodos = plano.nodos.map(([x, z, r], i) => {
    const quieto = fijos.includes(i)
    return [x + (quieto ? 0 : mueve(1)), (z + (quieto ? 0 : mueve(1.5))) * lado, r]
  })
  const desde = (i, dx, dz) => [nodos[i][0] + dx, nodos[i][1] + dz * lado]
  const nido = nodos[plano.nido]
  const aristas = plano.aristas

  /** Lo que falta para la pared (negativo dentro) y el punto del eje del que cuelga. */
  function pared(x, z) {
    let d = Infinity
    let px = 0
    let pz = 0
    for (const [i, j] of aristas) {
      const [ax, az, ar] = nodos[i]
      const [bx, bz, br] = nodos[j]
      const dx = bx - ax
      const dz = bz - az
      const t = max(0, min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)))
      // El paso se estrecha entre sala y sala.
      const r = ar + (br - ar) * t - sin(t * PI) * 1.2
      const cx = ax + dx * t
      const cz = az + dz * t
      const q = hypot(x - cx, z - cz) - r
      if (q < d) {
        d = q
        px = cx
        pz = cz
      }
    }
    return { d, px, pz }
  }

  /** Devuelve a `o` dentro del cañón, a `r` de la pared. */
  function encierra(o, r) {
    for (let k = 0; k < 2; k++) {
      const p = pared(o.x, o.z)
      if (p.d <= -r) return
      const l = hypot(p.px - o.x, p.pz - o.z) || 1
      o.x += ((p.px - o.x) / l) * (p.d + r)
      o.z += ((p.pz - o.z) / l) * (p.d + r)
    }
  }

  /** Si se puede ir en línea recta sin tocar pared. */
  function recto(x0, z0, x1, z1, r = 0.5) {
    const n = Math.ceil(hypot(x1 - x0, z1 - z0) / 1.5)
    for (let i = 1; i < n; i++) {
      if (pared(x0 + ((x1 - x0) * i) / n, z0 + ((z1 - z0) * i) / n).d > -r) return false
    }
    return true
  }

  // Lo que hay de nodo a nodo por dentro.
  const D = nodos.map((_, i) => nodos.map((__, j) => (i === j ? 0 : Infinity)))
  for (const [i, j] of aristas) {
    D[i][j] = D[j][i] = hypot(nodos[i][0] - nodos[j][0], nodos[i][1] - nodos[j][1])
  }
  nodos.forEach((_, k) => nodos.forEach((__, i) => nodos.forEach((___, j) => {
    D[i][j] = min(D[i][j], D[i][k] + D[k][j])
  })))

  /** Hacia dónde andar para llegar de `a` a `b`: a `b` mismo si se ve, o al nodo que mejor lleva. */
  function rumbo(a, b) {
    if (recto(a.x, a.z, b.x, b.z)) return [b.x, b.z]
    let fin = 0
    let m = Infinity
    nodos.forEach(([x, z], i) => {
      const q = hypot(x - b.x, z - b.z)
      if (q < m && recto(x, z, b.x, b.z, 0.1)) {
        m = q
        fin = i
      }
    })
    let mejor = null
    m = Infinity
    nodos.forEach(([x, z], i) => {
      const q = hypot(x - a.x, z - a.z)
      if (q < 1.5 && i !== fin) return
      const c = q + D[i][fin]
      if (c < m && recto(a.x, a.z, x, z, 0.1)) {
        m = c
        mejor = [x, z]
      }
    })
    if (mejor) return mejor
    const p = pared(a.x, a.z)
    return [p.px, p.pz]
  }

  return {
    nodos,
    aristas,
    lado,
    salida: nodos[0],
    nido,
    desvio: plano.desvio == null ? null : nodos[plano.desvio],
    tuneles: plano.tuneles.map(([i, dx, dz]) => desde(i, dx, dz)),
    grupos: plano.grupos.map(([i, dx, dz, r, n, gordos]) => ({
      x: desde(i, dx, dz)[0], z: desde(i, dx, dz)[1], r, n, gordos,
    })),
    // Por dónde sale la horda del nido mientras se pone la carga.
    grietas: [[12, 0], [1, -12], [2, 12.5]].map(([dx, dz]) => [nido[0] + dx, nido[1] + dz * lado]),
    emboscadas: plano.emboscadas,
    pared,
    encierra,
    recto,
    rumbo,
  }
}
