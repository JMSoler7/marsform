/** PROPUESTAS, para elegir y tirar: atajos para modelar con las primitivas del juego. */
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { caja, cil, ico, pon, tinta } from '../game/muralla/modelos'

export const { PI, sin, cos, max, min, round, hypot, atan2 } = Math
const Y = new THREE.Vector3(0, 1, 0)
export const une = (...g) => mergeGeometries(g.flat(Infinity))
export const lados = (f) => [-1, 1].map(f)
export const varios = (n, f) => Array.from({ length: n }, (_, i) => f(i))
/** Caja, bola, tubo de `p` a `q` y disco a lo largo de X, con su color. */
export const C = (c, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0, r = 0.04) => tinta(pon(caja(w, h, d, min(r, w / 2.1, h / 2.1, d / 2.1)), x, y, z, 1, 1, 1, rx, ry, rz), c)
export const B = (c, r, x, y, z, sx = 1, sy = 1, sz = 1, d = 2) => tinta(pon(ico(r, d), x, y, z, sx, sy, sz), c)
export function T(c, p, q, a, b = a, n = 9) {
  const d = new THREE.Vector3(...q).sub(new THREE.Vector3(...p))
  const g = cil(b, a, d.length(), n).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y, d.normalize()))
  return tinta(g.translate((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2), c)
}
/** Lo que brilla se funde aparte, sin color. */
export const luces = (...g) => mergeGeometries(g.flat(Infinity).map((x) => {
  const y = x.index ? x.toNonIndexed() : x
  y.deleteAttribute('uv')
  y.deleteAttribute('color')
  return y
}))
