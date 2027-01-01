/**
 * Los talleres, «Reductos»: un emplazamiento hexagonal con el parapeto de la muralla y, en el centro,
 * su máquina en grande sobre un pedestal. El del Trípode lleva su cañón sobre tres patas; los demás,
 * la máquina entera (`automatas.estatua`). Los torreones van del color del chasis, y cada uno guarda
 * junto al parapeto lo que gasta. Miran a +z y caben en una casilla.
 *
 * Devuelven `{ cuerpo, azul, calida, tono }`: la geometría con color y lo que brilla.
 */
import { estatua } from './automatas'
import { COLORES } from './colores'
import { B, C, luces, lados, T, une, varios } from './piezas'

const { PI, cos, sin, min, max } = Math
const D = '#2f3138'; const Z = '#5c616c'; const A = '#98a0ab'; const K = '#b9bec7'
const O = '#d9a13a'; const W = '#efe8da'; const V = '#4f5a3a'; const S = '#b59a6a'
const R = 1.95
const lado = (i) => (i * PI) / 3 + PI / 6

/** Franja de peligro a lo largo de X, centrada en (x, y, z). */
const rayas = (w, x, y, z, n = 6, h = 0.14, ry = 0) => varios(n, (i) => {
  const u = (i - (n - 1) / 2) * (w / n)
  return C(i % 2 ? O : D, w / n, h, 0.06, x + cos(ry) * u, y, z - sin(ry) * u, 0, ry, 0, 0.01)
})
/** Una rejilla de ventilación mirando a +z (o girada `ry`). */
const rejilla = (x, y, z, w = 0.5, h = 0.36, ry = 0) => [C(D, w, h, 0.06, x, y, z, 0, ry),
  varios(3, (i) => C(K, w * 0.86, 0.04, 0.09, x, y + (i - 1) * h * 0.28, z, 0.5, ry, 0, 0.01))]
/** Un montón de sacos terreros, en arco. */
const sacos = (x, z, n = 4, giro = 0) => varios(2, (f) => varios(n - f, (i) => {
  const a = giro + (i - (n - f - 1) / 2) * 0.42
  return B(f ? '#c4aa78' : S, 0.19, x + sin(a) * 0.1 + (i - (n - f - 1) / 2) * 0.33 * cos(giro), 0.1 + f * 0.17,
    z - (i - (n - f - 1) / 2) * 0.33 * sin(giro), 1.15, 0.55, 0.8, 1)
}))
/** Una caja de munición con su banda. */
const cajon = (x, y, z, ry = 0, c = V) => [C(c, 0.5, 0.3, 0.34, x, y + 0.15, z, 0, ry), C(O, 0.52, 0.07, 0.36, x, y + 0.2, z, 0, ry, 0, 0.01),
  C(D, 0.12, 0.08, 0.05, x + sin(ry) * 0.18, y + 0.16, z + cos(ry) * 0.18, 0, ry, 0, 0.01)]
/** Un mástil con su antena. */
const mastil = (x, y, z, h) => [T(K, [x, y, z], [x, y + h, z], 0.045, 0.025, 5), C(K, 0.3, 0.03, 0.03, x, y + h * 0.7, z, 0, 0, 0, 0.01),
  C(K, 0.2, 0.03, 0.03, x, y + h * 0.85, z, 0, 0, 0, 0.01)]
/** Un foco sobre su poste: el poste y dónde va la luz. */
const foco = (x, z, h, ry) => ({
  cuerpo: [T(Z, [x, 0, z], [x, h, z], 0.06, 0.05, 6), C(D, 0.3, 0.2, 0.2, x, h + 0.08, z, 0.35, ry)],
  luz: C('#fff', 0.24, 0.14, 0.04, x + sin(ry) * 0.1, h + 0.045, z + cos(ry) * 0.1, 0.35, ry, 0, 0.01),
})
/**
 * **El cañón del Trípode**, la firma del taller: la cuna, el escudo naranja, el tubo con su freno de
 * boca y el tambor. Apunta a +z y hacia arriba; `s` lo escala, con el pivote en (x, y, z).
 */
function canon(N, x, y, z, s = 1, alza = 0.32) {
  const u = (l, h = 0) => [x, y + (sin(alza) * l + cos(alza) * h) * s, z + (cos(alza) * l - sin(alza) * h) * s]
  return [
    T(D, [x, y - 0.32 * s, z], [x, y - 0.12 * s, z], 0.46 * s, 0.4 * s, 12), T(K, [x, y - 0.14 * s, z], [x, y - 0.06 * s, z], 0.5 * s, 0.5 * s, 12),
    lados((l) => C(Z, 0.12 * s, 0.5 * s, 0.42 * s, x + l * 0.3 * s, y + 0.06 * s, z)),
    B(N, 0.3 * s, x, y + 0.14 * s, z, 1, 0.95, 1.1, 1),
    C(N, 0.78 * s, 0.5 * s, 0.1 * s, ...u(0.32, 0.02), -alza, 0, 0, 0.03), C(D, 0.24 * s, 0.24 * s, 0.14 * s, ...u(0.34, 0.02), -alza),
    T(D, u(-0.35), u(1.15), 0.13 * s, 0.105 * s, 10), T(K, u(0.45), u(0.62), 0.16 * s, 0.16 * s, 10),
    T(O, u(1.1), u(1.42), 0.17 * s, 0.17 * s, 10), T(D, u(1.42), u(1.5), 0.13 * s, 0.13 * s, 10),
    varios(3, (i) => T(D, u(1.16 + i * 0.09, 0), u(1.16 + i * 0.09, 0.001), 0.18 * s, 0.18 * s, 6)),
    T(A, [x - 0.42 * s, y + 0.1 * s, z - 0.12 * s], [x - 0.6 * s, y + 0.1 * s, z - 0.12 * s], 0.2 * s, 0.2 * s, 10),
    T(O, [x - 0.6 * s, y + 0.1 * s, z - 0.12 * s], [x - 0.63 * s, y + 0.1 * s, z - 0.12 * s], 0.15 * s, 0.15 * s, 10),
    T(D, u(-0.35), u(-0.5), 0.16 * s, 0.14 * s, 8),
  ]
}

/** El recinto, igual para todos: la base, el parapeto, los torreones en `N` y la entrada al sur. */
const recinto = (N) => [
  T(Z, [0, 0, 0], [0, 0.3, 0], 2.25, 2.1, 6), T('#3a3d45', [0, 0.28, 0], [0, 0.34, 0], 2, 2, 6),
  varios(6, (i) => {
    const a = lado(i); const c = cos(a) * R * 0.87; const s = sin(a) * R * 0.87
    if (i === 1) return []
    return [C(A, 1.9, 0.62, 0.3, c, 0.62, s, 0, -a + PI / 2, 0, 0.04), C(Z, 2, 0.1, 0.4, c, 0.96, s, 0, -a + PI / 2, 0, 0.02),
      varios(3, (k) => C(K, 0.3, 0.16, 0.42, c + sin(a) * (k - 1) * 0.66, 1.08, s - cos(a) * (k - 1) * 0.66, 0, -a + PI / 2, 0, 0.02)),
      C(D, 0.5, 0.14, 0.34, c, 0.6, s, 0, -a + PI / 2, 0, 0.02)]
  }),
  varios(6, (i) => { const a = (i * PI) / 3; return [T(Z, [cos(a) * R, 0.3, sin(a) * R], [cos(a) * R, 1.3, sin(a) * R], 0.24, 0.2, 6),
    T(N, [cos(a) * R, 1.3, sin(a) * R], [cos(a) * R, 1.4, sin(a) * R], 0.26, 0.26, 6), T(K, [cos(a) * R, 1.4, sin(a) * R], [cos(a) * R, 1.5, sin(a) * R], 0.2, 0.1, 6)] }),
  rayas(1.5, 0, 0.36, 1.72, 6, 0.1), C(Z, 1.5, 0.1, 0.7, 0, 0.18, 2.02, 0.28), sacos(-1.25, 1.95, 3, 0.55), sacos(1.25, 1.95, 3, -0.55),
  // El pedestal, con su aro.
  T(Z, [0, 0.34, 0], [0, 0.5, 0], 1.1, 1.02, 12), T(O, [0, 0.5, 0], [0, 0.54, 0], 0.98, 0.98, 12), T(Z, [0, 0.52, 0], [0, 0.58, 0], 0.86, 0.86, 12),
  // El banco de piezas y la munición, pegados al parapeto.
  C(A, 0.9, 0.5, 0.5, -1.05, 0.6, -0.95, 0, 0.55), C(N, 0.96, 0.06, 0.56, -1.05, 0.87, -0.95, 0, 0.55, 0, 0.01), rejilla(-0.92, 0.6, -0.72, 0.5, 0.26, -0.5),
  cajon(1.2, 0.34, 0.55, 1.1), cajon(1.35, 0.34, 0.05, 1.4, '#5d6a44'), cajon(1.25, 0.64, 0.3, 1.2),
  mastil(-1.69, 1.5, -0.97, 1.5),
]
const luzAzul = () => varios(6, (i) => {
  const a = lado(i)
  return i === 1 ? [] : C('#fff', 1.7, 0.05, 0.05, cos(a) * (R * 0.87 + 0.17), 0.82, sin(a) * (R * 0.87 + 0.17), 0, -a + PI / 2, 0, 0.01)
})

/** Lo que gasta cada máquina, amontonado junto al parapeto. */
const fila = (f) => varios(3, (i) => f(1 + i * 0.16, -0.75 - i * 0.1, i))
const ACOPIO = {
  raso: () => fila((x, z) => [T(O, [x, 0.34, z], [x, 0.8, z], 0.08, 0.08, 7), T(D, [x, 0.8, z], [x, 0.98, z], 0.08, 0.01, 7)]),
  cryo: (c) => fila((x, z, i) => (i === 1 ? [] : [T(W, [x, 0.34, z], [x, 1.05, z], 0.17, 0.17, 10), B(W, 0.17, x, 1.05, z, 1, 0.6, 1, 1), T(c, [x, 0.66, z], [x, 0.78, z], 0.18, 0.18, 10)])),
  mortero: (c) => fila((x, z) => [T(A, [x, 0.34, z], [x, 0.86, z], 0.12, 0.12, 8), T(c, [x, 0.86, z], [x, 1.12, z], 0.12, 0.02, 8)]),
  zumbador: (c) => [T(D, [1.1, 0.36, -0.85], [1.1, 0.4, -0.85], 0.42, 0.42, 12), varios(12, (j) => { const b = (j * PI) / 6; const e = ((j + 1) * PI) / 6
    return T(j % 6 ? A : c, [1.1 + cos(b) * 0.36, 0.46, -0.85 + sin(b) * 0.36], [1.1 + cos(e) * 0.36, 0.46, -0.85 + sin(e) * 0.36], 0.04, 0.04, 4) }),
  C(K, 0.66, 0.02, 0.08, 1.1, 0.5, -0.85, 0, 0.5), C(K, 0.66, 0.02, 0.08, 1.1, 0.5, -0.85, 0, 0.5 + PI / 2)],
  rodillo: (c) => fila((x, z, i) => varios(2, (k) => T(k ? c : K, [x, 0.34, z + k * 0.2 - 0.1], [x, 0.78 - i * 0.06, z + k * 0.2 - 0.1], 0.1, 0.01, 5))),
  remachadora: (c) => [T(O, [1.05, 0.55, -1], [1.35, 0.55, -0.7], 0.22, 0.22, 10), T(D, [1.03, 0.55, -1.02], [1.05, 0.55, -1], 0.24, 0.24, 10), T(D, [1.35, 0.55, -0.7], [1.37, 0.55, -0.68], 0.24, 0.24, 10),
    varios(4, (i) => T(c, [0.95 + i * 0.12, 0.34, -0.45], [0.95 + i * 0.12, 0.5, -0.45], 0.035, 0.035, 5))],
}

/** El Trípode: el cañón sobre sus tres patas, tan grande como el recinto. */
function tripode(N) {
  return {
    m: [varios(3, (i) => {
      const a = (i * PI * 2) / 3 + PI / 2
      const pie = [cos(a) * 1.02, 0.56, sin(a) * 1.02]; const rod = [cos(a) * 0.82, 1.5, sin(a) * 0.82]; const alto = [cos(a) * 0.26, 1.82, sin(a) * 0.26]
      return [T(D, pie, rod, 0.13, 0.1, 7), T(N, rod, alto, 0.12, 0.14, 7), B(K, 0.17, ...rod, 1, 1, 1, 1),
        T(Z, [pie[0], 0.54, pie[2]], [pie[0], 0.66, pie[2]], 0.26, 0.2, 8), C(N, 0.3, 0.34, 0.12, cos(a) * 0.92, 1.05, sin(a) * 0.92, 0, -a + PI / 2, 0.16, 0.02)]
    }),
    T(Z, [0, 1.72, 0], [0, 1.98, 0], 0.5, 0.42, 10), canon(N, 0, 2.3, 0, 1.05, 0.38),
    T(D, [0, 0.58, 0], [0, 1.72, 0], 0.1, 0.1, 6), T(K, [0, 0.9, 0], [0, 1.02, 0], 0.16, 0.16, 8)],
    l: varios(3, (i) => { const a = (i * PI * 2) / 3 + PI / 2; return B('#fff', 0.06, cos(a) * 0.98, 1.5, sin(a) * 0.98, 1, 1, 1, 0) }),
  }
}

/** Los demás: la máquina entera sobre el pedestal, mirando a la entrada y a la medida del recinto. */
function enPedestal(chasis) {
  const { m, l, colorLuz } = estatua(chasis)
  m.computeBoundingBox()
  const caja = m.boundingBox
  const s = min(1.05, 2.5 / max(caja.max.x - caja.min.x, caja.max.z - caja.min.z), 2.5 / caja.max.y)
  const cx = (caja.max.x + caja.min.x) / 2; const cz = (caja.max.z + caja.min.z) / 2
  // El que vuela, sobre un poste; los demás, posados.
  const sube = chasis === 'zumbador' ? 0.25 : 0
  const pon = (g) => g.translate(-cx, 0, -cz).scale(s, s, s).rotateY(-PI / 2 + 0.35).translate(0, 0.58 + sube, 0)
  return {
    m: [pon(m), chasis === 'zumbador' ? [T(D, [0, 0.58, 0], [0, 0.58 + sube + 1.05 * s, 0], 0.07, 0.05, 6), T(K, [0, 0.58, 0], [0, 0.7, 0], 0.3, 0.2, 8)] : []],
    l: pon(l), colorLuz,
  }
}

export const REDUCTOS = Object.keys(ACOPIO)

export function reducto(chasis) {
  const N = COLORES[chasis]
  const centro = chasis === 'raso' ? tripode(N) : enPedestal(chasis)
  const fa = foco(-1.2, 1.5, 1.6, 0.4); const fb = foco(1.2, -1.45, 1.9, 2.6)
  return {
    cuerpo: une(recinto(N), centro.m, ACOPIO[chasis](N), fa.cuerpo, fb.cuerpo),
    azul: luces(luzAzul()),
    calida: luces(fa.luz, fb.luz, B('#fff', 0.05, -1.69, 3.02, -0.97, 1, 1, 1, 0), chasis === 'raso' ? centro.l : []),
    propia: chasis === 'raso' ? null : centro.l,
    tono: centro.colorLuz ?? '#ff9a3c',
  }
}
