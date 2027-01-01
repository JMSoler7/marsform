/**
 * Los edificios del catálogo, «Blindados»: naves de acero con el borde del tejado del color de su
 * familia y, encima, la pieza de su oficio. Los talleres van aparte: son reductos (`reductos.js`). Miran a +z y caben en
 * una casilla de 3,4. El mapa y el catálogo no los montan: pintan las imágenes que saca de aquí el
 * horno (`npm run hornea`).
 */
import * as THREE from 'three'
import { brillo, ico, malla, pon, tinta } from './modelos'
import { AZUL } from './muralla'
import { B, C, lados, luces, T, une, varios } from './piezas'
import { reducto, REDUCTOS } from './reductos'

const { PI, cos, sin } = Math

const FAM = { energia: '#e0a33a', maquinas: '#c96a3c', obra: '#8a6242', extraccion: '#6fa3b4', poblacion: '#3f7fbf' }
const D = '#2f3138'; const M = '#a9adb6'; const O = '#d9a13a'; const W = '#efe8da'

/** La nave: cuerpo de acero, zócalo, borde del tejado en `c`, contrafuertes y portón. */
const nave = (c, w, h, d) => [C('#6b6f79', w, h, d, 0, h / 2, 0, 0, 0, 0, 0.08), C('#4a4d56', w + 0.24, 0.34, d + 0.24, 0, 0.17, 0), C(c, w + 0.1, 0.26, d + 0.1, 0, h - 0.05, 0), C('#8b8f99', w - 0.3, 0.12, d - 0.3, 0, h + 0.1, 0), lados((s) => [C('#565962', 0.24, h, 0.24, s * w / 2, h / 2, d / 2), C('#8b8f99', w * 0.26, h * 0.42, 0.08, s * w * 0.27, h * 0.5, d / 2 + 0.03)]), C(D, w * 0.2, h * 0.5, 0.08, 0, h * 0.25 + 0.1, d / 2 + 0.05)]
/** Lo que pisan los que no llevan nave. */
const zocalo = () => [C('#4a4d56', 3.1, 0.12, 2.4, 0, 0.05, 0), lados((s) => lados((r) => C('#8b8f99', 0.3, 0.3, 0.3, 1.45 * s, 0.15, 1.1 * r)))]
const ventanas = (w, y, z, n = 3) => varios(n, (i) => C('#fff', 0.24, 0.2, 0.05, (i - (n - 1) / 2) * (w / n), y, z))
const engranaje = (c, x, y, z, r) => [T(c, [x, y, z], [x, y, z + 0.2], r, r, 14), varios(8, (i) => { const a = (i * PI) / 4; return C(c, r * 0.42, r * 0.42, 0.2, x + cos(a) * r, y + sin(a) * r, z + 0.1, 0, 0, a) }), T(D, [x, y, z + 0.16], [x, y, z + 0.24], r * 0.4, r * 0.4, 12)]
const tanque = (c, x, z, r, h, f = M) => [T(c, [x, 0.1, z], [x, h, z], r, r, 14), B(c, r, x, h, z, 1, 0.5, 1, 2), T(f, [x, h * 0.55, z], [x, h * 0.7, z], r * 1.04, r * 1.04, 14)]
const chimenea = (c, x, z, y, h) => [T('#7d818b', [x, y, z], [x, y + h, z], 0.2, 0.16, 10), T(c, [x, y + h * 0.72, z], [x, y + h * 0.9, z], 0.2, 0.2, 10)]
const mastil = (x, z, y, h) => T(M, [x, y, z], [x, y + h, z], 0.05, 0.03, 5)

/** Por edificio: familia, nave [ancho, alto, fondo] o nada, rasgo, luces y su color. `t`, el techo. */
const E = {
  solar: ['energia', null, () => [T(M, [0, 0, 0], [0, 1.3, 0], 0.13, 0.1), C('#4a4d56', 1.2, 0.2, 1, 0, 0.1, 0), C('#e8e4da', 3, 0.1, 1.9, 0, 1.45, 0, 0.62), varios(4, (i) => varios(3, (j) => C(j % 2 ^ i % 2 ? '#2a5a8c' : '#3a74ac', 0.66, 0.06, 0.55, -1.08 + i * 0.72, 1.5 - (j - 1) * 0.36, (j - 1) * 0.49 + 0.04, 0.62)))], () => [C('#fff', 0.2, 0.12, 0.05, 0, 0.2, 0.53)]],
  piezas: ['maquinas', [2.6, 1.5, 1.9], (t) => [engranaje(O, 0, 1.05, 1, 0.5), chimenea('#c96a3c', -0.9, -0.5, t, 1)]],
  refrigerante: ['maquinas', [1.7, 1.4, 1.8], (t) => [tanque('#bfeaff', 1.15, 0.2, 0.45, 1.9, '#4aa8d8'), tanque('#bfeaff', -1.2, 0.2, 0.4, 1.5, '#4aa8d8'), varios(6, (i) => { const a = (i * PI) / 3; return T('#dff4ff', [0, t + 0.6, 0.2], [cos(a) * 0.5, t + 0.6 + sin(a) * 0.5, 0.2], 0.06, 0.03, 4) })]],
  explosivos: ['maquinas', [2.3, 1.2, 1.8], (t) => [lados((s) => T('#d8432e', [s * 0.55, t, 0], [s * 0.55, t + 0.9, 0], 0.34, 0.34, 12)), T('#d8432e', [0, t, 0.35], [0, t + 0.75, 0.35], 0.3, 0.3, 12), T(O, [0, t + 0.3, 0.35], [0, t + 0.45, 0.35], 0.31, 0.31, 12), varios(5, (i) => C(i % 2 ? O : D, 0.36, 0.3, 0.06, -0.72 + i * 0.36, 0.5, 1.02))]],
  opticas: ['maquinas', [2.1, 1.3, 1.8], (t) => [T(D, [0, t, 0], [0.55, t + 0.95, 0.5], 0.36, 0.5, 14), T(O, [0.5, t + 0.87, 0.46], [0.6, t + 1.03, 0.54], 0.54, 0.54, 14)], (t) => [T('#fff', [0.6, t + 1.03, 0.54], [0.62, t + 1.06, 0.56], 0.42, 0.42, 14)], '#7df0ff'],
  hidraulica: ['maquinas', [2.3, 1.1, 1.8], (t) => [lados((s) => [T(D, [s * 0.6, t, 0], [s * 0.6, t + 0.6, 0], 0.28, 0.28, 12), T('#d3d6db', [s * 0.6, t + 0.6, 0], [s * 0.6, t + 1.2 + s * 0.2, 0], 0.15, 0.15, 10), C(O, 0.6, 0.2, 0.6, s * 0.6, t + 1.3 + s * 0.2, 0)]), T('#4f7f86', [-1.3, 0.4, 0.95], [1.3, 0.4, 0.95], 0.12)]],
  remaches: ['maquinas', [2.4, 1.4, 1.8], (t) => [chimenea('#c96a3c', 0.8, -0.4, t, 1.2), chimenea('#c96a3c', 0.3, -0.4, t, 0.9), varios(3, (i) => B('#d3d6db', 0.17, -0.6 + i * 0.35, t + 0.18, 0.4, 1, 0.7, 1, 1)), C(D, 1, 0.8, 0.1, 0, 0.5, 0.95)], () => [C('#fff', 0.8, 0.55, 0.06, 0, 0.42, 1.02)], '#ff7a2a'],
  grua: ['obra', [1.4, 0.7, 1.4], (t) => [lados((s) => lados((r) => T(O, [0.28 * s, t, 0.28 * r], [0.22 * s, t + 2.6, 0.22 * r], 0.06, 0.05, 4))), varios(5, (i) => T('#b98a34', [-0.26, t + i * 0.5, 0.26], [0.26, t + (i + 1) * 0.5, 0.26], 0.04, 0.04, 4)), C(O, 3, 0.2, 0.26, 0.5, t + 2.7, 0), C('#4a4d56', 0.55, 0.45, 0.45, -0.85, t + 2.5, 0), T(D, [1.6, t + 2.6, 0], [1.6, t + 1.5, 0], 0.025), C(M, 0.36, 0.3, 0.36, 1.6, t + 1.35, 0), C(W, 0.42, 0.45, 0.42, 0.1, t + 2.35, 0.3)]],
  depuradora: ['obra', null, () => [C('#8c7f73', 2.9, 0.4, 2.2, 0, 0.2, 0), lados((s) => [T('#b3a596', [s * 0.72, 0.3, 0.2], [s * 0.72, 0.65, 0.2], 0.66, 0.66, 18), T('#4aa8c8', [s * 0.72, 0.6, 0.2], [s * 0.72, 0.67, 0.2], 0.56, 0.56, 18), C(M, 1.2, 0.08, 0.13, s * 0.72, 0.78, 0.2, 0, s * 0.5)]), C(W, 0.9, 1, 0.6, 0, 0.8, -0.85), T('#4f7f86', [-1.2, 0.9, -0.8], [1.2, 0.9, -0.8], 0.1)]],
  cochera: ['maquinas', [2.9, 1.5, 2], (t) => [C(D, 1.7, 1.15, 0.1, 0, 0.62, 1), varios(4, (i) => C(M, 1.6, 0.08, 0.05, 0, 1.12 - i * 0.12, 1.06)), C(O, 1.9, 0.13, 0.14, 0, 1.26, 1.05), C('#c96a3c', 0.8, 0.4, 0.5, 0, 0.35, 1.25), lados((s) => T(D, [0.3 * s, 0.15, 1.1], [0.3 * s, 0.15, 1.5], 0.16, 0.16, 8))], () => lados((s) => C('#fff', 0.13, 0.1, 0.04, 0.2 * s, 0.4, 1.52))],
  bunker: ['obra', null, () => [T('#8c7f73', [0, 0, 0], [0, 0.95, 0], 1.6, 1.15, 8), T('#6d6259', [0, 0.95, 0], [0, 1.25, 0], 1.2, 1.05, 8), C(D, 1.4, 0.2, 0.14, 0, 0.72, 1.18), T(D, [0, 0.72, 1.1], [0, 0.72, 1.75], 0.08, 0.08), varios(5, (i) => B('#b98a4a', 0.26, -0.9 + i * 0.45, 0.16, 1.62, 1.1, 0.65, 0.7, 1))]],
  arsenal: ['obra', [2.4, 1.3, 1.9], (t) => [varios(3, (i) => [T('#4f5a3a', [-0.6 + i * 0.6, t, 0.1], [-0.6 + i * 0.6, t + 0.75, 0.1], 0.2, 0.2, 10), T('#d8432e', [-0.6 + i * 0.6, t + 0.75, 0.1], [-0.6 + i * 0.6, t + 1.15, 0.1], 0.2, 0.01, 10)]), lados((s) => C('#4f5a3a', 0.6, 0.42, 0.5, s * 0.75, 0.22, 1.25))]],
  vigia: ['obra', null, () => [lados((s) => lados((r) => T('#8a6242', [0.72 * s, 0, 0.6 * r], [0.4 * s, 2.5, 0.36 * r], 0.09, 0.08, 5))), varios(3, (i) => T('#6d4a30', [-0.65 + i * 0.09, i * 0.8 + 0.2, 0.55 - i * 0.07], [0.6 - i * 0.09, i * 0.8 + 0.9, 0.55 - i * 0.07], 0.045, 0.045, 4)), C('#6b6f79', 1.3, 0.75, 1.15, 0, 2.8, 0), C('#c96a3c', 1.6, 0.16, 1.45, 0, 3.25, 0), mastil(0.5, -0.4, 3.3, 0.9)], () => [C('#fff', 0.9, 0.3, 0.05, 0, 2.85, 0.59)]],
  cargas: ['obra', null, () => [C('#4a4d56', 2.6, 0.25, 2, 0, 0.12, 0), tanque('#4f5a3a', -0.55, 0, 0.6, 1.9, O), tanque('#4f5a3a', 0.75, 0.1, 0.5, 1.4, O), varios(4, (i) => C(i % 2 ? O : D, 0.65, 0.2, 0.05, -0.97 + i * 0.65, 0.35, 1.02))]],
  bateria: ['obra', null, () => [T('#6b6f79', [0, 0, 0], [0, 0.5, 0], 1.4, 1.25, 10), C('#8b8f99', 1.3, 0.75, 1.1, -0.1, 0.9, 0), lados((s) => T(D, [0.2, 1.05, 0.25 * s], [1.75, 1.85, 0.25 * s + 0.4], 0.16, 0.13, 9)), C('#c96a3c', 0.9, 0.12, 1.12, -0.2, 1.3, 0), varios(3, (i) => T('#d9a441', [-1.15, 0.5, 0.4 + i * 0.25], [-1.15, 0.95, 0.4 + i * 0.25], 0.09, 0.05, 7))]],
  perforadora: ['extraccion', null, () => [C('#4a4d56', 2.3, 0.25, 2.1, 0, 0.12, 0), lados((s) => lados((r) => T('#6fa3b4', [0.95 * s, 0.2, 0.8 * r], [0.16 * s, 3, 0.16 * r], 0.09, 0.07, 5))), C(O, 0.75, 0.5, 0.75, 0, 1.8, 0), T('#d3d6db', [0, 1.6, 0], [0, 0.7, 0], 0.16, 0.16, 8), varios(4, (i) => T(i % 2 ? M : '#6b6f79', [0, 0.8 - i * 0.16, 0], [0, 0.64 - i * 0.16, 0], 0.42 - i * 0.1, 0.32 - i * 0.1, 8)), C(O, 0.45, 0.25, 0.45, 0, 3.05, 0)]],
  acopio: ['extraccion', [2.9, 1.1, 2], (t) => [T('#6fa3b4', [-1.45, t, 0], [1.45, t, 0], 1, 1, 14).scale(1, 0.55, 1).translate(0, t * 0.45, 0), lados((s) => pon(tinta(ico(0.3, 0), s > 0 ? '#bfe4f0' : '#c98a5a'), s * 0.95, 0.25, 1.35))]],
  vivienda: ['poblacion', [2.5, 1.8, 1.8], (t) => [C('#c65f35', 0.5, 0.9, 0.1, 0.55, 0.5, 0.97), lados((s) => C('#5a9c46', 0.55, 0.16, 0.2, s * 0.6 - 0.1, 1.08, 1)), T(M, [-0.7, t, -0.2], [-0.7, t + 0.5, -0.2], 0.16, 0.16, 8)], () => ventanas(2.1, 1.32, 1, 3)],
  puerto: ['obra', null, () => [T('#6b6f79', [0, 0, 0], [0, 0.22, 0], 1.65, 1.6, 20), T(O, [0, 0.2, 0], [0, 0.24, 0], 1.25, 1.25, 20), T('#6b6f79', [0, 0.22, 0], [0, 0.26, 0], 1.1, 1.1, 20), T(W, [0, 0.75, 0], [0, 2.3, 0], 0.5, 0.42, 14), T('#c65f35', [0, 2.3, 0], [0, 3.15, 0], 0.42, 0.02, 14), T('#c65f35', [0, 1.05, 0], [0, 1.25, 0], 0.5, 0.49, 14), varios(3, (i) => { const a = i * 2.094 + 0.5; return T(D, [cos(a) * 0.4, 1.1, sin(a) * 0.4], [cos(a) * 0.95, 0.25, sin(a) * 0.95], 0.08, 0.08, 5) }), T(D, [0, 0.55, 0], [0, 0.8, 0], 0.36, 0.26, 12)], () => [T('#fff', [0, 1.75, 0.38], [0, 1.75, 0.46], 0.17, 0.17, 12)]],
}
/** Las claves del catálogo que tienen modelo. */
export const EDIFICIOS = [...Object.keys(E), ...REDUCTOS]

export function modeloEdificio(clave, mat) {
  // Los talleres son reductos (`reductos.js`), no naves.
  if (REDUCTOS.includes(clave)) {
    const r = reducto(clave)
    const o = new THREE.Group()
    malla(o, r.cuerpo, mat.METAL)
    malla(o, r.azul, brillo(AZUL, 1.3), false)
    malla(o, r.calida, brillo('#ffc468', 1.4), false)
    if (r.propia) malla(o, r.propia, brillo(r.tono, 1.2), false)
    return o
  }
  const [fam, talla, rasgo, luz, tono, propio] = E[clave]
  const g = new THREE.Group()
  const t = talla ? talla[1] + 0.1 : 0
  malla(g, une(rasgo(t), talla ? nave(propio ?? FAM[fam], ...talla) : zocalo()), mat.METAL)
  if (luz) malla(g, luces(luz(t)), brillo(tono ?? '#ffc468', 1.1), false)
  return g
}
