/**
 * Los seis autómatas, «Militar»: de la misma fábrica que el Infante, con planchas inclinadas,
 * faldones y franjas del color de cada chasis, que es como se reconocen. Miran a +x. El nivel del
 * taller (1, 2 y del 3 en adelante) se nota en lo que llevan encima, y el averiado sale roto.
 */
import * as THREE from 'three'
import { COLORES } from './colores'
import { brillo, malla } from './modelos'
import { B, C, lados, luces, T, une, varios } from './piezas'

const { PI, cos, sin, max, min } = Math

const BASE = '#a9b0b9'
const PLANCHA = '#8b929c'
const OSCURO = '#3b3f48'
const NEGRO = '#23252a'
const ACERO = '#7d828d'
const CLARO = '#d3d6db'
const LUZ = '#ff9a3c'

/** El casco de todos: un bloque con el morro y la cola inclinados y un faldón a cada lado. */
const casco = (c, w, h, d, x, y) => [
  C(BASE, w * 0.86, h, d * 0.86, x - w * 0.05, y, 0, 0, 0, 0, 0.05), C('#c5cbd3', w * 0.42, h * 0.72, d * 0.8, x + w * 0.36, y + 0.02, 0, 0, 0, 0.42),
  C(PLANCHA, w * 0.36, h * 0.7, d * 0.8, x - w * 0.4, y, 0, 0, 0, -0.3), C(c, w * 0.72, 0.08, d * 0.7, x - w * 0.08, y + h / 2 + 0.01, 0),
  lados((s) => [C(PLANCHA, w * 0.8, h * 0.6, 0.09, x - w * 0.05, y + h * 0.05, s * d * 0.47, s * -0.24), C(c, w * 0.16, h * 0.42, 0.04, x + w * 0.16, y + h * 0.06, s * d * 0.53, s * -0.24), C(OSCURO, w * 0.24, h * 0.1, 0.05, x - w * 0.22, y + h * 0.14, s * d * 0.53, s * -0.24)]),
]
/** Las orugas, con sus faldones. */
const orugas = () => lados((s) => [C(NEGRO, 1.78, 0.46, 0.36, 0, 0.27, 0.62 * s, 0, 0, 0, 0.2), varios(5, (i) => T(ACERO, [-0.62 + i * 0.31, 0.2, 0.78 * s], [-0.62 + i * 0.31, 0.2, 0.84 * s], 0.13, 0.13, 9)), varios(3, (i) => C(i === 1 ? BASE : PLANCHA, 0.56, 0.27, 0.06, -0.59 + i * 0.59, 0.46, 0.85 * s, s * -0.12))])

/**
 * Lo que lleva cada chasis: `m`, lo fijo; `l`, lo que luce, y las piezas que se mueven. `c` es su
 * color y `n`, el nivel.
 */
const CHASIS = {
  // El Trípode.
  raso(c, n) {
    const m = [casco(c, 1.1, 0.62, 1.05, 0, 1.5), T(OSCURO, [0, 1.1, 0], [0, 1.3, 0], 0.42, 0.5, 10)]
    varios(3, (i) => {
      const a = i * 2.094 + PI / 3
      const [x, z] = [cos(a), sin(a)]
      m.push(B(OSCURO, 0.2, x * 0.5, 1.22, z * 0.5, 1, 1, 1, 1), T(BASE, [x * 0.5, 1.22, z * 0.5], [x * 1.15, 1.42, z * 1.15], 0.13, 0.1), B(c, 0.14, x * 1.15, 1.42, z * 1.15, 1, 1, 1, 1), T(OSCURO, [x * 1.15, 1.42, z * 1.15], [x * 1.42, 0.12, z * 1.42], 0.1, 0.06), T(ACERO, [x * 1.02, 1.12, z * 1.02], [x * 1.3, 0.55, z * 1.3], 0.045), T(OSCURO, [x * 1.42, 0, z * 1.42], [x * 1.42, 0.13, z * 1.42], 0.25, 0.17, 7))
    })
    const canones = n > 1 ? [-0.17, 0.17] : [0]
    return {
      m,
      l: [C('#fff', 0.05, 0.12, 0.42, 0.62, 1.42, 0)],
      torreta: { y: 2.05, m: [T(OSCURO, [0, -0.25, 0], [0, 0, 0], 0.36, 0.3, 10), C(BASE, 0.75, 0.42, 0.75, -0.05, 0.12, 0, 0, 0, 0, 0.09), C(c, 0.46, 0.46, 0.78, -0.15, 0.12, 0), canones.map((z) => [T(OSCURO, [0.3, 0.12, z], [1.45, 0.12, z], 0.11, 0.085), T(NEGRO, [1.4, 0.12, z], [1.72, 0.12, z], 0.15, 0.15), T(ACERO, [0.45, 0.12, z], [0.75, 0.12, z], 0.15)]), C('#6b5a34', 0.4, 0.34, 0.26, -0.05, 0.08, 0.5), n > 2 ? lados((s) => T(c, [-0.3, 0.42, 0.24 * s], [0.4, 0.46, 0.24 * s], 0.12, 0.12, 7)) : []] },
    }
  },
  // La Nevera: un depósito más por nivel.
  cryo(c, n) {
    return {
      m: [orugas(), casco(c, 1.5, 0.78, 1.1, -0.1, 0.92), T(OSCURO, [0.55, 1.12, 0], [0.95, 1.16, 0], 0.24, 0.24, 10), T(BASE, [0.92, 1.16, 0], [1.4, 1.18, 0], 0.2, 0.42, 12), varios(6, (i) => { const a = (i * PI) / 3; return T('#dff7ff', [1.32, 1.18 + sin(a) * 0.38, cos(a) * 0.38], [1.58, 1.18 + sin(a) * 0.45, cos(a) * 0.45], 0.05, 0.005, 5) }), varios(n + 1, (i) => { const z = (i - n / 2) * 0.42; return [T(OSCURO, [-0.72, 1.62, z], [-0.62, 1.62, z], 0.23, 0.23, 10), T(OSCURO, [0.12, 1.62, z], [0.22, 1.62, z], 0.23, 0.23, 10)] }), T(ACERO, [0.1, 1.5, -0.4], [0.7, 1.3, -0.2], 0.05), T(ACERO, [0.1, 1.5, 0.4], [0.7, 1.3, 0.2], 0.05)],
      l: [varios(n + 1, (i) => T('#fff', [-0.62, 1.62, (i - n / 2) * 0.42], [0.12, 1.62, (i - n / 2) * 0.42], 0.18, 0.18, 10)), T('#fff', [1.36, 1.18, 0], [1.38, 1.18, 0], 0.3, 0.3, 12)],
      colorLuz: '#5fd0ff',
    }
  },
  rodillo(c, n) {
    const rodillo = [T('#8b909b', [0, 0, -0.95], [0, 0, 0.95], 0.6, 0.6, 14), varios(3, (k) => T(OSCURO, [0, 0, -0.98 + k * 0.94], [0, 0, -0.9 + k * 0.94], 0.66, 0.66, 14)), varios(9, (i) => varios(3 + n, (k) => { const a = (i / 9) * PI * 2 + k * 0.35; const z = -0.72 + (k * 1.44) / (2 + n); return T(k % 2 ? c : CLARO, [cos(a) * 0.55, sin(a) * 0.55, z], [cos(a) * 0.86, sin(a) * 0.86, z], 0.12, 0.02, 5) }))]
    return {
      m: [orugas(), casco(c, 1.25, 0.72, 1.1, -0.4, 0.92), C(OSCURO, 0.62, 0.42, 0.72, -0.5, 1.48, 0, 0, 0, 0, 0.08), C(c, 0.7, 0.1, 0.84, -0.5, 1.73, 0), lados((s) => [C(OSCURO, 1.35, 0.2, 0.13, 0.65, 0.78, 1.06 * s), T(CLARO, [0.05, 1.05, 0.62 * s], [0.85, 0.85, s], 0.07), T(NEGRO, [-0.85, 1.2, 0.36 * s], [-0.95, 2.02, 0.38 * s], 0.09, 0.11, 7)]), n > 2 ? lados((s) => T(CLARO, [-0.1, 0.62, 0.86 * s], [0.25, 0.68, 1.38 * s], 0.1, 0.01, 5)) : []],
      l: [C('#fff', 0.05, 0.16, 0.56, -0.18, 1.52, 0)],
      rodillo: { x: 1.28, y: 0.74, m: rodillo },
    }
  },
  remachadora(c, n) {
    return {
      m: [orugas(), casco(c, 1.4, 0.7, 1.12, -0.12, 0.9), C(OSCURO, 0.5, 0.5, 0.56, -0.55, 1.48, -0.24, 0, 0, 0, 0.08), T('#d9a13a', [-0.55, 1.42, 0.38], [-0.15, 1.42, 0.38], 0.2, 0.2, 10), varios(5, (i) => T(CLARO, [-0.52 + i * 0.09, 1.6, 0.38], [-0.52 + i * 0.09, 1.7, 0.38], 0.035)), n > 1 ? lados((s) => [C(BASE, 0.12, 0.62, 0.42, 0.72, 0.72, 0.36 * s, 0, 0, -0.25), C(c, 0.14, 0.12, 0.42, 0.79, 0.48, 0.36 * s, 0, 0, -0.25)]) : []],
      l: [C('#fff', 0.05, 0.14, 0.4, -0.29, 1.55, -0.24)],
      brazo: { x: 0.15, y: 1.32, punta: [1.64, 0.08, 0], m: [T(OSCURO, [0, -0.15, 0], [0, 0.1, 0], 0.26, 0.22, 10), T(BASE, [0, 0.05, 0], [0.62, 0.82, 0], 0.13, 0.11), T(CLARO, [0.12, -0.02, 0.15], [0.52, 0.52, 0.15], 0.045), B(c, 0.19, 0.64, 0.84, 0, 1, 1, 0.9, 1), T(OSCURO, [0.64, 0.84, 0], [1.42, 0.4, 0], 0.11, 0.09), C(c, 0.3, 0.32, 0.32, 1.42, 0.38, 0, 0, 0, -0.5), T(CLARO, [1.44, 0.32, 0], [1.6, 0.12, 0], 0.08, 0.06), n > 2 ? lados((s) => T(CLARO, [1.45, 0.36, 0.15 * s], [1.75, 0.16, 0.24 * s], 0.05, 0.03, 5)) : []] },
    }
  },
  // El cañón de obús: una bomba más en la cola por nivel.
  mortero(c, n) {
    return {
      m: [orugas(), casco(c, 1.35, 0.6, 1.12, -0.1, 0.86), lados((s) => [C(OSCURO, 0.5, 0.62, 0.12, 0, 1.38, 0.4 * s), T(ACERO, [-0.35, 1.12, 0.3 * s], [0.28, 1.72, 0.25 * s], 0.05)]), T(OSCURO, [-0.32, 1.2, 0], [0.5, 2.32, 0], 0.36, 0.3, 12), T(c, [0.36, 2.13, 0], [0.52, 2.35, 0], 0.4, 0.4, 12), T(c, [-0.12, 1.47, 0], [-0.02, 1.61, 0], 0.4, 0.4, 12), varios(n + 1, (i) => [T(BASE, [-0.72, 1.16, -0.38 + i * 0.27], [-0.72, 1.5, -0.38 + i * 0.27], 0.1), T(c, [-0.72, 1.5, -0.38 + i * 0.27], [-0.72, 1.66, -0.38 + i * 0.27], 0.1, 0.02)]), C(BASE, 0.12, 0.5, 1.3, 0.82, 0.62, 0, 0, 0, -0.3)],
      l: [T('#fff', [0.49, 2.31, 0], [0.505, 2.33, 0], 0.25, 0.25, 12), lados((s) => C('#fff', 0.05, 0.1, 0.18, 0.62, 1, 0.34 * s))],
    }
  },
  // El Zumbador vuela: al nivel 3, seis rotores en vez de cuatro.
  zumbador(c, n) {
    const m = [B(BASE, 0.52, 0, 1.6, 0, 1.25, 0.62, 0.9, 2), T(c, [0, 1.52, 0], [0, 1.66, 0], 0.57, 0.57, 14), C(OSCURO, 0.5, 0.16, 0.5, -0.1, 1.95, 0), B(NEGRO, 0.24, 0.5, 1.5, 0, 1, 0.9, 1, 1), T(OSCURO, [-0.3, 1.95, 0], [-0.5, 2.55, 0], 0.03, 0.015, 5), lados((s) => [T(ACERO, [0.25, 1.3, 0.25 * s], [0.45, 0.92, 0.42 * s], 0.035), T(ACERO, [-0.3, 1.3, 0.25 * s], [-0.45, 0.92, 0.42 * s], 0.035), T(ACERO, [-0.55, 0.92, 0.42 * s], [0.6, 0.92, 0.42 * s], 0.035)])]
    const rotores = n > 2 ? 6 : 4
    varios(rotores, (i) => {
      const a = (i * 2 * PI) / rotores + PI / rotores
      const [x, z] = [cos(a) * 1.08, sin(a) * 1.08]
      m.push(T(OSCURO, [cos(a) * 0.4, 1.68, sin(a) * 0.4], [x, 1.78, z], 0.07, 0.055), T(ACERO, [x, 1.72, z], [x, 1.92, z], 0.1), varios(12, (j) => { const b = (j * PI) / 6; const e = ((j + 1) * PI) / 6; return T(j % 6 === 0 ? c : BASE, [x + cos(b) * 0.42, 1.84, z + sin(b) * 0.42], [x + cos(e) * 0.42, 1.84, z + sin(e) * 0.42], 0.04, 0.04, 4) }), C(CLARO, 0.76, 0.02, 0.09, x, 1.93, z, 0, a), C(CLARO, 0.76, 0.02, 0.09, x, 1.93, z, 0, a + PI / 2))
    })
    return { m, l: [B('#fff', 0.14, 0.68, 1.5, 0, 1, 1, 1, 1), n > 1 ? B('#fff', 0.09, -0.5, 2.55, 0, 1, 1, 1, 1) : []] }
  },
}

/**
 * La máquina entera y quieta, en una sola pieza, para el pedestal de su taller (`reductos.js`):
 * `{ m, l, colorLuz }`, con lo que se mueve ya en su sitio.
 */
export function estatua(chasis, n = 2) {
  const d = CHASIS[chasis](COLORES[chasis], n)
  const en = (p, x = 0, y = 0) => (p ? [p.m].flat(Infinity).map((g) => g.translate(x, y, 0)) : [])
  return {
    m: une(d.m, en(d.torreta, 0, d.torreta?.y), en(d.rodillo, d.rodillo?.x, d.rodillo?.y), en(d.brazo, d.brazo?.x, d.brazo?.y)),
    l: luces(d.l),
    colorLuz: d.colorLuz,
  }
}

/** Los galones del nivel, iguales para todos. */
const galones = (n, vuela) => varios(n, (i) => lados((s) => C('#ffd27a', 0.07, 0.2, 0.03, -0.42 + i * 0.13, vuela ? 1.6 : 1.02, s * (vuela ? 0.5 : 0.62), 0, 0, 0.35)))

/** La avería: planchas sueltas en el suelo, cables fuera y un boquete. */
const averia = (c) => [C(BASE, 0.6, 0.05, 0.5, 1.15, 0.05, 1.15, 0.12, 0.7), C(c, 0.34, 0.05, 0.26, -1.2, 0.05, 0.95, 0, 0.3, 0.1), varios(4, (i) => T(['#c4432e', '#d9a13a', NEGRO, '#4f7f86'][i], [0.25 + i * 0.07, 1.3, 0.4], [0.45 + i * 0.12, 1.75 - i * 0.09, 0.72 + (i % 2) * 0.16], 0.022, 0.012, 4)), B(NEGRO, 0.3, -0.15, 1.25, 0.42, 1.2, 0.9, 0.4, 1)]

/** Lo ahumado que queda el averiado (y, algo más, lo oscuro que está el apagado). */
function hollin(g, k = 0.5) {
  const a = g.attributes.color
  for (let i = 0; i < a.array.length; i++) a.array[i] *= k
  return g
}

/** Dónde cuelgan las mejoras en cada chasis: a qué altura va el casco y por dónde asoman sus lados. */
const HUECOS = { raso: { y: 1.5, z: 0.64 }, zumbador: { y: 1.55, z: 0.66 } }
const SUELO = { y: 0.95, z: 0.9 }

/**
 * Lo que añaden las cocheras, que crece con su nivel (`k`, de 1 a 5): blindaje, placas claras a los
 * lados; recarga, baterías verdes detrás; carga pesada, dos bidones naranjas encima.
 */
function mejorado(clave, m) {
  const { y, z } = HUECOS[clave] ?? SUELO
  const fijo = []
  const verde = []
  if (m.blindaje) {
    const k = m.blindaje
    fijo.push(lados((s) => [C(CLARO, 0.8 + k * 0.08, 0.3 + k * 0.07, 0.12, 0, y, s * z, s * -0.2), varios(3, (i) => B(OSCURO, 0.07, -0.28 + i * 0.28, y, s * (z + 0.08), 1, 1, 1, 1))]))
  }
  if (m.carga) {
    const r = 0.1 + m.carga * 0.035
    fijo.push(lados((s) => [T('#e2731d', [-0.75, y + 0.46, s * 0.4], [-0.1, y + 0.46, s * 0.4], r, r, 9), T(NEGRO, [-0.1, y + 0.46, s * 0.4], [0.04, y + 0.46, s * 0.4], r * 0.7, 0.02, 9)]))
  }
  if (m.recarga) {
    verde.push(varios(m.recarga, (i) => C('#fff', 0.14, 0.24, 0.1, -0.86, y + 0.12, (i - (m.recarga - 1) / 2) * 0.17)))
  }
  return { fijo, verde }
}

/** En la torreta del Trípode: tambores de munición (cadencia) y otro par de cañones (doble). */
function armado(m) {
  const piezas = []
  if (m.cadencia) {
    const r = 0.16 + m.cadencia * 0.03
    piezas.push(lados((s) => T('#e8b53a', [-0.12, 0.08, s * 0.4], [-0.12, 0.08, s * 0.66], r, r, 12)))
  }
  if (m.doble) {
    piezas.push(lados((s) => [T(OSCURO, [0, 0.48, s * 0.17], [1.5, 0.48, s * 0.17], 0.09, 0.07), T('#5fd0ff', [1.42, 0.48, s * 0.17], [1.66, 0.48, s * 0.17], 0.12, 0.12)]), C(BASE, 0.4, 0.14, 0.5, 0, 0.4, 0))
  }
  return piezas
}

/**
 * El cuerpo de un autómata. `torreta`, `rodillo`, `brazo` y `punta` son las piezas que se mueven.
 * El averiado (`roto`) ya viene ladeado y apagado: a ese no se le anima nada. Tampoco al dormido
 * (`apagado`, #859): entero, pero oscuro, sin luces, agachado y con lo que se mueve caído.
 */
export function cuerpoAutomata(chasis, mat, nivel = 1, roto = false, mejoras = {}, apagado = false) {
  // El Trípode, y cualquier chasis que el catálogo estrene.
  const clave = CHASIS[chasis] ? chasis : 'raso'
  const c = COLORES[chasis] ?? '#efe8dc'
  const n = max(1, min(3, nivel))
  const d = CHASIS[clave](c, n)
  const funde = (...g) => (roto ? hollin(une(g)) : apagado ? hollin(une(g), 0.4) : une(g))
  const b = new THREE.Group()
  const cuerpo = new THREE.Group()
  b.add(cuerpo)
  const o = { b }
  const extra = mejorado(clave, mejoras)
  malla(cuerpo, funde(d.m, galones(n, clave === 'zumbador'), extra.fijo), mat.METAL)
  if (!roto && !apagado) malla(cuerpo, luces(d.l), brillo(d.colorLuz ?? LUZ, 1.2), false)
  if (!roto && !apagado && extra.verde.length) malla(cuerpo, luces(extra.verde), brillo('#7dff9a', 1.6), false)
  if (d.torreta) {
    o.torreta = new THREE.Group()
    o.torreta.position.y = d.torreta.y
    cuerpo.add(o.torreta)
    malla(o.torreta, funde(d.torreta.m, armado(mejoras)), mat.METAL)
    if (roto) o.torreta.rotation.set(0.2, 0.7, -0.4)
    if (apagado) o.torreta.rotation.z = -0.35
  }
  if (d.rodillo) {
    o.rodillo = malla(cuerpo, funde(d.rodillo.m), mat.METAL)
    o.rodillo.position.set(d.rodillo.x, d.rodillo.y, 0)
  }
  if (d.brazo) {
    o.brazo = new THREE.Group()
    o.brazo.position.set(d.brazo.x, d.brazo.y, 0)
    cuerpo.add(o.brazo)
    malla(o.brazo, funde(d.brazo.m), mat.METAL)
    o.punta = malla(o.brazo, B('#fff', 0.13, 0, 0, 0, 1, 1, 1, 1), brillo('#ffb060', roto || apagado ? 0 : 2), false)
    o.punta.position.set(...d.brazo.punta)
    if (roto || apagado) o.brazo.rotation.z = -0.75
  }
  // El que vuela, en el suelo; los demás, agachados.
  if (apagado) cuerpo.position.y = clave === 'zumbador' ? -0.85 : -0.3
  if (roto) {
    cuerpo.rotation.set(0.2, 0, clave === 'zumbador' ? -0.3 : 0.16)
    if (clave === 'zumbador') cuerpo.position.y = -0.85
    malla(b, une(averia(c)), mat.METAL)
  }
  return o
}
