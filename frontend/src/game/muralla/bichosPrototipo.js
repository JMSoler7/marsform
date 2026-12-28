/**
 * PROTOTIPO, para tirar. ¿Qué silueta tienen los tres bichos de «La muralla»?
 *
 * Cuatro variantes de cada casta, con estructuras distintas, en `/bichos-prototipo.html?variante=A`:
 *   D «Guerrero»: el de la referencia del dueño (cabeza en huso, mandíbula dentada, guadañas).
 *   A «Cuchillas»: cuatro patas altas como cuchillas, garras y pico vertical; el grande, un escarabajo.
 *   B «Coraza»: bajos y anchos, de seis patas, detrás de un escudo; el grande, una cochinilla blindada.
 *   C «Mantis»: el torso de pie, brazos de segar y abdomen que luce; el grande, zancudo, con un saco.
 * Miran a +x y miden lo mismo que los de ahora: cambia el dibujo, no la partida.
 */
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { brillo, cil, ico, M, malla, pon, tinta } from './modelos'

const { PI, sin, cos, max, min, abs } = Math
const Y = new THREE.Vector3(0, 1, 0)

/** Un tramo de `p` a `q`, de grueso `a` a grueso `b`; `plano` lo afila. */
function hueso(p, q, a, b, color, n = 5, plano = 1, tapas = true) {
  const P = new THREE.Vector3(...p)
  const d = new THREE.Vector3(...q).sub(P)
  const largo = d.length()
  const g = tapas ? cil(b, a, largo, n) : new THREE.CylinderGeometry(b, a, largo, n, 1, true)
  g.scale(plano, 1, 1)
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y, d.clone().normalize()))
  g.translate(P.x + d.x / 2, P.y + d.y / 2, P.z + d.z / 2)
  return tinta(g, color)
}
const bola = (color, x, y, z, sx, sy, sz, rz = 0, detalle = 1) => tinta(pon(ico(1, detalle), x, y, z, sx, sy, sz, 0, 0, rz), color)
const ojo = (x, y, z, r) => pon(ico(r, 0), x, y, z)
const une = (...g) => mergeGeometries(g.flat(Infinity))
const lados = (f) => [-1, 1].flatMap(f)

/** Una pata que sale a +z: cadera en el origen, rodilla y pie. */
const pata = (rodilla, pie, r, c, filo) => une(
  hueso([0, 0, 0], rodilla, r * 0.8, r, c.oscuro, 5),
  bola(c.claro, ...rodilla, r * 1.25, r * 1.25, r * 1.25, 0, 0),
  hueso(rodilla, pie, r * 1.15, 0.02, filo ?? c.claro, 4, 0.6))
const patas = (xs, y, z, g, abre = 0.5) => xs.flatMap((x, i) => lados((s) => [{
  g, s, x, y, z: z * s, abre: (xs.length === 1 ? 0 : 1 - (2 * i) / (xs.length - 1)) * abre, f: i,
}]))

// ---------- A: cuchillas ----------
function guerrero(c, alfa) {
  const L = alfa ? 1.25 : 1
  const cuerpo = [
    bola(c.medio, 0.1, 1.55, 0, 0.85, 0.46, 0.5, 0.15),
    hueso([-0.35, 1.55, 0], [-1.95, 1.8, 0], 0.46, 0.08, c.oscuro, 6),
    // El caparazón, echado atrás.
    hueso([0.85, 1.75, 0], [-1.15, alfa ? 2.75 : 2.4, 0], 0.56, 0.04, c.medio, 6),
    hueso([0.55, 1.98, 0], [-0.7, alfa ? 2.66 : 2.36, 0], 0.3, 0.05, c.raya, 4),
    hueso([0.6, 1.55, 0], [1.2, 1.62, 0], 0.32, 0.36, c.oscuro, 6),
    // La mitad de arriba del pico.
    hueso([0.95, 1.85, 0], [2.8, 1.75, 0], 0.46, 0.03, c.medio, 5),
    hueso([1.1, 2.15, 0], [2.4, 1.86, 0], 0.17, 0.03, c.raya, 4),
    lados((s) => [hueso([1.3, 1.4, 0.3 * s], [2.15, 1.05, 0.42 * s], 0.13, 0.02, c.claro, 4)]),
  ]
  if (alfa) {
    lados((s) => [0, 1, 2].map((i) => cuerpo.push(
      hueso([0.45 - i * 0.5, 2, 0.2 * s], [-0.25 - i * 0.6, 2.95 - i * 0.12, (0.95 - i * 0.2) * s], 0.14, 0.02, c.raya, 4))))
  }
  const garra = (s) => une(
    hueso([0, 0, 0], [0.5, 0.95 * L, 0.95 * s], 0.13, 0.16, c.oscuro),
    hueso([0.5, 0.95 * L, 0.95 * s], [2.1 * L, -0.2, 0.75 * s], 0.24, 0.02, c.claro, 4, 0.5))
  // De lejos se pierden si son finos.
  return {
    cuerpo: une(cuerpo).scale(1, 1.1, alfa ? 1.35 : 1.7),
    luz: une(lados((s) => [ojo(1.5, 2.12, 0.42 * s, 0.13), ojo(1.18, 2.2, 0.5 * s, 0.09)])),
    patas: patas([0.35, -0.55], 1.5, 0.35, pata([0, 1.05 * L, 1.05], [0, -1.5, 1.95 * L], 0.17, c), 0.62),
    garras: [-1, 1].map((s) => ({ g: garra(s), s, x: 0.7, y: 1.45, z: 0.38 * s })),
    bocas: [{ g: hueso([0, 0, 0], [1.4, -0.55, 0], 0.3, 0.02, c.claro, 5), x: 1.1, y: 1.42, z: 0, eje: 'z', s: -1 }],
  }
}
function escarabajo(c) {
  const cuerpo = [
    bola(c.oscuro, -0.35, 1.05, 0, 1.75, 0.62, 1.1, 0, 2),
    lados((s) => [bola(c.medio, -0.55, 1.42, 0.42 * s, 1.55, 0.78, 0.82, 0.05, 2)]),
    bola(c.claro, 0.85, 1.35, 0, 0.62, 0.62, 1.12, -0.25),
    bola(c.medio, 1.5, 0.85, 0, 0.55, 0.42, 0.62),
    hueso([1.35, 1.2, 0], [2.35, 1.95, 0], 0.22, 0.03, c.raya, 5),
  ]
  for (let i = 0; i < 4; i++) {
    lados((s) => [cuerpo.push(hueso([0.2 - i * 0.55, 1.95 - i * i * 0.05, 0.62 * s], [-0.1 - i * 0.6, 2.5 - i * i * 0.07, 0.95 * s], 0.16, 0.02, c.raya, 4))])
  }
  return {
    cuerpo: une(cuerpo),
    luz: une(lados((s) => [ojo(1.75, 1.12, 0.4 * s, 0.09)])),
    fragua: pon(ico(0.27, 1), 1.95, 0.72, 0, 0.7, 0.9, 1.3),
    patas: patas([0.75, -0.3, -1.3], 0.95, 0.8, pata([0, 0.4, 0.75], [0, -0.95, 1.25], 0.24, c), 0.5),
    garras: [],
    bocas: [-1, 1].map((s) => ({
      g: hueso([0, 0, 0], [1, -0.15, -0.12 * s], 0.2, 0.02, c.claro, 5), x: 1.7, y: 0.65, z: 0.5 * s, eje: 'y', s,
    })),
  }
}

// ---------- B: coraza ----------
function escudero(c, alfa) {
  const A = alfa ? 1.2 : 1
  const cuerpo = [bola(c.oscuro, -0.5, 0.85, 0, 1.15, 0.38, 0.75)]
  for (let i = 0; i < 4; i++) {
    cuerpo.push(bola(i % 2 ? c.oscuro : c.medio, -0.1 - i * 0.5, 1.12 - i * 0.09, 0, 0.42, 0.42 - i * 0.05, 0.92 - i * 0.14, 0.35))
  }
  // El escudo: un abanico de placas en la frente.
  for (let i = -2; i <= 2; i++) {
    const a = i * 0.5
    cuerpo.push(hueso([0.75, 0.75, sin(a) * 0.3], [0.75 - abs(i) * 0.24, 0.95 + cos(a) * 1.15 * A, sin(a) * 1.55 * A], 0.36, 0.2, i % 2 ? c.claro : c.medio, 4, 0.45))
  }
  if (alfa) lados((s) => [cuerpo.push(hueso([0.8, 1.35, 0.4 * s], [2.35, 2.05, 0.6 * s], 0.17, 0.02, c.raya, 5))])
  cuerpo.push(bola(c.oscuro, 1.05, 0.7, 0, 0.42, 0.32, 0.45))
  return {
    cuerpo: une(cuerpo),
    luz: une(lados((s) => [ojo(1.35, 0.92, 0.22 * s, 0.1), ojo(1.4, 0.75, 0.33 * s, 0.07)])),
    patas: patas([0.35, -0.4, -1.1], 0.8, 0.5, pata([0, 0.45, 0.75], [0, -0.8, 1.3], 0.13, c), 0.7),
    garras: [],
    bocas: [-1, 1].map((s) => ({
      g: une(hueso([0, 0, 0], [0.65, 0, 0.42 * s], 0.16, 0.14, c.claro), hueso([0.65, 0, 0.42 * s], [1.4 * A, 0, -0.05 * s], 0.15, 0.02, c.raya, 4)),
      x: 1.15, y: 0.6, z: 0.3 * s, eje: 'y', s,
    })),
  }
}
function cochinilla(c) {
  const cuerpo = []
  for (let i = 0; i < 6; i++) {
    const x = 1 - i * 0.55
    const r = 1.32 - abs(i - 2) * 0.17
    cuerpo.push(tinta(pon(cil(r, r * 1.12, 0.62, 9), x, 0.75, 0, 1, 1, 1.05, 0, 0, PI / 2 + 0.12), i % 2 ? c.medio : c.oscuro))
    for (const a of [-0.95, -0.32, 0.32, 0.95]) {
      cuerpo.push(hueso([x, 0.75 + cos(a) * r, sin(a) * r], [x - 0.35, 0.75 + cos(a) * (r + 0.5), sin(a) * (r + 0.5)], 0.17, 0.02, c.raya, 4))
    }
  }
  cuerpo.push(bola(c.claro, 1.6, 0.8, 0, 0.45, 0.75, 0.95, 0.2))
  return {
    cuerpo: une(cuerpo),
    luz: une(lados((s) => [ojo(2, 1.05, 0.3 * s, 0.09), ojo(1.95, 1.2, 0.5 * s, 0.07)])),
    fragua: pon(ico(0.25, 1), 2.02, 0.62, 0, 0.6, 0.8, 1.7),
    patas: patas([0.8, -0.3, -1.4], 0.55, 1.1, pata([0, 0.25, 0.45], [0, -0.55, 0.75], 0.2, c), 0.3),
    garras: [],
    bocas: [-1, 1].map((s) => ({ g: hueso([0, 0, 0], [0.95, -0.1, -0.25 * s], 0.24, 0.03, c.claro, 5), x: 1.75, y: 0.5, z: 0.72 * s, eje: 'y', s })),
  }
}

// ---------- C: mantis ----------
function mantis(c, alfa) {
  const A = alfa ? 1.2 : 1
  const cuerpo = [
    bola(c.medio, -0.1, 1.15, 0, 0.6, 0.36, 0.42),
    hueso([0, 1.15, 0], [0.6, 2.55 * A, 0], 0.36, 0.24, c.medio, 6),
    hueso([-0.12, 1.5, 0], [0.38, 2.6 * A, 0], 0.2, 0.12, c.raya, 4),
    // La cabeza, un triángulo.
    hueso([0.5, 2.7 * A, 0], [1.25, 2.35 * A, 0], 0.4, 0.05, c.claro, 3),
    lados((s) => [hueso([0.6, 2.8 * A, 0.15 * s], [0.05, 3.5 * A, 0.6 * s], 0.05, 0.01, c.raya, 3)]),
  ]
  for (let i = 0; i < 3; i++) cuerpo.push(bola(c.oscuro, -0.6 - i * 0.55, 1.2 + i * 0.12, 0, 0.36, 0.42 - i * 0.07, 0.42 - i * 0.07, 0.2))
  if (alfa) {
    lados((s) => [0, 1].map((i) => cuerpo.push(
      hueso([0.1, 2.1, 0.15 * s], [-1.75 + i * 0.5, 2.5 + i * 0.75, (0.95 - i * 0.15) * s], 0.1, 0.34, c.raya, 4, 0.3))))
  }
  const garra = (s) => une(
    hueso([0, 0, 0], [0.75, 0.55, 0.5 * s], 0.13, 0.17, c.oscuro),
    hueso([0.75, 0.55, 0.5 * s], [1.15 * A, -0.75 * A, 0.45 * s], 0.18, 0.12, c.claro, 4),
    hueso([1.15 * A, -0.75 * A, 0.45 * s], [2.05 * A, 0.35, 0.3 * s], 0.15, 0.02, c.raya, 4, 0.5))
  return {
    cuerpo: une(cuerpo),
    luz: une(lados((s) => [ojo(0.82, 2.72 * A, 0.3 * s, 0.13)]), [0, 1, 2].map((i) => pon(ico(0.2 - i * 0.03, 0), -0.88 - i * 0.55, 1.3 + i * 0.12, 0, 0.5, 1.75, 1.75))),
    patas: patas([0.15, -0.45], 1.1, 0.25, pata([0, 0.85, 0.95], [0, -1.1, 1.65], 0.11, c), 0.75),
    garras: [-1, 1].map((s) => ({ g: garra(s), s, x: 0.5, y: 2.15 * A, z: 0.2 * s })),
    bocas: [],
  }
}
function zancudo(c) {
  const cuerpo = [
    bola(c.medio, 0.5, 1.75, 0, 0.8, 0.45, 0.6, 0.2),
    hueso([0.9, 1.85, 0], [1.75, 2.1, 0], 0.32, 0.25, c.medio, 6),
    hueso([1.6, 2.25, 0], [2.45, 1.65, 0], 0.42, 0.05, c.claro, 4),
    // Las costillas que sujetan el saco.
    [0, 1, 2, 3].map((i) => tinta(pon(new THREE.TorusGeometry(0.98 - abs(i - 1.3) * 0.17, 0.09, 4, 12), -0.15 - i * 0.48, 1.45, 0, 1, 1, 1, 0, PI / 2), c.oscuro)),
    hueso([0.5, 2.1, 0], [-1.95, 2.15, 0], 0.26, 0.1, c.raya, 4),
  ]
  return {
    cuerpo: une(cuerpo),
    luz: une(lados((s) => [ojo(1.95, 2.12, 0.3 * s, 0.1)])),
    fragua: pon(ico(0.86, 2), -0.8, 1.42, 0, 1.25, 0.95, 0.95),
    patas: patas([0.85, 0.2, -0.45], 1.75, 0.4, pata([0, 0.85, 1.05], [0, -1.75, 1.8], 0.15, c), 0.85),
    garras: [],
    bocas: [-1, 1].map((s) => ({ g: hueso([0, 0, 0], [0.8, -0.5, -0.1 * s], 0.12, 0.02, c.claro, 4), x: 1.85, y: 1.75, z: 0.25 * s, eje: 'y', s })),
  }
}

// ---------- D: guerrero ----------
// Cabeza en huso (cresta atrás, pico ganchudo), mandíbula dentada, brazos por encima y patas de
// guadaña que salen de un cuerpo pequeño. Negro brillante con franjas.
const entre = (p, q, u) => p.map((v, i) => v + (q[i] - v) * u)
/** Un tramo a franjas: `cortes` dice dónde cambia de color, empezando por el oscuro. */
function rayado(p, q, a, b, c, cortes = [0.4, 0.62], n = 6, plano = 1) {
  const u = [0, ...cortes, 1]
  return u.slice(1).map((fin, i) => hueso(entre(p, q, u[i]), entre(p, q, fin),
    a + (b - a) * u[i], a + (b - a) * fin, i % 2 ? c.raya : c.oscuro, n, plano))
}
/** Una fila de dientes de `p` a `q`, que apuntan hacia `d`. */
const dientes = (p, q, d, n, r, color) => Array.from({ length: n }, (_, i) => {
  const o = entre(p, q, i / (n - 1))
  const k = i % 2 ? 0.65 : 1
  return hueso(o, o.map((v, j) => v + d[j] * k), r, 0, color, 3, 1, false)
})
function insecto(c, { cresta = 1, puas = 0, brazo = 1 } = {}) {
  const punta = [-2.15 * cresta, 2.5 + 0.85 * cresta, 0]
  const cuerpo = [
    // El cuerpo, pequeño y colgado de la cabeza.
    bola(c.oscuro, -0.15, 1.3, 0, 0.55, 0.42, 0.45),
    hueso([-0.35, 1.35, 0], [-1.05, 0.75, 0], 0.32, 0.06, c.oscuro, 6),
    rayado([-0.1, 1.3, 0], [0.15, 2.25, 0], 0.36, 0.44, c, [0.25, 0.7]),
    // La cabeza: por arriba oscura; por debajo, la franja.
    hueso([0.15, 2.45, 0], punta, 0.58, 0.02, c.oscuro, 7),
    hueso([0.1, 2.27, 0], entre([0.1, 2.27, 0], punta, 0.72), 0.5, 0.12, c.raya, 6),
    hueso([0.05, 2.45, 0], [2, 2.4, 0], 0.58, 0.27, c.oscuro, 7),
    hueso([0.15, 2.28, 0], [1.85, 2.25, 0], 0.5, 0.22, c.raya, 6),
    hueso([1.95, 2.43, 0], [2.6, 2.15, 0], 0.28, 0.16, c.oscuro, 6),
    hueso([2.54, 2.22, 0], [2.68, 1.5, 0], 0.18, 0.01, c.oscuro, 5),
    lados((s) => [
      dientes([0.55, 2.18, 0.4 * s], [2.25, 2.14, 0.17 * s], [0.05, -0.38, 0], 7, 0.085, c.raya),
      dientes([-0.15, 2.35, 0.48 * s], [-1.15 * cresta, 2.4 + 0.45 * cresta, 0.24 * s], [-0.12, -0.32, 0.1 * s], 5, 0.09, c.raya),
      // Las llamas de los costados, que es lo que se ve desde arriba.
      [0, 1, 2].map((i) => hueso([1.25 - i * 0.62, 2.42 + (i === 2 ? 0.1 : 0), (0.36 + i * 0.07) * s], [1 - i * 0.7, 2.86 + i * 0.07, 0.16 * s], 0.13, 0.02, c.raya, 4)),
    ]),
    dientes([1.3, 2.75, 0], [-1.05 * cresta, 2.95 + 0.35 * cresta, 0], [-0.16, 0.24, 0], 6, 0.08, c.oscuro),
  ]
  for (let i = 0; i < puas; i++) {
    lados((s) => [cuerpo.push(hueso([-0.1 - i * 0.45, 2.75 + i * 0.12, 0.35 * s], [-0.85 - i * 0.6, 3.35 + i * 0.12, (1 - i * 0.18) * s], 0.13, 0.01, c.claro, 4))])
  }
  // Muslo caído, fémur grueso que sube y guadaña curva hasta el suelo.
  const guadana = une(
    hueso([0, 0, 0], [0, -0.4, 0.5], 0.17, 0.15, c.oscuro),
    rayado([0, -0.4, 0.5], [0, 0.42, 1.4], 0.17, 0.25, c, [0.3, 0.6]),
    bola(c.oscuro, 0, 0.42, 1.42, 0.2, 0.2, 0.2, 0, 0),
    hueso([0, 0.42, 1.42], [0, -0.35, 2.08], 0.21, 0.18, c.oscuro, 5, 0.7),
    hueso([0, 0.2, 1.42], [0, -0.42, 1.9], 0.15, 0.07, c.raya, 4, 0.8),
    hueso([0, -0.33, 2.07], [0, -1.3, 2.3], 0.18, 0.01, c.oscuro, 5, 0.7))
  const guarda = (s) => {
    const codo = [-0.15, 0.62, 0.42 * s]
    const muneca = [0.85 * brazo, 0.98, 0.5 * s]
    const filo = [1.65 * brazo, 0.95, 0.46 * s]
    return une(
      rayado([0, 0, 0], codo, 0.14, 0.15, c, [0.3, 0.65]),
      rayado(codo, muneca, 0.15, 0.13, c, [0.35, 0.65]),
      bola(c.oscuro, ...muneca, 0.17, 0.17, 0.17, 0, 0),
      hueso(muneca, filo, 0.17, 0.15, c.oscuro, 4, 0.7),
      hueso([muneca[0], muneca[1] - 0.12, muneca[2]], [filo[0], filo[1] - 0.12, filo[2]], 0.12, 0.08, c.raya, 4, 0.7),
      hueso(filo, [2.45 * brazo, 0.35, 0.36 * s], 0.15, 0.01, c.oscuro, 4, 0.7))
  }
  const mandibula = une(
    hueso([-0.15, 0.05, 0], [1.3, -0.5, 0], 0.36, 0.19, c.oscuro, 6),
    hueso([0, 0.14, 0], [1.2, -0.35, 0], 0.3, 0.13, c.raya, 5),
    hueso([1.25, -0.48, 0], [1.8, -0.1, 0], 0.19, 0.01, c.oscuro, 5),
    lados((s) => dientes([0.3, 0.08, 0.24 * s], [1.3, -0.3, 0.12 * s], [0.06, 0.34, 0], 5, 0.075, c.raya)))
  return {
    cuerpo: une(cuerpo).scale(1, 1, 1.2),
    luz: une(lados((s) => [ojo(0.78, 2.5, 0.58 * s, 0.055)])),
    patas: patas([0.15, -0.4], 1.3, 0.25, guadana, 0.72),
    garras: [-1, 1].map((s) => ({ g: guarda(s), s, x: -0.25, y: 2.65, z: 0.38 * s })),
    bocas: [{ g: mandibula, x: 0.3, y: 1.72, z: 0, eje: 'z', s: -1 }],
  }
}
function acorazado(c) {
  const cuerpo = [bola(c.oscuro, -0.4, 0.95, 0, 1.6, 0.5, 1, 0, 2)]
  // Placas que se montan de atrás adelante, con el borde a franjas.
  for (let i = 4; i >= 0; i--) {
    const x = 0.55 - i * 0.52
    const r = 1.22 - abs(i - 1.2) * 0.15
    cuerpo.push(bola(c.oscuro, x, 1.05 + r * 0.12, 0, 0.62, r * 0.92, r * 1.08, 0.3, 1))
    lados((s) => [0.35, 0.95].map((a) => cuerpo.push(
      hueso([x + 0.25, 1.15 + cos(a) * r * 0.86, sin(a) * r * s], [x - 0.4, 1.2 + cos(a) * (r + 0.32), sin(a) * (r + 0.3) * s], 0.2, 0.01, c.raya, 4))))
  }
  cuerpo.push(
    bola(c.oscuro, 1.3, 0.98, 0, 0.6, 0.5, 0.66),
    hueso([1.35, 1.2, 0], [2.35, 1.12, 0], 0.46, 0.14, c.oscuro, 6),
    hueso([1.3, 1.36, 0], [2.2, 1.24, 0], 0.32, 0.06, c.raya, 5),
    hueso([2.3, 1.16, 0], [2.5, 0.72, 0], 0.15, 0.01, c.oscuro, 5),
    lados((s) => dientes([1.6, 1, 0.38 * s], [2.2, 0.98, 0.16 * s], [0.04, -0.26, 0], 3, 0.08, c.raya)))
  const pilar = une(
    rayado([0, 0, 0], [0, 0.42, 0.85], 0.25, 0.29, c, [0.4, 0.7]),
    bola(c.oscuro, 0, 0.42, 0.87, 0.26, 0.26, 0.26, 0, 0),
    hueso([0, 0.42, 0.87], [0, -0.3, 1.32], 0.26, 0.2, c.oscuro, 5, 0.8),
    hueso([0, -0.28, 1.31], [0, -0.95, 1.42], 0.2, 0.02, c.oscuro, 5, 0.8))
  return {
    cuerpo: une(cuerpo),
    luz: une(lados((s) => [ojo(1.68, 1.3, 0.4 * s, 0.08)])),
    fragua: pon(ico(0.26, 1), 1.75, 0.7, 0, 1.1, 0.7, 1.1),
    patas: patas([0.75, -0.3, -1.25], 0.95, 0.75, pilar, 0.5),
    garras: [],
    bocas: [{
      g: une(hueso([0, 0, 0], [0.85, -0.12, 0], 0.32, 0.16, c.oscuro, 6), hueso([0.82, -0.12, 0], [1.15, 0.15, 0], 0.16, 0.01, c.oscuro, 5),
        lados((s) => dientes([0.3, 0.12, 0.2 * s], [0.8, 0, 0.1 * s], [0.03, 0.24, 0], 3, 0.07, c.raya))),
      x: 1.3, y: 0.52, z: 0, eje: 'z', s: -1,
    }],
  }
}

const C = (oscuro, medio, claro, raya) => ({ oscuro, medio, claro, raya })
export const VARIANTES = {
  D: {
    nombre: 'Guerrero',
    laca: true,
    luz: '#ffb02a',
    fragua: '#ff6a1a',
    castas: () => [
      insecto(C('#33292a', '#33292a', '#c96a1c', '#ff8420'), { cresta: 0.85, brazo: 0.95 }),
      insecto(C('#262029', '#262029', '#ff4a1c', '#ff4a1c'), { cresta: 1.25, puas: 3, brazo: 1.15 }),
      acorazado(C('#2b272e', '#2b272e', '#ff8420', '#ff7a1c')),
    ],
  },
  A: {
    nombre: 'Cuchillas',
    castas: () => [
      guerrero(C('#2a1713', '#7d4526', '#b8803f', '#f0bd4e'), false),
      guerrero(C('#1d1216', '#54202a', '#a3412c', '#ffb52e'), true),
      escarabajo(C('#17161f', '#2f3a4a', '#6d5a4c', '#c98a4a')),
    ],
  },
  B: {
    nombre: 'Coraza',
    castas: () => [
      escudero(C('#2b1a1c', '#7a4a35', '#c08a5a', '#ecd2a0'), false),
      escudero(C('#231322', '#6a2c3c', '#b0584a', '#ffd9a0'), true),
      cochinilla(C('#241a26', '#4c3346', '#8a5a5e', '#e8b98a')),
    ],
  },
  C: {
    nombre: 'Mantis',
    luz: '#b6ff3a',
    castas: () => [
      mantis(C('#1c2420', '#3d5238', '#7f8f4a', '#c9d977'), false),
      mantis(C('#1c1a2a', '#47345e', '#8a5f94', '#e6b0ff'), true),
      zancudo(C('#1b1f24', '#37454a', '#75806a', '#c7cf9a')),
    ],
  },
}

export function moldesPrototipo(v, normal) {
  const luz = VARIANTES[v].luz ?? '#ff2a18'
  return {
    castas: VARIANTES[v].castas(),
    normal: VARIANTES[v].laca ? M('#fff', { vertexColors: true, roughness: 0.3, metalness: 0.1 }) : normal,
    luz: brillo(luz, 4),
    colorFragua: VARIANTES[v].fragua ?? VARIANTES[v].luz ?? '#ff6a1a',
  }
}

/** Monta un bicho. `anima(t, accion, fase)`: `accion` es quieto, corre, ataca o muere (`fase` de 0 a 1). */
export function cuerpoPrototipo(k, tamano, m) {
  const casta = m.castas[k]
  const g = new THREE.Group()
  const t = new THREE.Group()
  g.add(t)
  malla(t, casta.cuerpo, m.normal)
  malla(t, casta.luz, m.luz, false)
  // Con material propio: se enciende por bicho.
  const fragua = casta.fragua && malla(t, casta.fragua, brillo(m.colorFragua, 1), false)
  const pieza = (p) => {
    const o = new THREE.Group()
    o.position.set(p.x, p.y, p.z)
    malla(o, p.g, m.normal)
    t.add(o)
    return { ...p, o }
  }
  const P = casta.patas.map(pieza)
  const G = casta.garras.map(pieza)
  const B = casta.bocas.map(pieza)
  g.scale.setScalar(tamano)
  const ritmo = [13, 11, 5][k]
  function anima(s, accion, fase = 0) {
    const corre = accion === 'corre' ? 1 : 0
    const muere = accion === 'muere' ? min(1, fase * 1.6) : 0
    // El golpe: coge impulso despacio y suelta deprisa.
    const c = (s * (k === 2 ? 0.55 : 1.1)) % 1
    const carga = accion === 'ataca' ? (c < 0.65 ? c / 0.65 : 0) : 0
    const suelta = accion === 'ataca' && c >= 0.65 ? sin(((c - 0.65) / 0.35) * PI) : 0
    t.position.set(-carga * 0.35 + suelta * 0.9, abs(sin(s * ritmo)) * 0.14 * corre + muere * (k === 2 ? 0.5 : 1.5), 0)
    t.rotation.set(muere * PI * (k === 2 ? 0.16 : 1), 0, carga * 0.28 - suelta * 0.22 + sin(s * ritmo) * 0.05 * corre)
    for (const p of P) {
      const f = s * ritmo + ((p.f % 2 ^ (p.s > 0)) ? PI : 0)
      p.o.rotation.y = (p.s < 0 ? PI : 0) + p.abre * p.s + sin(f) * (0.42 * corre + 0.03)
      p.o.rotation.x = -max(0, cos(f)) * 0.4 * corre - muere * 0.7
      // Al morir, una pata de cada tres salta.
      const salta = muere && (p.f + (p.s > 0)) % 3 === 0 ? fase : 0
      p.o.position.set(p.x, p.y + sin(salta * PI) * 1.6 * (k === 2 ? 1 : -1), p.z + p.s * salta * 3)
    }
    for (const p of G) {
      p.o.rotation.z = sin(s * ritmo * 0.5 + p.s) * 0.12 * (corre + 0.3) + carga * 0.75 - suelta * 0.75 - muere * 0.6
      p.o.rotation.y = -p.s * suelta * 0.3
    }
    for (const p of B) {
      const abre = 0.12 + abs(sin(s * 3)) * 0.1 + carga * 0.55 - suelta * 0.12
      p.o.rotation[p.eje] = p.eje === 'z' ? -abre : -p.s * abre
    }
    if (fragua) fragua.material.emissiveIntensity = muere ? 0.15 : 1 + carga * 6 + suelta * 3
  }
  return { g, anima }
}
