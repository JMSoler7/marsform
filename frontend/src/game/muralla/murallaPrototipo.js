/**
 * PROTOTIPO, para tirar. ¿Cómo son el tirador (#587) y la muralla de la colonia?
 *
 * Tres variantes enteras (personaje, arma, puesto y muralla) dentro de una partida de verdad, en
 * `/muralla-prototipo.html?variante=A`:
 *   A «Infante»: soldado acorazado de pie tras una ametralladora con trípode; fortín de acero.
 *   B «Colono»: traje espacial con el arma colgada de un brazo mecánico; muralla de contenedores.
 *   C «Artillero»: sentado en una torreta doble que gira; muralla blanca con pilones de energía.
 * Las bajas del tirador se fingen aquí: las reglas de verdad las pone la #587.
 */
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { brillo, caja, cil, ico, malla, pon, tapaLuz, tinta } from './modelos'

const { PI, sin, cos, max, min, hypot, atan2, round, random: R } = Math
const rr = (a, b) => a + R() * (b - a)
const Y = new THREE.Vector3(0, 1, 0)
const une = (...g) => mergeGeometries(g.flat(Infinity))
const lados = (f) => [-1, 1].map(f)
const varios = (n, f) => Array.from({ length: n }, (_, i) => f(i))
const C = (color, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0, r = 0.04) => tinta(pon(caja(w, h, d, r), x, y, z, 1, 1, 1, rx, ry, rz), color)
const B = (color, r, x, y, z, sx = 1, sy = 1, sz = 1, d = 1) => tinta(pon(ico(r, d), x, y, z, sx, sy, sz), color)
/** Un tubo de `p` a `q`. */
function T(color, p, q, a, b = a, n = 8) {
  const d = new THREE.Vector3(...q).sub(new THREE.Vector3(...p))
  const g = cil(b, a, d.length(), n).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y, d.clone().normalize()))
  return tinta(g.translate((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2), color)
}
// Las luces se funden aparte: van con material que brilla.
const L = (w, h, d, x, y, z, ry = 0) => { const g = caja(w, h, d, 0.02); const p = pon(g, x, y, z, 1, 1, 1, 0, ry); return p.index ? p.toNonIndexed() : p }
const juntaLuz = (...g) => mergeGeometries(g.flat(Infinity).map((x) => { const y = x.index ? x.toNonIndexed() : x; y.deleteAttribute('uv'); return y }))

/** Piernas (quietas) y torso (cabecea con el arma), mirando a +x. El torso gira en y = 1,1. */
const persona = (c) => ({
  piernas: une(lados((s) => [
    C(c.tela, 0.3, 0.62, 0.3, s * 0.1, 0.78, 0.23 * s, 0, 0, s * -0.12), C(c.placa, 0.34, 0.5, 0.33, s * 0.16, 0.42, 0.25 * s),
    C(c.placa2, 0.2, 0.2, 0.3, s * 0.16 + 0.14, 0.66, 0.25 * s), C(c.bota, 0.52, 0.22, 0.34, s * 0.16 + 0.06, 0.11, 0.25 * s),
  ]), C(c.tela, 0.42, 0.3, 0.62, 0, 1.06, 0)),
  brazos: (mano) => lados((s) => [
    T(c.tela, [0, 0.62, 0.48 * s], [0.28, 0.24, 0.6 * s], 0.14, 0.13), T(c.placa, [0.26, 0.26, 0.6 * s], [mano[0], mano[1], mano[2] * s], 0.15, 0.11),
    B(c.bota, 0.13, mano[0], mano[1], mano[2] * s)]),
})

// ---------- A: el infante ----------
const infante = {
  nombre: 'Infante',
  alto: 3.3,
  color: '#ffb040',
  muro(len) {
    const n = max(2, round(len / 2.1))
    const g = [
      C('#5d6068', len, 3.1, 0.7, 0, 1.55, 0), C('#474a53', len, 1.5, 0.5, 0, 0.75, 0.5, -0.32), C('#3a3d45', len, 0.35, 1.7, 0, 0.17, 0.1),
      C('#7b7f88', len, 0.25, 1.15, 0, 3.15, 0),
    ]
    for (let i = 0; i < n; i++) {
      const x = -len / 2 + ((i + 0.5) * len) / n
      g.push(C('#868a92', (len / n) * 0.58, 0.75, 0.32, x, 3.6, 0.4), C('#6b6f78', 0.3, 3, 1.05, x - len / n / 2, 1.5, 0.12))
      g.push(C(i % 3 ? '#70747d' : '#9c4a2a', len / n - 0.6, 0.95, 0.2, x, 2.25, 0.36))
      // Estacas contra los que trepan.
      g.push(T('#c9ccd2', [x - 0.5, 1.5, 0.6], [x - 0.6, 1.95, 1.7], 0.09, 0.01, 5), T('#c9ccd2', [x + 0.5, 1.5, 0.6], [x + 0.6, 1.95, 1.7], 0.09, 0.01, 5))
    }
    return { g: une(g), luz: juntaLuz(varios(n, (i) => L(0.5, 0.1, 0.08, -len / 2 + ((i + 0.5) * len) / n, 2.86, 0.4))) }
  },
  torre: () => ({
    g: une(C('#4c4f58', 2.2, 5, 2.2, 0, 2.5, 0), C('#3a3d45', 2.7, 0.7, 2.7, 0, 0.35, 0), C('#7b7f88', 2.8, 0.4, 2.8, 0, 5.1, 0),
      lados((s) => [C('#868a92', 0.7, 0.6, 2.8, 1.05 * s, 5.55, 0), C('#9c4a2a', 1.3, 1.1, 0.12, 0, 3.4, 1.12 * s)]), C('#2b2d33', 0.7, 0.6, 0.8, 0, 5.8, 0.2)),
    luz: juntaLuz(L(0.55, 0.45, 0.1, 0, 5.8, 0.65), L(1, 0.12, 0.1, 0, 4.4, 1.12)), foco: [0, 5.8, 0.7],
  }),
  puesto: () => ({
    g: une(tinta(pon(cil(2.5, 3, 3.3, 8), 0, 1.65, 0, 1, 1, 1, 0, PI / 8), '#565962'), tinta(pon(cil(2.75, 2.6, 0.35, 8), 0, 3.15, 0, 1, 1, 1, 0, PI / 8), '#868a92'),
      varios(8, (i) => { const a = (i * PI) / 4; return i === 4 ? [] : [C(i % 2 ? '#7b7f88' : '#8d5a3c', 0.36, i % 2 ? 0.85 : 0.6, 1.5, cos(a) * 2.3, 3.6, sin(a) * 2.3, 0, -a)] }),
      // Sacos en el parapeto.
      varios(5, (i) => { const a = (i - 2) * 0.27; return B('#a88a5c', 0.34, cos(a) * 2.25, 4.08, sin(a) * 2.25, 0.8, 0.55, 1) })),
    luz: juntaLuz(varios(8, (i) => { const a = (i * PI) / 4; return L(0.08, 0.14, 1, cos(a) * 2.68, 2.55, sin(a) * 2.68, -a) })),
  }),
  tirador() {
    const c = { tela: '#2f332f', placa: '#6f7862', placa2: '#8d977c', bota: '#23252a' }
    const p = persona(c)
    return {
      base: une(p.piernas, lados((s) => T('#33363d', [1.15, 1.35, 0], [0.85, 0, 0.62 * s], 0.07)), T('#33363d', [1.15, 1.35, 0], [2, 0, 0], 0.07), B('#4a4e57', 0.17, 1.15, 1.35, 0)),
      torso: une(
        C(c.placa, 0.52, 0.72, 0.78, 0, 0.42, 0), C(c.placa2, 0.16, 0.42, 0.6, 0.26, 0.52, 0), C(c.tela, 0.4, 0.2, 0.6, 0, 0.06, 0), C('#4b5144', 0.36, 0.72, 0.62, -0.4, 0.44, 0),
        lados((s) => [B(c.placa, 0.3, 0, 0.74, 0.54 * s, 1, 0.8, 0.9), C('#d9662b', 0.3, 0.07, 0.2, 0, 0.98, 0.54 * s)]), p.brazos([0.78, 0.3, 0.16]),
        // El casco: cúpula, ala y visera.
        B(c.placa, 0.36, 0, 1.18, 0, 1.08, 0.95, 1, 2), C(c.placa2, 0.7, 0.08, 0.1, -0.02, 1.52, 0), C(c.placa, 0.3, 0.1, 0.72, 0.26, 1.26, 0), C('#23252a', 0.3, 0.26, 0.42, 0.18, 0.96, 0),
        // La ametralladora.
        C('#2b2d33', 0.95, 0.32, 0.3, 1.05, 0.3, 0), C('#4a4e57', 0.5, 0.12, 0.2, 1, 0.52, 0), T('#3a3d45', [1.5, 0.32, 0], [2.65, 0.32, 0], 0.14), T('#1d1f24', [2.6, 0.32, 0], [3, 0.32, 0], 0.09),
        varios(5, (i) => T('#6b6f78', [1.65 + i * 0.2, 0.32, 0], [1.72 + i * 0.2, 0.32, 0], 0.17)), C('#6b5a34', 0.5, 0.5, 0.36, 1.05, 0.05, 0.42), varios(4, (i) => T('#e0b04a', [1.05, 0.2 + i * 0.07, 0.36 - i * 0.07], [1.3, 0.2 + i * 0.07, 0.36 - i * 0.07], 0.04)),
        lados((s) => C('#6f7862', 0.1, 0.85, 0.62, 1.55, 0.35, 0.52 * s, 0, s * -0.3))),
      luz: juntaLuz(L(0.06, 0.12, 0.44, 0.38, 1.12, 0)), colorLuz: '#7de8ff', bocas: [[3.05, 0.32, 0]], casquillos: [1, 0.4, -0.3],
    }
  },
}

// ---------- B: el colono ----------
const COLORES = ['#e8e1d4', '#c96a3c', '#8f959e', '#e8e1d4', '#4f7f86']
const colono = {
  nombre: 'Colono',
  alto: 3.5,
  color: '#ffc468',
  muro(len) {
    const n = max(2, round(len / 3.2))
    const w = len / n
    const g = [C('#4b4e57', len, 0.4, 1.5, 0, 0.2, 0), C('#6b6f78', len, 0.14, 1.6, 0, 3.25, 0)]
    for (let i = 0; i < n; i++) {
      const x = -len / 2 + (i + 0.5) * w
      for (const [j, y] of [[0, 1.05], [1, 2.45]]) {
        const col = COLORES[(i * 2 + j * 3) % 5]
        g.push(C(col, w - 0.12, 1.32, 1.15, x + (j ? 0.12 : -0.05), y, 0))
        g.push(varios(6, (k) => C(new THREE.Color(col).multiplyScalar(0.72), 0.09, 1.1, 1.24, x - w / 2 + 0.45 + (k * (w - 0.9)) / 5, y, 0)))
      }
      g.push(lados((s) => C('#33363d', 0.14, 3.2, 1.3, x + (w / 2) * s, 1.65, 0)), T('#d9d5cb', [x - w / 2, 3.95, 0.7], [x + w / 2, 3.95, 0.7], 0.045, 0.045, 5), T('#d9d5cb', [x, 3.3, 0.7], [x, 3.95, 0.7], 0.045, 0.045, 5))
    }
    g.push(T('#b9bdc6', [-len / 2, 0.75, 0.78], [len / 2, 0.75, 0.78], 0.13), T('#c96a3c', [-len / 2, 1.05, 0.76], [len / 2, 1.05, 0.76], 0.07))
    return { g: une(g), luz: juntaLuz(varios(n, (i) => L(0.7, 0.16, 0.06, -len / 2 + (i + 0.5) * w, 1.8, 0.64))) }
  },
  torre: () => ({
    g: une(lados((s) => lados((r) => T('#d9a13a', [0.9 * s, 0, 0.9 * r], [0.5 * s, 6, 0.5 * r], 0.1, 0.08, 5))),
      varios(4, (i) => { const k = 0.9 - i * 0.1; return lados((s) => [T('#b98a34', [-k, i * 1.4 + 0.3, k * s], [k, i * 1.4 + 1.6, k * s], 0.05, 0.05, 4), T('#b98a34', [k * s, i * 1.4 + 0.3, k], [k * s, i * 1.4 + 1.6, -k], 0.05, 0.05, 4)]) }),
      C('#e8e1d4', 1.5, 0.5, 1.5, 0, 6.1, 0), C('#33363d', 0.8, 0.5, 0.4, 0, 6.6, 0.4), T('#8f959e', [-0.4, 6.3, -0.4], [-0.4, 8, -0.4], 0.05, 0.02, 5)),
    luz: juntaLuz(L(0.65, 0.36, 0.08, 0, 6.6, 0.64), L(0.18, 0.18, 0.18, -0.4, 8, -0.4)), foco: [0, 6.6, 0.7],
  }),
  puesto: () => ({
    g: une(C('#e8e1d4', 3.4, 2.9, 4.2, -0.3, 1.45, 0, 0, 0, 0, 0.3), C('#c96a3c', 3.46, 0.5, 4.26, -0.3, 2.4, 0), C('#4b4e57', 4.4, 0.3, 4.8, 0, 3.35, 0),
      varios(9, (i) => C(i % 2 ? '#23252a' : '#ffc53d', 0.1, 0.3, 0.53, 2.24, 3.35, -2.13 + i * 0.533)),
      lados((s) => [T('#d9d5cb', [-2.1, 4.35, 2.3 * s], [2.1, 4.35, 2.3 * s], 0.06, 0.06, 5), varios(4, (i) => T('#d9d5cb', [-2.1 + i * 1.4, 3.5, 2.3 * s], [-2.1 + i * 1.4, 4.35, 2.3 * s], 0.05, 0.05, 5)), T('#8f959e', [1.4, 0, 1.7 * s], [2.1, 3.3, 1.7 * s], 0.13)]),
      T('#d9d5cb', [2.1, 4.1, -2.3], [2.1, 4.1, 2.3], 0.06, 0.06, 5), C('#4f7f86', 0.9, 0.8, 1, -1.5, 3.9, 1.5), C('#c96a3c', 0.7, 0.6, 0.7, -1.5, 3.8, -1.6)),
    luz: juntaLuz(varios(3, (i) => L(0.08, 0.5, 0.75, 1.42, 1.35, -1.2 + i * 1.2))),
  }),
  tirador() {
    const c = { tela: '#d8d2c6', placa: '#f1ece2', placa2: '#e07a3a', bota: '#5b5f69' }
    const p = persona(c)
    return {
      base: p.piernas,
      torso: une(
        C(c.placa, 0.62, 0.8, 0.84, 0, 0.42, 0, 0, 0, 0, 0.16), C(c.placa2, 0.1, 0.3, 0.42, 0.31, 0.48, 0), C(c.placa2, 0.64, 0.1, 0.86, 0, 0.12, 0), p.brazos([0.72, 0.02, 0.26]),
        lados((s) => [B(c.placa, 0.25, 0, 0.7, 0.54 * s), T(c.placa2, [-0.55, 0.05, 0.2 * s], [-0.55, 0.95, 0.2 * s], 0.18, 0.18, 9)]), C('#8f959e', 0.3, 0.9, 0.72, -0.4, 0.5, 0),
        // La escafandra.
        tinta(pon(cil(0.4, 0.44, 0.16, 12), 0, 0.88, 0), c.placa2), B(c.placa, 0.46, -0.04, 1.24, 0, 1, 1, 1, 2), T('#8f959e', [-0.3, 1.5, 0.3], [-0.35, 2, 0.32], 0.03, 0.02, 5),
        // El brazo mecánico que aguanta el arma.
        T('#ffc53d', [-0.5, 0.95, -0.35], [0.1, 1.55, -0.75], 0.09), T('#ffc53d', [0.1, 1.55, -0.75], [1.1, 0.35, -0.3], 0.08), B('#33363d', 0.14, 0.1, 1.55, -0.75),
        // La perforadora hecha arma.
        T('#e07a3a', [0.5, 0, 0], [1.35, 0, 0], 0.3, 0.3, 10), T('#33363d', [1.35, 0, 0], [1.55, 0, 0], 0.34, 0.34, 10), T('#8f959e', [0.55, 0.38, 0], [1.2, 0.38, 0], 0.07), C('#4f7f86', 0.5, 0.4, 0.4, 0.8, -0.36, 0)),
      gira: une(varios(6, (i) => { const a = (i * PI) / 3; return T('#5b5f69', [0, cos(a) * 0.19, sin(a) * 0.19], [1.35, cos(a) * 0.19, sin(a) * 0.19], 0.065, 0.065, 6) }), T('#8f959e', [1.05, 0, 0], [1.18, 0, 0], 0.29, 0.29, 10)),
      giraEn: [1.55, 0, 0],
      visor: pon(new THREE.SphereGeometry(0.42, 14, 10), 0.1, 1.25, 0, 0.96, 0.8, 0.92),
      luz: juntaLuz(L(0.5, 0.07, 0.07, 0.95, 0.3, 0.12), L(0.05, 0.08, 0.2, 0.37, 0.62, 0)), colorLuz: '#ff9a3c', bocas: [[2.95, 0, 0]], casquillos: [0.9, 0, 0.4],
    }
  },
}

// ---------- C: el artillero ----------
const artillero = {
  nombre: 'Artillero',
  alto: 3.2,
  color: '#58e6ff',
  muro(len) {
    const n = max(2, round(len / 2.8))
    const w = len / n
    const g = [C('#3b3f4a', len, 2.9, 0.6, 0, 1.45, 0), C('#5a606d', len, 0.5, 1.5, 0, 0.25, 0)]
    const luz = []
    for (let i = 0; i < n; i++) {
      const x = -len / 2 + (i + 0.5) * w
      g.push(C('#cdd2d8', w - 0.3, 1.25, 0.34, x, 2.35, 0.36, 0.2), C('#b3bac3', w - 0.3, 1.15, 0.34, x, 1.05, 0.52, -0.24), C('#5a606d', 0.34, 3.5, 1.15, x + w / 2, 1.75, 0), C('#cdd2d8', 0.44, 0.35, 1.25, x + w / 2, 3.5, 0))
      g.push(C('#cdd2d8', w - 0.3, 0.3, 0.9, x, 3.02, 0))
      luz.push(L(w - 0.5, 0.13, 0.1, x, 1.7, 0.5), L(0.14, 0.5, 0.3, x + w / 2, 3.9, 0))
    }
    return { g: une(g), luz: juntaLuz(luz) }
  },
  torre: () => ({
    g: une(tinta(pon(cil(0.75, 1.35, 4.6, 6), 0, 2.3, 0), '#cdd2d8'), tinta(pon(cil(1.5, 1.7, 0.6, 6), 0, 0.3, 0), '#3b3f4a'), varios(3, (i) => { const a = i * 2.094 + PI / 2; return T('#5a606d', [cos(a) * 0.8, 4.2, sin(a) * 0.8], [cos(a) * 0.55, 6.4, sin(a) * 0.55], 0.14, 0.05, 5) })),
    luz: juntaLuz(pon(ico(0.42, 1), 0, 5.5, 0), pon(cil(0.98, 1.02, 0.12, 6), 0, 3.2, 0)), foco: null,
  }),
  puesto: () => ({
    g: une(tinta(pon(cil(2.1, 2.7, 2.6, 16), 0, 1.3, 0), '#cdd2d8'), tinta(pon(cil(2.75, 2.9, 0.5, 16), 0, 0.25, 0), '#3b3f4a'), tinta(pon(cil(2.35, 2.35, 0.45, 16), 0, 2.85, 0), '#5a606d'), varios(6, (i) => { const a = (i * PI) / 3; return C('#b3bac3', 0.5, 2, 0.6, cos(a) * 2.35, 1.2, sin(a) * 2.35, 0, -a, 0.2) })),
    luz: juntaLuz(pon(cil(2.38, 2.38, 0.12, 24), 0, 2.72, 0)),
  }),
  tirador() {
    const c = { tela: '#2b2f3a', placa: '#d8463a', placa2: '#f0f2f4', bota: '#1f222b' }
    return {
      base: une(tinta(pon(cil(1.5, 1.7, 0.3, 14), 0, 0.05, 0), '#3b3f4a'), lados((s) => C('#5a606d', 0.7, 1.35, 0.26, 0, 0.75, 1.05 * s))),
      // El torso es la torreta entera: silla, piloto y cañones cabecean juntos.
      torso: une(
        C('#3b3f4a', 0.9, 0.2, 0.8, -0.35, -0.42, 0), C('#3b3f4a', 0.2, 1.15, 0.8, -0.85, 0.1, 0, 0, 0, 0.18),
        C(c.placa, 0.42, 0.68, 0.66, -0.5, 0.08, 0, 0, 0, 0.12), C(c.placa2, 0.12, 0.3, 0.4, -0.26, 0.16, 0), B(c.placa2, 0.32, -0.48, 0.72, 0, 1.1, 1, 1, 2), C(c.placa, 0.66, 0.08, 0.12, -0.5, 1.03, 0),
        lados((s) => [T(c.tela, [-0.3, -0.25, 0.2 * s], [0.35, -0.12, 0.24 * s], 0.15), T(c.tela, [0.35, -0.12, 0.24 * s], [0.6, -0.62, 0.24 * s], 0.13), C(c.bota, 0.36, 0.16, 0.22, 0.68, -0.66, 0.24 * s),
          B(c.placa, 0.2, -0.5, 0.38, 0.42 * s), T(c.tela, [-0.45, 0.3, 0.44 * s], [-0.1, 0.05, 0.46 * s], 0.1), T(c.tela, [-0.1, 0.05, 0.46 * s], [0.3, 0.14, 0.26 * s], 0.09),
          // Un cañón a cada lado.
          C('#cdd2d8', 1.5, 0.56, 0.44, 0.15, 0.1, 1.1 * s, 0, 0, 0, 0.1), C('#d8463a', 0.5, 0.58, 0.46, -0.15, 0.1, 1.1 * s), T('#5a606d', [0.85, 0.1, 1.1 * s], [2.3, 0.1, 1.1 * s], 0.16, 0.13), T('#23252a', [2.2, 0.1, 1.1 * s], [2.85, 0.1, 1.1 * s], 0.19, 0.19), T('#3b3f4a', [0, 0.1, 0.4 * s], [0, 0.1, 1 * s], 0.12)]),
        T('#5a606d', [0.35, -0.3, 0], [0.35, 0.2, 0], 0.06)),
      cristal: pon(new THREE.CylinderGeometry(1.15, 1.15, 1.15, 14, 1, true, PI / 2 - 0.85, 1.7), -0.2, 0.35, 0),
      luz: juntaLuz(L(0.06, 0.13, 0.42, -0.16, 0.72, 0), lados((s) => [L(1.1, 0.07, 0.06, 0.2, 0.22, 1.34 * s), L(0.9, 0.08, 0.06, 1.5, 0.27, 1.1 * s)])),
      colorLuz: '#58e6ff', bocas: [[2.95, 0.1, -1.1], [2.95, 0.1, 1.1]], casquillos: [-0.2, 0.1, 1.3], ejeY: 1.25,
    }
  },
}
export const VARIANTES = { A: infante, B: colono, C: artillero }

/** Monta la muralla y el tirador en la escena del juego. Devuelve el paso de cada fotograma. */
export function montaMuralla(v, { scene, fx, porton, J, mat, suena }) {
  const d = VARIANTES[v]
  const pieza = (padre, { g, luz }, x, z, giro = PI / 2) => {
    const o = new THREE.Group()
    o.position.set(x, 0, z)
    o.rotation.y = giro
    malla(o, g, mat.METAL)
    malla(o, luz, v === 'C' ? brillo(d.color, 2.4) : tapaLuz(d.color), false)
    padre.add(o)
    return o
  }
  // El puesto se queda en medio; las dos hojas del portón bajan al cerrar la celda.
  for (const [z0, z1] of [[-40, -9.6], [9.6, 34]]) pieza(scene, d.muro(z1 - z0), -12, (z0 + z1) / 2)
  for (const s of [-1, 1]) pieza(porton, d.muro(6.4), 0, 5.6 * s)
  pieza(scene, d.puesto(), -12.2, 0, 0)
  const haz = new THREE.MeshBasicMaterial({ color: '#ffe2b0', transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
  const focos = []
  for (const z of [-9.6, 9.6, -22, 23]) {
    const t = d.torre()
    const o = pieza(scene, t, -12.2, z)
    if (!t.foco) continue
    const f = new THREE.Mesh(new THREE.ConeGeometry(2.6, 15, 18, 1, true).translate(0, -7.5, 0).rotateX(-PI / 2 + 0.38), haz)
    f.position.set(...t.foco)
    o.add(f)
    focos.push(f)
  }

  const t = d.tirador()
  const yo = new THREE.Group()
  yo.position.set(-12, d.alto, 0)
  scene.add(yo)
  malla(yo, t.base, mat.METAL)
  const torso = new THREE.Group()
  const eje = t.ejeY ?? 1.1
  torso.position.y = eje
  yo.add(torso)
  malla(torso, t.torso, mat.METAL)
  malla(torso, t.luz, brillo(t.colorLuz, 3), false)
  if (t.visor) malla(torso, t.visor, new THREE.MeshStandardMaterial({ color: '#e0962a', roughness: 0.08, metalness: 0.75, emissive: '#5a2a08' }))
  if (t.cristal) malla(torso, t.cristal, new THREE.MeshStandardMaterial({ color: '#8feaff', transparent: true, opacity: 0.28, roughness: 0.05, side: THREE.DoubleSide, emissive: '#1b6f80' }), false)
  let gira = null
  if (t.gira) {
    gira = malla(torso, t.gira, mat.METAL)
    gira.position.set(...t.giraEn)
  }
  const llamas = t.bocas.map((p) => {
    const m = malla(torso, une(tinta(pon(new THREE.ConeGeometry(0.3, 1.3, 6), 0.55, 0, 0, 1, 1, 1, 0, 0, -PI / 2), '#fff'), tinta(pon(new THREE.OctahedronGeometry(0.36), 0, 0, 0), '#fff')), brillo(v === 'C' ? '#7af0ff' : '#ffc050', 3), false)
    m.position.set(...p)
    m.visible = false
    return m
  })
  const mira = fx.discoPlano(fx.aro, true)
  mira.visible = true
  const K = new THREE.Color()
  const M = new THREE.Vector3()
  const E = { x: 6, z: 0, dispara: false, calor: 0, bloqueo: 0, cadencia: 0, retroceso: 0, giro: 0, vel: 0, a: 0, inclina: 0, n: 0, bajas: 0, auto: true }

  // Balas cortas que viajan: la traza entera, a este ritmo, deslumbra.
  const balas = Array.from({ length: 20 }, () => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.07, 0.07),
      new THREE.MeshBasicMaterial({ color: v === 'C' ? new THREE.Color(0.5, 1.9, 2.4) : new THREE.Color(2.4, 1.5, 0.5), toneMapped: false }))
    m.visible = false
    scene.add(m)
    return { m, de: new THREE.Vector3(), a: new THREE.Vector3(), t: 1, dura: 1 }
  })
  function bala(fin) {
    const b = balas[E.n % balas.length]
    b.de.copy(M)
    b.a.set(...fin)
    b.t = 0
    b.dura = b.de.distanceTo(b.a) / 110
    b.m.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), b.a.clone().sub(b.de).normalize())
  }

  function dispara() {
    const boca = llamas[E.n++ % llamas.length]
    boca.getWorldPosition(M)
    const px = E.x + rr(-0.45, 0.45)
    const pz = E.z + rr(-0.45, 0.45)
    let b = null
    let q = 1.1
    for (const o of J.bugs) {
      if (o.dead) continue
      const n = hypot(o.x - px, o.z - pz) - o.d.s
      if (n < q) { q = n; b = o }
    }
    const fin = b ? [b.x, b.y + b.d.s * 1.6, b.z] : [px, 0.15, pz]
    bala(fin)
    if (b) {
      b.hp -= 13
      b.hurt = 0.09
      if (b.hp <= 0) {
        const dx = b.x - M.x
        const dz = b.z - M.z
        const l = hypot(dx, dz) || 1
        Object.assign(b, { dead: 0.001, fly: b.k < 2, vx: (dx / l) * 9, vz: (dz / l) * 9, vy: 7, hitBy: new Set([b]) })
        J.S.muertos++
        E.bajas++
        J.sucesos.push({ tipo: 'muerte', x: b.x, y: b.d.s * 1.2 + 0.3, z: b.z, k: b.k, s: b.d.s, hielo: false })
      } else fx.burst(...fin, 3, ['#b9d63a', '#7f9a1f'], 3)
    } else fx.burst(px, 0.2, pz, 3, ['#c4774f', '#8e3f24'], 3)
    boca.visible = true
    boca.scale.setScalar(rr(0.7, 1.25))
    boca.rotation.x = R() * 6
    E.retroceso = 1
    E.calor += 0.028
    if (E.calor >= 1) E.bloqueo = 1.6
    if (v !== 'C') {
      M.set(...t.casquillos)
      torso.localToWorld(M)
      fx.burst(M.x, M.y, M.z, 1, ['#e0b04a'], 2.4, { s: 0.45, life: 0.6 })
    }
    suena()
  }

  return {
    E,
    paso(dt) {
      if (E.auto) {
        const b = J.bugs.filter((o) => !o.dead && !o.fly && o.x > -8).sort((p, r) => hypot(p.x + 6, p.z) - hypot(r.x + 6, r.z))[0]
        if (b) { E.x += (b.x - E.x) * min(1, dt * 9); E.z += (b.z - E.z) * min(1, dt * 9) }
        E.dispara = !!b && E.calor < 0.9
      }
      const a = atan2(E.z, E.x + 12)
      E.a += atan2(sin(a - E.a), cos(a - E.a)) * min(1, dt * 14)
      yo.rotation.y = -E.a
      const lejos = max(2, hypot(E.x + 12, E.z))
      E.inclina += (-atan2(d.alto + eje - 0.6, lejos) - E.inclina) * min(1, dt * 12)
      E.retroceso = max(0, E.retroceso - dt * 14)
      torso.rotation.z = E.inclina * 0.85
      torso.position.x = -E.retroceso * 0.09
      for (const b of balas) {
        b.t += dt
        b.m.visible = b.t < b.dura
        b.m.position.lerpVectors(b.de, b.a, min(1, b.t / b.dura))
      }
      for (const l of llamas) if (E.retroceso < 0.45) l.visible = false
      E.bloqueo = max(0, E.bloqueo - dt)
      E.calor = max(0, E.calor - dt * (E.bloqueo > 0 ? 0.62 : E.dispara ? 0.05 : 0.45))
      const puede = E.dispara && E.bloqueo <= 0 && !J.S.end
      E.vel += ((puede ? 34 : 0) - E.vel) * min(1, dt * 7)
      E.giro += E.vel * dt
      if (gira) gira.rotation.x = E.giro
      E.cadencia -= dt
      while (puede && E.cadencia <= 0 && E.bloqueo <= 0) { E.cadencia += 0.075; dispara() }
      E.cadencia = max(E.cadencia, 0)
      if (E.bloqueo > 0 && R() < dt * 14) { llamas[0].getWorldPosition(M); fx.puff(M.x, M.y, M.z, '#e8e0d8', 0.9, 0.7, 0.45) }
      // La mira lleva el calor del arma: de blanca a roja; bloqueada, parpadea.
      mira.position.set(E.x, 0.34, E.z)
      mira.scale.setScalar(0.95 + E.calor * 0.5)
      mira.rotation.y += dt * (1 + E.calor * 5)
      mira.material.color.copy(K.set('#ffffff').lerp(new THREE.Color('#ff2a10'), E.calor))
      mira.material.opacity = E.bloqueo > 0 && sin(E.bloqueo * 30) > 0 ? 0.2 : 1
      focos.forEach((f, i) => { f.rotation.y = sin(J.S.t * 0.5 + i * 1.7) * 0.5 })
    },
  }
}
