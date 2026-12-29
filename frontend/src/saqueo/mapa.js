/**
 * PROTOTIPO. El campo del saqueo: un cráter abierto con peñascos y seis vetas, todas a la vista
 * desde el principio. Cuanto más lejos del centro, donde te deja la nave, más vale la veta.
 */
import { azar } from '../game/muralla/geometria.js'

const { hypot, min, max, sin, cos, atan2, ceil, PI } = Math
export const VETAS = 6
const RADIO = 50

export function creaCampo(semilla) {
  const R = azar(semilla)
  const rr = (a, b) => a + R() * (b - a)
  // El borde del cráter, ondulado.
  const ondas = [2, 3, 5].map((n) => [n, rr(0, 6.3), rr(1.2, 3)])
  const borde = (a) => RADIO + ondas.reduce((s, [n, f, k]) => s + sin(a * n + f) * k, 0)

  const giro = rr(0, PI * 2)
  const lado = R() < 0.5 ? -1 : 1
  // Las vetas, en espiral: las vecinas en valor quedan a mano, y las caras, al fondo.
  const vetas = Array.from({ length: VETAS }, (_, i) => {
    const a = giro + lado * i * 1.95 + rr(-0.2, 0.2)
    const q = [15, 20, 26, 31, 36, 40][i] + rr(-1.5, 1.5)
    return [cos(a) * q, sin(a) * q]
  })
  const penas = []
  for (let i = 0; i < 4000 && penas.length < 11; i++) {
    const a = rr(0, PI * 2)
    const q = rr(10, RADIO - 6)
    const [x, z, r] = [cos(a) * q, sin(a) * q, rr(2.4, 5)]
    if (hypot(x, z) < r + 9 || vetas.some(([u, v]) => hypot(u - x, v - z) < r + 6.5)
      || penas.some(([u, v, s]) => hypot(u - x, v - z) < r + s + 5)) continue
    penas.push([x, z, r])
  }

  /** Lo que falta para la pared (negativo dentro) y un punto hacia el que apartarse de ella. */
  function pared(x, z) {
    const q = hypot(x, z)
    let d = q - borde(atan2(z, x))
    let px = 0
    let pz = 0
    for (const [cx, cz, r] of penas) {
      const l = hypot(x - cx, z - cz) || 0.01
      if (r - l <= d) continue
      d = r - l
      px = cx + ((x - cx) / l) * 40
      pz = cz + ((z - cz) / l) * 40
    }
    return { d, px, pz }
  }
  function encierra(o, r) {
    for (let k = 0; k < 2; k++) {
      const p = pared(o.x, o.z)
      if (p.d <= -r) return
      const l = hypot(p.px - o.x, p.pz - o.z) || 1
      o.x += ((p.px - o.x) / l) * (p.d + r)
      o.z += ((p.pz - o.z) / l) * (p.d + r)
    }
  }
  function recto(x0, z0, x1, z1, r = 0.5) {
    const n = ceil(hypot(x1 - x0, z1 - z0) / 1.5)
    for (let i = 1; i < n; i++) {
      if (pared(x0 + ((x1 - x0) * i) / n, z0 + ((z1 - z0) * i) / n).d > -r) return false
    }
    return true
  }
  /** Hacia dónde andar para llegar de `a` a `b`: recto, o bordeando el primer peñasco que estorba. */
  function rumbo(a, b) {
    const dx = b.x - a.x
    const dz = b.z - a.z
    const l = hypot(dx, dz) || 1
    let quien = null
    let antes = Infinity
    for (const p of penas) {
      const t = ((p[0] - a.x) * dx + (p[1] - a.z) * dz) / l
      if (t < 0 || t > l || t > antes) continue
      if (Math.abs((p[0] - a.x) * dz - (p[1] - a.z) * dx) / l < p[2] + 1.6) {
        antes = t
        quien = p
      }
    }
    if (!quien) return [b.x, b.z]
    const [cx, cz, r] = quien
    const s = (cx - a.x) * dz - (cz - a.z) * dx > 0 ? -1 : 1
    const q = r + 2.8
    // Pegado a él, se sigue la curva; de lejos, se va al costado.
    const m = hypot(a.x - cx, a.z - cz)
    if (m < q + 1) {
      const g = atan2(a.z - cz, a.x - cx)
      const [u, v] = [g + 0.6, g - 0.6].map((h) => [cx + cos(h) * q, cz + sin(h) * q])
      const lejos = (o) => hypot(o[0] - b.x, o[1] - b.z)
      return lejos(u) < lejos(v) ? u : v
    }
    return [cx - (dz / l) * -s * q * -1, cz + (dx / l) * -s * q * -1]
  }
  return {
    centro: [0, 0], radio: RADIO, vetas, penas, borde, pared, encierra, recto, rumbo,
    // El sitio despejado más cercano para que baje la nave.
    pista(x, z) {
      const o = { x, z }
      for (let i = 0; i < 12 && pared(o.x, o.z).d > -4.6; i++) encierra(o, 4.8)
      return o
    },
  }
}
