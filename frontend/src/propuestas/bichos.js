/**
 * PROPUESTAS, para elegir y tirar. Tema 10: cuatro bichos nuevos (volador, artillero, excavador y
 * reina), y tema 18: las siete castas de Ceniza con su terreno. Miran a +x.
 */
import * as THREE from 'three'
import { brillo, ico, malla, pon, tinta } from '../game/muralla/modelos'
import { azar } from '../game/muralla/geometria'
import { B, C, cos, lados, luces, max, PI, sin, T, une, varios } from './piezas'

/** Estilos. `placa`: cómo se cubre el lomo; `n`, negro; `r`, la raya; `v`, el vientre. */
const E = {
  A: { nombre: 'Guerrero', n: '#33292a', r: '#ff8420', v: '#5a2f22', luz: '#ffb02a', placa: 'pua' },
  B: { nombre: 'Coraza', n: '#4a3328', r: '#d9b06a', v: '#7a4a34', luz: '#ffd84a', placa: 'coraza' },
  C: { nombre: 'Parásito', n: '#5c2438', r: '#e87a8a', v: '#c98a6a', luz: '#c8ff5a', placa: 'carne' },
}
const mezcla = (p, q, u) => p.map((a, i) => a + (q[i] - a) * u)

/** El lomo de una bola en (x,y,z) de radios (a,b,d), según el estilo. */
function lomo(e, x, y, z, a, b, d) {
  if (e.placa === 'pua') return varios(5, (i) => { const u = -0.7 + i * 0.35; return [T(e.r, [x + u * a, y + b * 0.8, z], [x + u * a - a * 0.25, y + b * 1.55, z], a * 0.13, 0, 4), lados((s) => T(e.r, [x + u * a, y + b * 0.6, z + s * d * 0.55], [x + u * a - a * 0.3, y + b * 1.15, z + s * d * 1.15], a * 0.11, 0, 4))] })
  if (e.placa === 'coraza') return varios(4, (i) => { const u = 0.62 - i * 0.42; return [pon(tinta(ico(1, 1), i % 2 ? e.n : '#6b4a36'), x + u * a, y + b * 0.3, z, a * 0.36, b * 0.95, d * 1.08, 0, 0, 0.35), lados((s) => T(e.r, [x + u * a + a * 0.12, y + b * 0.25, z + s * d * 0.98], [x + u * a - a * 0.2, y - b * 0.05, z + s * d * 1.3], a * 0.1, 0, 4))] })
  return varios(9, (i) => { const g = i * 2.4; const q = 0.2 + (i % 3) * 0.27; return B(i % 3 ? e.r : e.v, a * (0.2 + (i % 3) * 0.06), x + cos(g) * a * q, y + b * 0.82, z + sin(g) * d * q, 1, 0.8, 1, 1) })
}
/** Una cabeza con mandíbulas y ojos, de tamaño `k`, mirando a +x. Devuelve lo fijo y lo que luce. */
function cabeza(e, x, y, z, k) {
  const m = [T(e.n, [x - 0.5 * k, y + 0.1 * k, z], [x + 0.9 * k, y - 0.1 * k, z], 0.5 * k, 0.26 * k, 6), lados((s) => [T(e.n, [x + 0.7 * k, y - 0.25 * k, z + s * 0.2 * k], [x + 1.35 * k, y - 0.3 * k, z + s * 0.32 * k], 0.13 * k, 0.1 * k, 5), T(e.r, [x + 1.33 * k, y - 0.3 * k, z + s * 0.32 * k], [x + 1.75 * k, y - 0.4 * k, z + s * 0.04 * k], 0.1 * k, 0, 5)])]
  if (e.placa === 'pua') m.push(T(e.n, [x - 0.1 * k, y + 0.2 * k, z], [x - 1.5 * k, y + 0.95 * k, z], 0.46 * k, 0, 6), lados((s) => T(e.r, [x + 0.3 * k, y + 0.35 * k, z + 0.3 * k * s], [x - 0.9 * k, y + 0.75 * k, z + 0.25 * k * s], 0.11 * k, 0, 4)))
  if (e.placa === 'coraza') m.push(pon(tinta(ico(1, 1), '#6b4a36'), x - 0.15 * k, y + 0.2 * k, z, 0.62 * k, 0.36 * k, 0.72 * k), T(e.r, [x + 0.35 * k, y + 0.3 * k, z], [x + 1.15 * k, y + 0.95 * k, z], 0.17 * k, 0, 5))
  if (e.placa === 'carne') m.push(varios(6, (i) => { const a = -1.2 + i * 0.48; return T(e.r, [x + 0.8 * k, y - 0.25 * k + cos(a) * 0.08 * k, z + sin(a) * 0.2 * k], [x + 1.35 * k, y - 0.75 * k, z + sin(a) * 0.55 * k], 0.07 * k, 0.02 * k, 4) }))
  const ojos = e.placa === 'carne' ? 4 : e.placa === 'pua' ? 1 : 2
  return { m, l: lados((s) => varios(ojos, (i) => B('#fff', 0.1 * k, x + (0.45 - i * 0.2) * k, y + 0.24 * k + i * 0.04 * k, z + (0.3 + i * 0.05) * k * s, 1, 1, 1, 1))) }
}
/** Patas articuladas: `xs`, dónde nacen; `y`, altura; `z`, medio ancho; `k`, tamaño. */
const patas = (e, xs, y, z, k) => xs.map((x, i) => { const f = (1 - (2 * i) / max(1, xs.length - 1)) * 0.7 * k; return lados((s) => { const a = [x, y, z * s]; const b = [x + f * 0.6, y + 0.55 * k, (z + 0.8 * k) * s]; const c = [x + f * 1.4, 0, (z + 1.45 * k) * s]; return [T(e.n, a, b, 0.17 * k, 0.15 * k, 5), T(e.r, mezcla(a, b, 0.4), mezcla(a, b, 0.65), 0.18 * k, 0.18 * k, 5), B(e.n, 0.18 * k, ...b, 1, 1, 1, 0), T(e.n, b, c, 0.16 * k, 0.01, 5)] }) })

const NUEVOS = {
  volador(e) {
    const c = cabeza(e, 1.05, 2.75, 0, 0.62)
    const ala = (s) => varios(2, (i) => { const g = new THREE.Shape(); g.moveTo(0, 0); g.lineTo(0.5, 2.7 - i * 0.7); g.lineTo(-0.5, 3.1 - i * 0.8); g.lineTo(-1.2, 2.2 - i * 0.5); g.lineTo(-0.75, 0.2); return new THREE.ShapeGeometry(g).rotateX(PI / 2 - 0.42).scale(1, 1, 1).applyMatrix4(new THREE.Matrix4().makeScale(1, 1, s)).translate(0.35 - i * 0.7, 3.05, 0.2 * s) })
    return { m: [B(e.n, 0.55, 0.3, 2.8, 0, 1.25, 0.85, 0.9, 1), lomo(e, 0.3, 2.8, 0, 0.7, 0.42, 0.45), T(e.n, [-0.3, 2.75, 0], [-1.7, 2.35, 0], 0.42, 0.2, 7), T(e.r, [-0.7, 2.64, 0], [-1, 2.55, 0], 0.4, 0.36, 7), T(e.r, [-1.65, 2.36, 0], [-2.35, 1.75, 0], 0.17, 0, 5), c.m, lados((s) => varios(3, (i) => T(e.n, [0.6 - i * 0.4, 2.5, 0.3 * s], [0.75 - i * 0.55, 1.75, 0.55 * s], 0.08, 0.01, 4)), ), lados((s) => T(e.n, [0.35, 3.05, 0.2 * s], [0.78, 4.1, 2.65 * s], 0.07, 0.02, 4))], l: c.l, alas: lados(ala).flat(), color: e.r }
  },
  artillero(e) {
    const c = cabeza(e, 1.55, 1.25, 0, 0.75)
    return { m: [B(e.n, 1, 0.2, 1.2, 0, 1.35, 0.72, 1, 1), lomo(e, 0.4, 1.2, 0, 0.95, 0.65, 0.85), patas(e, [0.9, 0.1, -0.7], 1.1, 0.7, 1), c.m, B(e.v, 1, -0.95, 2.05, 0, 1.15, 1, 1.05, 2), T(e.n, [-0.7, 2.6, 0], [0.75, 4, 0], 0.55, 0.36, 8), varios(3, (i) => { const p = mezcla([-0.7, 2.6, 0], [0.75, 4, 0], 0.2 + i * 0.3); return T(e.r, p, p.map((v, j) => v + [0.14, 0.135, 0][j]), 0.58 - i * 0.05, 0.56 - i * 0.05, 8) })], l: [c.l, B('#fff', 0.34, 0.8, 4.05, 0, 1, 1, 1, 1), varios(6, (i) => { const a = i * 1.05; return B('#fff', 0.2, -1 + cos(a) * 0.75, 2.2, sin(a) * 1, 1, 1.4, 0.5, 1) })], tinte: '#58c8ff' }
  },
  excavador(e) {
    const c = cabeza(e, 1.5, 1, 0, 0.8)
    return { m: [varios(5, (i) => B(i % 2 ? e.v : e.n, 0.95 - i * 0.12, 0.8 - i * 0.85, 0.95 - i * 0.06, 0, 0.75, 0.85, 1.1, 1)), lomo(e, 0.1, 1.05, 0, 1.2, 0.65, 0.85), patas(e, [-0.3, -1.1, -1.9], 0.8, 0.6, 0.75), c.m, lados((s) => [T(e.n, [0.9, 1.1, 0.75 * s], [1.6, 1.75, 1.5 * s], 0.32, 0.3, 6), T(e.n, [1.6, 1.75, 1.5 * s], [2.45, 1, 1.35 * s], 0.32, 0.4, 6), varios(4, (i) => T(e.r, [2.45, 1 - i * 0.12, (1 + i * 0.24) * s], [3.25, 0.35, (0.85 + i * 0.32) * s], 0.17, 0, 5)), pon(tinta(ico(1, 1), e.n), 2.45, 0.95, 1.35 * s, 0.5, 0.26, 0.62)]), varios(9, (i) => { const a = i * 0.7; return pon(tinta(ico(0.4, 0), ['#a9582f', '#8a4229'][i % 2]), -2.9 + cos(a) * 1.1, 0.15, sin(a) * 1.4) })], l: c.l }
  },
  reina(e) {
    const c = cabeza(e, 2.5, 2.7, 0, 1.25)
    return { m: [B(e.n, 1.3, 1, 1.9, 0, 1.15, 0.85, 0.95, 1), lomo(e, 0.9, 1.95, 0, 1.4, 1, 1.1), T(e.n, [1.6, 2.1, 0], [2.4, 2.7, 0], 0.7, 0.6, 7), c.m, patas(e, [1.7, 0.8, -0.1], 1.7, 0.95, 1.45), varios(6, (i) => { const r = [1.35, 1.75, 1.9, 1.75, 1.35, 0.75][i]; return [B(e.v, r, -1.1 - i * 1.25, r * 0.9, 0, 0.75, 0.92, 1, 2), T(e.n, [-0.62 - i * 1.25, r * 0.95, 0], [-0.42 - i * 1.25, r * 0.95, 0], r * 0.98, r * 0.93, 12)] }), varios(7, (i) => { const a = -0.9 + i * 0.3; return T(i % 2 ? e.r : e.n, [2.1, 3.2, sin(a) * 0.6], [1 - cos(a) * 0.8, 4.3 + cos(a) * 1.2, sin(a) * 2.6], 0.17, 0, 5) }), lados((s) => [T(e.n, [1.8, 2.2, 0.9 * s], [2.9, 3, 1.8 * s], 0.24, 0.2, 5), T(e.r, [2.9, 3, 1.8 * s], [4.4, 1.7, 1.2 * s], 0.22, 0, 5)]), varios(5, (i) => B('#d9a878', 0.4, -7.4 + sin(i * 2) * 0.8, 0.4, -1.6 + i * 0.8, 0.9, 1.2, 0.9, 1))], l: [c.l, varios(5, (i) => lados((s) => B('#fff', 0.22, -1.1 - i * 1.25, [1.3, 1.6, 1.7, 1.6, 1.3][i] * 0.9, s * [1.3, 1.7, 1.85, 1.7, 1.3][i], 0.8, 1.3, 0.35, 1)))] }
  },
}
const LISTO = new Map()
export function bichoNuevo(cual, v, mat) {
  const e = E[v]
  const k = cual + v
  if (!LISTO.has(k)) LISTO.set(k, NUEVOS[cual](e))
  const d = LISTO.get(k)
  const g = new THREE.Group()
  malla(g, une(d.m), mat.METAL)
  malla(g, luces(d.l), brillo(d.tinte ?? e.luz, 2.2), false)
  for (const a of d.alas ?? []) malla(g, a, new THREE.MeshStandardMaterial({ color: d.color, transparent: true, opacity: 0.55, side: THREE.DoubleSide, roughness: 0.3, emissive: d.color, emissiveIntensity: 0.25 }), false)
  LISTO.delete(k)
  return g
}

/* ── Ceniza ── */
// En `A`, mantis de escarcha; en `B`, caparazones con hielo encima; en `C`, cristal vivo.
const FRIO = {
  A: { nombre: 'Mantis', luz: '#7df3ff', suelo: ['#4a5a6e', '#8fa6b8', '#2c3648'] },
  B: { nombre: 'Caparazón', luz: '#e9ff8a', suelo: ['#5c5a66', '#a9a8b0', '#34323e'] },
  C: { nombre: 'Cristal', luz: '#ff8af0', suelo: ['#3a3560', '#7a78b0', '#221e3c'] },
}
/** Tamaño, colores (cuerpo y escarcha) y rasgo de cada casta. */
export const CASTAS = {
  escarchado: [1, '#2E4A66', '#9CC7DE'], patinador: [0.85, '#1F6468', '#8FE3D8'], picahielo: [1.1, '#3B3766', '#ABA6E6'],
  tempano: [1.45, '#27405A', '#CDEAF6'], barrenero: [1, '#54305F', '#C096D0'], matriarca: [1.75, '#4f7890', '#EAF8FF'], espejado: [0.95, '#8B9BA6', '#DDE9EE'],
}
export function casta(cual, v) {
  const [k, n, h] = CASTAS[cual]
  const e = { n, r: h, v: n, placa: { A: 'pua', B: 'coraza', C: 'pua' }[v], luz: FRIO[v].luz }
  const m = []; const hielo = []; const l = []
  const alto = { A: 1.55, B: 0.85, C: 1.1 }[v] + (cual === 'patinador' ? 0.6 : 0)
  if (v === 'A') {
    // Mantis: tórax alzado, cabeza en triángulo y guadañas plegadas.
    m.push(T(n, [-1.5, alto * 0.75, 0], [0.1, alto, 0], 0.18, 0.4, 7), T(n, [0.05, alto, 0], [0.75, alto + 1.1, 0], 0.34, 0.22, 7), T(h, [0.3, alto + 0.45, 0], [0.45, alto + 0.68, 0], 0.31, 0.29, 7), pon(tinta(ico(1, 0), n), 0.95, alto + 1.3, 0, 0.42, 0.28, 0.52), lados((s) => [T(n, [0.5, alto + 0.6, 0.2 * s], [1.3, alto + 0.95, 0.45 * s], 0.14, 0.13, 5), T(h, [1.3, alto + 0.95, 0.45 * s], [1.85, alto - 0.1, 0.4 * s], 0.17, 0.02, 4), T(n, [0.9, alto + 1.5, 0.3 * s], [0.5, alto + 2.2, 0.75 * s], 0.05, 0.01, 4)]))
    l.push(lados((s) => B('#fff', 0.14, 1.08, alto + 1.36, 0.36 * s, 1, 1.2, 1, 1)))
  } else if (v === 'B') {
    m.push(B(n, 1, -0.2, alto, 0, 1.35, 0.6, 0.95, 1), lados((s) => [T(n, [0.9, alto, 0.45 * s], [1.6, alto, 0.8 * s], 0.18, 0.2, 5), T(h, [1.6, alto, 0.8 * s], [2.2, alto - 0.1, 0.35 * s], 0.18, 0, 5)]))
    varios(4, (i) => hielo.push(pon(tinta(ico(1, 1), i % 2 ? h : '#ffffff'), 0.65 - i * 0.5, alto + 0.3, 0, 0.4, 0.5, 0.98 - i * 0.08, 0, 0, 0.35)))
    l.push(lados((s) => varios(2, (i) => B('#fff', 0.1, 1.05 - i * 0.12, alto + 0.12 + i * 0.12, (0.25 + i * 0.12) * s, 1, 1, 1, 1))))
  } else {
    m.push(pon(tinta(ico(1, 0), n), 0, alto, 0, 1.15, 0.5, 0.7))
    varios(7, (i) => { const a = -0.9 + i * 0.3; hielo.push(T(i % 2 ? h : '#ffffff', [-0.2 + sin(i) * 0.4, alto + 0.2, sin(a) * 0.5], [-0.7 + sin(i) * 0.5, alto + 1.1 + cos(a) * 0.5, sin(a) * 1.2], 0.2, 0, 4)) }); hielo.push(T(h, [0.7, alto, 0], [1.9, alto - 0.15, 0], 0.32, 0, 4))
    l.push(B('#fff', 0.3, 0.05, alto + 0.35, 0, 1.3, 0.7, 1, 0))
  }
  m.push(patas(e, cual === 'patinador' ? [0.3, -0.7] : [0.55, -0.1, -0.8], alto * 0.95, 0.35, cual === 'patinador' ? 1.35 : 0.85))
  // El rasgo de cada una, el mismo en las tres líneas.
  const f = v === 'A' ? 1.15 : 1.4
  if (cual === 'picahielo') hielo.push(T('#ffffff', [f, alto + (v === 'A' ? 1.25 : 0.1), 0], [f + 1.9, alto + (v === 'A' ? 0.9 : 0.2), 0], 0.3, 0, 5))
  if (cual === 'tempano') varios(5, (i) => hielo.push(pon(tinta(ico(0.75, 0), ['#ffffff', h][i % 2]), -0.6 + cos(i * 1.26) * 0.5, alto + 0.95 + (i % 2) * 0.35, sin(i * 1.26) * 0.5, 1, 1.3, 1, 0, i)))
  if (cual === 'barrenero') { varios(5, (i) => m.push(T(i % 2 ? h : n, [f + i * 0.3, alto + 0.1, 0], [f + (i + 1) * 0.3, alto + 0.1, 0], 0.55 - i * 0.1, 0.45 - i * 0.1, 7))); m.push(lados((s) => pon(tinta(ico(0.5, 0), h), f, alto - 0.3, 0.95 * s, 1, 0.25, 0.8))) }
  if (cual === 'matriarca') { varios(9, (i) => { const a = -1.2 + i * 0.3; hielo.push(T(i % 2 ? h : '#ffffff', [0.1, alto + 0.6, sin(a) * 0.5], [-0.5, alto + 2.6 + cos(a) * 0.7, sin(a) * 1.8], 0.17, 0, 4)) }); varios(4, (i) => m.push(B(i % 2 ? h : n, 0.85 - i * 0.12, -1.3 - i * 0.7, 0.85, 0, 0.8, 0.9, 1, 1))) }
  if (cual === 'patinador') m.push(lados((s) => varios(2, (i) => C('#ffffff', 1, 0.06, 0.08, 0.7 - i * 1.7, 0.03, 2.3 * s))))
  return { k, n, h, cual, m, hielo, l, luz: FRIO[v].luz }
}
export function castaMalla(cual, v, mat) {
  const d = casta(cual, v)
  const g = new THREE.Group()
  const espejo = cual === 'espejado'
  malla(g, une(d.m), espejo ? new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.95, roughness: 0.12, transparent: true, opacity: 0.6, flatShading: true }) : mat.METAL)
  if (d.hielo.length) malla(g, une(d.hielo), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.08, metalness: 0.1, flatShading: true, transparent: true, opacity: v === 'C' ? 0.82 : 0.95, emissive: '#2d8fc4', emissiveIntensity: v === 'C' ? 0.4 : 0.12 }))
  malla(g, luces(d.l), brillo(d.luz, 1.8), false)
  g.scale.setScalar(d.k)
  return g
}
/** El suelo de Ceniza en la partida, su luz de noche larga y los nidos. */
export function ceniza(v) {
  return {
    suelo: FRIO[v].suelo,
    roca: { A: ['#5a6a7e', '#7488a0', '#3c4a5e', '#8fa6b8', '#5a6a7e'], B: ['#6a6872', '#86848e', '#4a4854', '#a09ea8', '#6a6872'], C: ['#4a4478', '#6a64a0', '#322c58', '#8a84c8', '#4a4478'] }[v],
    luz({ scene, sol, hemi, ren }) { const f = { A: '#6a8098', B: '#8a8894', C: '#3a3468' }[v]; scene.background = new THREE.Color(f); scene.fog = new THREE.Fog(f, 44, 100); hemi.color.set('#cfe4ff'); hemi.groundColor.set('#3a3450'); hemi.intensity = 1.5; sol.color.set({ A: '#e4f0ff', B: '#fff4e0', C: '#c8b0ff' }[v]); sol.intensity = 2.6; ren.toneMappingExposure = 1.05 },
    campo(scene, mat) {
      const R = azar(15)
      const p = varios(v === 'B' ? 9 : 15, () => [4 + R() * 24, -21 + R() * 32]).filter(([x, z]) => Math.hypot((x - 1) / 14, z / 12) > 1)
      if (v === 'B') malla(scene, une(p.map(([x, z]) => [varios(12, (i) => { const a = i * 0.524; return pon(tinta(ico(0.5, 0), ['#86848e', '#a09ea8'][i % 2]), x + cos(a) * 1.7, 0.25, z + sin(a) * 1.7) }), T('#dff2ff', [x, 0, z], [x, 0.32, z], 1.6, 1.6, 14)])), mat.METAL)
      else malla(scene, une(p.map(([x, z]) => varios(5, (i) => { const a = i * 1.26 + x; const h = 1 + R() * (v === 'C' ? 4 : 2.2); return T(['#dff2ff', '#9cc7de', '#c8b0ff'][v === 'C' ? 1 + (i % 2) : i % 2], [x + cos(a) * 0.5, 0, z + sin(a) * 0.5], [x + cos(a) * 1.3, h, z + sin(a) * 1.3], 0.42, 0.02, 5) }))), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.1, flatShading: true, emissive: v === 'C' ? '#7a5aff' : '#2d6f94', emissiveIntensity: v === 'C' ? 0.5 : 0.2 }))
      ;[['escarchado', 9, 3], ['patinador', 13, -1], ['picahielo', 10, -6], ['tempano', 15, 5], ['barrenero', 14, -9], ['matriarca', 20, -3], ['espejado', 9, 8], ['escarchado', 6, -10], ['escarchado', 17, 9], ['patinador', 19, 4]].forEach(([c, x, z]) => { const o = castaMalla(c, v, mat); o.position.set(x, 0, z); o.rotation.y = PI + Math.atan2(z, x) * 0.6; scene.add(o) })
    },
  }
}
/** Los cuatro bichos nuevos, metidos en una batalla. */
export const conNuevos = (v) => ({ campo(scene, mat) { [['volador', 6, -4.5, 0.85], ['volador', 11, 1.5, 0.85], ['volador', 9.5, -9, 0.85], ['artillero', 15.5, -5, 1.05], ['artillero', 17, 5.5, 1.05], ['excavador', 11.5, 6.5, 0.95], ['reina', 22, -1, 1.05]].forEach(([c, x, z, k]) => { const o = bichoNuevo(c, v, mat); o.position.set(x, 0, z); o.scale.setScalar(k); o.rotation.y = PI + Math.atan2(z, x) * 0.7; scene.add(o) }) } })
