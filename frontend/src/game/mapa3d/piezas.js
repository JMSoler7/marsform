/**
 * Las piezas del mapa en 3D: las de la batalla (muro, edificios, autómatas, cráteres) y las pocas que
 * solo salen aquí. Cada una es una lista de `{ g, m, sombra }`, una por material, para pintarla por
 * lotes: cien edificios iguales son una sola orden de dibujo.
 */
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { cuerpoAutomata } from '../muralla/automatas'
import { crateresGeo, ROCA } from '../muralla/canones'
import { modeloEdificio } from '../muralla/edificios'
import { tramos, WH } from '../muralla/geometria'
import { brillo, ico, M, materiales, pon, tinta } from '../muralla/modelos'
import { AZUL, coronaGeo, muroEntero, posteGeo, torreGeo, tramoGeo } from '../muralla/muralla'
import { B, C, lados, T, une, varios } from '../muralla/piezas'
import { ALTURAS, ESCALA_TRAMOS } from '../../render/medidas'
import { ruido } from './ruido'
import { CS } from './vista'

const { PI, cos, sin } = Math
/** La muralla del mapa, a escala de la de la batalla. */
export const ESC = 0.52
const TRAMOS = tramos()

/** Las mallas de un grupo, fundidas por material y ya en su sitio. */
function aplana(grupo) {
  grupo.updateMatrixWorld(true)
  const por = new Map()
  grupo.traverse((o) => {
    if (!o.isMesh) return
    const g = o.geometry.clone().applyMatrix4(o.matrixWorld)
    if (!por.has(o.material)) por.set(o.material, { gs: [], sombra: false })
    const p = por.get(o.material)
    p.gs.push(g)
    p.sombra ||= o.castShadow
    o.geometry.dispose()
  })
  return [...por].map(([m, { gs, sombra }]) => ({ g: gs.length > 1 ? mergeGeometries(gs) : gs[0], m, sombra }))
}

/** El módulo de aterrizaje, en el centro de la colonia. */
const nucleo = () => une(
  T('#4a4d56', [0, 0, 0], [0, 0.18, 0], 1.75, 1.7, 20), T('#e8c08a', [0, 0.16, 0], [0, 0.2, 0], 1.45, 1.45, 20),
  T('#6b6f79', [0, 0.17, 0], [0, 0.22, 0], 1.3, 1.3, 20),
  varios(4, (i) => {
    const a = (i * PI) / 2 + PI / 4
    return [T('#8b8f99', [cos(a) * 1.25, 0.2, sin(a) * 1.25], [cos(a) * 0.6, 1.2, sin(a) * 0.6], 0.09, 0.07, 6),
      T('#4a4d56', [cos(a) * 1.25, 0.2, sin(a) * 1.25], [cos(a) * 1.25, 0.3, sin(a) * 1.25], 0.24, 0.2, 10)]
  }),
  T('#3a3d45', [0, 0.55, 0], [0, 0.95, 0], 0.62, 0.42, 14), T('#e8e4da', [0, 0.95, 0], [0, 2.25, 0], 0.85, 0.8, 16),
  T('#c65f35', [0, 1.45, 0], [0, 1.7, 0], 0.87, 0.86, 16), T('#c65f35', [0, 2.25, 0], [0, 3.15, 0], 0.8, 0.22, 16),
  T('#4a4d56', [0, 3.1, 0], [0, 3.75, 0], 0.05, 0.03, 5), C('#4a4d56', 0.5, 0.7, 0.1, 0, 1.35, 0.8),
)
const nucleoLuz = () => mergeGeometries([
  ...varios(6, (i) => {
    const a = (i * PI) / 3 + PI / 6
    return new THREE.SphereGeometry(0.1, 8, 6).translate(cos(a) * 0.83, 1.98, sin(a) * 0.83)
  }),
  new THREE.SphereGeometry(0.1, 8, 6).translate(0, 3.8, 0),
])

const costillas = (n, r, alto, color) => varios(n, (k) => {
  const a = (k / n) * PI * 2 + 0.3
  const h = alto * (0.75 + ((k * 7) % 5) * 0.11)
  return [T(color, [cos(a) * r, -0.1, sin(a) * r], [cos(a) * r * 0.92, h * 0.6, sin(a) * r * 0.92], 0.17, 0.11, 5),
    T(color, [cos(a) * r * 0.92, h * 0.6, sin(a) * r * 0.92], [cos(a) * r * 0.55, h, sin(a) * r * 0.55], 0.11, 0.02, 5)]
})
/** Un corro de colmillos que apuntan hacia dentro, uno largo y uno corto. */
const dientes = (n, r, alto, color) => varios(n, (k) => {
  const a = (k / n) * PI * 2
  return T(color, [cos(a) * r, 0, sin(a) * r], [cos(a) * r * 0.72, alto * (k % 2 ? 1 : 0.65), sin(a) * r * 0.72], 0.2, 0.01, 5)
})
const boca = (r) => crateresGeo([{ x: 0, z: 0, r: 2.6, tunel: true, dibujo: 99 }], () => 0).scale(r, r * 1.2, r)

/** Los yacimientos: hielo, cristales de agua; metales, vetas de cobre; minerales, prismas morados. */
const vetas = {
  hielo: () => varios(5, (k) => pon(ico(0.2 + (k % 3) * 0.09, 0), cos(k * 1.3) * (k ? 0.45 : 0), 0.15, sin(k * 1.3) * (k ? 0.4 : 0), 1, 1.7, 1, 0.2 * k, k, 0.1)),
  metales: () => varios(5, (k) => C(k % 2 ? '#d08443' : '#8a4f24', 0.42, 0.26, 0.3, cos(k * 1.4) * 0.42, 0.1 + (k === 4 ? 0.24 : 0), sin(k * 1.4) * 0.32, 0.2 * k, k * 0.9, 0.25)),
  minerales: () => varios(5, (k) => T(k % 2 ? '#e57fdc' : '#9a3f93', [cos(k * 1.3) * 0.3, 0, sin(k * 1.3) * 0.25],
    [cos(k * 1.3) * 0.5, 0.55 + ((k * 3) % 4) * 0.16, sin(k * 1.3) * 0.42], 0.13, 0.02, 5)),
}

/** La torre de perforación de un extractor: cuatro patas, el motor y la broca. */
const torreta = () => une(
  T('#4a4d56', [0, 0, 0], [0, 0.12, 0], 1.25, 1.2, 12),
  varios(4, (i) => {
    const a = (i * PI) / 2 + PI / 4
    return T('#d9a13a', [cos(a) * 0.9, 0.1, sin(a) * 0.9], [cos(a) * 0.22, 2, sin(a) * 0.22], 0.09, 0.07, 5)
  }),
  C('#8b8f99', 0.7, 0.45, 0.7, 0, 2.1, 0), T('#3a3d45', [0, 0, 0], [0, 1.95, 0], 0.14, 0.14, 8),
)

/** El taller de un módulo (§23): la misma nave, con el tejado del color de su material. */
const armeria = (color, emblema) => une(
  T('#4a4d56', [0, 0, 0], [0, 0.12, 0], 1.4, 1.35, 8), C('#8b8f99', 1.7, 0.8, 1.5, 0, 0.5, 0),
  C(color, 1.9, 0.18, 1.7, 0, 0.98, 0), C('#2b2d33', 0.5, 0.55, 0.06, 0, 0.38, 0.76), emblema,
)

const METAL = '#c65f35'
const MINERAL = '#b0569a'
const HIELO = '#7fc4d8'

/** Lo que cada módulo lleva sobre el tejado, para reconocerlo sin texto. */
const EMBLEMAS = {
  blindaje: [METAL, () => une(C('#d8d4ca', 1, 0.8, 0.22, 0, 1.5, 0), C('#d9a13a', 0.22, 0.6, 0.28, 0, 1.5, 0))],
  motor: [METAL, () => une(T('#d8d4ca', [-0.4, 1.4, 0], [0.4, 1.4, 0], 0.38, 0.38, 8),
    T('#3a3d45', [-0.6, 1.4, 0], [0.6, 1.4, 0], 0.14, 0.14, 8))],
  reparacion: [METAL, () => une(C('#d9a13a', 0.16, 1, 0.16, -0.35, 1.55, 0), C('#d9a13a', 0.9, 0.16, 0.16, 0.05, 2, 0),
    C('#3a3d45', 0.14, 0.4, 0.14, 0.4, 1.75, 0))],
  municion: [MINERAL, () => une(varios(3, (i) => [T('#d9a13a', [(i - 1) * 0.42, 1.05, 0], [(i - 1) * 0.42, 1.65, 0], 0.17, 0.17, 8),
    T('#d8d4ca', [(i - 1) * 0.42, 1.65, 0], [(i - 1) * 0.42, 1.95, 0], 0.17, 0.02, 8)]))],
  cadencia: [MINERAL, () => une(C('#3a3d45', 0.6, 0.4, 0.5, 0, 1.3, -0.2),
    varios(3, (i) => T('#d8d4ca', [(i - 1) * 0.2, 1.35, 0], [(i - 1) * 0.2, 1.35, 1], 0.08, 0.08, 6)))],
  propia: [MINERAL, () => une(T('#d8d4ca', [0, 1.05, 0], [0, 1.9, 0], 0.06, 0.06, 6),
    C('#d9a13a', 0.5, 0.5, 0.18, 0, 2.05, 0), C('#d9a13a', 0.18, 0.75, 0.16, 0, 2.05, 0), C('#d9a13a', 0.75, 0.18, 0.16, 0, 2.05, 0))],
  refrigeracion: [HIELO, () => une(varios(2, (i) => T('#d8d4ca', [i * 0.7 - 0.35, 1.05, 0], [i * 0.7 - 0.35, 1.8, 0], 0.28, 0.28, 10)),
    C('#3a3d45', 0.8, 0.12, 0.12, 0, 1.85, 0))],
  optica: [HIELO, () => une(T('#3a3d45', [0, 1.05, 0], [0, 1.4, 0], 0.12, 0.12, 8),
    T('#d8d4ca', [0, 1.5, -0.2], [0, 1.75, 0.25], 0.22, 0.55, 12))],
}

const roca = (f) => {
  const q = ico(1, 1)
  const v = q.attributes.position
  for (let j = 0; j < v.count; j++) {
    const e = 0.62 + 0.6 * ruido(v.getX(j) * 1.7 + f, v.getZ(j) * 1.7 + v.getY(j) * 2.3 + f)
    v.setXYZ(j, v.getX(j) * e, v.getY(j) * e, v.getZ(j) * e)
  }
  return tinta(q, ROCA[f % ROCA.length])
}

export function crearPiezas() {
  const mat = materiales()
  const azul = brillo(AZUL, 1.3)
  const calido = brillo('#ffc468', 1.4)
  const hielo = new THREE.MeshStandardMaterial({
    color: '#bfeaff', emissive: '#2d8fc4', emissiveIntensity: 0.35, roughness: 0.15, flatShading: true,
  })
  const nidoVivo = brillo('#ff2a10', 1.6)
  const nidoViejo = brillo('#ff5a1c', 1.8)
  const blanco = new THREE.MeshStandardMaterial({ color: '#fff', roughness: 0.6 })
  const una = (g, m, sombra = true) => [{ g, m, sombra }]
  const apagada = M('#55443a')

  const recetas = {
    muro: () => {
      const d = muroEntero(CS / ESC)
      return [{ g: d.cuerpo, m: mat.METAL, sombra: true },
        { g: mergeGeometries([d.luz.index ? d.luz.toNonIndexed() : d.luz, desnuda(coronaGeo(CS / ESC))]), m: azul, sombra: false }]
    },
    poste: () => una(posteGeo(), mat.METAL),
    torre: () => {
      const d = torreGeo()
      return [{ g: d.cuerpo, m: mat.METAL, sombra: true }, { g: d.luz, m: azul, sombra: false }]
    },
    nucleo: () => [{ g: nucleo(), m: mat.METAL, sombra: true }, { g: nucleoLuz(), m: calido, sombra: false }],
    /** El filo de la familia: un marco bajo en el suelo, más alto con cada tramo de nivel. */
    peana: () => una(mergeGeometries([[0, -1, 0], [0, 1, 0], [-1, 0, 1], [1, 0, 1]].map(([x, z, g]) => (
      new THREE.BoxGeometry(g ? 0.13 : 3.5, 1, g ? 3.5 : 0.13).translate(x * 1.7, 0.5, z * 1.7)))), blanco),
    solar: () => una(T('#8a6242', [0, 0, 0], [0, 0.06, 0], 1.7, 1.75, 12), mat.VC),
    rampa: () => una(une(C('#4a4d56', 1.1, 0.08, 1, 0, 0.05, 0), lados((s) => C('#d9a13a', 0.1, 0.12, 1, s * 0.55, 0.07, 0))), mat.METAL),
    nido: () => [
      // Las fauces de la incursión (§19), en pequeño: el pozo, dos filas de dientes y las costillas.
      { g: une(boca(0.62), costillas(7, 1.7, 2.2, '#1c0d0e'), dientes(11, 1.55, 1.05, '#efe6d2'),
        dientes(7, 1.0, 0.6, '#cfc3a8')), m: mat.VC, sombra: true },
      { g: ico(0.7, 2).scale(1, 0.25, 1).translate(0, -0.05, 0), m: nidoVivo, sombra: false },
    ],
    guarida: () => [
      { g: une(boca(0.5), costillas(7, 1.25, 1.7, '#33292a')), m: mat.VC, sombra: true },
      { g: ico(0.4, 1).scale(1, 0.5, 1).translate(0, 0.12, 0), m: nidoViejo, sombra: false },
    ],
    crater: () => una(crateresGeo([{ x: 0, z: 0, r: 1.8, tunel: false, dibujo: 36 }], () => 0).scale(0.42, 0.42, 0.42), mat.VC),
    duna: () => una(B('#c98a5c', 1.3, 0, 0, 0, 1, 0.32, 0.8, 2), mat.VC),
    cofre: () => [
      { g: une(C('#7a5230', 1.1, 0.5, 0.75, 0, 0.22, 0), T('#8a6242', [-0.55, 0.46, 0], [0.55, 0.46, 0], 0.37, 0.37, 12),
        lados((s) => C('#d9a13a', 0.1, 0.56, 0.8, s * 0.38, 0.24, 0)), C('#d9a13a', 0.2, 0.24, 0.1, 0, 0.42, 0.39)), m: mat.METAL, sombra: true },
      { g: new THREE.BoxGeometry(1, 0.05, 0.78).translate(0, 0.47, 0), m: calido, sombra: false },
    ],

    mesa: () => una(une(varios(4, (k) => tinta(new THREE.CylinderGeometry(0.93 - k * 0.13, 1 - k * 0.13, 0.25, 9)
      .rotateY(k * 0.5).translate(0, (k + 0.5) * 0.25, 0), k % 2 ? ROCA[3] : ROCA[4]))), mat.VC, false),
    /** Un depósito en la niebla: cristales tan altos que asoman. Sin decir de qué es. */
    veta: () => una(une(varios(6, (k) => {
      const a = k * 1.05 + 0.4
      const h = [5.2, 4.5, 4.2, 4.8, 4, 4.4][k]
      const r = k ? 0.8 : 0
      return T(k % 2 ? '#e2a36a' : '#b8693c', [cos(a) * r * 0.7, 0, sin(a) * r * 0.7], [cos(a) * r * 1.35, h, sin(a) * r * 1.35], 1.15, 0.05, 5)
    })), mat.METAL),
    hielo: () => una(mergeGeometries(vetas.hielo()), hielo),
    metales: () => una(une(vetas.metales()), mat.METAL),
    minerales: () => una(une(vetas.minerales()), mat.METAL),
    /** Los extractores (§23): la misma torre, con lo que saca amontonado y de su color. */
    'extractor:hielo': () => [{ g: torreta(), m: mat.METAL, sombra: true },
      { g: mergeGeometries(vetas.hielo()).scale(1.6, 1.6, 1.6).translate(1, 0, 0.8), m: hielo, sombra: false }],
    'extractor:metales': () => una(mergeGeometries([torreta(), une(vetas.metales()).scale(1.6, 1.6, 1.6).translate(1, 0, 0.8)]), mat.METAL),
    'extractor:minerales': () => una(mergeGeometries([torreta(), une(vetas.minerales()).scale(1.6, 1.6, 1.6).translate(1, 0, 0.8)]), mat.METAL),
    ...Object.fromEntries(Object.entries(EMBLEMAS).map(
      ([key, [color, emblema]]) => [`modulo:${key}`, () => una(armeria(color, emblema()), mat.METAL)])),
    /** El paso que une un módulo con su taller (§24): un tubo bajo con su línea de luz, de largo 1. */
    pasarela: () => [{ g: une(C('#4a4d56', 1.15, 0.12, 1, 0, 0.06, 0), C('#8b8f99', 0.7, 0.34, 1, 0, 0.29, 0),
      lados((s) => C('#d9a13a', 0.09, 0.16, 1, s * 0.53, 0.18, 0))), m: mat.METAL, sombra: true },
    { g: new THREE.BoxGeometry(0.16, 0.05, 1).translate(0, 0.48, 0), m: azul, sombra: false }],
    /** La base de un módulo, de alto 1: se estira con su nivel. */
    zocalo: () => una(une(C('#4a4d56', 2.7, 1, 2.6, 0, 0.5, 0)), mat.METAL),
    trazo: () => una(new THREE.BoxGeometry(1, 0.07, 0.07), brillo('#ffd890', 3), false),
    gota: () => una(ico(0.12, 0), M('#8fbf3a'), false),
    ...Object.fromEntries(varios(4, (f) => [`roca${f}`, () => una(roca(f), mat.VC)])),
  }

  /** El nivel sin cifras: una barra de diez luces en el borde de la base, con `n` encendidas. */
  function barra(n) {
    const luces = (desde, hasta) => mergeGeometries(varios(hasta - desde, (i) =>
      new THREE.BoxGeometry(0.19, 0.14, 0.34).translate((desde + i - 4.5) * 0.25, 0.07, 0)))
    return [
      { g: une(C('#2b2d33', 2.62, 0.06, 0.46, 0, 0.03, 0)), m: mat.METAL, sombra: false },
      { g: luces(0, n), m: calido, sombra: false },
      ...(n < 10 ? [{ g: luces(n, 10), m: apagada, sombra: false }] : []),
    ]
  }

  const hechas = new Map()
  /**
   * La pieza `clave`: una de las de arriba, `edificio:solar`, `automata:raso:2` (o `roto:raso`), o
   * `tramo:3:1` (el tercero de los siete, a la segunda altura). `null` si no hay dibujo.
   */
  function pieza(clave) {
    if (!hechas.has(clave)) hechas.set(clave, haz(clave))
    return hechas.get(clave)
  }
  function haz(clave) {
    if (recetas[clave]) return recetas[clave]()
    const [tipo, que, n] = clave.split(':')
    if (tipo === 'nivel') return barra(Number(que))
    if (tipo === 'edificio') {
      try { return aplana(modeloEdificio(que, mat)) } catch { return null }
    }
    if (tipo === 'automata') return aplana(cuerpoAutomata(que, mat, Number(n) || 1).b)
    if (tipo === 'roto') return aplana(cuerpoAutomata(que, mat, 1, true).b)
    if (tipo === 'tramo') {
      const len = (TRAMOS[que].len * ESCALA_TRAMOS * CS) / 0.4 + 0.3
      const alto = ALTURAS[n]
      if (alto < 1) return una(tramoGeo('medias', len, alto * WH), mat.METAL)
      const d = muroEntero(len)
      return [{ g: d.cuerpo, m: mat.METAL, sombra: true }, { g: d.luz, m: azul, sombra: false }]
    }
    return null
  }

  return {
    pieza,
    /** El nido y las luces laten. */
    late(reloj) {
      nidoVivo.emissiveIntensity = 0.9 + sin(reloj * 2.4) * 0.4
      nidoViejo.emissiveIntensity = 1.6 + sin(reloj * 1.7) * 0.6
    },
    cierra() {
      hechas.forEach((partes) => partes?.forEach(({ g, m }) => { g.dispose(); m.dispose() }))
      Object.values(mat).forEach((m) => m.dispose())
    },
  }
}

/** Sin color ni uv, para fundirla con las luces. */
function desnuda(g) {
  const o = g.toNonIndexed()
  o.deleteAttribute('uv')
  return o
}
