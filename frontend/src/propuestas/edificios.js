/**
 * PROPUESTAS, para elegir y tirar. Tema 14: los 33 edificios del catálogo, por familias, en tres
 * líneas. Miran a +z; cada uno cabe en una celda de 3,4. El cuerpo lo pone la línea y el rasgo, el oficio.
 */
import * as THREE from 'three'
import { brillo, ico, malla, pon, tinta } from '../game/muralla/modelos'
import { COLORES } from '../game/muralla/colores'
import { B, C, cos, lados, luces, PI, sin, T, une, varios } from './piezas'

export const LINEAS = { A: 'Blindados', B: 'Contenedores', C: 'Cúpulas' }
const FAM = { energia: '#e0a33a', maquinas: '#c96a3c', dinero: '#e8c08a', obra: '#8a6242', terraformacion: '#6fb95c', extraccion: '#6fa3b4', poblacion: '#3f7fbf' }
const k = (c, f) => new THREE.Color(c).multiplyScalar(f)
const D = '#2f3138'; const M = '#a9adb6'; const O = '#d9a13a'; const W = '#efe8da'

/** El cuerpo de cada línea: ancho, alto y fondo; `c`, el color de la familia. Devuelve piezas. */
const CUERPO = {
  A: (c, w, h, d) => [C('#6b6f79', w, h, d, 0, h / 2, 0, 0, 0, 0, 0.08), C('#4a4d56', w + 0.24, 0.34, d + 0.24, 0, 0.17, 0), C(c, w + 0.1, 0.26, d + 0.1, 0, h - 0.05, 0), C('#8b8f99', w - 0.3, 0.12, d - 0.3, 0, h + 0.1, 0), lados((s) => [C('#565962', 0.24, h, 0.24, s * w / 2, h / 2, d / 2), C('#8b8f99', w * 0.26, h * 0.42, 0.08, s * w * 0.27, h * 0.5, d / 2 + 0.03)]), C(D, w * 0.2, h * 0.5, 0.08, 0, h * 0.25 + 0.1, d / 2 + 0.05)],
  B: (c, w, h, d) => { const n = Math.max(1, Math.round(h / 0.9)); const a = h / n; return [C('#4b4e57', w + 0.2, 0.16, d + 0.2, 0, 0.08, 0), varios(n, (i) => { const q = i % 2 ? W : c; const x = i % 2 ? 0.1 : -0.06; return [C(q, w, a - 0.06, d, x, a * (i + 0.5) + 0.1, 0, 0, 0, 0, 0.03), varios(7, (j) => C(k(q, 0.72), 0.07, a - 0.2, d + 0.07, x - w / 2 + 0.2 + (j * (w - 0.4)) / 6, a * (i + 0.5) + 0.1, 0))] }), C(D, 0.42, 0.62, 0.08, -w * 0.2, 0.45, d / 2 + 0.07)] },
  C: (c, w, h, d) => { const r = Math.min(w, d) / 2; const f = [w / (2 * r), 1, d / (2 * r)]; return [T('#bdb4a6', [0, 0, 0], [0, 0.26, 0], r * 1.12, r * 1.08, 20).scale(f[0], 1, f[2]), T(W, [0, 0.2, 0], [0, h * 0.55, 0], r, r, 20).scale(f[0], 1, f[2]), T(c, [0, h * 0.45, 0], [0, h * 0.58, 0], r * 1.03, r * 1.03, 20).scale(f[0], 1, f[2]), tinta(new THREE.SphereGeometry(r, 18, 7, 0, PI * 2, 0, PI / 2).scale(f[0], (h * 0.45) / r, f[2]).translate(0, h * 0.56, 0), W), T(D, [0, 0.3, r * f[2] * 0.93], [0, 0.3, r * f[2] * 1.04], 0.3, 0.3, 12)] },
}
const ventanas = (w, y, z, n = 3) => varios(n, (i) => C('#fff', 0.24, 0.2, 0.05, (i - (n - 1) / 2) * (w / n), y, z))
const engranaje = (c, x, y, z, r) => [T(c, [x, y, z], [x, y, z + 0.2], r, r, 14), varios(8, (i) => { const a = (i * PI) / 4; return C(c, r * 0.42, r * 0.42, 0.2, x + cos(a) * r, y + sin(a) * r, z + 0.1, 0, 0, a) }), T(D, [x, y, z + 0.16], [x, y, z + 0.24], r * 0.4, r * 0.4, 12)]
const tanque = (c, x, z, r, h, f = M) => [T(c, [x, 0.1, z], [x, h, z], r, r, 14), B(c, r, x, h, z, 1, 0.5, 1, 2), T(f, [x, h * 0.55, z], [x, h * 0.7, z], r * 1.04, r * 1.04, 14)]
const chimenea = (c, x, z, y, h) => [T('#7d818b', [x, y, z], [x, y + h, z], 0.2, 0.16, 10), T(c, [x, y + h * 0.72, z], [x, y + h * 0.9, z], 0.2, 0.2, 10)]
const mastil = (x, z, y, h) => T(M, [x, y, z], [x, y + h, z], 0.05, 0.03, 5)

/** Por edificio: familia, cuerpo [ancho, alto, fondo] o nada, rasgo y luces. `t`, el techo. */
const E = {
  solar: ['energia', null, () => [T(M, [0, 0, 0], [0, 1.3, 0], 0.13, 0.1), C('#4a4d56', 1.2, 0.2, 1, 0, 0.1, 0), C('#e8e4da', 3, 0.1, 1.9, 0, 1.45, 0, 0.62), varios(4, (i) => varios(3, (j) => C(j % 2 ^ i % 2 ? '#2a5a8c' : '#3a74ac', 0.66, 0.06, 0.55, -1.08 + i * 0.72, 1.5 - (j - 1) * 0.36, (j - 1) * 0.49 + 0.04, 0.62)))], () => [C('#fff', 0.2, 0.12, 0.05, 0, 0.2, 0.53)]],
  piezas: ['maquinas', [2.6, 1.5, 1.9], (t) => [engranaje(O, 0, 1.05, 1, 0.5), chimenea('#c96a3c', -0.9, -0.5, t, 1)]],
  refrigerante: ['maquinas', [1.7, 1.4, 1.8], (t) => [tanque('#bfeaff', 1.15, 0.2, 0.45, 1.9, '#4aa8d8'), tanque('#bfeaff', -1.2, 0.2, 0.4, 1.5, '#4aa8d8'), varios(6, (i) => { const a = (i * PI) / 3; return T('#dff4ff', [0, t + 0.6, 0.2], [cos(a) * 0.5, t + 0.6 + sin(a) * 0.5, 0.2], 0.06, 0.03, 4) })]],
  explosivos: ['maquinas', [2.3, 1.2, 1.8], (t) => [lados((s) => T('#d8432e', [s * 0.55, t, 0], [s * 0.55, t + 0.9, 0], 0.34, 0.34, 12)), T('#d8432e', [0, t, 0.35], [0, t + 0.75, 0.35], 0.3, 0.3, 12), T(O, [0, t + 0.3, 0.35], [0, t + 0.45, 0.35], 0.31, 0.31, 12), varios(5, (i) => C(i % 2 ? O : D, 0.36, 0.3, 0.06, -0.72 + i * 0.36, 0.5, 1.02))]],
  opticas: ['maquinas', [2.1, 1.3, 1.8], (t) => [T(D, [0, t, 0], [0.55, t + 0.95, 0.5], 0.36, 0.5, 14), T(O, [0.5, t + 0.87, 0.46], [0.6, t + 1.03, 0.54], 0.54, 0.54, 14)], (t) => [T('#fff', [0.6, t + 1.03, 0.54], [0.62, t + 1.06, 0.56], 0.42, 0.42, 14)], '#7df0ff'],
  hidraulica: ['maquinas', [2.3, 1.1, 1.8], (t) => [lados((s) => [T(D, [s * 0.6, t, 0], [s * 0.6, t + 0.6, 0], 0.28, 0.28, 12), T('#d3d6db', [s * 0.6, t + 0.6, 0], [s * 0.6, t + 1.2 + s * 0.2, 0], 0.15, 0.15, 10), C(O, 0.6, 0.2, 0.6, s * 0.6, t + 1.3 + s * 0.2, 0)]), T('#4f7f86', [-1.3, 0.4, 0.95], [1.3, 0.4, 0.95], 0.12)]],
  remaches: ['maquinas', [2.4, 1.4, 1.8], (t) => [chimenea('#c96a3c', 0.8, -0.4, t, 1.2), chimenea('#c96a3c', 0.3, -0.4, t, 0.9), varios(3, (i) => B('#d3d6db', 0.17, -0.6 + i * 0.35, t + 0.18, 0.4, 1, 0.7, 1, 1)), C(D, 1, 0.8, 0.1, 0, 0.5, 0.95)], () => [C('#fff', 0.8, 0.55, 0.06, 0, 0.42, 1.02)], '#ff7a2a'],
  banco: ['dinero', [2.5, 1.5, 1.9], (t) => [T(O, [0, t * 0.55, 0.95], [0, t * 0.55, 1.12], 0.62, 0.62, 20), T('#8a6242', [0, t * 0.55, 1.1], [0, t * 0.55, 1.17], 0.42, 0.42, 20), varios(4, (i) => { const a = i * PI / 2 + 0.4; return T('#d3d6db', [0, t * 0.55, 1.2], [cos(a) * 0.36, t * 0.55 + sin(a) * 0.36, 1.2], 0.05, 0.05, 5) }), varios(3, (i) => T('#f2c84a', [0.4 - i * 0.4, t + 0.1, -0.2], [0.4 - i * 0.4, t + 0.25 + i * 0.16, -0.2], 0.24, 0.24, 12))]],
  recolector: ['dinero', [1.8, 1, 1.5], (t) => [T(M, [0, t, 0], [0, t + 1.3, 0], 0.09), pon(tinta(new THREE.SphereGeometry(0.8, 16, 6, 0, PI * 2, 0, 1.05), W), 0, t + 2.05, 0.3, 1, -1, 1, 2.6 + PI, 0, 0), T('#f2c84a', [1.2, 0.1, 0.5], [1.2, 0.55, 0.5], 0.33, 0.33, 12), T('#f2c84a', [1.2, 0.6, 0.5], [1.2, 0.8, 0.5], 0.33, 0.33, 12)], (t) => [B('#fff', 0.13, 0, t + 1.65, 0.75, 1, 1, 1, 1)], '#ffd070'],
  almacen: ['dinero', null, () => [C('#4a4d56', 2.8, 0.25, 2.1, 0, 0.12, 0), varios(3, (i) => [tanque(i % 2 ? W : '#e8c08a', -0.92 + i * 0.92, 0, 0.45, 2 + (i % 2) * 0.4, O)]), varios(3, (i) => T('#f2c84a', [-0.92 + i * 0.92, 1, 0.42], [-0.92 + i * 0.92, 1, 0.52], 0.2, 0.2, 12))]],
  grua: ['obra', [1.4, 0.7, 1.4], (t) => [lados((s) => lados((r) => T(O, [0.28 * s, t, 0.28 * r], [0.22 * s, t + 2.6, 0.22 * r], 0.06, 0.05, 4))), varios(5, (i) => T('#b98a34', [-0.26, t + i * 0.5, 0.26], [0.26, t + (i + 1) * 0.5, 0.26], 0.04, 0.04, 4)), C(O, 3, 0.2, 0.26, 0.5, t + 2.7, 0), C('#4a4d56', 0.55, 0.45, 0.45, -0.85, t + 2.5, 0), T(D, [1.6, t + 2.6, 0], [1.6, t + 1.5, 0], 0.025), C(M, 0.36, 0.3, 0.36, 1.6, t + 1.35, 0), C(W, 0.42, 0.45, 0.42, 0.1, t + 2.35, 0.3)]],
  depuradora: ['obra', null, () => [C('#8c7f73', 2.9, 0.4, 2.2, 0, 0.2, 0), lados((s) => [T('#b3a596', [s * 0.72, 0.3, 0.2], [s * 0.72, 0.65, 0.2], 0.66, 0.66, 18), T('#4aa8c8', [s * 0.72, 0.6, 0.2], [s * 0.72, 0.67, 0.2], 0.56, 0.56, 18), C(M, 1.2, 0.08, 0.13, s * 0.72, 0.78, 0.2, 0, s * 0.5)]), C(W, 0.9, 1, 0.6, 0, 0.8, -0.85), T('#4f7f86', [-1.2, 0.9, -0.8], [1.2, 0.9, -0.8], 0.1)]],
  cochera: ['maquinas', [2.9, 1.5, 2], (t) => [C(D, 1.7, 1.15, 0.1, 0, 0.62, 1), varios(4, (i) => C(M, 1.6, 0.08, 0.05, 0, 1.12 - i * 0.12, 1.06)), C(O, 1.9, 0.13, 0.14, 0, 1.26, 1.05), C('#c96a3c', 0.8, 0.4, 0.5, 0, 0.35, 1.25), lados((s) => T(D, [0.3 * s, 0.15, 1.1], [0.3 * s, 0.15, 1.5], 0.16, 0.16, 8))], () => lados((s) => C('#fff', 0.13, 0.1, 0.04, 0.2 * s, 0.4, 1.52))],
  bunker: ['obra', null, () => [T('#8c7f73', [0, 0, 0], [0, 0.95, 0], 1.6, 1.15, 8), T('#6d6259', [0, 0.95, 0], [0, 1.25, 0], 1.2, 1.05, 8), C(D, 1.4, 0.2, 0.14, 0, 0.72, 1.18), T(D, [0, 0.72, 1.1], [0, 0.72, 1.75], 0.08, 0.08), varios(5, (i) => B('#b98a4a', 0.26, -0.9 + i * 0.45, 0.16, 1.62, 1.1, 0.65, 0.7, 1))]],
  arsenal: ['obra', [2.4, 1.3, 1.9], (t) => [varios(3, (i) => [T('#4f5a3a', [-0.6 + i * 0.6, t, 0.1], [-0.6 + i * 0.6, t + 0.75, 0.1], 0.2, 0.2, 10), T('#d8432e', [-0.6 + i * 0.6, t + 0.75, 0.1], [-0.6 + i * 0.6, t + 1.15, 0.1], 0.2, 0.01, 10)]), lados((s) => C('#4f5a3a', 0.6, 0.42, 0.5, s * 0.75, 0.22, 1.25))]],
  vigia: ['obra', null, () => [lados((s) => lados((r) => T('#8a6242', [0.72 * s, 0, 0.6 * r], [0.4 * s, 2.5, 0.36 * r], 0.09, 0.08, 5))), varios(3, (i) => T('#6d4a30', [-0.65 + i * 0.09, i * 0.8 + 0.2, 0.55 - i * 0.07], [0.6 - i * 0.09, i * 0.8 + 0.9, 0.55 - i * 0.07], 0.045, 0.045, 4)), C('#6b6f79', 1.3, 0.75, 1.15, 0, 2.8, 0), C('#c96a3c', 1.6, 0.16, 1.45, 0, 3.25, 0), mastil(0.5, -0.4, 3.3, 0.9)], () => [C('#fff', 0.9, 0.3, 0.05, 0, 2.85, 0.59)]],
  cargas: ['obra', null, () => [C('#4a4d56', 2.6, 0.25, 2, 0, 0.12, 0), tanque('#4f5a3a', -0.55, 0, 0.6, 1.9, O), tanque('#4f5a3a', 0.75, 0.1, 0.5, 1.4, O), varios(4, (i) => C(i % 2 ? O : D, 0.65, 0.2, 0.05, -0.97 + i * 0.65, 0.35, 1.02))]],
  bateria: ['obra', null, () => [T('#6b6f79', [0, 0, 0], [0, 0.5, 0], 1.4, 1.25, 10), C('#8b8f99', 1.3, 0.75, 1.1, -0.1, 0.9, 0), lados((s) => T(D, [0.2, 1.05, 0.25 * s], [1.75, 1.85, 0.25 * s + 0.4], 0.16, 0.13, 9)), C('#c96a3c', 0.9, 0.12, 1.12, -0.2, 1.3, 0), varios(3, (i) => T('#d9a441', [-1.15, 0.5, 0.4 + i * 0.25], [-1.15, 0.95, 0.4 + i * 0.25], 0.09, 0.05, 7))]],
  calefactor: ['terraformacion', [1.9, 1, 1.8], (t) => [T('#6b6f79', [0, t, 0], [0, t + 1.3, 0], 0.72, 0.5, 12), varios(3, (i) => T(D, [0, t + 0.2 + i * 0.35, 0], [0, t + 0.3 + i * 0.35, 0], 0.78 - i * 0.05, 0.78 - i * 0.05, 12))], (t) => [T('#fff', [0, t + 1.3, 0], [0, t + 1.33, 0], 0.42, 0.42, 12), varios(3, (i) => B('#fff', 0.24 - i * 0.06, (i % 2) * 0.12, t + 1.5 + i * 0.28, 0, 1, 1.4, 1, 1))], '#ff7a2a'],
  extractor: ['terraformacion', [2, 0.9, 1.8], (t) => [lados((s) => [T('#7d818b', [s * 0.5, t, -0.1], [s * 0.5, t + 1.5, -0.1], 0.32, 0.26, 12), T('#6fb95c', [s * 0.5, t + 1.1, -0.1], [s * 0.5, t + 1.3, -0.1], 0.32, 0.31, 12), varios(3, (i) => B('#f1ece2', 0.27 + i * 0.05, s * 0.5 + i * 0.16, t + 1.75 + i * 0.36, -0.1, 1, 1, 1, 1))])]],
  perforadora: ['extraccion', null, () => [C('#4a4d56', 2.3, 0.25, 2.1, 0, 0.12, 0), lados((s) => lados((r) => T('#6fa3b4', [0.95 * s, 0.2, 0.8 * r], [0.16 * s, 3, 0.16 * r], 0.09, 0.07, 5))), C(O, 0.75, 0.5, 0.75, 0, 1.8, 0), T('#d3d6db', [0, 1.6, 0], [0, 0.7, 0], 0.16, 0.16, 8), varios(4, (i) => T(i % 2 ? M : '#6b6f79', [0, 0.8 - i * 0.16, 0], [0, 0.64 - i * 0.16, 0], 0.42 - i * 0.1, 0.32 - i * 0.1, 8)), C(O, 0.45, 0.25, 0.45, 0, 3.05, 0)]],
  acopio: ['extraccion', [2.9, 1.1, 2], (t) => [T('#6fa3b4', [-1.45, t, 0], [1.45, t, 0], 1, 1, 14).scale(1, 0.55, 1).translate(0, t * 0.45, 0), lados((s) => pon(tinta(ico(0.3, 0), s > 0 ? '#bfe4f0' : '#c98a5a'), s * 0.95, 0.25, 1.35))]],
  condensador: ['terraformacion', [1.9, 0.8, 1.7], (t) => [T('#cfe6ea', [0, t, 0], [0, t + 0.6, 0], 0.85, 0.6, 14), T('#cfe6ea', [0, t + 0.6, 0], [0, t + 1.3, 0], 0.6, 0.78, 14), T('#4aa8c8', [0, t + 1.26, 0], [0, t + 1.33, 0], 0.68, 0.68, 14), varios(3, (i) => B('#4aa8c8', 0.12, 0.95, 0.75 - i * 0.24, 0.7, 1, 1.4, 1, 1))]],
  invernadero: ['terraformacion', null, () => [C('#8c7f73', 3, 0.3, 2, 0, 0.15, 0), varios(5, (i) => B(i % 2 ? '#7fb84e' : '#3f8040', 0.36, -1.05 + i * 0.52, 0.55, 0.2, 1, 1.1, 1.3, 1)), varios(5, (i) => varios(6, (j) => { const a = (j * PI) / 6; const b = ((j + 1) * PI) / 6; const x = -1.4 + i * 0.7; return T(W, [x, 0.3 + sin(a) * 1.25, cos(a) * 0.95], [x, 0.3 + sin(b) * 1.25, cos(b) * 0.95], 0.05, 0.05, 4) })), varios(5, (j) => { const a = ((j + 1) * PI) / 6; return T(W, [-1.4, 0.3 + sin(a) * 1.25, cos(a) * 0.95], [1.4, 0.3 + sin(a) * 1.25, cos(a) * 0.95], 0.035, 0.035, 4) })]],
  vivienda: ['poblacion', [2.5, 1.8, 1.8], (t) => [C('#c65f35', 0.5, 0.9, 0.1, 0.55, 0.5, 0.97), lados((s) => C('#5a9c46', 0.55, 0.16, 0.2, s * 0.6 - 0.1, 1.08, 1)), T(M, [-0.7, t, -0.2], [-0.7, t + 0.5, -0.2], 0.16, 0.16, 8)], () => ventanas(2.1, 1.32, 1, 3)],
  huerto_exterior: ['poblacion', null, () => [C('#6d4a30', 3, 0.18, 2.3, 0, 0.09, 0), varios(4, (j) => [C('#8a5a3a', 2.8, 0.14, 0.32, 0, 0.22, -0.82 + j * 0.55), varios(7, (i) => B(['#5a9c46', '#7fb84e', '#d9833a'][(i + j) % 3], 0.18, -1.2 + i * 0.4, 0.42, -0.82 + j * 0.55, 1, 1.2, 1, 1))]), lados((s) => varios(3, (i) => T('#b08256', [s * 1.52, 0, -1 + i], [s * 1.52, 0.6, -1 + i], 0.05))), T('#b08256', [1.05, 0, -0.9], [1.05, 1.3, -0.9], 0.05), T('#b08256', [0.65, 0.95, -0.9], [1.45, 0.95, -0.9], 0.045), B('#d9b06a', 0.2, 1.05, 1.4, -0.9, 1, 1, 1, 1)]],
  puerto: ['obra', null, () => [T('#6b6f79', [0, 0, 0], [0, 0.22, 0], 1.65, 1.6, 20), T(O, [0, 0.2, 0], [0, 0.24, 0], 1.25, 1.25, 20), T('#6b6f79', [0, 0.22, 0], [0, 0.26, 0], 1.1, 1.1, 20), T(W, [0, 0.75, 0], [0, 2.3, 0], 0.5, 0.42, 14), T('#c65f35', [0, 2.3, 0], [0, 3.15, 0], 0.42, 0.02, 14), T('#c65f35', [0, 1.05, 0], [0, 1.25, 0], 0.5, 0.49, 14), varios(3, (i) => { const a = i * 2.094 + 0.5; return T(D, [cos(a) * 0.4, 1.1, sin(a) * 0.4], [cos(a) * 0.95, 0.25, sin(a) * 0.95], 0.08, 0.08, 5) }), T(D, [0, 0.55, 0], [0, 0.8, 0], 0.36, 0.26, 12)], () => [T('#fff', [0, 1.75, 0.38], [0, 1.75, 0.46], 0.17, 0.17, 12)]],
}
// Los talleres: la misma nave con el color de su autómata y su pieza en el tejado.
const PIEZA = {
  raso: (c, t) => [B(c, 0.4, 0, t + 0.25, 0, 1.1, 0.7, 1, 1), T(D, [0, t + 0.3, 0.2], [0.2, t + 0.5, 1.35], 0.12, 0.1)],
  cryo: (c, t) => lados((s) => [T(c, [s * 0.32, t + 0.3, -0.6], [s * 0.32, t + 0.3, 0.6], 0.27, 0.27, 12), T(D, [s * 0.32, t + 0.3, 0.55], [s * 0.32, t + 0.3, 0.7], 0.3, 0.3, 12)]),
  mortero: (c, t) => [T(D, [0, t, -0.3], [0, t + 1.1, 0.5], 0.4, 0.34, 12), T(c, [0, t + 0.95, 0.39], [0, t + 1.15, 0.54], 0.42, 0.42, 12)],
  zumbador: (c, t) => [B(W, 0.3, 0, t + 0.6, 0, 1.2, 0.6, 1, 1), lados((s) => lados((r) => [T(D, [0, t + 0.62, 0], [s * 0.65, t + 0.7, r * 0.5], 0.05), T(c, [s * 0.65, t + 0.7, r * 0.5], [s * 0.65, t + 0.75, r * 0.5], 0.36, 0.36, 14)]))],
  rodillo: (c, t) => [T('#8b909b', [-0.8, t + 0.5, 0], [0.8, t + 0.5, 0], 0.42, 0.42, 12), varios(5, (j) => varios(7, (i) => { const a = i * 0.9 + j * 0.4; const x = -0.64 + j * 0.32; return T(c, [x, t + 0.5 + sin(a) * 0.38, cos(a) * 0.38], [x, t + 0.5 + sin(a) * 0.68, cos(a) * 0.68], 0.09, 0.01, 4) }))],
  remachadora: (c, t) => [T(D, [-0.4, t, 0], [-0.4, t + 0.3, 0], 0.3, 0.25), T(W, [-0.4, t + 0.25, 0], [0.1, t + 1.05, 0], 0.13, 0.11), B(c, 0.2, 0.1, t + 1.05, 0, 1, 1, 1, 1), T(D, [0.1, t + 1.05, 0], [0.85, t + 0.6, 0], 0.11, 0.09), C(c, 0.32, 0.3, 0.3, 0.88, t + 0.55, 0)],
}
for (const r of Object.keys(PIEZA)) E[r] = ['maquinas', [2.5, 1.25, 1.9], (t) => [PIEZA[r](COLORES[r], t), C(D, 1.1, 0.8, 0.1, 0, 0.45, 0.98), C(COLORES[r], 1.3, 0.13, 0.14, 0, 0.93, 1.02)], null, null, COLORES[r]]

/** El orden de la lámina: por familias. */
export const FILAS = [
  ['solar', 'banco', 'recolector', 'almacen', 'perforadora', 'acopio', 'vivienda', 'huerto_exterior'],
  ['raso', 'cryo', 'mortero', 'zumbador', 'rodillo', 'remachadora', 'cochera', 'piezas'],
  ['refrigerante', 'explosivos', 'opticas', 'hidraulica', 'remaches', 'calefactor', 'extractor', 'condensador', 'invernadero'],
  ['grua', 'depuradora', 'bunker', 'arsenal', 'vigia', 'cargas', 'bateria', 'puerto'],
]
export function edificio(cual, v, mat) {
  const [fam, talla, rasgo, luz, tono, propio] = E[cual]
  const c = propio ?? FAM[fam]
  const g = new THREE.Group()
  const t = talla ? talla[1] + (v === 'A' ? 0.1 : v === 'B' ? 0.08 : 0) : 0
  const piezas = [rasgo(t)]
  if (talla) piezas.push(CUERPO[v](c, ...talla))
  // Los que no llevan cuerpo toman de la línea el zócalo.
  else if (v === 'A') piezas.push(C('#4a4d56', 3.1, 0.12, 2.4, 0, 0.05, 0), lados((s) => lados((r) => C('#8b8f99', 0.3, 0.3, 0.3, 1.45 * s, 0.15, 1.1 * r))))
  else if (v === 'B') piezas.push(C('#4b4e57', 3.1, 0.12, 2.4, 0, 0.05, 0), C(c, 0.62, 0.55, 0.5, 1.25, 0.33, 1.05), varios(3, (i) => C(k(c, 0.72), 0.05, 0.45, 0.54, 1.05 + i * 0.2, 0.33, 1.05)))
  else piezas.push(T('#bdb4a6', [0, 0, 0], [0, 0.13, 0], 1.7, 1.65, 24), T(c, [0, 0.05, 0], [0, 0.15, 0], 1.5, 1.5, 24))
  malla(g, une(piezas), mat.METAL)
  if (luz) malla(g, luces(luz(t)), brillo(tono ?? '#ffc468', 1.1), false)
  if (cual === 'invernadero') malla(g, new THREE.CylinderGeometry(0.94, 0.94, 2.8, 16, 1, true, 0, PI).rotateZ(PI / 2).rotateX(0).scale(1, 1.3, 1).translate(0, 0.3, 0), new THREE.MeshStandardMaterial({ color: '#bff0ea', transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false }), false)
  return g
}
