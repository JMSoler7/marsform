/** El anillo de la celda: siete tramos pegados a la muralla. Lo usan las reglas y el dibujo. */
export const P = [[-12, -9], [-4, -10.6], [5, -10.2], [12, -5.2], [12, 5.2], [5, 10.2], [-4, 10.6], [-12, 9]]
/**
 * Dónde espera el grupo de cada tramo: justo donde la cámara de `escena.js` ya no llega, para que los
 * bichos entren corriendo en pantalla y no aparezcan de la nada.
 */
export const ESPERAN = [[-7, -30], [2, -31], [21, -30], [35, 0], [20, 21], [2, 21], [-7, 21]]
/** La altura de un muro terminado. */
export const WH = 2.7
/** Dónde está el tirador: en lo alto de la muralla de la colonia, a media altura de la celda. */
export const PUESTO = { x: -12, z: 0, y: WH + 1.7 }

const { min, max, hypot, atan2 } = Math
export const clamp = (v, a = 0, b = 1) => max(a, min(b, v))
export const lerp = (a, b, t) => a + (b - a) * t

/** Azar repetible a partir de una semilla (mulberry32). */
export function azar(semilla) {
  let s = semilla >>> 0
  return () => {
    s = (s + 0x6D2B79F5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Si un punto está dentro de la celda. */
export function dentro(x, z) {
  let c = false
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [a, b] = P[i]
    const [d, e] = P[j]
    if ((b > z) !== (e > z) && x < ((d - a) * (z - b)) / (e - b) + a) c = !c
  }
  return c
}

/** El punto de un tramo más cercano a (x, z), y a qué distancia: `[px, pz, d]`. */
export function cerca(s, x, z) {
  const t = clamp(((x - s.a[0]) * s.dx + (z - s.a[1]) * s.dz) / s.len)
  const px = s.a[0] + s.dx * s.len * t
  const pz = s.a[1] + s.dz * s.len * t
  return [px, pz, hypot(x - px, z - pz)]
}

/** Los siete tramos, sin altura todavía. */
export function tramos() {
  return P.slice(0, -1).map((a, i) => {
    const b = P[i + 1]
    const len = hypot(b[0] - a[0], b[1] - a[1])
    const dx = (b[0] - a[0]) / len
    const dz = (b[1] - a[1]) / len
    return {
      i, a, b, len, dx, dz, mx: (a[0] + b[0]) / 2, mz: (a[1] + b[1]) / 2,
      giro: -atan2(dz, dx),
    }
  })
}
