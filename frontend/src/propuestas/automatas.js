/**
 * PROPUESTAS, para elegir y tirar. Temas 4 y 5: los seis autómatas, en tres familias, con su nivel
 * (1 a 3) y averiados. Devuelven lo mismo que `cuerpoAutomata` del juego y miran a +x.
 */
import * as THREE from 'three'
import { brillo, malla } from '../game/muralla/modelos'
import { COLORES } from '../game/muralla/colores'
import { B, C, cos, lados, luces, PI, sin, T, une, varios } from './piezas'

const N = '#23252a'
const G = '#7d828d'
/** Una familia: colores y cómo hace el casco, el tren de rodaje y los remates. */
export const FAMILIAS = {
  // Chatarra de los módulos de aterrizaje: chapas de distinto color, tubos y óxido.
  A: { nombre: 'Chatarra', base: '#d8cbb4', osc: '#4a3f3a', luz: '#ffd27a',
    casco: (c, w, h, d, x, y) => [C('#d8cbb4', w, h, d, x, y, 0, 0, 0, 0, 0.06), C('#a8613c', w * 0.42, h * 0.62, d + 0.05, x - w * 0.24, y - h * 0.08, 0, 0, 0, 0.05), C(c, w * 0.34, h * 0.45, d + 0.07, x + w * 0.22, y + h * 0.14, 0, 0, 0, -0.04), C('#8f959e', w * 0.5, 0.05, d * 0.6, x, y + h / 2 + 0.02, 0.06, 0, 0.12),
      lados((s) => [varios(4, (i) => B('#6b6f78', 0.035, x - w * 0.4 + i * w * 0.26, y + h * 0.36, s * (d / 2 + 0.03), 1, 1, 1, 0)), T('#a8613c', [x - w * 0.45, y - h * 0.3, s * (d / 2 + 0.06)], [x + w * 0.4, y - h * 0.36, s * (d / 2 + 0.06)], 0.045, 0.045, 6)]), T(N, [x - w * 0.36, y + h * 0.4, d * 0.28], [x - w * 0.46, y + h / 2 + 0.55, d * 0.3], 0.07, 0.09, 7)],
    tren: () => lados((s) => [C(N, 1.7, 0.44, 0.34, 0, 0.27, 0.62 * s, 0, 0, 0, 0.18), varios(9, (i) => C('#5b5048', 0.09, 0.06, 0.38, -0.72 + i * 0.18, 0.5, 0.62 * s)), varios(4, (i) => T(i === 1 ? '#a8613c' : G, [-0.58 + i * 0.39, 0.25, 0.76 * s], [-0.58 + i * 0.39, 0.25, 0.83 * s], 0.16, 0.16, 9))]) },
  // De la misma fábrica que el Infante: planchas inclinadas, faldones y galones.
  B: { nombre: 'Militar', base: '#a9b0b9', osc: '#3b3f48', luz: '#ff9a3c',
    casco: (c, w, h, d, x, y) => [C('#a9b0b9', w * 0.86, h, d * 0.86, x - w * 0.05, y, 0, 0, 0, 0, 0.05), C('#c5cbd3', w * 0.42, h * 0.72, d * 0.8, x + w * 0.36, y + 0.02, 0, 0, 0, 0.42), C('#8b929c', w * 0.36, h * 0.7, d * 0.8, x - w * 0.4, y, 0, 0, 0, -0.3), C(c, w * 0.72, 0.08, d * 0.7, x - w * 0.08, y + h / 2 + 0.01, 0),
      lados((s) => [C('#8b929c', w * 0.8, h * 0.6, 0.09, x - w * 0.05, y + h * 0.05, s * d * 0.47, s * -0.24), C(c, w * 0.16, h * 0.42, 0.04, x + w * 0.16, y + h * 0.06, s * d * 0.53, s * -0.24), C('#3b3f48', w * 0.24, h * 0.1, 0.05, x - w * 0.22, y + h * 0.14, s * d * 0.53, s * -0.24)])],
    tren: () => lados((s) => [C(N, 1.78, 0.46, 0.36, 0, 0.27, 0.62 * s, 0, 0, 0, 0.2), varios(5, (i) => T(G, [-0.62 + i * 0.31, 0.2, 0.78 * s], [-0.62 + i * 0.31, 0.2, 0.84 * s], 0.13, 0.13, 9)), varios(3, (i) => C(i === 1 ? '#a9b0b9' : '#8b929c', 0.56, 0.27, 0.06, -0.59 + i * 0.59, 0.46, 0.85 * s, s * -0.12))]) },
  // Maquinaria de obra: cascos redondeados de un color, franjas de aviso y ruedas gordas.
  C: { nombre: 'Obra', base: '#f1ece2', osc: '#33363d', luz: '#ffffff',
    casco: (c, w, h, d, x, y) => [C(c, w, h * 0.72, d, x, y - h * 0.1, 0, 0, 0, 0, 0.2), C('#f1ece2', w * 0.86, h * 0.42, d * 0.9, x, y + h * 0.33, 0, 0, 0, 0, 0.16), C('#33363d', w * 1.02, 0.09, d * 1.02, x, y - h * 0.42, 0), varios(5, (i) => C(i % 2 ? '#ffc53d' : '#23252a', 0.05, h * 0.2, d * 0.17, x + w / 2 + 0.01, y - h * 0.2, (i - 2) * d * 0.175)),
      lados((s) => [T('#d9d5cb', [x - w * 0.4, y + h * 0.5, s * d * 0.34], [x - w * 0.4, y + h * 0.5 + 0.2, s * d * 0.34], 0.03), T('#d9d5cb', [x - w * 0.4, y + h * 0.5 + 0.2, s * d * 0.34], [x + w * 0.2, y + h * 0.5 + 0.2, s * d * 0.34], 0.03)])],
    tren: () => lados((s) => varios(3, (i) => [T(N, [-0.62 + i * 0.62, 0.31, 0.5 * s], [-0.62 + i * 0.62, 0.31, 0.82 * s], 0.31, 0.31, 12), T('#d9d5cb', [-0.62 + i * 0.62, 0.31, 0.8 * s], [-0.62 + i * 0.62, 0.31, 0.86 * s], 0.15, 0.15, 8), varios(6, (k) => { const a = (k * PI) / 3; return C(N, 0.12, 0.1, 0.33, -0.62 + i * 0.62 + cos(a) * 0.3, 0.31 + sin(a) * 0.3, 0.66 * s, 0, 0, a) })])) },
}

/** Lo que lleva cada chasis encima del casco. `m`, lo fijo; `l`, lo que luce; y las piezas móviles. */
const CHASIS = {
  raso(f, c, n) {
    const m = [f.casco(c, 1.1, 0.62, 1.05, 0, 1.5), T(f.osc, [0, 1.1, 0], [0, 1.3, 0], 0.42, 0.5, 10)]
    varios(3, (i) => { const a = i * 2.094 + PI / 3; const [x, z] = [cos(a), sin(a)]; m.push(B(f.osc, 0.2, x * 0.5, 1.22, z * 0.5, 1, 1, 1, 1), T(f.base, [x * 0.5, 1.22, z * 0.5], [x * 1.15, 1.42, z * 1.15], 0.13, 0.1), B(c, 0.14, x * 1.15, 1.42, z * 1.15, 1, 1, 1, 1), T(f.osc, [x * 1.15, 1.42, z * 1.15], [x * 1.42, 0.12, z * 1.42], 0.1, 0.06), T(G, [x * 1.02, 1.12, z * 1.02], [x * 1.3, 0.55, z * 1.3], 0.045), T(f.osc, [x * 1.42, 0, z * 1.42], [x * 1.42, 0.13, z * 1.42], 0.25, 0.17, 7)) })
    const dos = n > 1 ? [-0.17, 0.17] : [0]
    return { m, l: [C('#fff', 0.05, 0.12, 0.42, 0.62, 1.42, 0)], torreta: { y: 2.05, m: [T(f.osc, [0, -0.25, 0], [0, 0, 0], 0.36, 0.3, 10), C(f.base, 0.75, 0.42, 0.75, -0.05, 0.12, 0, 0, 0, 0, 0.09), C(c, 0.46, 0.46, 0.78, -0.15, 0.12, 0), dos.map((z) => [T(f.osc, [0.3, 0.12, z], [1.45, 0.12, z], 0.11, 0.085), T(N, [1.4, 0.12, z], [1.72, 0.12, z], 0.15, 0.15), T(G, [0.45, 0.12, z], [0.75, 0.12, z], 0.15)]), C('#6b5a34', 0.4, 0.34, 0.26, -0.05, 0.08, 0.5), n > 2 ? lados((s) => T(c, [-0.3, 0.42, 0.24 * s], [0.4, 0.46, 0.24 * s], 0.12, 0.12, 7)) : []] } }
  },
  cryo(f, c, n) {
    return { m: [f.tren(), f.casco(c, 1.5, 0.78, 1.1, -0.1, 0.92), T(f.osc, [0.55, 1.12, 0], [0.95, 1.16, 0], 0.24, 0.24, 10), T(f.base, [0.92, 1.16, 0], [1.4, 1.18, 0], 0.2, 0.42, 12), varios(6, (i) => { const a = (i * PI) / 3; return T('#dff7ff', [1.32, 1.18 + sin(a) * 0.38, cos(a) * 0.38], [1.58, 1.18 + sin(a) * 0.45, cos(a) * 0.45], 0.05, 0.005, 5) }), varios(n + 1, (i) => { const z = (i - n / 2) * 0.42; return [T(f.osc, [-0.72, 1.62, z], [-0.62, 1.62, z], 0.23, 0.23, 10), T(f.osc, [0.12, 1.62, z], [0.22, 1.62, z], 0.23, 0.23, 10)] }), T(G, [0.1, 1.5, -0.4], [0.7, 1.3, -0.2], 0.05), T(G, [0.1, 1.5, 0.4], [0.7, 1.3, 0.2], 0.05)],
      l: [varios(n + 1, (i) => T('#fff', [-0.62, 1.62, (i - n / 2) * 0.42], [0.12, 1.62, (i - n / 2) * 0.42], 0.18, 0.18, 10)), T('#fff', [1.36, 1.18, 0], [1.38, 1.18, 0], 0.3, 0.3, 12)], tinteLuz: '#5fd0ff' }
  },
  rodillo(f, c, n) {
    const r = [T('#8b909b', [0, 0, -0.95], [0, 0, 0.95], 0.6, 0.6, 14), varios(3, (k) => T(f.osc, [0, 0, -0.98 + k * 0.94], [0, 0, -0.9 + k * 0.94], 0.66, 0.66, 14)), varios(9, (i) => varios(3 + n, (k) => { const a = (i / 9) * PI * 2 + k * 0.35; const z = -0.72 + (k * 1.44) / (2 + n); return T(k % 2 ? c : '#d3d6db', [cos(a) * 0.55, sin(a) * 0.55, z], [cos(a) * 0.86, sin(a) * 0.86, z], 0.12, 0.02, 5) }))]
    return { m: [f.tren(), f.casco(c, 1.25, 0.72, 1.1, -0.4, 0.92), C(f.osc, 0.62, 0.42, 0.72, -0.5, 1.48, 0, 0, 0, 0, 0.08), C(c, 0.7, 0.1, 0.84, -0.5, 1.73, 0), lados((s) => [C(f.osc, 1.35, 0.2, 0.13, 0.65, 0.78, 1.06 * s), T('#d3d6db', [0.05, 1.05, 0.62 * s], [0.85, 0.85, 1 * s], 0.07), T(N, [-0.85, 1.2, 0.36 * s], [-0.95, 2.02, 0.38 * s], 0.09, 0.11, 7)]), n > 2 ? lados((s) => T('#d3d6db', [-0.1, 0.62, 0.86 * s], [0.25, 0.68, 1.38 * s], 0.1, 0.01, 5)) : []],
      l: [C('#fff', 0.05, 0.16, 0.56, -0.18, 1.52, 0)], rodillo: { x: 1.28, y: 0.74, m: r } }
  },
  remachadora(f, c, n) {
    return { m: [f.tren(), f.casco(c, 1.4, 0.7, 1.12, -0.12, 0.9), C(f.osc, 0.5, 0.5, 0.56, -0.55, 1.48, -0.24, 0, 0, 0, 0.08), T('#d9a13a', [-0.55, 1.42, 0.38], [-0.15, 1.42, 0.38], 0.2, 0.2, 10), varios(5, (i) => T('#d3d6db', [-0.52 + i * 0.09, 1.6, 0.38], [-0.52 + i * 0.09, 1.7, 0.38], 0.035)), n > 1 ? lados((s) => [C(f.base, 0.12, 0.62, 0.42, 0.72, 0.72, 0.36 * s, 0, 0, -0.25), C(c, 0.14, 0.12, 0.42, 0.79, 0.48, 0.36 * s, 0, 0, -0.25)]) : []],
      l: [C('#fff', 0.05, 0.14, 0.4, -0.29, 1.55, -0.24)],
      brazo: { x: 0.15, y: 1.32, m: [T(f.osc, [0, -0.15, 0], [0, 0.1, 0], 0.26, 0.22, 10), T(f.base, [0, 0.05, 0], [0.62, 0.82, 0], 0.13, 0.11), T('#d3d6db', [0.12, -0.02, 0.15], [0.52, 0.52, 0.15], 0.045), B(c, 0.19, 0.64, 0.84, 0, 1, 1, 0.9, 1), T(f.osc, [0.64, 0.84, 0], [1.42, 0.4, 0], 0.11, 0.09), C(c, 0.3, 0.32, 0.32, 1.42, 0.38, 0, 0, 0, -0.5), T('#d3d6db', [1.44, 0.32, 0], [1.6, 0.12, 0], 0.08, 0.06), n > 2 ? lados((s) => T('#d3d6db', [1.45, 0.36, 0.15 * s], [1.75, 0.16, 0.24 * s], 0.05, 0.03, 5)) : []], punta: [1.64, 0.08, 0] } }
  },
  mortero(f, c, n) {
    return { m: [f.tren(), f.casco(c, 1.35, 0.6, 1.12, -0.1, 0.86), lados((s) => [C(f.osc, 0.5, 0.62, 0.12, 0, 1.38, 0.4 * s), T(G, [-0.35, 1.12, 0.3 * s], [0.28, 1.72, 0.25 * s], 0.05)]), T(f.osc, [-0.32, 1.2, 0], [0.5, 2.32, 0], 0.36, 0.3, 12), T(c, [0.36, 2.13, 0], [0.52, 2.35, 0], 0.4, 0.4, 12), T(c, [-0.12, 1.47, 0], [-0.02, 1.61, 0], 0.4, 0.4, 12), varios(n + 1, (i) => [T(f.base, [-0.72, 1.16, -0.38 + i * 0.27], [-0.72, 1.5, -0.38 + i * 0.27], 0.1), T(c, [-0.72, 1.5, -0.38 + i * 0.27], [-0.72, 1.66, -0.38 + i * 0.27], 0.1, 0.02)]), C(f.base, 0.12, 0.5, 1.3, 0.82, 0.62, 0, 0, 0, -0.3)],
      l: [T('#fff', [0.49, 2.31, 0], [0.505, 2.33, 0], 0.25, 0.25, 12), lados((s) => C('#fff', 0.05, 0.1, 0.18, 0.62, 1, 0.34 * s))] }
  },
  zumbador(f, c, n) {
    const m = [B(f.base, 0.52, 0, 1.6, 0, 1.25, 0.62, 0.9, 2), T(c, [0, 1.52, 0], [0, 1.66, 0], 0.57, 0.57, 14), C(f.osc, 0.5, 0.16, 0.5, -0.1, 1.95, 0), B(N, 0.24, 0.5, 1.5, 0, 1, 0.9, 1, 1), T(f.osc, [-0.3, 1.95, 0], [-0.5, 2.55, 0], 0.03, 0.015, 5), lados((s) => [T(G, [0.25, 1.3, 0.25 * s], [0.45, 0.92, 0.42 * s], 0.035), T(G, [-0.3, 1.3, 0.25 * s], [-0.45, 0.92, 0.42 * s], 0.035), T(G, [-0.55, 0.92, 0.42 * s], [0.6, 0.92, 0.42 * s], 0.035)])]
    const k = n > 2 ? 6 : 4
    varios(k, (i) => { const a = (i * 2 * PI) / k + PI / k; const [x, z] = [cos(a) * 1.08, sin(a) * 1.08]; m.push(T(f.osc, [cos(a) * 0.4, 1.68, sin(a) * 0.4], [x, 1.78, z], 0.07, 0.055), T(G, [x, 1.72, z], [x, 1.92, z], 0.1), varios(12, (j) => { const b = (j * PI) / 6; const e = ((j + 1) * PI) / 6; return T(j % 6 === 0 ? c : f.base, [x + cos(b) * 0.42, 1.84, z + sin(b) * 0.42], [x + cos(e) * 0.42, 1.84, z + sin(e) * 0.42], 0.04, 0.04, 4) }), C('#d3d6db', 0.76, 0.02, 0.09, x, 1.93, z, 0, a), C('#d3d6db', 0.76, 0.02, 0.09, x, 1.93, z, 0, a + PI / 2)) })
    return { m, l: [B('#fff', 0.14, 0.68, 1.5, 0, 1, 1, 1, 1), n > 1 ? B('#fff', 0.09, -0.5, 2.55, 0, 1, 1, 1, 1) : []] }
  },
}

/** Lo que añade el nivel, igual para todos: galones pintados, placas y un faro. */
const nivel = (f, c, n, vuela) => [varios(n, (i) => lados((s) => C('#ffd27a', 0.07, 0.2, 0.03, -0.42 + i * 0.13, vuela ? 1.6 : 1.02, s * (vuela ? 0.5 : 0.62), 0, 0, 0.35)))]

/** La avería: hollín, una plancha suelta y cables fuera. */
const averia = (f, c) => [C(f.base, 0.6, 0.05, 0.5, 1.15, 0.05, 1.15, 0.12, 0.7), C(c, 0.34, 0.05, 0.26, -1.2, 0.05, 0.95, 0, 0.3, 0.1), varios(4, (i) => T(['#c4432e', '#d9a13a', N, '#4f7f86'][i], [0.25 + i * 0.07, 1.3, 0.4], [0.45 + i * 0.12, 1.75 - i * 0.09, 0.72 + (i % 2) * 0.16], 0.022, 0.012, 4)), B(N, 0.3, -0.15, 1.25, 0.42, 1.2, 0.9, 0.4, 1)]

export function cuerpoAutomata(v, n = 1, roto = false) {
  const f = FAMILIAS[v]
  return (chasis, mat) => {
    const c = COLORES[chasis]
    const d = CHASIS[chasis](f, c, n)
    const b = new THREE.Group()
    const o = { b }
    const cuerpo = new THREE.Group()
    b.add(cuerpo)
    const hollin = (g) => {
      if (!roto) return g
      const a = g.attributes.color
      for (let i = 0; i < a.array.length; i++) a.array[i] *= 0.5
      return g
    }
    malla(cuerpo, hollin(une(d.m, nivel(f, c, n, chasis === 'zumbador'))), mat.METAL)
    if (!roto) malla(cuerpo, luces(d.l), brillo(d.tinteLuz ?? f.luz, 1.2), false)
    if (d.torreta) {
      o.torreta = new THREE.Group()
      o.torreta.position.y = d.torreta.y
      cuerpo.add(o.torreta)
      malla(o.torreta, hollin(une(d.torreta.m)), mat.METAL)
      if (roto) o.torreta.rotation.set(0.2, 0.7, -0.4)
    }
    if (d.rodillo) {
      o.rodillo = malla(cuerpo, hollin(une(d.rodillo.m)), mat.METAL)
      o.rodillo.position.set(d.rodillo.x, d.rodillo.y, 0)
    }
    if (d.brazo) {
      o.brazo = new THREE.Group()
      o.brazo.position.set(d.brazo.x, d.brazo.y, 0)
      cuerpo.add(o.brazo)
      malla(o.brazo, hollin(une(d.brazo.m)), mat.METAL)
      o.punta = malla(o.brazo, B('#fff', 0.13, 0, 0, 0, 1, 1, 1, 1), brillo('#ffb060', roto ? 0 : 2), false)
      o.punta.position.set(...d.brazo.punta)
      if (roto) o.brazo.rotation.z = -0.75
    }
    if (roto) {
      cuerpo.rotation.set(0.2, 0, chasis === 'zumbador' ? -0.3 : 0.16)
      if (chasis === 'zumbador') cuerpo.position.y = -0.85
      malla(b, une(averia(f, c)), mat.METAL)
    }
    return o
  }
}
