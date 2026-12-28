/** La geometría y los materiales de la partida: todo hecho con primitivas, como en el prototipo. */
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { COLORES } from './colores'
import { WH } from './geometria'

const { PI, cos, sin, abs, floor, max, round } = Math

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

export function muroGeo(len) {
  const g = [
    tinta(pon(caja(len, WH, 0.62, 0.05), 0, WH / 2, 0), '#8b8f98'),
    tinta(pon(caja(len, 0.4, 0.95, 0.05), 0, 0.2, 0), '#565a66'),
    tinta(pon(caja(len, 0.22, 0.82, 0.04), 0, WH - 0.32, 0), '#5f6470'),
  ]
  const n = max(2, round(len / 1.35))
  for (let i = 0; i <= n; i++) {
    g.push(tinta(pon(caja(0.26, WH - 0.1, 0.95, 0.05), -len / 2 + (i * len) / n, WH / 2, 0), '#6b707c'))
  }
  for (let i = 0; i < n; i++) {
    g.push(tinta(pon(caja(len / n - 0.55, 0.9, 0.72, 0.05), -len / 2 + (i + 0.5) * (len / n), 1.35, 0),
      i % 3 === 1 ? '#c96a3c' : '#a4a8b0'))
  }
  return mergeGeometries(g)
}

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

// ---------- autómatas ----------

const W = '#efe8dc'
const D = '#3b3d48'
const G = '#7d828d'
const orugas = () => [-0.62, 0.62].flatMap((z) => [
  tinta(pon(caja(1.75, 0.5, 0.38, 0.2), 0, 0.27, z), D),
  ...[-0.6, 0, 0.6].map((x) => tinta(pon(cil(0.17, 0.17, 0.44, 8), x, 0.27, z, 1, 1, 1, PI / 2), G)),
])

/** El cuerpo de un autómata. `brazo`, `rodillo` y `torreta` son las piezas que se mueven. */
export function cuerpoAutomata(chasis, mat) {
  const color = COLORES[chasis] ?? '#efe8dc'
  const b = new THREE.Group()
  const e = brillo(color, 2.4)
  const o = { b }
  if (chasis === 'cryo') {
    malla(b, mergeGeometries([
      ...orugas(), tinta(pon(caja(1.5, 1.15, 1.15, 0.16), -0.1, 1.05, 0), W),
      tinta(pon(caja(1.54, 0.16, 1.19, 0.05), -0.1, 0.75, 0), color),
      tinta(pon(cil(0.2, 0.42, 0.7, 10), 0.95, 1.1, 0, 1, 1, 1, 0, 0, PI / 2), D),
    ]), mat.METAL)
    malla(b, mergeGeometries([
      pon(cil(0.27, 0.27, 1.15, 10), -0.35, 1.75, -0.32, 1, 1, 1, 0, 0, PI / 2),
      pon(cil(0.27, 0.27, 1.15, 10), -0.35, 1.75, 0.32, 1, 1, 1, 0, 0, PI / 2),
      pon(cil(0.3, 0.3, 0.08, 10), 1.3, 1.1, 0, 1, 1, 1, 0, 0, PI / 2),
    ]), brillo('#5fd0ff', 1.3))
  } else if (chasis === 'rodillo') {
    malla(b, mergeGeometries([
      ...orugas(), tinta(pon(caja(1.35, 0.8, 1.1, 0.15), -0.35, 0.95, 0), W),
      tinta(pon(caja(0.8, 0.55, 0.9, 0.14), -0.5, 1.5, 0), color),
      tinta(pon(caja(1.2, 0.18, 0.16, 0.04), 0.65, 0.75, 0.98), D),
      tinta(pon(caja(1.2, 0.18, 0.16, 0.04), 0.65, 0.75, -0.98), D),
    ]), mat.METAL)
    const r = [tinta(cil(0.66, 0.66, 1.75, 16).rotateX(PI / 2), '#8b909b')]
    for (let i = 0; i < 10; i++) {
      for (const z of [-0.6, -0.2, 0.2, 0.6]) {
        const a = (i / 10) * PI * 2 + z
        r.push(tinta(pon(new THREE.ConeGeometry(0.12, 0.28, 5), cos(a) * 0.74, sin(a) * 0.74, z,
          1, 1, 1, 0, 0, a - PI / 2), color))
      }
    }
    o.rodillo = malla(b, mergeGeometries(r), mat.METAL)
    o.rodillo.position.set(1.25, 0.72, 0)
    malla(b, pon(caja(0.1, 0.16, 0.6, 0.03), -0.08, 1.55, 0), e, false)
  } else if (chasis === 'remachadora') {
    malla(b, mergeGeometries([
      ...orugas(), tinta(pon(caja(1.45, 0.75, 1.15, 0.15), -0.1, 0.92, 0), W),
      tinta(pon(caja(0.7, 0.5, 0.7, 0.12), -0.4, 1.5, 0), color),
    ]), mat.METAL)
    o.brazo = new THREE.Group()
    o.brazo.position.set(0.15, 1.35, 0)
    b.add(o.brazo)
    malla(o.brazo, mergeGeometries([
      tinta(pon(caja(1.1, 0.24, 0.26, 0.06), 0.4, 0.35, 0, 1, 1, 1, 0, 0, 0.7), D),
      tinta(pon(caja(1, 0.2, 0.22, 0.06), 1.15, 0.5, 0, 1, 1, 1, 0, 0, -0.5), G),
    ]), mat.METAL)
    o.punta = malla(o.brazo, pon(ico(0.17, 1), 1.6, 0.22, 0), brillo('#ffb060', 3), false)
    malla(b, pon(caja(0.1, 0.16, 0.5, 0.03), -0.02, 1.55, 0), e, false)
  } else if (chasis === 'mortero') {
    malla(b, mergeGeometries([
      ...orugas(), tinta(pon(caja(1.3, 0.7, 1.1, 0.2), -0.1, 0.9, 0), W),
      tinta(pon(cil(0.34, 0.42, 1.3, 10), 0.15, 1.65, 0, 1, 1, 1, 0, 0, -0.6), D),
      tinta(pon(cil(0.42, 0.42, 0.18, 10), 0.5, 2.15, 0, 1, 1, 1, 0, 0, -0.6), color),
    ]), mat.METAL)
  } else if (chasis === 'zumbador') {
    const q = [
      tinta(pon(ico(0.55, 1), 0, 1.6, 0, 1, 0.7, 1), W),
      tinta(pon(cil(0.57, 0.57, 0.14, 12), 0, 1.55, 0), color),
    ]
    for (let i = 0; i < 4; i++) {
      const a = (i * PI) / 2 + PI / 4
      q.push(tinta(pon(caja(0.9, 0.1, 0.14, 0.04), cos(a) * 0.6, 1.7, sin(a) * 0.6, 1, 1, 1, 0, -a), D),
        tinta(pon(cil(0.38, 0.38, 0.06, 12), cos(a) * 1.05, 1.8, sin(a) * 1.05), G))
    }
    malla(b, mergeGeometries(q), mat.METAL)
    malla(b, pon(ico(0.16, 1), 0.55, 1.65, 0), e, false)
  } else {
    // El Trípode, y cualquier chasis que el catálogo estrene.
    const q = [
      tinta(pon(ico(0.72, 2), 0, 1.5, 0, 1, 0.8, 1), W),
      tinta(pon(cil(0.74, 0.74, 0.2, 14), 0, 1.42, 0), color),
      tinta(pon(cil(0.3, 0.4, 0.5), 0, 2.05, -0.1), G),
    ]
    for (let i = 0; i < 3; i++) {
      const a = i * 2.094 + PI / 3
      q.push(
        tinta(pon(caja(0.95, 0.2, 0.24, 0.06), cos(a) * 0.8, 1.35, sin(a) * 0.8, 1, 1, 1, 0, -a, 0.45), D),
        tinta(pon(caja(0.17, 1.5, 0.2, 0.05), cos(a) * 1.25, 0.75, sin(a) * 1.25, 1, 1, 1, 0, -a, -0.12), G),
        tinta(pon(cil(0.2, 0.28, 0.14, 8), cos(a) * 1.32, 0.08, sin(a) * 1.32), D))
    }
    malla(b, mergeGeometries(q), mat.METAL)
    o.torreta = new THREE.Group()
    o.torreta.position.set(0, 1.5, 0)
    b.add(o.torreta)
    malla(o.torreta, mergeGeometries([
      tinta(pon(cil(0.2, 0.26, 1.5, 10), 1.1, 0, 0, 1, 1, 1, 0, 0, PI / 2), D),
      tinta(pon(cil(0.32, 0.32, 0.35, 10), 1.75, 0, 0, 1, 1, 1, 0, 0, PI / 2), color),
    ]), mat.METAL)
    malla(b, pon(ico(0.2, 1), 0.62, 0.28, 0.3), e, false)
  }
  return o
}

// ---------- el tirador ----------

/**
 * El bastión en la muralla y, encima, la persona con la ametralladora pesada. `gira` apunta a lo
 * largo de X; dentro, `arma` es lo que retrocede y `boca`, donde sale el fogonazo. Las alturas van
 * desde el suelo y `puesto` es la altura del arma.
 */
export function cuerpoTirador(puesto, mat) {
  const g = new THREE.Group()
  const suelo = puesto - 1.3
  const base = [
    tinta(pon(caja(2.2, suelo, 2.6, 0.12), -0.3, suelo / 2, 0), '#747986'),
    tinta(pon(caja(2.7, 0.3, 3.1, 0.08), -0.3, suelo, 0), '#d9d5cb'),
  ]
  for (const z of [-1.4, 1.4]) {
    for (const x of [-1.4, -0.3, 0.8]) base.push(tinta(pon(caja(0.5, 0.55, 0.3, 0.06), x, suelo + 0.4, z), '#5f6470'))
  }
  malla(g, mergeGeometries(base), mat.METAL)
  const gira = new THREE.Group()
  gira.position.y = puesto
  g.add(gira)
  // La persona, detrás del arma: traje claro, mochila y visera.
  malla(gira, mergeGeometries([
    tinta(pon(caja(0.3, 0.7, 0.3, 0.1), -0.9, -0.85, -0.25), D),
    tinta(pon(caja(0.3, 0.7, 0.3, 0.1), -0.9, -0.85, 0.25), D),
    tinta(pon(caja(0.7, 0.9, 0.85, 0.25), -0.9, -0.1, 0), '#f4ede0'),
    tinta(pon(caja(0.35, 0.7, 0.65, 0.1), -1.35, 0, 0), '#e8702a'),
    tinta(pon(ico(0.38, 2), -0.85, 0.65, 0), '#f4ede0'),
    tinta(pon(caja(0.8, 0.22, 0.2, 0.08), -0.4, 0.05, -0.38), '#e8702a'),
    tinta(pon(caja(0.8, 0.22, 0.2, 0.08), -0.4, 0.05, 0.38), '#e8702a'),
  ]), mat.METAL)
  malla(gira, pon(caja(0.14, 0.2, 0.46, 0.05), -0.5, 0.67, 0), brillo('#6fe8da', 1.6), false)
  // El afuste, fijo, y el arma, que retrocede.
  malla(gira, tinta(pon(cil(0.14, 0.3, 1.2, 8), 0.35, -0.7, 0), D), mat.METAL)
  const arma = new THREE.Group()
  gira.add(arma)
  malla(arma, mergeGeometries([
    tinta(pon(caja(1.3, 0.5, 0.5, 0.08), 0.2, 0, 0), D),
    tinta(pon(cil(0.11, 0.11, 1.6, 8), 1.55, 0.1, 0, 1, 1, 1, 0, 0, PI / 2), '#565a66'),
    tinta(pon(cil(0.17, 0.17, 0.9, 8), 1.25, 0.1, 0, 1, 1, 1, 0, 0, PI / 2), G),
    tinta(pon(caja(0.5, 0.5, 0.35, 0.06), 0.25, -0.05, 0.45), '#c96a3c'),
  ]), mat.METAL)
  const boca = malla(arma, mergeGeometries([
    pon(ico(0.34, 0), 2.6, 0.1, 0, 1.8, 0.8, 0.8),
    pon(ico(0.2, 0), 2.45, 0.1, 0, 0.7, 2.4, 0.7),
    pon(ico(0.2, 0), 2.45, 0.1, 0, 0.7, 0.7, 2.4),
  ]), brillo('#ffd070', 5), false)
  boca.visible = false
  return { g, gira, arma, boca }
}

// ---------- bichos ----------

function quitina(a, b, c) {
  const q = [
    tinta(pon(ico(1, 2), -1.55, 1.15, 0, 1.25, 0.85, 0.92, 0, 0, 0.12), a),
    tinta(pon(ico(0.72, 1), 0, 1.05, 0, 1, 0.85, 0.95), b),
    tinta(pon(ico(0.58, 1), 1, 1.05, 0, 1.05, 0.8, 1.05), a),
  ]
  for (const x of [-2.2, -1.6, -1]) {
    q.push(tinta(pon(new THREE.TorusGeometry(0.86 - abs(x + 1.55) * 0.28, 0.1, 5, 12), x, 1.17, 0,
      1, 0.95, 1.05, 0, PI / 2), b))
  }
  for (let i = 0; i < 6; i++) {
    q.push(tinta(pon(new THREE.ConeGeometry(0.15, 0.62, 5), -2.4 + i * 0.5, 1.95 - abs(i - 2.5) * 0.13, 0,
      1, 1, 1, 0, 0, 0.45), c))
  }
  for (const s of [-1, 1]) {
    q.push(
      tinta(pon(new THREE.ConeGeometry(0.17, 1.15, 6), 1.75, 0.92, s * 0.42, 1, 1, 1, 0, s * 0.32, -PI / 2), c),
      tinta(pon(new THREE.ConeGeometry(0.12, 0.7, 6), 2.3, 0.9, s * 0.26, 1, 1, 1, 0, -s * 0.75, -PI / 2), c))
  }
  return mergeGeometries(q)
}
const pata = (b) => mergeGeometries([
  tinta(pon(cil(0.11, 0.16, 1.15, 6), 0, 0.32, 0.5, 1, 1, 1, 1.05), b),
  tinta(pon(cil(0.03, 0.1, 1.75, 6), 0, -0.12, 1.4, 1, 1, 1, 2.68), b),
])

/** Las piezas que comparten todos los bichos de la partida. */
export function moldesDeBicho() {
  const moldes = [
    { g: quitina('#5e2a1c', '#331613', '#e8c79a'), l: pata('#2b1210') },
    { g: quitina('#7a2a22', '#3a1220', '#ffd9a0'), l: pata('#321019') },
    { g: quitina('#4b1c30', '#250d1e', '#ff9d5a'), l: pata('#200b1a') },
  ]
  return {
    moldes,
    normal: M('#fff', { vertexColors: true, roughness: 0.33, metalness: 0.15 }),
    hielo: new THREE.MeshStandardMaterial({
      color: '#a8e6ff', emissive: '#2d8fc4', emissiveIntensity: 0.5, roughness: 0.12, metalness: 0.1,
      flatShading: true,
    }),
    herido: M('#fff', { emissive: '#ff6a3a', emissiveIntensity: 1.6 }),
    ojo: brillo('#ff2a18', 4),
    ojos: mergeGeometries([-1, 1].flatMap((s) => [
      pon(ico(0.13, 1), 1.4, 1.28, s * 0.3), pon(ico(0.08, 0), 1.5, 1.1, s * 0.42),
    ])),
  }
}

export function cuerpoBicho(k, tamano, mat) {
  const g = new THREE.Group()
  const t = new THREE.Group()
  g.add(t)
  const molde = mat.moldes[k]
  const cuerpo = malla(t, molde.g, mat.normal)
  const ojo = malla(t, mat.ojos, mat.ojo, false)
  const patas = []
  for (let i = 0; i < 6; i++) {
    const l = new THREE.Group()
    const s = i % 2 ? 1 : -1
    l.position.set(0.45 - floor(i / 2) * 0.5, 0.95, s * 0.45)
    l.rotation.y = s < 0 ? PI : 0
    // Las patas no dan sombra: con la horda encima son cientos.
    const m = malla(l, molde.l, mat.normal, false)
    t.add(l)
    patas.push({ l, s, m, f: floor(i / 2) })
  }
  g.scale.setScalar(tamano)
  return { g, t, cuerpo, ojo, patas, mat: mat.normal, k }
}
