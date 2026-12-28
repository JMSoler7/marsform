/**
 * PROPUESTAS, para elegir y tirar. Temas 2 y 3: la muralla de la colonia y los tramos de la celda.
 * Cada variante da `muro(len)` y `poste()`, para los dos; `torre()`, para la colonia; y `obra(len)`,
 * lo que se ve de un tramo antes de que suba. El muro mira hacia fuera por +z y mide 2,7 de alto.
 */
import * as THREE from 'three'
import { brillo, malla } from '../game/muralla/modelos'
import { azar } from '../game/muralla/geometria'
import { B, C, cos, lados, luces, max, PI, round, sin, T, une, varios } from './piezas'

const H = 2.7
const tono = (c, k) => new THREE.Color(c).multiplyScalar(k)
const reparte = (len, paso, f) => { const n = max(1, round(len / paso)); return varios(n, (i) => f(-len / 2 + ((i + 0.5) * len) / n, len / n, i, n)) }

export const MURALLAS = {
  A: { nombre: 'Fortín', luz: '#ffb040',
    muro: (len) => [C('#5d6068', len, H - 0.1, 0.5, 0, H / 2, -0.05), C('#474a53', len, 1.25, 0.4, 0, 0.6, 0.3, -0.3), C('#3a3d45', len, 0.3, 1.2, 0, 0.15, 0.1), C('#868a92', len, 0.2, 0.85, 0, H - 0.05, 0),
      reparte(len, 1.9, (x, w, i) => [C('#70747d', 0.24, H - 0.1, 0.8, x - w / 2, H / 2, 0.05), C(i % 3 === 1 ? '#a8512f' : '#7b7f88', w - 0.45, 0.85, 0.16, x, 1.8, 0.25), C('#9599a1', w * 0.55, 0.5, 0.26, x, H + 0.25, 0.22),
        lados((s) => [T('#d3d6db', [x + s * w * 0.24, 1.15, 0.42], [x + s * w * 0.29, 1.55, 1.3], 0.075, 0.008, 5), B('#c9ccd2', 0.035, x + s * (w / 2 - 0.32), 2.08, 0.34, 1, 1, 1, 0)])])],
    brilla: (len) => reparte(len, 1.9, (x) => C('#fff', 0.5, 0.07, 0.05, x, 2.42, 0.28)),
    poste: () => [C('#4c4f58', 1.15, H + 0.5, 1.15, 0, (H + 0.5) / 2, 0), C('#3a3d45', 1.45, 0.45, 1.45, 0, 0.22, 0), C('#868a92', 1.4, 0.26, 1.4, 0, H + 0.45, 0), lados((s) => lados((r) => C('#9599a1', 0.4, 0.34, 0.4, 0.48 * s, H + 0.72, 0.48 * r)))],
    torre: () => [C('#4c4f58', 1.9, 4.4, 1.9, 0, 2.2, 0), C('#3a3d45', 2.3, 0.6, 2.3, 0, 0.3, 0), C('#868a92', 2.4, 0.3, 2.4, 0, 4.5, 0), lados((s) => [C('#9599a1', 0.55, 0.5, 2.4, 0.92 * s, 4.9, 0), C('#a8512f', 1.1, 0.9, 0.1, 0, 3.1, 0.96 * s)]), C('#2b2d33', 0.8, 0.55, 0.6, 0, 5.1, 0.3), T('#c9ccd2', [-0.7, 4.6, -0.7], [-0.7, 7, -0.7], 0.05, 0.02, 5)],
    torreLuz: () => [C('#fff', 0.6, 0.36, 0.08, 0, 5.1, 0.62), C('#fff', 0.9, 0.1, 0.08, 0, 4.05, 0.97)] },
  B: { nombre: 'Contenedores', luz: '#ffc468',
    muro: (len) => [C('#4b4e57', len, 0.26, 1.15, 0, 0.13, 0), C('#6b6f78', len, 0.1, 1.2, 0, H - 0.02, 0),
      reparte(len, 2.7, (x, w, i) => [[0, 0.8], [1, 1.95]].map(([j, y]) => { const c = ['#e8e1d4', '#c96a3c', '#8f959e', '#4f7f86', '#d9a13a'][(i * 2 + j * 3) % 5]; return [C(c, w - 0.1, 1.06, 0.85, x + (j ? 0.1 : -0.06), y, 0), varios(7, (k) => C(tono(c, 0.7), 0.08, 0.86, 0.93, x - w / 2 + 0.35 + (k * (w - 0.7)) / 6, y, 0))] })),
      reparte(len, 2.7, (x, w) => [C('#33363d', 0.12, H - 0.1, 1, x - w / 2, H / 2, 0), T('#d9d5cb', [x - w / 2, H, 0.45], [x - w / 2, H + 0.55, 0.45], 0.035, 0.035, 5)]), T('#8f8a80', [-len / 2, H + 0.55, 0.45], [len / 2, H + 0.55, 0.45], 0.035, 0.035, 5), T('#b9bdc6', [-len / 2, 0.45, 0.56], [len / 2, 0.45, 0.56], 0.09), T('#c96a3c', [-len / 2, 0.68, 0.54], [len / 2, 0.68, 0.54], 0.05)],
    brilla: (len) => reparte(len, 2.7, (x) => C('#fff', 0.55, 0.12, 0.05, x, 1.38, 0.5)),
    poste: () => [lados((s) => lados((r) => T('#d9a13a', [0.5 * s, 0, 0.5 * r], [0.42 * s, H + 0.6, 0.42 * r], 0.085, 0.07, 5))), varios(3, (i) => lados((s) => [T('#b98a34', [-0.47, i * 1.05 + 0.1, 0.47 * s], [0.47, i * 1.05 + 1.1, 0.47 * s], 0.045, 0.045, 4), T('#b98a34', [0.47 * s, i * 1.05 + 0.1, 0.47], [0.47 * s, i * 1.05 + 1.1, -0.47], 0.045, 0.045, 4)])), C('#4b4e57', 1.4, 0.3, 1.4, 0, 0.15, 0), C('#e8e1d4', 1.25, 0.26, 1.25, 0, H + 0.65, 0)],
    torre: () => [lados((s) => lados((r) => T('#d9a13a', [0.95 * s, 0, 0.95 * r], [0.5 * s, 5.4, 0.5 * r], 0.1, 0.08, 5))), varios(4, (i) => { const k = 0.93 - i * 0.1; const y = i * 1.3 + 0.2; return lados((s) => [T('#b98a34', [-k, y, k * s], [k, y + 1.25, k * s], 0.05, 0.05, 4), T('#b98a34', [k * s, y, k], [k * s, y + 1.25, -k], 0.05, 0.05, 4)]) }), C('#e8e1d4', 1.6, 0.4, 1.6, 0, 5.5, 0), C('#33363d', 0.9, 0.5, 0.45, 0, 5.95, 0.4), T('#8f959e', [-0.5, 5.6, -0.5], [-0.5, 7.4, -0.5], 0.05, 0.02, 5)],
    torreLuz: () => [C('#fff', 0.6, 0.22, 0.08, 0, 5.95, 0.65), B('#fff', 0.1, -0.5, 7.4, -0.5, 1, 1, 1, 1)] },
  C: { nombre: 'Presa', luz: '#58e6ff',
    muro: (len) => [C('#b3a596', len, 0.95, 1.15, 0, 0.47, 0), C('#c4b7a6', len, 0.95, 0.85, 0, 1.4, -0.1), C('#d4c8b6', len, 0.8, 0.6, 0, 2.25, -0.18), C('#8c7f73', len, 0.08, 1.18, 0, 0.93, 0), C('#8c7f73', len, 0.08, 0.88, 0, 1.86, -0.1),
      reparte(len, 2.4, (x, w, i) => [C('#a3968a', 0.42, 2.45, 0.55, x - w / 2, 1.2, 0.42, -0.2), C('#4a4e57', w - 0.8, 0.42, 0.08, x, 1.42, 0.34), lados((s) => T('#6d5f55', [x + s * 0.32, 0.55, 0.55], [x + s * 0.32, 0.55, 0.66], 0.1, 0.1, 8)), C(i % 2 ? '#a8512f' : '#d9a13a', w - 0.6, 0.14, 0.03, x, 2.42, 0.135), C('#8c7f73', 0.5, 0.26, 0.5, x - w / 2, H + 0.05, -0.12)])],
    brilla: (len) => reparte(len, 2.4, (x, w) => C('#fff', w - 1.1, 0.09, 0.05, x, 1.42, 0.38)),
    poste: () => [T('#b3a596', [0, 0, 0], [0, H + 0.4, 0], 0.88, 0.62, 8), T('#8c7f73', [0, 0, 0], [0, 0.35, 0], 1.02, 0.98, 8), T('#d4c8b6', [0, H + 0.3, 0], [0, H + 0.62, 0], 0.76, 0.76, 8), T('#4a4e57', [0, 1.35, 0], [0, 1.6, 0], 0.82, 0.8, 8)],
    torre: () => [T('#b3a596', [0, 0, 0], [0, 4.6, 0], 1.45, 0.85, 8), T('#8c7f73', [0, 0, 0], [0, 0.6, 0], 1.65, 1.55, 8), T('#d4c8b6', [0, 4.6, 0], [0, 5.15, 0], 1.15, 1.15, 8), varios(4, (i) => { const a = (i * PI) / 2 + PI / 4; return T('#4a4e57', [cos(a) * 0.85, 5.1, sin(a) * 0.85], [cos(a) * 0.4, 6.5, sin(a) * 0.4], 0.09, 0.05, 5) })],
    torreLuz: () => [B('#fff', 0.34, 0, 5.75, 0, 1, 1, 1, 1), T('#fff', [0, 3.1, 0], [0, 3.22, 0], 1.08, 1.06, 8)] },
}

/** Un muro por piezas: quita las que diga `fuera`, para los roídos y los rotos. */
function mordido(piezas, semilla, cuanto, tope) {
  const R = azar(semilla)
  return piezas.flat(Infinity).flatMap((g) => {
    g.computeBoundingBox()
    const c = g.boundingBox.getCenter(new THREE.Vector3())
    const t = g.boundingBox.getSize(new THREE.Vector3())
    if (t.x > 0.9) {
      const n = max(3, round(t.x / 0.6))
      // Las largas se parten en trozos, cada uno a su altura.
      return varios(n, (i) => {
        const x = c.x - t.x / 2 + ((i + 0.5) * t.x) / n
        const h = tope(x)
        const y1 = Math.min(c.y + t.y / 2, h + R() * 0.25)
        const y0 = c.y - t.y / 2
        if (y1 - y0 < 0.06) return []
        const col = new THREE.Color().fromBufferAttribute(g.attributes.color, 0)
        return C(col, t.x / n + 0.02, y1 - y0, t.z * (0.86 + R() * 0.14), x, (y0 + y1) / 2, c.z, 0, 0, (R() - 0.5) * 0.12 * cuanto)
      }).flat()
    }
    if (t.y > 0.6 && t.x < 0.2) {
      // Las nervaduras se cortan por donde se corta su plancha.
      const y0 = c.y - t.y / 2
      const y1 = Math.min(c.y + t.y / 2, tope(c.x))
      return y1 - y0 < 0.08 ? [] : C(new THREE.Color().fromBufferAttribute(g.attributes.color, 0), t.x, y1 - y0, t.z, c.x, (y0 + y1) / 2, c.z)
    }
    if (c.y + t.y * 0.3 > tope(c.x) || R() < cuanto * 0.25) return []
    return g.translate((R() - 0.5) * 0.12 * cuanto, 0, (R() - 0.5) * 0.12 * cuanto)
  })
}
const cascotes = (d, len, n, semilla) => { const R = azar(semilla); const c = d.nombre === 'Presa' ? ['#b3a596', '#8c7f73'] : d.nombre === 'Fortín' ? ['#5d6068', '#a8512f'] : ['#c96a3c', '#e8e1d4', '#4f7f86']; return varios(n, (i) => { const s = 0.14 + R() * 0.3; return C(c[i % c.length], s * 1.5, s, s, (R() - 0.5) * len, s * 0.4, 0.7 + R() * 1.3, R() * 3, R() * 3, R()) }) }

/** Un tramo en cada estado: `medias`, `cerrado`, `roido` y `roto`. */
export function tramo(v, estado, len, mat) {
  const d = MURALLAS[v]
  const g = new THREE.Group()
  const pone = (p) => malla(g, une(p), mat.METAL)
  const tapa = (c, k, l, y) => malla(g, C('#fff', l, 0.1, 0.34, 0, y, 0), brillo(c, k), false)
  if (estado === 'cerrado') {
    pone(d.muro(len))
    malla(g, luces(d.brilla(len)), brillo(d.luz, 1.3), false)
    tapa('#4fd8ca', 1.1, len, H + 0.1)
  } else if (estado === 'medias') {
    // Sube por hiladas, con andamio y puntales a la altura que tendrá.
    pone(mordido(d.muro(len), 5, 0.12, (x) => 1.35 + 0.28 * Math.round(sin(x * 1.7))))
    pone([reparte(len, 1.5, (x, w) => [T('#d9a13a', [x - w / 2, 0, 0.85], [x - w / 2, H + 0.25, 0.85], 0.045, 0.045, 5), T('#b98a34', [x - w / 2, 0.2, 0.85], [x + w / 2, H - 0.2, 0.85], 0.028, 0.028, 4)]), [1.45, H + 0.1].map((y) => T('#d9a13a', [-len / 2, y, 0.85], [len / 2, y, 0.85], 0.04, 0.04, 5)), C('#8a6242', len, 0.06, 0.42, 0, 1.52, 0.72)])
    malla(g, luces(reparte(len, 0.9, (x) => C('#fff', 0.5, 0.05, 0.2, x, 0.05, 1.25))), brillo('#ffb347', 1.4), false)
  } else if (estado === 'roido') {
    pone(mordido(d.muro(len), 11, 0.9, (x) => H - 0.95 * max(0, cos((x - len * 0.12) * 1.15))))
    // Marcas de mandíbula y baba de bicho.
    pone([varios(6, (i) => T('#1d1718', [-1.1 + i * 0.5, 1.75 - (i % 2) * 0.35, 0.5], [-0.75 + i * 0.5, 1.05 - (i % 2) * 0.2, 0.62], 0.05, 0.012, 5)), varios(5, (i) => T('#8fa632', [-1 + i * 0.52, 1.5 - (i % 2) * 0.4, 0.6], [-0.98 + i * 0.52, 0.75 - (i % 3) * 0.2, 0.62], 0.1, 0.02, 6)), cascotes(d, len * 0.8, 9, 3)])
  } else {
    pone(mordido(d.muro(len), 23, 1.6, (x) => 0.35 + 1.5 * Math.min(1, (Math.abs(x) / (len / 2)) ** 2)))
    pone([cascotes(d, len, 24, 8), varios(4, (i) => T('#6b4a3a', [-1.2 + i * 0.8, 0.5, 0], [-1 + i * 0.75, 1.15 + (i % 2) * 0.35, 0.25 - (i % 3) * 0.2], 0.03, 0.02, 4))])
  }
  return g
}

export function murallaEntera(v, len, mat) {
  const d = MURALLAS[v]
  const g = new THREE.Group()
  malla(g, une(d.muro(len)), mat.METAL)
  malla(g, luces(d.brilla(len)), brillo(d.luz, 1.3), false)
  return g
}
export function pieza(v, cual, mat) {
  const d = MURALLAS[v]
  const g = new THREE.Group()
  malla(g, une(d[cual]()), mat.METAL)
  if (cual === 'torre') malla(g, luces(d.torreLuz()), brillo(d.luz, 1), false)
  return g
}
