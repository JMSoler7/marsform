/** Atajos para modelar piezas fundidas, con un color por vértice. */
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { cil, ico, pon, tinta } from './modelos'

const { min } = Math
const Y = new THREE.Vector3(0, 1, 0)

export const une = (...g) => mergeGeometries(g.flat(Infinity))
export const lados = (f) => [-1, 1].map(f)
export const varios = (n, f) => Array.from({ length: n }, (_, i) => f(i))
/**
 * Caja de color `c`, con las esquinas apenas redondeadas. Con un solo corte por arista: hay cientos,
 * y con dos son el triple de triángulos.
 */
export const C = (c, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0, r = 0.04) => tinta(pon(
  new RoundedBoxGeometry(w, h, d, 1, min(r, w / 2.1, h / 2.1, d / 2.1)), x, y, z, 1, 1, 1, rx, ry, rz), c)
/** Bola. */
export const B = (c, r, x, y, z, sx = 1, sy = 1, sz = 1, d = 2) => tinta(pon(ico(r, d), x, y, z, sx, sy, sz), c)
/** Tubo de `p` a `q`, de radio `a` en `p` y `b` en `q`. */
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
