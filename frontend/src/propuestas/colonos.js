/** PROPUESTAS, para elegir y tirar. Tema 19: los colonos, para el hito de salir de la muralla. Miran a +x. */
import * as THREE from 'three'
import { brillo, malla } from '../game/muralla/modelos'
import { B, C, cos, lados, luces, PI, sin, T, une, varios } from './piezas'

const PIEL = ['#f0c8a0', '#8a5638', '#c98a5c', '#5c3826', '#e0ac80', '#a86a44']
const PELO = ['#2a1a14', '#a8512f', '#d9b06a', '#1c1410', '#8f959e', '#5a3a28']
/** Seis: agrónomo, mecánica, médico, exploradora, un crío y una abuela. `t`, estatura. */
const GENTE = [['agro', 1, '#5a9c46'], ['taller', 1.05, '#d9833a'], ['medico', 1.02, '#e8e4dc'], ['explora', 1, '#4f7f86'], ['crio', 0.66, '#ffc53d'], ['abuela', 0.92, '#a8628a']]

function persona(v, i, saluda) {
  const [rol, t, c] = GENTE[i]
  const osc = new THREE.Color(c).multiplyScalar(0.62)
  const p = PIEL[i]; const m = []; const l = []; const cristal = []
  const traje = v === 'A' ? '#ece6da' : c
  // Piernas y botas.
  lados((s) => m.push(T(v === 'B' ? '#4a4038' : traje, [0, 0.95, 0.16 * s], [0.03 * s, 0.2, 0.19 * s], 0.15, 0.13, 8), C('#33292a', 0.36, 0.2, 0.22, 0.06 + 0.03 * s, 0.1, 0.19 * s, 0, 0, 0, 0.06)))
  // Cuerpo y brazos; uno saluda.
  m.push(T(traje, [0, 0.9, 0], [0, 1.6, 0], v === 'C' ? 0.34 : 0.27, v === 'C' ? 0.2 : 0.29, 9), T(v === 'A' ? c : osc, [0, 0.92, 0], [0, 1.02, 0], v === 'C' ? 0.35 : 0.29, v === 'C' ? 0.34 : 0.29, 9))
  lados((s) => { const alto = saluda && s > 0; const k = alto ? [0.05, 1.85, 0.62] : [0.08, 1.18, 0.42 * s]; const h = alto ? [0.12, 2.3, 0.5] : [0.3, 0.95, 0.38 * s]; m.push(T(traje, [0, 1.54, 0.28 * s], k, 0.11, 0.1, 7), T(v === 'B' ? p : traje, k, h, 0.095, 0.08, 7), B(v === 'A' ? c : p, 0.1, ...h, 1, 1, 1, 1), B(v === 'A' ? c : traje, 0.14, 0, 1.54, 0.27 * s, 1, 1, 1, 1)) })
  // Cabeza, pelo y cara.
  m.push(T(p, [0, 1.58, 0], [0, 1.72, 0], 0.09), B(p, 0.23, 0, 1.9, 0, 1, 1.08, 0.95, 2), B(i === 5 ? '#d8d4cc' : PELO[i], 0.245, -0.05, 1.97, 0, 1, 0.95, 1, 1), lados((s) => B('#1c1410', 0.032, 0.215, 1.9, 0.085 * s, 1, 1.3, 1, 1)))
  if (i === 1 || i === 3) m.push(B(PELO[i], 0.13, -0.26, 1.98, 0, 1, 1.4, 1, 1))
  if (i === 5) m.push(B('#d8d4cc', 0.13, -0.08, 2.24, 0, 1, 1, 1, 1))
  if (v === 'A') {
    // Traje presurizado con el casco bajo el brazo o puesto: el aire ya se respira.
    m.push(T(c, [0, 1.6, 0], [0, 1.7, 0], 0.26, 0.24, 12), C('#8f959e', 0.24, 0.6, 0.44, -0.33, 1.32, 0, 0, 0, 0, 0.07), lados((s) => T('#d9d5cb', [-0.33, 1.05, 0.14 * s], [-0.33, 1.6, 0.14 * s], 0.09)), C(c, 0.05, 0.2, 0.3, 0.27, 1.38, 0))
    if (i % 2) cristal.push(B('#fff', 0.36, 0, 1.94, 0, 1, 1, 1, 3)); else m.push(B('#f6f0e4', 0.27, 0.12, 1.12, -0.52, 1, 1, 1, 2), B(c, 0.2, 0.26, 1.14, -0.56, 1, 0.8, 0.9, 2))
    l.push(C('#fff', 0.03, 0.06, 0.1, 0.3, 1.38, 0.08))
  } else if (v === 'B') {
    // Pioneros: chaleco, botas altas, gorra o sombrero y la herramienta de su oficio.
    m.push(C(osc, 0.36, 0.55, 0.52, 0.02, 1.32, 0, 0, 0, 0, 0.1), C('#d9b06a', 0.38, 0.09, 0.54, 0.02, 1.02, 0), lados((s) => C('#8a6242', 0.08, 0.14, 0.13, 0.22, 1.18, 0.13 * s)), T('#c65f35', [0, 1.56, 0], [0, 1.7, 0], 0.17, 0.13, 8))
    if (i % 2 === 0) m.push(T('#b98a4a', [0, 2.06, 0], [0, 2.1, 0], 0.43, 0.42, 14), T('#b98a4a', [0, 2.08, 0], [0, 2.28, 0], 0.24, 0.2, 10), T('#6d3f26', [0, 2.09, 0], [0, 2.14, 0], 0.245, 0.24, 10)); else m.push(B(c, 0.26, -0.02, 2.04, 0, 1, 0.75, 1, 1), C(c, 0.26, 0.04, 0.32, 0.26, 2, 0))
  } else {
    // Futuro verde: túnicas largas con capa y cenefa, y una planta en las manos.
    m.push(T(c, [0, 0.32, 0], [0, 1.1, 0], 0.46, 0.31, 10), T('#f6e7d4', [0, 0.32, 0], [0, 0.42, 0], 0.475, 0.465, 10), T('#f6e7d4', [-0.02, 1.36, 0], [0, 1.68, 0], 0.4, 0.17, 10), varios(5, (k) => T(osc, [-0.22, 1.55, -0.22 + k * 0.11], [-0.42, 0.45, -0.34 + k * 0.17], 0.09, 0.1, 5)), T('#e0a33a', [0, 2.08, 0], [0, 2.12, 0], 0.235, 0.235, 12))
    l.push(B('#fff', 0.05, 0.24, 2.1, 0, 1, 1, 1, 1))
  }
  const mano = [0.3, 0.95, -0.38]
  if (rol === 'agro') m.push(T('#c65f35', [0.4, 1, 0], [0.4, 1.2, 0], 0.13, 0.17, 9), varios(5, (k) => T('#5a9c46', [0.4, 1.2, 0], [0.4 + cos(k * 1.26) * 0.2, 1.55, sin(k * 1.26) * 0.2], 0.05, 0.02, 4)))
  if (rol === 'taller') m.push(T('#8f959e', mano, [0.55, 0.3, -0.4], 0.045), B('#8f959e', 0.12, 0.57, 0.27, -0.4, 1, 0.5, 1, 0))
  if (rol === 'medico') m.push(C('#f6f0e4', 0.42, 0.3, 0.17, 0.3, 0.72, -0.4), C('#d8432e', 0.06, 0.18, 0.18, 0.3, 0.72, -0.4), C('#d8432e', 0.18, 0.06, 0.18, 0.3, 0.72, -0.4))
  if (rol === 'explora') m.push(T('#8a6242', [0.38, 0, -0.45], [0.32, 1.9, -0.42], 0.035), C('#ff8a4c', 0.04, 0.3, 0.44, 0.33, 1.72, -0.2))
  if (rol === 'crio') m.push(B('#ff6a4a', 0.27, 0.55, 2.65, 0.62, 1, 1.15, 1, 2), T('#f6e7d4', [0.12, 2.3, 0.5], [0.53, 2.38, 0.62], 0.012, 0.012, 4))
  if (rol === 'abuela') m.push(T('#6d3f26', [0.36, 0, -0.42], [0.31, 0.98, -0.38], 0.035))
  return { t, m, l, cristal }
}
export function colono(v, i, mat, saluda = false) {
  const d = persona(v, i, saluda)
  const g = new THREE.Group()
  malla(g, une(d.m), mat.VC)
  if (d.l.length) malla(g, luces(d.l), brillo('#7df0ff', 1.6), false)
  if (d.cristal.length) malla(g, luces(d.cristal), new THREE.MeshStandardMaterial({ color: '#bfeaff', transparent: true, opacity: 0.26, roughness: 0.05, depthWrite: false }), false)
  g.scale.setScalar(d.t)
  return g
}
/** El hito: salen por el portón a la celda ya verde. */
export const salida = (v) => ({ cierre(scene, mat) {
  const g = new THREE.Group(); scene.add(g); g.visible = false
  varios(26, (k) => { const o = colono(v, k % 6, mat, k % 3 === 0); const f = k / 26; o.position.set(-10.5 + f * 15, 0, sin(k * 2.4) * (1.2 + f * 4)); o.rotation.y = sin(k * 1.7) * 0.6 - 0.5; o.scale.multiplyScalar(1.05); g.add(o) })
  return () => { g.visible = true }
} })
