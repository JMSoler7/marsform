/**
 * PROPUESTAS, para elegir y tirar. Temas 6 a 9: efectos, campo, colonia (y el momento de cerrar) y
 * luz. Cada función devuelve lo que cambia en `crearEscena`.
 */
import * as THREE from 'three'
import { brillo, ico, malla, pon, tinta } from '../game/muralla/modelos'
import { azar, dentro, P } from '../game/muralla/geometria'
import { B, C, cos, hypot, lados, luces, max, min, PI, sin, T, une, varios } from './piezas'

const claro = (c, o = 0.6, suma = false) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, side: THREE.DoubleSide, blending: suma ? THREE.AdditiveBlending : THREE.NormalBlending })
const plano = (p, g, m, x, y, z, orden = 3) => { const o = malla(p, g, m, false); o.position.set(x, y, z); o.renderOrder = orden; return o }
/** Una mancha de borde irregular, tumbada. */
function mancha(r, semilla, picos = 14, k = 0.45) {
  const R = azar(semilla)
  const s = new THREE.Shape()
  for (let i = 0; i <= picos; i++) { const a = (i / picos) * PI * 2; const q = i === picos ? 1 : 1 - k * R(); s[i ? 'lineTo' : 'moveTo'](cos(a) * r * (i === picos || !i ? 1 - k / 2 : q), sin(a) * r * (i === picos || !i ? 1 - k / 2 : q)) }
  return new THREE.ShapeGeometry(s).rotateX(-PI / 2)
}
/** Una estrella de cómic, de pie. */
function estrella(r, n, dentro) {
  const s = new THREE.Shape()
  for (let i = 0; i <= n * 2; i++) { const a = (i / (n * 2)) * PI * 2; const q = i % 2 ? r * dentro : r * (i % 4 ? 1 : 0.8); s[i ? 'lineTo' : 'moveTo'](cos(a) * q, sin(a) * q) }
  return new THREE.ShapeGeometry(s)
}
const EXPLOTA = [7, 0, -2]
const HIELA = [2.5, 0, 6.5]
const SANGRA = [[13, -1], [11, 3.5], [15.5, 3], [9.5, -6]]
const BOCA = [-9.6, 4.6, -1.2]

/** Más gore, sobre el cine bélico: charcos, bichos partidos, patas sueltas, chorros y el muro salpicado. */
export function gore(scene, mat) {
  const R = azar(41)
  const rr = (a, b) => a + R() * (b - a)
  const humedo = (c, o = 0.94) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.12, metalness: 0.1, transparent: true, opacity: o, depthWrite: false, side: THREE.DoubleSide })
  const oscuro = humedo('#5d7a0c'); const vivo = humedo('#a9d11c'); const carne = humedo('#c2481f')
  // Charco de dos tonos con regueros en estrella y gotas alrededor.
  const charco = (x, z, r, i) => {
    plano(scene, mancha(r, i + 60, 26, 0.55), oscuro, x, 0.25 + i * 0.004, z, 4)
    plano(scene, mancha(r * 0.62, i + 90, 18, 0.5), vivo, x + 0.1, 0.29 + i * 0.004, z, 5)
    plano(scene, mancha(r * 0.3, i + 120, 12, 0.5), carne, x - 0.15, 0.33 + i * 0.004, z + 0.1, 6)
    varios(9, (k) => { const a = rr(0, 6.3); const d = r * rr(1, 1.9); const o = plano(scene, mancha(rr(0.12, 0.4), k + i * 11, 9, 0.4), k % 3 ? oscuro : vivo, x + cos(a) * d, 0.27, z + sin(a) * d, 4); o.scale.set(1.9, 1, 0.7); o.rotation.y = -a })
  }
  const sitios = [[12.6, -1.2, 2.5], [10.2, 3.2, 1.9], [15.6, 3.4, 2.3], [9.2, -6.8, 1.8], [16.8, -4.6, 1.8], [13.4, 7.6, 1.6], [6.4, 1.6, 1.3]]
  sitios.forEach(([x, z, r], i) => charco(x, z, r, i))
  const pata = (x, z, a, l) => { const m = [x + cos(a) * l * 0.5, 0.95, z + sin(a) * l * 0.5]; const f = [x + cos(a + 0.35) * l, 0.22, z + sin(a + 0.35) * l]; return [T('#a9d11c', [x, 0.35, z], [x + cos(a) * 0.16, 0.42, z + sin(a) * 0.16], 0.17, 0.15, 6), T('#241d1f', [x, 0.35, z], m, 0.15, 0.12, 5), T('#e0731f', [m[0] - 0.05, m[1] - 0.05, m[2]], [m[0] + 0.05, m[1] + 0.05, m[2]], 0.15, 0.15, 5), T('#241d1f', m, f, 0.12, 0.02, 5)] }
  // Medio bicho: el caparazón abierto, la carne y las tripas que se le salen.
  const medio = (x, z, a, k) => { const p = (d, l) => [x + cos(a) * d * k - sin(a) * l * k, z + sin(a) * d * k + cos(a) * l * k]; const [cx, cz] = p(-0.55, 0); const [bx, bz] = p(0.12, 0)
    return [B('#241d1f', 0.78 * k, cx, 0.6 * k, cz, 1.25, 0.72, 0.95, 1), B('#e0731f', 0.5 * k, cx, 0.95 * k, cz, 1.2, 0.5, 0.35, 1), B('#c2481f', 0.56 * k, bx, 0.56 * k, bz, 0.5, 0.85, 1, 1), B('#e8a05a', 0.34 * k, ...[p(0.36, 0.08)].flatMap(([u, w]) => [u, 0.52 * k, w]), 0.7, 0.8, 0.9, 1),
      varios(7, (i) => { const [u, w] = p(0.55 + i * 0.24, sin(i * 1.7) * 0.36); return B(i % 2 ? '#d9693a' : '#e8a05a', (0.25 - i * 0.015) * k, u, 0.34, w, 1, 0.8, 1, 1) }), varios(4, (i) => { const [u, w] = p(-0.9 + (i >> 1) * 0.6, i % 2 ? 0.6 : -0.6); return pata(u, w, a + (i % 2 ? 1.5 : -1.5) + rr(-0.4, 0.4), 1.5 * k) })] }
  malla(scene, une(medio(12.8, -1.4, 0.5, 1.25), medio(15.4, 3.6, 2.5, 1.15), medio(10.1, 3, -0.7, 0.95), medio(9.4, -6.7, 1.8, 0.95), medio(16.9, -4.4, 3.6, 0.95)), mat.VC)
  malla(scene, une(varios(17, () => { const [x, z, r] = sitios[Math.floor(R() * sitios.length)]; return pata(x + rr(-r, r) * 1.3, z + rr(-r, r) * 1.2, rr(0, 6.3), rr(1, 1.7)) }), varios(34, (i) => { const [x, z, r] = sitios[i % sitios.length]; return B(['#c2481f', '#e8a05a', '#241d1f'][i % 3], rr(0.09, 0.24), x + rr(-r, r) * 1.4, 0.3, z + rr(-r, r) * 1.3, 1.3, 0.8, 1, 0) })), mat.VC)
  // El que revienta ahora mismo: chorros en arco y trozos por el aire.
  malla(scene, une(varios(46, (i) => { const a = rr(0, 6.3); const e = rr(0.05, 0.95); const d = rr(1, 3.9); const g = rr(0.07, 0.2) * (1.25 - d * 0.18); const l = rr(0.25, 0.75); const q = (r) => [12.6 + cos(a) * cos(e) * r, max(0.35, 0.8 + sin(e) * r - r * r * 0.05), -1.2 + sin(a) * cos(e) * r]; return [T(['#a9d11c', '#5d7a0c', '#c2481f'][i % 3], q(d), q(d + l), g * 0.3, g, 6), B(['#a9d11c', '#5d7a0c', '#c2481f'][i % 3], g, ...q(d + l), 1, 1, 1, 1)] }), varios(8, (i) => B(['#c2481f', '#241d1f'][i % 2], rr(0.2, 0.38), 12.6 + rr(-2.2, 2.2), rr(1.8, 4.2), -1.2 + rr(-1.6, 1.6), 1.3, 0.8, 1, 0))), mat.METAL)
  // El muro de abajo, salpicado por fuera y con chorretones.
  for (const [x, r, i] of [[2.6, 0.85, 1], [-1.4, 0.6, 2], [3.9, 0.5, 3]]) { const g = new THREE.Group(); scene.add(g); g.position.set(x, 1.55, 10.4 + 0.85); const m = malla(g, mancha(r, i + 200, 20, 0.6).rotateX(PI / 2), i % 2 ? vivo : oscuro, false); m.renderOrder = 7; varios(4, (k) => { const l = rr(0.4, 1); const o = malla(g, new THREE.PlaneGeometry(0.1, l), i % 2 ? vivo : oscuro, false); o.position.set((k - 1.5) * r * 0.36, -r * 0.3 - l / 2, 0.01); o.renderOrder = 7 }) }
}

/** Tema 6. Un instante congelado: ráfaga, explosión, congelación, bajas y restos en el suelo. */
export function efectos(v) {
  return { campo(scene, mat) {
    const R = azar(77)
    const rr = (a, b) => a + R() * (b - a)
    const [ex, , ez] = EXPLOTA
    const [hx, , hz] = HIELA
    // Camina hacia la cámara, para que las estrellas se vean de frente.
    const mira = (o) => { o.lookAt(4, 31, 28); return o }
    if (v === 'A') {
      // Cine bélico: fuego con humo negro, tierra levantada, trazadoras finas y sangre que mancha.
      malla(scene, une(varios(11, (i) => { const a = rr(0, 6.3); const d = rr(0, 1.5); return B(['#241c1e', '#3a2c2a', '#55403a'][i % 3], rr(0.7, 1.35), ex + cos(a) * d, 3 + rr(0, 2.8), ez + sin(a) * d - 2.2, 1, 0.9, 1, 1) })), mat.VC)
      malla(scene, luces(varios(20, () => { const a = rr(0, 6.3); const d = rr(0.3, 2.3); return B('#fff', rr(0.5, 1.15), ex + cos(a) * d, 0.7 + rr(0, 1.7), ez + 0.5 + sin(a) * d, 1, 1.2, 1, 1) })), brillo('#ff5a10', 1.15), false)
      malla(scene, luces(varios(6, () => B('#fff', rr(0.3, 0.6), ex + rr(-0.7, 0.7), 0.8 + rr(0, 0.8), ez + 0.9, 1, 1, 1, 1))), brillo('#ffb040', 1.8), false)
      malla(scene, une(varios(26, (i) => { const a = (i / 26) * 6.3; const d = rr(2, 4.4); return C(['#7a3a28', '#4a231d'][i % 2], rr(0.12, 0.4), rr(0.12, 0.3), 0.2, ex + cos(a) * d, rr(0.3, 3.4), ez + sin(a) * d, a, a) })), mat.VC)
      plano(scene, mancha(3.7, 4, 22, 0.3), claro('#1c1012', 0.62), ex, 0.24, ez)
      for (const [i, [x, z]] of SANGRA.entries()) { plano(scene, mancha(1.7, i + 9, 18, 0.6), claro('#4d5c12', 0.85), x, 0.22 + i * 0.01, z); varios(5, (k) => plano(scene, mancha(0.35, k + i * 7, 9, 0.5), claro('#5f7016', 0.85), x + rr(-3, 3), 0.23, z + rr(-2.4, 2.4))); malla(scene, une(varios(4, () => T('#33292a', [x + rr(-1.2, 1.2), 0.25, z + rr(-1, 1)], [x + rr(-1.4, 1.4), 0.5, z + rr(-1.2, 1.2)], 0.14, 0.02, 4))), mat.VC) }
      malla(scene, luces(varios(7, (i) => { const u = 0.08 + i * 0.13; return T('#fff', [BOCA[0] + u * 24, BOCA[1] - u * 3.8, BOCA[2] + u * 1.5], [BOCA[0] + u * 24 + 1.7, BOCA[1] - u * 3.8 - 0.27, BOCA[2] + u * 1.5 + 0.1], 0.05, 0.05, 4) })), brillo('#ffd070', 3.5), false)
      malla(scene, une(varios(9, () => B('#dff4ff', rr(0.5, 1), hx + rr(-1.8, 1.8), rr(0.1, 0.4), hz + rr(-1.4, 1.4), 1.3, 0.35, 1.2, 1)), varios(12, (i) => { const a = (i / 12) * 6.3; const d = rr(0.9, 2); return T('#bfeaff', [hx + cos(a) * d, 0.1, hz + sin(a) * d], [hx + cos(a) * d * 1.3, rr(0.7, 1.7), hz + sin(a) * d * 1.3], 0.2, 0.01, 5) })), mat.VC)
      plano(scene, mancha(3.6, 31, 26, 0.35), claro('#e4f6ff', 0.55), hx, 0.24, hz)
    } else if (v === 'B') {
      // Cómic: pocas formas, grandes, planas y con reborde.
      const capas = [[4.6, '#1c1410'], [4.2, '#ff5a1e'], [3.1, '#ffb52e'], [1.9, '#fff3c4']]
      capas.forEach(([r, c], i) => { const o = plano(scene, estrella(r, 11, 0.62), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide, depthTest: false }), ex, 2.2, ez, 6 + i); mira(o); o.rotateZ(i * 0.2) })
      varios(9, (i) => { const a = (i / 9) * 6.3; const p = [ex + cos(a) * 4.7, 2 + sin(a) * 2.2, ez + sin(a) * 2.6]; for (const [r, c, k] of [[0.95, '#1c1410', 4], [0.8, '#e9d8c4', 5]]) mira(plano(scene, new THREE.CircleGeometry(r * (0.7 + (i % 3) * 0.2), 18), new THREE.MeshBasicMaterial({ color: c, depthTest: false }), ...p, k)) })
      for (const [i, [x, z]] of SANGRA.entries()) { plano(scene, mancha(2.15, i + 3, 11, 0.62), claro('#1c1410', 1), x, 0.22, z, 3); plano(scene, mancha(1.9, i + 3, 11, 0.62), claro('#b9e02a', 1), x, 0.24, z, 4); plano(scene, mancha(0.8, i + 20, 9, 0.5), claro('#e6ff7a', 1), x - 0.3, 0.26, z - 0.2, 5) }
      malla(scene, luces(varios(3, (i) => { const u = 0.1 + i * 0.3; return T('#fff', [BOCA[0] + u * 24, BOCA[1] - u * 3.8, BOCA[2] + u * 1.5], [BOCA[0] + u * 24 + 3.6, BOCA[1] - u * 3.8 - 0.57, BOCA[2] + u * 1.5 + 0.22], 0.04, 0.2, 6) })), brillo('#ffe04a', 3), false)
      const e = plano(scene, estrella(1.5, 7, 0.45), new THREE.MeshBasicMaterial({ color: '#fff3a0', side: THREE.DoubleSide, depthTest: false }), ...BOCA, 8); mira(e)
      malla(scene, une(varios(11, (i) => { const a = (i / 11) * 6.3; const l = i % 2 ? 1.3 : 2.4; return T(i % 2 ? '#8fdcff' : '#e8faff', [hx + cos(a) * 0.6, 0, hz + sin(a) * 0.6], [hx + cos(a) * l, 0.5 + l * 0.75, hz + sin(a) * l], 0.5, 0.01, 4) })), mat.METAL)
      plano(scene, estrella(3.7, 9, 0.6).rotateX(-PI / 2), claro('#1c1410', 1), hx, 0.22, hz, 3); plano(scene, estrella(3.4, 9, 0.6).rotateX(-PI / 2), claro('#a8e6ff', 1), hx, 0.24, hz, 4)
    } else {
      // Energía: ondas limpias, chispas y restos que se deshacen en ceniza.
      const aro = (r, g, c, x, y, z, k = 0.9) => plano(scene, new THREE.RingGeometry(r - g, r, 48).rotateX(-PI / 2), claro(c, k, true), x, y, z)
      aro(4.8, 0.35, '#ff9a40', ex, 0.4, ez); aro(3.5, 0.18, '#ffd9a0', ex, 0.5, ez); aro(2.3, 0.7, '#ff6a20', ex, 0.6, ez, 0.6)
      malla(scene, luces(B('#fff', 0.95, ex, 1.2, ez, 1, 1, 1, 3)), brillo('#fff0c8', 3), false)
      plano(scene, new THREE.SphereGeometry(2.4, 24, 14, 0, PI * 2, 0, PI / 2), claro('#ff8a3a', 0.28, true), ex, 0.2, ez)
      malla(scene, luces(varios(46, (i) => { const a = i * 2.4; const e = rr(0.1, 1.2); const d = rr(1.4, 2.6); const f = d + rr(0.5, 1.5); return T('#fff', [ex + cos(a) * cos(e) * d, 1 + sin(e) * d, ez + sin(a) * cos(e) * d], [ex + cos(a) * cos(e) * f, 1 + sin(e) * f, ez + sin(a) * cos(e) * f], 0.045, 0.01, 4) })), brillo('#ffb050', 3), false)
      for (const [x, z] of SANGRA) { malla(scene, luces(varios(34, () => { const s = rr(0.05, 0.16); return pon(new THREE.TetrahedronGeometry(s), x + rr(-1.3, 1.3), rr(0.2, 3), z + rr(-1, 1)) })), brillo('#c8f04a', 2), false); plano(scene, new THREE.CircleGeometry(1.5, 32).rotateX(-PI / 2), claro('#c8f04a', 0.32, true), x, 0.24, z) }
      malla(scene, luces(T('#fff', BOCA, [13.5, 0.9, -0.2], 0.06, 0.06, 5)), brillo('#7df0ff', 3.5), false)
      varios(8, (i) => plano(scene, new THREE.RingGeometry(0.16, 0.24, 16).rotateY(PI / 2), claro('#7df0ff', 0.9, true), BOCA[0] + 2 + i * 2.8, BOCA[1] - 0.32 - i * 0.45, BOCA[2] + i * 0.13))
      aro(4, 0.25, '#7fdcff', hx, 0.4, hz); aro(3, 0.12, '#dff7ff', hx, 0.4, hz)
      malla(scene, une(varios(6, (i) => { const a = (i / 6) * 6.3; return pon(tinta(ico(0.5, 0), '#cdf4ff'), hx + cos(a) * 1.9, 0.9, hz + sin(a) * 1.9, 0.6, 1.9, 0.6) })), new THREE.MeshStandardMaterial({ color: '#a8e6ff', emissive: '#2d8fc4', emissiveIntensity: 0.7, roughness: 0.1, transparent: true, opacity: 0.85 }), false)
    }
  } }
}

/** Lo que falta hasta el muro de la celda, en cualquier punto de fuera; dentro, nada. */
const alMuro = (x, z) => dentro(x, z) ? 0 : min(...P.map(([a, b], i) => { const [c, d] = P[(i + 1) % P.length]; const t = max(0, min(1, ((x - a) * (c - a) + (z - b) * (d - b)) / ((c - a) ** 2 + (d - b) ** 2))); return hypot(x - a - t * (c - a), z - b - t * (d - b)) }))
/** Sitios sueltos fuera de la celda: con el reborde y todo, ninguno llega a tocar el muro ni sus postes. */
const LIBRE = 4.6
const lugares = (n, semilla, f) => { const R = azar(semilla); const L = []; let k = 0; while (L.length < n && k++ < 900) { const x = 3 + R() * 24; const z = -21 + R() * 33; if (alMuro(x, z) < LIBRE || L.some(([a, b]) => hypot(a - x, b - z) < 3.6)) continue; L.push([x, z]) } return L.map(([x, z], i) => f(x, z, R, i)) }

/** Tema 7. El campo, en un anillo de los primeros y en uno de los últimos (`lejos`), con sus nidos. */
export function campo(v, lejos) {
  const n = lejos ? 13 : 3
  if (v === 'A') return { suelo: lejos ? ['#6e2a1c', '#a8552f', '#3b1a1f'] : ['#8e3f24', '#d08a58', '#5d2a2c'], roca: ['#8a4229', '#a9582f', '#63302a', '#c0693c', '#8d3f2a'], campo(scene, mat) {
    // Cañones: cráteres con reborde y túneles de tierra escarbada.
    malla(scene, une(lugares(n, 5, (x, z, R, i) => { const r = 1.3 + R() * 0.9; const t = i % 2 || lejos; return [varios(13, (k) => { const a = (k / 13) * PI * 2; return pon(tinta(ico(0.62, 0), ['#a9582f', '#8a4229', '#c0693c'][k % 3]), x + cos(a) * r, 0.2, z + sin(a) * r, 1, t ? 0.9 + R() * 0.8 : 0.5, 1, 0, a) }), t ? [T('#160b0c', [x, 0.05, z], [x, 0.32, z], r * 0.86, r * 0.8, 16), varios(5, (k) => T('#33292a', [x + cos(k * 1.3) * r * 0.8, 0.2, z + sin(k * 1.3) * r * 0.8], [x + cos(k * 1.3) * r * 0.55, 1.5 + R(), z + sin(k * 1.3) * r * 0.55], 0.15, 0.02, 5))] : T('#6e2f20', [x, 0.05, z], [x, 0.2, z], r * 0.85, r * 0.8, 16)] })), mat.VC)
    if (lejos) malla(scene, une(lugares(9, 51, (x, z, R) => { const h = 2 + R() * 3; return varios(4, (k) => T(k % 2 ? '#c0693c' : '#8d3f2a', [x, (k * h) / 4, z], [x, ((k + 1) * h) / 4, z], 1 - k * 0.12, 0.95 - k * 0.12, 7)) })), mat.VC)
  } }
  if (v === 'B') return { suelo: lejos ? ['#4a2030', '#8a4038', '#25131f'] : ['#8e3f24', '#c4774f', '#4d2030'], roca: ['#6b3040', '#7d3a35', '#4a2233', '#94492f', '#5f2a35'], campo(scene, mat) {
    // Nidal: resina que lo va cubriendo todo, huevos y costillares.
    lugares(n, 5, (x, z, R, i) => {
      plano(scene, mancha(2.6 + R() * 1.4, i + 2, 20, 0.5), claro('#2a1024', 0.85), x, 0.23, z)
      malla(scene, une(varios(6, () => { const a = R() * 6.3; const d = 0.4 + R() * 1.4; return B('#c98a5a', 0.42 + R() * 0.2, x + cos(a) * d, 0.42, z + sin(a) * d, 0.85, 1.25, 0.85, 1) }), varios(5, (k) => { const s = -1 + k * 0.5; return lados((q) => [T('#3a1c30', [x + s * 1.6, 0, z + q * 1.9], [x + s * 1.5, 1.7, z + q * 1.5], 0.16, 0.13, 5), T('#3a1c30', [x + s * 1.5, 1.7, z + q * 1.5], [x + s * 1.3, 2.4, z + q * 0.5], 0.13, 0.02, 5)]) }).slice(0, lejos ? 5 : 2)), mat.METAL)
      malla(scene, luces(varios(3, (k) => B('#fff', 0.16, x + cos(k * 2.1) * 1.1, 0.75, z + sin(k * 2.1) * 1.1, 1, 1.3, 1, 1))), brillo('#d8f04a', 1.6), false)
    })
    if (lejos) lugares(16, 33, (x, z, R) => { const a = R() * 6.3; malla(scene, une(varios(4, (k) => T('#4a1838', [x + cos(a) * k * 1.1, 0.12, z + sin(a) * k * 1.1 + sin(k) * 0.5], [x + cos(a) * (k + 1) * 1.1, 0.12, z + sin(a) * (k + 1) * 1.1 + sin(k + 1) * 0.5], 0.26 - k * 0.05, 0.21 - k * 0.05, 5))), mat.METAL) })
  } }
  return { suelo: lejos ? ['#2c2529', '#54403c', '#171317'] : ['#6e3a2c', '#a8684a', '#3a2a2c'], roca: ['#4a3d40', '#5c4a48', '#332a2e', '#6b5550', '#453a3e'], campo(scene, mat) {
    // Basalto: columnas hexagonales y grietas con lava.
    malla(scene, une(lugares(lejos ? 15 : 6, 5, (x, z, R) => varios(8, (k) => { const a = (k * PI) / 3; const d = k < 1 ? 0 : k < 7 ? 0.95 : 1.8; const h = (0.7 + R() * (lejos ? 3.4 : 1.5)) * (k ? 1 : 1.3); return T(['#4a3d40', '#5c4a48', '#3a3034'][k % 3], [x + cos(a) * d, 0, z + sin(a) * d], [x + cos(a) * d, h, z + sin(a) * d], 0.53, 0.53, 6) }))), mat.VC)
    lugares(lejos ? 11 : 3, 71, (x, z, R) => { const a = R() * 6.3; const p = varios(6, (k) => [x + cos(a) * (k - 2.5) * 0.9 + (k % 2) * 0.35, 0.24, z + sin(a) * (k - 2.5) * 0.9 - (k % 2) * 0.4]); malla(scene, une(varios(5, (k) => T('#1a1214', p[k], p[k + 1], 0.34, 0.34, 4))).scale(1, 1, 1), mat.VC); malla(scene, luces(varios(5, (k) => T('#fff', [p[k][0], 0.5, p[k][2]], [p[k + 1][0], 0.5, p[k + 1][2]], 0.1, 0.1, 4))), brillo('#ff6a1e', 2.2), false) })
  } }
}

const arbolado = (n, libre, semilla = 8) => { const R = azar(semilla); return varios(n, () => { const x = -32 + R() * 18.2; const z = -24 + R() * 44; const s = 0.5 + R() * 0.65; if (!libre(x, z)) return []; return [T('#5a3a28', [x, 0, z], [x, 0.9 * s, z], 0.13, 0.09, 5), varios(3, (k) => B(['#3f8040', '#5a9c46', '#7fb84e'][k], 0.62 * s * (1 - k * 0.2), x + (R() - 0.5) * 0.5, (1 + k * 0.42) * s, z + (R() - 0.5) * 0.4, 1, 1, 1, 1))] }) }

/** Tema 8. La colonia del fondo y lo que pasa al cerrar la celda. */
export function colonia(v) {
  const S = v === 'A' ? [[-18, -3, 3.3], [-24.5, 4, 4], [-17.6, 6.5, 2.6], [-26, -9, 3.4], [-18, -12, 2.7]] : v === 'B' ? [[-17.5, -3.5, 3], [-22.5, 4, 3.6], [-17, 6, 2.4], [-24, -9, 3.6], [-17, -12, 2.6]] : [[-18, -3, 3], [-23.5, 4.5, 3.4], [-17.2, 6.8, 2.4], [-24.5, -8, 3.2], [-17.6, -11.5, 2.6]]
  return {
    colonia(scene, mat) {
      malla(scene, une(arbolado(v === 'B' ? 26 : 60, (x, z) => !S.some(([a, b, r]) => hypot(x - a, z - b) < r + 0.8))), mat.VC)
      if (v === 'A') {
        // Invernaderos: cúpulas de cristal con el bosque dentro.
        const g = []; const nervio = []
        for (const [x, z, r] of S) {
          g.push(T('#d8d2c8', [x, 0, z], [x, 0.6, z], r * 1.14, r * 1.08, 24), T('#5a9c46', [x, 0.58, z], [x, 0.66, z], r * 0.98, r * 0.98, 24), T('#c65f35', [x, r * 0.98, z], [x, r * 1.06 + 0.2, z], 0.4, 0.3, 8))
          varios(9, (i) => { const a = i * 2.4; const d = r * 0.24 * Math.sqrt(i); g.push(T('#5a3a28', [x + cos(a) * d, 0.6, z + sin(a) * d], [x + cos(a) * d, 1.2, z + sin(a) * d], 0.1, 0.07, 5), B(['#3f8040', '#7fb84e', '#d9833a'][i % 3], r * 0.2, x + cos(a) * d, 1.4 + (r - d) * 0.22, z + sin(a) * d, 1, 1.1, 1, 1)) })
          const ge = new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(r, 2), 1).attributes.position
          for (let i = 0; i < ge.count; i += 2) { const p = [ge.getX(i), ge.getY(i), ge.getZ(i)]; const q = [ge.getX(i + 1), ge.getY(i + 1), ge.getZ(i + 1)]; if (p[1] < -0.05 || q[1] < -0.05) continue; nervio.push(T('#f4ede0', [x + p[0], 0.6 + p[1] * 0.92, z + p[2]], [x + q[0], 0.6 + q[1] * 0.92, z + q[2]], 0.045, 0.045, 4)) }
          malla(scene, new THREE.SphereGeometry(r * 0.985, 20, 10, 0, PI * 2, 0, PI / 2).scale(1, 0.92, 1), new THREE.MeshStandardMaterial({ color: '#bff0ea', transparent: true, opacity: 0.2, roughness: 0.05, metalness: 0.2, depthWrite: false }), false).position.set(x, 0.6, z)
        }
        malla(scene, une(g, nervio), mat.VC)
      } else if (v === 'B') {
        // Barrio industrial: naves, silos y chimeneas, con las calles marcadas.
        const g = []; const l = []
        S.forEach(([x, z, r], i) => {
          if (i % 2 === 0) { g.push(C(['#c96a3c', '#4f7f86', '#d9a13a'][(i / 2) % 3], r * 1.7, 1.7, r * 1.3, x, 0.85, z), varios(4, (k) => C('#a89f92', r * 0.36, 0.5, r * 1.36, x - r * 0.62 + k * r * 0.42, 1.85, z, 0, 0, 0.35)), T('#8f959e', [x - r * 0.6, 1.5, z - r * 0.4], [x - r * 0.6, 4.6, z - r * 0.4], 0.38, 0.28, 10), T('#c96a3c', [x - r * 0.6, 4, z - r * 0.4], [x - r * 0.6, 4.4, z - r * 0.4], 0.36, 0.34, 10)); l.push(varios(4, (k) => C('#fff', 0.4, 0.35, 0.06, x - r * 0.6 + k * r * 0.4, 1, z + r * 0.66))) } else { varios(4, (k) => { const a = x + ((k % 2) - 0.5) * r; const b = z + ((k >> 1) - 0.5) * r; g.push(T('#a9a59c', [a, 0, b], [a, 2.8 + (k % 2), b], r * 0.4, r * 0.4, 14), B('#b9bdc6', r * 0.4, a, 2.8 + (k % 2), b, 1, 0.5, 1, 2), T('#d9a13a', [a, 1.6, b], [a, 1.8, b], r * 0.42, r * 0.42, 14)) }); g.push(T('#8f959e', [x - r / 2, 2, z], [x + r / 2, 2, z], 0.13)); l.push(C('#fff', 0.3, 0.3, 0.3, x, 4.2, z)) }
        })
        g.push(C('#8c7f73', 2, 0.1, 46, -14, 0.1, -2), C('#8c7f73', 18, 0.1, 1.7, -22, 0.1, 0.4), varios(16, (k) => C('#f1ece2', 0.14, 0.04, 1.1, -14, 0.17, -23 + k * 2.9)))
        malla(scene, une(g), mat.VC); malla(scene, luces(l), brillo('#ffc468', 2), false)
      } else {
        // Terrazas: torres de viviendas escalonadas con huertos en cada piso.
        const g = []; const l = []
        S.forEach(([x, z, r], i) => { const p = 3 + (i % 2); varios(p, (k) => { const q = r * (1 - k * 0.21); const y = k * 1.35; g.push(T(k % 2 ? '#efe6d8' : '#e0d3c0', [x, y, z], [x, y + 1.2, z], q, q * 0.97, 6), T('#5a9c46', [x, y + 1.2, z], [x, y + 1.36, z], q * 1.05, q * 1.05, 6), varios(6, (j) => { const a = (j * PI) / 3 + 0.3; return B(j % 3 ? '#7fb84e' : '#d9833a', 0.24, x + cos(a) * q * 0.93, y + 1.5, z + sin(a) * q * 0.93, 1, 1, 1, 1) })); l.push(varios(6, (j) => { const a = (j * PI) / 3 + PI / 6; return C('#fff', q * 0.55, 0.34, 0.08, x + cos(a) * q * 0.86, y + 0.62, z + sin(a) * q * 0.86, 0, PI / 2 - a) })) }); g.push(T('#c65f35', [x, p * 1.35, z], [x, p * 1.35 + 1.3, z], 0.08, 0.04, 5), C('#ff8a4c', 0.9, 0.5, 0.05, x + 0.45, p * 1.35 + 1.05, z)) })
        malla(scene, une(g), mat.VC); malla(scene, luces(l), brillo('#ffc468', 1.7), false)
      }
    },
    cierre(scene, mat) {
      const g = new THREE.Group(); scene.add(g); g.visible = false
      const R = azar(3)
      if (v === 'A') {
        // Brota un anillo de luz y salen semillas volando.
        const o = malla(g, new THREE.RingGeometry(0.93, 1, 64).rotateX(-PI / 2), claro('#d8ff9a', 0.9, true), false); o.position.set(-12, 0.5, 0)
        malla(g, luces(varios(150, () => B('#fff', 0.06 + R() * 0.09, -11 + R() * 21, 0.6 + R() * 6, -10 + R() * 19, 1, 1, 1, 0))), brillo('#e6ff8a', 2.2), false)
        return (t) => { g.visible = true; o.scale.setScalar(max(0.1, t * 9)) }
      }
      if (v === 'B') {
        // Se abre el portón y entra el convoy de obra.
        const c = (x, z, col) => [C(col, 1.1, 1.1, 1.3, x + 1.6, 0.95, z), C('#23252a', 0.1, 0.45, 1.1, x + 2.14, 1.15, z), C('#4b4e57', 3.8, 0.25, 1.3, x, 0.45, z), varios(3, (i) => C(['#e8e1d4', '#4f7f86', '#d9a13a'][i], 0.85, 0.95, 1.2, x - 1.4 + i * 0.95, 1.05, z)), lados((s) => varios(4, (i) => T('#23252a', [x - 1.4 + i, 0.32, z + s * 0.55], [x - 1.4 + i, 0.32, z + s * 0.8], 0.32, 0.32, 10)))]
        malla(g, une(varios(3, (i) => c(-i * 5.4, 0, ['#c96a3c', '#d9a13a', '#4f7f86'][i])), varios(3, (i) => c(-3 - i * 5.4, 2.6, ['#d9a13a', '#4f7f86', '#c96a3c'][i]))), mat.METAL)
        malla(g, luces(varios(3, (i) => lados((s) => [C('#fff', 0.06, 0.18, 0.24, 2.2 - i * 5.4, 0.7, s * 0.4), C('#fff', 0.06, 0.18, 0.24, -0.8 - i * 5.4, 0.7, 2.6 + s * 0.4)]))), brillo('#fff0b0', 3), false)
        return (t) => { g.visible = true; g.position.x = min(6, -16 + t * 8.5) }
      }
      // Se planta la bandera y los postes encienden sus focos hacia el cielo.
      malla(g, une(T('#4b4e57', [0, 0, 0], [0, 0.5, 0], 1.3, 1, 8), T('#d9d5cb', [0, 0.4, 0], [0, 7.4, 0], 0.11, 0.07, 8), varios(8, (i) => C(i < 6 ? '#ff8a4c' : '#f6e7d4', 0.44, 1.9, 0.07, 0.28 + i * 0.42, 6.2 + sin(i * 0.9) * 0.12, sin(i * 0.9) * 0.24, 0, cos(i * 0.9) * -0.5)), B('#e0a33a', 0.2, 0, 7.5, 0)).scale(1.45, 1.35, 1.45), mat.VC)
      g.scale.setScalar(1)
      const haces = () => { const q = new THREE.CylinderGeometry(1.5, 0.3, 17, 18, 8, true); const y = q.attributes.position; const c = new Float32Array(y.count * 3); for (let i = 0; i < y.count; i++) new THREE.Color('#9af0ff').multiplyScalar(((8.5 - y.getY(i)) / 17) ** 1.6).toArray(c, i * 3); q.setAttribute('color', new THREE.BufferAttribute(c, 3)); return q }
      const haz = lados((s) => varios(3, (i) => { const o = malla(g, haces(), Object.assign(claro('#ffffff', 0.4, true), { vertexColors: true }), false); o.position.set(-6 + i * 6, 9, s * 8.6); o.rotation.x = -s * 0.16; return o }))
      return (t) => { g.visible = true; haz.flat().forEach((o) => { o.scale.y = min(1, t) }) }
    },
  }
}

/** Tema 9. Seis luces: día, noche y tormenta de polvo, en dos tratamientos cada una. */
export function luz(v, sinHaz = false) {
  const L = {
    A1: { fondo: '#d98a5a', niebla: [50, 115], hemi: ['#ffe2c8', '#8a4a50', 1.5], sol: ['#fff0d0', 3.1, [-18, 34, -10]], expo: 1 },
    A2: { fondo: '#1a2138', niebla: [40, 95], hemi: ['#6f8cd0', '#2a1c34', 1.15], sol: ['#a8c4ff', 1.7, [-20, 28, -18]], expo: 1.08, focos: '#ffc070' },
    A3: { fondo: '#a8622f', niebla: [26, 62], hemi: ['#ffc080', '#7a4028', 2.1], sol: ['#ff9a50', 1.5, [-24, 20, -16]], expo: 1.05, polvo: '#d98a4a' },
    B1: { fondo: '#e0a070', niebla: [55, 120], hemi: ['#ffc8a0', '#5a3f8a', 1.5], sol: ['#ff9a50', 5, [-34, 13, -12]], expo: 1.1 },
    B2: { fondo: '#0c1a22', niebla: [34, 85], hemi: ['#3f8a8a', '#1a1030', 1.15], sol: ['#8affe0', 1.15, [16, 30, -20]], expo: 1.12, focos: '#ffb080', aurora: true },
    B3: { fondo: '#4a2028', niebla: [24, 60], hemi: ['#d0604a', '#2a1424', 1.8], sol: ['#ff6a4a', 1.7, [-24, 20, -16]], expo: 1.15, polvo: '#8a3a34', rayos: true },
  }[v]
  return {
    luz({ scene, sol, ren, hemi }) {
      scene.background = new THREE.Color(L.fondo)
      scene.fog = new THREE.Fog(L.fondo, ...L.niebla)
      hemi.color.set(L.hemi[0]); hemi.groundColor.set(L.hemi[1]); hemi.intensity = L.hemi[2]
      sol.color.set(L.sol[0]); sol.intensity = L.sol[1]; sol.position.set(...L.sol[2])
      ren.toneMappingExposure = L.expo
    },
    campo(scene) {
      const R = azar(12)
      if (L.focos) for (const [x, z, a, b] of [[-11, -9, 5, -7], [-11, 9, 5, 6], [-10, 0, 12, -1]]) {
        const s = new THREE.SpotLight(L.focos, 900, 46, 0.42, 0.6, 1.6); s.position.set(x, 6.5, z); s.target.position.set(a, 0, b); scene.add(s, s.target)
        const d = new THREE.Vector3(a - x, -6.5, b - z); const l = d.length() * 0.8
        if (sinHaz) continue
        const o = malla(scene, new THREE.CylinderGeometry(0.2, 3.6, l, 20, 1, true).translate(0, -l / 2, 0), claro(L.focos, 0.055, true), false); o.position.set(x, 6.5, z); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), d.normalize())
      }
      if (L.polvo) {
        // Vetas de polvo que cruzan entre la cámara y el campo.
        const c = document.createElement('canvas'); c.width = 512; c.height = 128; const x = c.getContext('2d')
        for (let i = 0; i < 80; i++) { const w = 80 + R() * 200; const h = 6 + R() * 26; const px = R() * 512; const py = 20 + R() * 88; const g = x.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, 'rgba(255,255,255,.13)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.save(); x.translate(px, py); x.scale(w / 2, h / 2); x.fillStyle = g; x.fillRect(-1, -1, 2, 2); x.restore() }
        const m = new THREE.CanvasTexture(c)
        varios(12, (i) => { const o = plano(scene, new THREE.PlaneGeometry(46, 9), new THREE.MeshBasicMaterial({ map: m, color: L.polvo, transparent: true, opacity: 0.5, depthWrite: false }), -4 + R() * 24, 2 + R() * 7, -20 + i * 3, 7); o.lookAt(4 + o.position.x, 31, 28); o.rotateZ(-0.12) })
      }
      if (L.rayos) {
        let p = [21, 13, -20]
        malla(scene, luces(varios(9, (i) => { const q = [p[0] + (R() - 0.6) * 2.4, 13 - (i + 1) * 1.45, -20 + (i + 1) * 0.6]; const t = T('#fff', p, q, 0.12, 0.09, 4); p = q; return t })), brillo('#ffd8f0', 5), false)
        const r = new THREE.PointLight('#ffc0e8', 900, 40, 1.4); r.position.set(18, 4, -14); scene.add(r)
      }
      if (L.aurora) varios(3, (i) => { const g = new THREE.PlaneGeometry(60, 5, 40, 1); const q = g.attributes.position; for (let k = 0; k < q.count; k++) q.setZ(k, sin(q.getX(k) * 0.22 + i * 2) * 2.4); plano(scene, g, claro(['#3affc0', '#4ac8ff', '#a86aff'][i], 0.17, true), 8, 9 - i, -27 + i * 3, 1) })
    },
  }
}
