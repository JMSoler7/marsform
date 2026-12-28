/**
 * PROPUESTAS, para elegir y tirar. Tema 1: el tirador, tres versiones trabajadas del Infante.
 * Devuelven lo mismo que `cuerpoTirador` del juego. El arma está en y = 0 y mira a +x; los pies, en -1,3.
 */
import * as THREE from 'three'
import { brillo, malla } from '../game/muralla/modelos'
import { B, C, cos, lados, luces, PI, sin, T, une, varios } from './piezas'

const ACERO = '#4a4e57'
const NEGRO = '#23252a'
const LATON = '#d9a441'

const bota = (c, x, z) => [C(c.bota, 0.5, 0.17, 0.28, x + 0.07, -1.21, z, 0, 0, 0, 0.07), C(NEGRO, 0.54, 0.07, 0.32, x + 0.07, -1.27, z), C(c.placa2, 0.17, 0.12, 0.29, x + 0.24, -1.13, z)]
/** Una pierna: muslo, rodillera, espinillera con su nervio, correas y bota. */
const pierna = (c, s, x, g = 1) => [
  T(c.tela, [-0.92, -0.5, 0.18 * s], [x + 0.13, -0.82, 0.29 * s], 0.17 * g, 0.14 * g), T(c.tela, [x + 0.13, -0.82, 0.29 * s], [x, -1.18, 0.29 * s], 0.13 * g, 0.11 * g),
  C(c.placa, 0.2 * g, 0.34, 0.27 * g, (x - 0.92) / 2 + 0.16, -0.62, 0.27 * s, 0, 0, 0.5), B(c.placa2, 0.15 * g, x + 0.2, -0.82, 0.29 * s, 0.8, 1, 1, 1),
  C(c.placa, 0.14 * g, 0.33, 0.26 * g, x + 0.12, -1.02, 0.29 * s, 0, 0, 0.12), C(c.placa2, 0.05, 0.28, 0.06, x + 0.2, -1.01, 0.29 * s), C(NEGRO, 0.33 * g, 0.045, 0.31 * g, x + 0.03, -0.95, 0.29 * s), bota(c, x, 0.29 * s),
]
/** Un brazo hasta la empuñadura: hombro, codera, antebrazo blindado y guante con dedos. */
const brazo = (c, s, m, g = 1) => {
  const h = [-0.82, 0.32, 0.45 * s * g]
  const k = [-0.5, -0.06, 0.55 * s * g]
  return [T(c.tela, h, k, 0.13 * g, 0.12 * g), B(c.placa2, 0.125 * g, ...k, 1, 1, 1, 1), T(c.placa, k, [m[0] - 0.1, m[1], m[2]], 0.14 * g, 0.1 * g), T(NEGRO, [m[0] - 0.16, m[1], m[2]], [m[0] - 0.1, m[1], m[2]], 0.12 * g),
    C(c.bota, 0.16, 0.15, 0.13, ...m, 0, 0, 0, 0.05), varios(3, (i) => C(c.bota, 0.05, 0.06, 0.15, m[0] + 0.07, m[1] + 0.05 - i * 0.06, m[2]))]
}
/** Una cinta de cartuchos por los puntos dados. */
const cinta = (p, n = 5) => p.slice(1).flatMap((q, j) => varios(n, (i) => {
  const k = i / n
  const [x, y, z] = p[j].map((v, a) => v + (q[a] - v) * k)
  return [T(LATON, [x - 0.1, y, z], [x + 0.07, y, z], 0.028, 0.028, 5), T('#a8512f', [x + 0.07, y, z], [x + 0.13, y, z], 0.024, 0.006, 5)]
}))
const tripode = [T(ACERO, [0.35, -0.28, 0], [0.35, -0.7, 0], 0.09, 0.12), B(NEGRO, 0.14, 0.35, -0.66, 0),
  [[1.05, 0], [-0.1, 0.62], [-0.1, -0.62]].map(([x, z]) => [T(ACERO, [0.35, -0.66, 0], [x, -1.24, z], 0.06, 0.045), B(NEGRO, 0.1, x, -1.25, z, 1, 0.5, 1, 1)])]

/** Pecho con peto partido, cuello, cinturón con bolsas y espaldar. */
const tronco = (c, g = 1) => [
  C(c.tela, 0.46 * g, 0.74, 0.62 * g, -0.92, 0.02, 0, 0, 0, -0.1, 0.14), lados((s) => C(c.placa, 0.2, 0.36, 0.31 * g, -0.7 + (g - 1) * 0.22, 0.17, 0.165 * s * g, 0, s * -0.16, -0.12, 0.07)),
  varios(3, (i) => C(c.placa, 0.14, 0.09, (0.5 - i * 0.04) * g, -0.7 + (g - 1) * 0.2, -0.09 - i * 0.105, 0)), C(NEGRO, 0.5 * g, 0.1, 0.66 * g, -0.92, -0.38, 0), C(LATON, 0.05, 0.08, 0.13, -0.66 + (g - 1) * 0.2, -0.38, 0),
  varios(5, (i) => { const a = (i - 2) * 0.62 + PI; return C(c.lona, 0.14, 0.18, 0.17, -0.92 + cos(a) * 0.3 * g, -0.45, sin(a) * 0.38 * g, 0, -a) }), T(c.tela, [-0.92, 0.36, 0], [-0.88, 0.56, 0], 0.17, 0.14),
]
/** El casco: cúpula, cresta, ala, orejeras, barbuquejo y la cara tras la visera. */
const casco = (c) => [
  B(NEGRO, 0.25, -0.84, 0.67, 0, 1, 1.05, 0.95), B(c.placa, 0.32, -0.87, 0.77, 0, 1.08, 0.82, 1), varios(7, (i) => { const a = 0.45 + i * 0.38; return C(c.placa2, 0.15, 0.07, 0.1, -0.87 + cos(a) * 0.345, 0.77 + sin(a) * 0.265, 0, 0, 0, a - PI / 2, 0.02) }), C(c.placa, 0.24, 0.055, 0.56, -0.6, 0.78, 0, 0, 0, -0.16),
  C(c.placa, 0.2, 0.06, 0.52, -1.17, 0.69, 0, 0, 0, 0.4), lados((s) => [C(c.placa, 0.24, 0.27, 0.07, -0.85, 0.61, 0.28 * s, s * 0.1), T(NEGRO, [-0.86, 0.66, 0.3 * s], [-0.86, 0.66, 0.36 * s], 0.075)]), C(c.placa2, 0.13, 0.13, 0.3, -0.62, 0.49, 0, 0, 0, 0.2, 0.05),
]

/** La ametralladora pesada: cajón, tapa, camisa perforada, freno de boca, mira y asas. */
const ametralladora = (largo = 1.5) => [
  C(NEGRO, 0.95, 0.28, 0.24, 0.35, 0, 0), C(ACERO, 0.7, 0.07, 0.2, 0.32, 0.17, 0), C(ACERO, 0.24, 0.2, 0.3, 0.72, 0, 0), T(ACERO, [0.8, 0.03, 0], [0.8 + largo * 0.7, 0.03, 0], 0.115), varios(6, (i) => T(NEGRO, [0.92 + i * largo * 0.105, 0.03, 0], [0.96 + i * largo * 0.105, 0.03, 0], 0.13)),
  T(NEGRO, [0.8 + largo * 0.7, 0.03, 0], [0.8 + largo, 0.03, 0], 0.055), T(ACERO, [0.72 + largo, 0.03, 0], [0.92 + largo, 0.03, 0], 0.09, 0.11), C(ACERO, 0.05, 0.16, 0.03, 0.75 + largo * 0.65, 0.2, 0), C(NEGRO, 0.12, 0.13, 0.14, 0.1, 0.27, 0), C(ACERO, 0.3, 0.05, 0.05, 0.4, 0.02, -0.17),
  lados((s) => [T(ACERO, [-0.12, 0.02, 0.1 * s], [-0.26, 0.02, 0.17 * s], 0.035), T(NEGRO, [-0.26, 0.12, 0.17 * s], [-0.26, -0.13, 0.17 * s], 0.045)]),
]

const LINEA = { tela: '#454a3e', placa: '#95a07c', placa2: '#c3caa8', bota: '#26282b', lona: '#8a7550', visera: '#7de8ff' }
const PESADO = { tela: '#3a3d46', placa: '#b4bbc5', placa2: '#e8702a', bota: '#2f3239', lona: '#565a66', visera: '#ffb040' }
const VETERANO = { tela: '#5b4d40', placa: '#c4aa80', placa2: '#8a7153', bota: '#3a2c22', lona: '#6e4f33', visera: '#ff5a2a' }

export const TIRADORES = {
  A: { nombre: 'De línea', boca: 2.5, c: LINEA,
    fijo: (c) => [pierna(c, -1, -0.62), pierna(c, 1, -1.12), tripode, tronco(c), brazo(c, -1, [-0.26, 0, -0.17]), brazo(c, 1, [-0.26, 0, 0.17]), casco(c),
      lados((s) => [B(c.placa, 0.23, -0.9, 0.36, 0.46 * s, 1, 0.75, 0.9), C(c.placa2, 0.32, 0.05, 0.22, -0.9, 0.47, 0.5 * s, s * 0.35), C('#d9662b', 0.12, 0.16, 0.03, -0.88, 0.3, 0.665 * s)]),
      // La mochila: radio con antena, manta enrollada y cantimplora.
      C(c.lona, 0.28, 0.55, 0.5, -1.27, 0.08, 0, 0, 0, 0, 0.08), T('#5f6b52', [-1.28, 0.42, -0.3], [-1.28, 0.42, 0.3], 0.11), C(ACERO, 0.16, 0.3, 0.18, -1.44, 0.12, 0.14), T(NEGRO, [-1.42, 0.25, 0.2], [-1.6, 1.5, 0.26], 0.018, 0.008, 5), B(c.placa2, 0.1, -1.4, -0.16, -0.18, 1, 1.3, 1)],
    arma: () => [ametralladora(), C('#5f6b52', 0.36, 0.32, 0.26, 0.42, -0.2, 0.36), cinta([[0.42, -0.02, 0.36], [0.42, 0.1, 0.25], [0.42, 0.06, 0.13]], 4),
      // El escudo, en dos hojas y con remaches.
      lados((s) => [C('#737c62', 0.06, 0.72, 0.42, 0.98, 0.02, 0.36 * s, 0, s * 0.35), varios(3, (i) => B('#929b7d', 0.03, 1.02, -0.24 + i * 0.26, 0.45 * s, 1, 1, 1, 0))])],
    luz: () => [C('#fff', 0.05, 0.1, 0.36, -0.585, 0.66, 0)] },
  B: { nombre: 'Pesado', boca: 2.55, c: PESADO,
    fijo: (c) => [pierna(c, -1, -0.6, 1.75), pierna(c, 1, -1.2, 1.75), tronco(c, 1.35), brazo(c, -1, [-0.2, 0.12, -0.2], 1.25), brazo(c, 1, [0.25, -0.2, 0.24], 1.25),
      // Sin cuello: el casco va hundido en la gola.
      T(c.placa, [-0.92, 0.36, 0], [-0.9, 0.55, 0], 0.42, 0.34, 10), B(c.placa, 0.33, -0.84, 0.72, 0, 1.05, 0.95, 0.95), varios(7, (i) => { const a = 0.6 + i * 0.36; return C(c.placa2, 0.15, 0.08, 0.13, -0.84 + cos(a) * 0.345, 0.72 + sin(a) * 0.315, 0, 0, 0, a - PI / 2, 0.02) }), C(NEGRO, 0.12, 0.24, 0.44, -0.56, 0.68, 0), lados((s) => [T(NEGRO, [-0.62, 0.5, 0.12 * s], [-0.45, 0.46, 0.15 * s], 0.075),
        // Hombreras de tres láminas.
        varios(3, (i) => C(i ? c.placa : c.placa2, 0.56 - i * 0.05, 0.11, 0.4, -0.92, 0.55 - i * 0.13, (0.6 + i * 0.07) * s, s * (0.35 + i * 0.22))), T(ACERO, [-0.98, -0.42, 0.42 * s], [-0.72, -0.85, 0.47 * s], 0.05)]),
      // El tambor de munición a la espalda y su guía.
      T(ACERO, [-1.48, 0.05, -0.36], [-1.48, 0.05, 0.36], 0.4, 0.4, 12), lados((s) => T(c.placa2, [-1.48, 0.05, 0.36 * s], [-1.48, 0.05, 0.41 * s], 0.3, 0.3, 12)), C(c.placa, 0.3, 0.7, 0.5, -1.28, 0.1, 0), lados((s) => T(NEGRO, [-1.35, 0.45, 0.2 * s], [-1.42, 0.78, 0.22 * s], 0.06))],
    arma: () => [C(NEGRO, 0.75, 0.42, 0.42, 0.3, 0, 0, 0, 0, 0, 0.08), C('#d9662b', 0.3, 0.44, 0.44, 0.2, 0, 0), T(ACERO, [0.66, 0, 0], [0.82, 0, 0], 0.27, 0.27, 12),
      varios(6, (i) => { const a = (i * PI) / 3; return T(ACERO, [0.8, cos(a) * 0.16, sin(a) * 0.16], [2.35, cos(a) * 0.16, sin(a) * 0.16], 0.055) }), [1.2, 1.75, 2.2].map((x) => T(NEGRO, [x, 0, 0], [x + 0.09, 0, 0], 0.24, 0.24, 12)),
      T(ACERO, [0, 0.25, -0.2], [0.45, 0.42, -0.2], 0.04), T(ACERO, [0.45, 0.42, -0.2], [0.6, 0.2, -0.2], 0.04), cinta([[-1.35, 0.3, 0.42], [-0.7, 0.05, 0.78], [0, -0.2, 0.62], [0.3, -0.08, 0.26]], 7)],
    luz: () => [C('#fff', 0.05, 0.09, 0.34, -0.49, 0.72, 0), lados((s) => C('#fff', 0.05, 0.13, 0.08, -0.6, 0.22, 0.24 * s)), C('#fff', 0.22, 0.05, 0.03, 0.4, 0.12, -0.22)] },
  C: { nombre: 'Veterano', boca: 3, c: VETERANO,
    fijo: (c) => [pierna(c, -1, -0.66), pierna(c, 1, -1.08), tripode, tronco(c), brazo(c, -1, [-0.26, 0, -0.17]), brazo(c, 1, [-0.26, 0, 0.17]), casco(c),
      // El poncho: paños caídos por la espalda y un hombro, con el bajo desigual.
      varios(7, (i) => { const a = PI + (i - 3) * 0.42; return C(i % 2 ? '#8f4a2c' : '#7a3d26', 0.07, 0.95 + (i % 3) * 0.12, 0.27, -0.93 + cos(a) * 0.36, -0.06 - (i % 3) * 0.05, sin(a) * 0.47, 0, -a, 0.14) }), T('#8f4a2c', [-0.93, 0.34, 0], [-0.9, 0.52, 0], 0.4, 0.27, 11), B(c.placa, 0.24, -0.88, 0.33, -0.47, 1, 0.8, 0.9),
      // Placas desparejadas, gafas al casco, foco y la garra de un bicho de trofeo.
      C('#737c62', 0.28, 0.06, 0.24, -0.88, 0.47, -0.52, -0.35), C(NEGRO, 0.08, 0.12, 0.42, -0.58, 0.9, 0), T(ACERO, [-0.85, 0.85, 0.32], [-0.6, 0.85, 0.32], 0.07, 0.09), T('#33292a', [-0.66, 0.2, 0.2], [-0.6, -0.15, 0.28], 0.05, 0.005, 6), T('#ff8420', [-0.67, 0.24, 0.19], [-0.66, 0.18, 0.2], 0.055)],
    arma: () => [ametralladora(2), T(ACERO, [0.05, 0.36, 0], [0.62, 0.36, 0], 0.075), T(NEGRO, [0.6, 0.36, 0], [0.7, 0.36, 0], 0.1), lados((s) => T(ACERO, [1.7, -0.02, 0.05 * s], [1.45, -0.5, 0.2 * s], 0.03)), C('#8f4a2c', 0.22, 0.28, 0.29, 1.15, 0.02, 0, 0, 0, 0.2), C('#6e4f33', 0.36, 0.32, 0.26, 0.42, -0.2, 0.36), cinta([[0.42, -0.02, 0.36], [0.42, 0.1, 0.25], [0.42, 0.06, 0.13]], 4),
      // Muescas: las bajas, pintadas en el cajón.
      varios(7, (i) => C('#efe8dc', 0.025, 0.12, 0.02, 0.05 + i * 0.065, 0.02, -0.125))],
    luz: () => [C('#fff', 0.05, 0.1, 0.36, -0.585, 0.66, 0), T('#fff', [-0.6, 0.85, 0.32], [-0.57, 0.85, 0.32], 0.075)] },
}

export function cuerpoTirador(v) {
  const d = TIRADORES[v]
  return (puesto, mat) => {
    const g = new THREE.Group()
    const suelo = puesto - 1.3
    // El puesto, igual en las tres: lo decide el tema 2, la muralla.
    malla(g, une(C('#5d6068', 2.6, suelo, 3, -0.4, suelo / 2, 0, 0, 0, 0, 0.12), C('#868a92', 3.2, 0.24, 3.6, -0.3, suelo - 0.1, 0),
      lados((s) => varios(3, (i) => C(i === 1 ? '#9c4a2a' : '#70747d', 0.75, 0.6, 0.28, -1.35 + i * 1.02, suelo + 0.3, 1.62 * s))),
      varios(5, (i) => B(i % 2 ? '#a88a5c' : '#97794d', 0.3, 1.12, suelo + 0.18, -1.05 + i * 0.52, 0.85, 0.62, 1.05, 1))), mat.METAL)
    const gira = new THREE.Group()
    const G = 1.25
    gira.scale.setScalar(G)
    gira.position.y = suelo + 1.3 * G
    g.add(gira)
    malla(gira, une(d.fijo(d.c)), mat.METAL)
    malla(gira, luces(d.luz()), brillo(d.c.visera, 1.15), false)
    const arma = new THREE.Group()
    gira.add(arma)
    malla(arma, une(d.arma()), mat.METAL)
    const boca = malla(arma, luces(B('#fff', 0.3, d.boca + 0.35, 0.03, 0, 2, 0.75, 0.75, 0), B('#fff', 0.19, d.boca + 0.15, 0.03, 0, 0.7, 2.3, 0.7, 0), B('#fff', 0.19, d.boca + 0.15, 0.03, 0, 0.7, 0.7, 2.3, 0)), brillo('#ffd070', 5), false)
    boca.visible = false
    return { g, gira, arma, boca }
  }
}
