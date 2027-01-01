/**
 * Los edificios de los módulos (§24), «Bastiones»: la versión menor del reducto de su taller
 * (`muralla/reductos.js`). Una plataforma hexagonal con parapeto bajo y luz azul por detrás y por
 * los lados, postes del color de su material y, en el centro, sobre un plato, la pieza del módulo en
 * grande: se reconoce sin texto. Miran a +z, con el frente abierto para las luces del nivel.
 *
 * Devuelven `{ cuerpo, azul, calida }`: la geometría con color y lo que brilla.
 */
import { B, C, lados, luces, T, une, varios } from '../muralla/piezas'

const { PI, cos, sin } = Math
const D = '#2f3138'; const Z = '#5c616c'; const A = '#98a0ab'; const K = '#b9bec7'
const O = '#d9a13a'; const W = '#efe8da'; const V = '#4f5a3a'
const METAL = '#c65f35'; const MINERAL = '#b0569a'; const HIELO = '#7fc4d8'
const R = 1.38
const lado = (i) => (i * PI) / 3 + PI / 6

/** La plataforma: el suelo, el parapeto (menos al sur), los postes en `c` y el plato. */
const plataforma = (c) => [
  // Girados para que un lado, y no un vértice, mire al sur: ahí van las luces del nivel.
  T(Z, [0, 0, 0], [0, 0.1, 0], R + 0.16, R + 0.1, 6).rotateY(PI / 6), T('#3a3d45', [0, 0.09, 0], [0, 0.13, 0], R - 0.06, R - 0.06, 6).rotateY(PI / 6),
  varios(6, (i) => {
    const a = lado(i); const x = cos(a) * R * 0.87; const z = sin(a) * R * 0.87
    if (i === 1) return []
    // Los dos paños de delante, a media altura: dejan ver la pieza.
    const h = i === 0 || i === 2 ? 0.26 : 0.44
    return [C(A, R * 0.92, h, 0.2, x, 0.1 + h / 2, z, 0, -a + PI / 2, 0, 0.03), C(Z, R * 0.98, 0.07, 0.28, x, 0.13 + h, z, 0, -a + PI / 2, 0, 0.02),
      lados((k) => C(K, 0.2, 0.1, 0.3, x + sin(a) * k * 0.36, 0.2 + h, z - cos(a) * k * 0.36, 0, -a + PI / 2, 0, 0.02))]
  }),
  varios(6, (i) => { const a = (i * PI) / 3; const x = cos(a) * R; const z = sin(a) * R
    return [T(Z, [x, 0.1, z], [x, 0.82, z], 0.16, 0.13, 6), T(c, [x, 0.82, z], [x, 0.9, z], 0.18, 0.18, 6), T(K, [x, 0.9, z], [x, 0.97, z], 0.13, 0.07, 6)] }),
  T(Z, [0, 0.12, 0], [0, 0.22, 0], 0.78, 0.72, 12), T(O, [0, 0.22, 0], [0, 0.25, 0], 0.68, 0.68, 12), T(Z, [0, 0.24, 0], [0, 0.28, 0], 0.58, 0.58, 12),
]
const luzAzul = () => varios(6, (i) => {
  const a = lado(i)
  if (i === 1) return []
  const h = i === 0 || i === 2 ? 0.26 : 0.44
  return C('#fff', R * 0.8, 0.04, 0.04, cos(a) * (R * 0.87 + 0.11), 0.06 + h * 0.6, sin(a) * (R * 0.87 + 0.11), 0, -a + PI / 2, 0, 0.01)
})
/** Un cajón con su banda, para acompañar. */
const cajon = (x, z, ry, c = V) => [C(c, 0.4, 0.24, 0.28, x, 0.25, z, 0, ry), C(O, 0.42, 0.06, 0.3, x, 0.29, z, 0, ry, 0, 0.01)]

/** La pieza de cada módulo sobre el plato (a partir de y = 0,28): `[material, fijo, luz]`. */
const PIEZAS = {
  // Blindaje: una plancha grande en su caballete, con la banda dorada, y dos más apoyadas.
  blindaje: [METAL, () => [
    lados((s) => T(Z, [s * 0.5, 0.28, -0.12], [s * 0.42, 1.25, 0.02], 0.06, 0.05, 6)), C(Z, 1.1, 0.08, 0.1, 0, 0.5, -0.1),
    C(W, 1.15, 0.95, 0.14, 0, 1, 0.06, -0.14, 0, 0, 0.05), C(K, 0.95, 0.75, 0.06, 0, 1, 0.15, -0.14, 0, 0, 0.03),
    C(O, 0.2, 0.78, 0.08, 0, 1, 0.19, -0.14), C(O, 0.98, 0.16, 0.08, 0, 1.1, 0.18, -0.14),
    lados((s) => lados((r) => B(D, 0.05, s * 0.44, 1 + r * 0.34, 0.16 - r * 0.045, 1, 1, 1, 0))),
    C(A, 0.8, 0.62, 0.08, -0.55, 0.52, -0.62, 0.5, 0.6), C(K, 0.7, 0.5, 0.08, 0.6, 0.48, -0.6, 0.55, -0.5), cajon(0.72, 0.55, 0.9),
  ]],
  // Motor: el bloque con sus aletas, el volante y dos escapes.
  motor: [METAL, () => [
    C(Z, 0.95, 0.16, 0.7, 0, 0.36, 0), T(A, [-0.5, 0.82, 0], [0.5, 0.82, 0], 0.4, 0.4, 12),
    varios(6, (i) => T(D, [-0.42 + i * 0.16, 0.82, 0], [-0.36 + i * 0.16, 0.82, 0], 0.46, 0.46, 12)),
    T(O, [0.5, 0.82, 0], [0.62, 0.82, 0], 0.5, 0.5, 14), T(D, [0.62, 0.82, 0], [0.66, 0.82, 0], 0.2, 0.2, 8),
    varios(6, (i) => { const a = (i * PI) / 3; return C(D, 0.05, 0.16, 0.16, 0.63, 0.82 + sin(a) * 0.38, cos(a) * 0.38, a, 0, 0, 0.01) }),
    T(W, [-0.5, 0.82, 0], [-0.68, 0.82, 0], 0.3, 0.24, 10),
    lados((s) => [T(K, [-0.2, 1.15, s * 0.22], [-0.2, 1.7, s * 0.3], 0.08, 0.07, 7), T(METAL, [-0.2, 1.5, s * 0.275], [-0.2, 1.58, s * 0.285], 0.085, 0.085, 7)]),
    T(K, [0.1, 1.18, 0], [0.3, 1.32, 0], 0.06, 0.06, 6), cajon(-0.7, 0.62, -0.5), C(METAL, 0.3, 0.34, 0.3, 0.72, 0.3, 0.6, 0, 0.4),
  ]],
  // Reparación: la grúa de taller con su gancho y la llave, y el banco de herramientas.
  reparacion: [METAL, () => [
    T(Z, [-0.3, 0.28, -0.2], [-0.3, 0.5, -0.2], 0.28, 0.24, 8), T(O, [-0.3, 0.5, -0.2], [-0.3, 1.65, -0.2], 0.09, 0.08, 6),
    C(O, 1.25, 0.12, 0.14, 0.22, 1.66, -0.2), T('#b98a34', [-0.3, 1.2, -0.2], [0.35, 1.62, -0.2], 0.03, 0.03, 4),
    C(Z, 0.2, 0.18, 0.22, 0.7, 1.55, -0.2), T(D, [0.7, 1.46, -0.2], [0.7, 1.1, -0.2], 0.015, 0.015, 4), C(K, 0.12, 0.1, 0.12, 0.7, 1.06, -0.2),
    T(K, [0.7, 1, -0.2], [0.7, 0.62, -0.2], 0.05, 0.05, 6), C(K, 0.3, 0.12, 0.1, 0.7, 0.58, -0.2), lados((s) => C(K, 0.09, 0.16, 0.1, 0.7 + s * 0.11, 0.48, -0.2)),
    C(A, 0.9, 0.36, 0.42, 0.05, 0.46, 0.5), C(METAL, 0.96, 0.05, 0.48, 0.05, 0.66, 0.5, 0, 0, 0, 0.01),
    C(O, 0.08, 0.04, 0.4, -0.2, 0.7, 0.5, 0, 0.4), T(D, [0.1, 0.7, 0.4], [0.35, 0.7, 0.6], 0.03, 0.03, 5), C('#c4432e', 0.22, 0.14, 0.14, 0.3, 0.75, 0.42),
  ]],
  // Munición: tres proyectiles en su armazón y las cajas.
  municion: [MINERAL, () => [
    C(Z, 1.15, 0.1, 0.5, 0, 0.33, -0.1), lados((s) => C(Z, 0.08, 0.8, 0.08, s * 0.6, 0.7, -0.1)), C(Z, 1.28, 0.07, 0.12, 0, 0.78, -0.32),
    varios(3, (i) => { const x = (i - 1) * 0.38; const h = i === 1 ? 0.15 : 0
      return [T(O, [x, 0.38, -0.1], [x, 1.05 + h, -0.1], 0.16, 0.16, 10), T(D, [x, 0.38, -0.1], [x, 0.46, -0.1], 0.175, 0.175, 10),
        T(MINERAL, [x, 0.98 + h, -0.1], [x, 1.06 + h, -0.1], 0.165, 0.165, 10), T(W, [x, 1.06 + h, -0.1], [x, 1.42 + h, -0.1], 0.16, 0.02, 10)] }),
    cajon(-0.5, 0.6, 0.25), cajon(0.05, 0.64, -0.2, '#5d6a44'),
    varios(5, (i) => T(O, [0.5 + i * 0.07, 0.3, 0.6], [0.5 + i * 0.07, 0.46, 0.6], 0.03, 0.005, 5)),
  ]],
  // Cadencia: un cañón rotativo de seis tubos en su afuste, con la cinta.
  cadencia: [MINERAL, () => [
    T(Z, [0, 0.28, -0.15], [0, 0.55, -0.15], 0.3, 0.24, 8), lados((s) => C(Z, 0.1, 0.55, 0.3, s * 0.26, 0.78, -0.15)),
    C(A, 0.44, 0.42, 0.6, 0, 0.98, -0.3, -0.22, 0, 0, 0.06), C(MINERAL, 0.48, 0.08, 0.5, 0, 1.2, -0.34, -0.22, 0, 0, 0.02),
    varios(6, (i) => { const a = (i * PI) / 3; return T(D, [cos(a) * 0.12, 1.02 + sin(a) * 0.12, -0.05], [cos(a) * 0.12, 1.22 + sin(a) * 0.12, 0.88], 0.045, 0.045, 6) }),
    T(K, [0, 1.09, 0.25], [0, 1.1, 0.3], 0.2, 0.2, 10), T(K, [0, 1.19, 0.72], [0, 1.2, 0.77], 0.2, 0.2, 10), T(O, [0, 1.21, 0.84], [0, 1.23, 0.9], 0.19, 0.19, 10),
    T(O, [0.3, 0.9, -0.3], [0.52, 0.9, -0.3], 0.26, 0.26, 12), T(D, [0.52, 0.9, -0.3], [0.55, 0.9, -0.3], 0.18, 0.18, 10),
    varios(5, (i) => C(i % 2 ? O : D, 0.1, 0.05, 0.12, -0.3 - i * 0.07, 0.86 - i * 0.12, -0.3, 0, 0, 0.5, 0.01)), cajon(-0.62, -0.32, 0.3),
  ]],
  // La pieza propia: un prototipo bajo su armazón, con la estrella en lo alto.
  propia: [MINERAL, () => [
    varios(3, (i) => { const a = (i * PI * 2) / 3 + PI / 6; return [T(Z, [cos(a) * 0.55, 0.28, sin(a) * 0.55], [cos(a) * 0.2, 1.45, sin(a) * 0.2], 0.05, 0.04, 5),
      T(O, [cos(a) * 0.45, 0.62, sin(a) * 0.45], [cos(a + 2.094) * 0.45, 0.62, sin(a + 2.094) * 0.45], 0.025, 0.025, 4)] }),
    T(D, [0, 0.28, 0], [0, 0.48, 0], 0.34, 0.3, 10), B(MINERAL, 0.3, 0, 0.78, 0, 1, 1.15, 1, 1), T(K, [0, 0.68, 0], [0, 0.74, 0], 0.33, 0.33, 12),
    T(Z, [0, 1.42, 0], [0, 1.6, 0], 0.22, 0.16, 8), T(K, [0, 1.6, 0], [0, 1.78, 0], 0.03, 0.03, 5),
    varios(5, (i) => { const a = (i * PI * 2) / 5 + PI / 2; return T(O, [0, 1.95, 0], [cos(a) * 0.3, 1.95 + sin(a) * 0.3, 0], 0.07, 0.01, 4) }),
    B(O, 0.1, 0, 1.95, 0, 1, 1, 0.6, 1), cajon(0.7, 0.45, 0.8), cajon(-0.68, 0.5, -0.7, '#5d6a44'),
  ], () => [B('#fff', 0.12, 0, 1.12, 0, 1, 1, 1, 1)]],
  // Refrigeración: dos depósitos con su serpentín y el ventilador.
  refrigeracion: [HIELO, () => [
    lados((s) => [T(W, [s * 0.36, 0.3, -0.2], [s * 0.36, 1.25, -0.2], 0.3, 0.3, 12), B(W, 0.3, s * 0.36, 1.25, -0.2, 1, 0.55, 1, 1),
      T(HIELO, [s * 0.36, 0.7, -0.2], [s * 0.36, 0.84, -0.2], 0.31, 0.31, 12), T(Z, [s * 0.36, 0.28, -0.2], [s * 0.36, 0.36, -0.2], 0.34, 0.34, 12),
      T(K, [s * 0.36, 1.4, -0.2], [s * 0.36, 1.55, -0.2], 0.05, 0.05, 6)]),
    T(K, [-0.36, 1.55, -0.2], [0.36, 1.55, -0.2], 0.05, 0.05, 6), T(D, [0, 1.55, -0.2], [0, 1.62, -0.2], 0.09, 0.09, 8),
    C(Z, 0.8, 0.62, 0.22, 0, 0.6, 0.45, 0, 0, 0, 0.04), T(D, [0, 0.6, 0.55], [0, 0.6, 0.58], 0.26, 0.26, 12),
    varios(4, (i) => C(K, 0.46, 0.08, 0.03, 0, 0.6, 0.6, 0, 0, (i * PI) / 4, 0.01)),
    varios(3, (i) => T(HIELO, [-0.62, 0.36 + i * 0.16, 0.2], [-0.62, 0.36 + i * 0.16, 0.7], 0.04, 0.04, 5)),
  ]],
  // Óptica: el visor sobre su trípode, con la lente encendida, y la antena.
  optica: [HIELO, () => [
    varios(3, (i) => { const a = (i * PI * 2) / 3 + PI / 2; return T(Z, [cos(a) * 0.5, 0.28, sin(a) * 0.5 - 0.1], [0, 0.95, -0.1], 0.05, 0.06, 5) }),
    T(D, [0, 0.9, -0.1], [0, 1.08, -0.1], 0.14, 0.12, 8), lados((s) => C(Z, 0.07, 0.36, 0.2, s * 0.24, 1.22, -0.1)),
    T(A, [0, 1.12, -0.55], [0, 1.42, 0.45], 0.2, 0.3, 12), T(HIELO, [0, 1.25, -0.1], [0, 1.28, 0], 0.27, 0.28, 12),
    T(D, [0, 1.42, 0.45], [0, 1.45, 0.55], 0.34, 0.34, 12), T(D, [0, 1.12, -0.55], [0, 1.09, -0.65], 0.14, 0.14, 8),
    C(K, 0.1, 0.1, 0.5, 0.24, 1.42, 0, -0.29), T(Z, [-0.75, 0.13, -0.55], [-0.75, 1.5, -0.55], 0.04, 0.025, 5),
    T(W, [-0.75, 1.45, -0.62], [-0.75, 1.58, -0.4], 0.08, 0.3, 10), cajon(0.7, 0.5, 0.7),
  ], () => [T('#fff', [0, 1.437, 0.5], [0, 1.45, 0.56], 0.27, 0.27, 12)], '#7df0ff'],
}

export const MODULOS = Object.keys(PIEZAS)
/** La pieza, más grande que como está modelada, sin despegarla del plato. */
const CRECE = 1.28
const grande = (g) => g.scale(CRECE, CRECE, CRECE).translate(0, 0.28 * (1 - CRECE), 0)

export function bastion(key) {
  const [color, fijo, luz, tono] = PIEZAS[key]
  return {
    cuerpo: une(plataforma(color), grande(une(fijo()))),
    azul: luces(luzAzul()),
    calida: luz ? grande(luces(luz())) : null,
    tono: tono ?? '#ffc468',
  }
}

/** La base de un módulo, de alto 1 (se estira con su nivel): hexagonal, como su bastión. */
export const baseDeBastion = () => une(T('#4a4d56', [0, 0, 0], [0, 1, 0], 1.85, 1.85, 6), T('#3a3d45', [0, 0.82, 0], [0, 0.9, 0], 1.89, 1.89, 6)).rotateY(PI / 6)
