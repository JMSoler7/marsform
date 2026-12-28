/** La geometría y los materiales de la partida: todo hecho con primitivas, como en el prototipo. */
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { COLORES } from './colores'

const { PI, cos, sin, max, round } = Math

export const M = (color, o = {}) => new THREE.MeshStandardMaterial({
  color, roughness: 0.6, metalness: 0.1, flatShading: true, ...o,
})
export const brillo = (color, k = 2.2) => new THREE.MeshStandardMaterial({
  color: '#000', emissive: color, emissiveIntensity: k,
})
/** La geometría con un color por vértice, para poder fundirla con otras. */
export function tinta(g, c) {
  const plana = g.index ? g.toNonIndexed() : g
  plana.deleteAttribute('uv')
  const n = plana.attributes.position.count
  const a = new Float32Array(n * 3)
  const k = new THREE.Color(c)
  for (let i = 0; i < n; i++) k.toArray(a, i * 3)
  plana.setAttribute('color', new THREE.BufferAttribute(a, 3))
  plana.computeVertexNormals()
  return plana
}
export const pon = (g, x, y, z, sx = 1, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0) => g.applyMatrix4(
  new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(sx, sy, sz)))
export const caja = (w, h, d, r = 0.08) => new RoundedBoxGeometry(w, h, d, 2, r)
export const cil = (a, b, h, n = 12) => new THREE.CylinderGeometry(a, b, h, n)
export const ico = (r, d = 1) => new THREE.IcosahedronGeometry(r, d)

export const materiales = () => ({
  VC: M('#fff', { vertexColors: true }),
  METAL: M('#fff', { vertexColors: true, roughness: 0.42, metalness: 0.35 }),
})

/** Una malla puesta en `p`. */
export function malla(p, g, m, sombra = true) {
  const o = new THREE.Mesh(g, m)
  o.castShadow = o.receiveShadow = sombra
  p.add(o)
  return o
}

export function textura(f) {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  f(c.getContext('2d'))
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

export const tapaLuz = (c) => new THREE.MeshStandardMaterial({
  color: '#222', emissive: c, emissiveIntensity: 0.9,
})

/** La barrera de la Oruga: postes bajos y dos travesaños, a lo largo de X. */
export function barreraGeo(len) {
  const n = max(2, round(len / 2))
  const g = [0.55, 1.15].map((y) => tinta(pon(caja(len, 0.22, 0.2, 0.05), 0, y, 0), '#d9d5cb'))
  for (let i = 0; i <= n; i++) {
    const x = -len / 2 + (i * len) / n
    g.push(
      tinta(pon(caja(0.3, 1.4, 0.3, 0.06), x, 0.7, 0), '#4d515c'),
      tinta(pon(caja(0.34, 0.22, 0.34, 0.05), x, 1.5, 0), COLORES.mortero ?? '#efe8dc'),
      tinta(pon(new THREE.ConeGeometry(0.16, 0.7, 5), x, 0.45, 0.45, 1, 1, 1, 1.1), '#8b909b'),
      tinta(pon(new THREE.ConeGeometry(0.16, 0.7, 5), x, 0.45, -0.45, 1, 1, 1, -1.1), '#8b909b'))
  }
  return mergeGeometries(g)
}
