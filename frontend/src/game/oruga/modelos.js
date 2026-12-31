/**
 * El cuerpo de la oruga, la máquina que levanta el muro. De cada diseño sale lo mismo: el `cuerpo`
 * (con color por vértice), sus `luces`, las `patas` que saca al plantarse (con la torre del haz),
 * dónde va la `baliza` y dónde nace el haz (`torre`: a cuánto del centro, hacia atrás, y a qué
 * altura). Mira a +x y cabe en el mismo sitio en todos: la partida no cambia con el dibujo.
 */
import { B, C, luces, T, une, varios } from '../muralla/piezas'

const AMBAR = '#e0a33a'
const ACERO = '#8f959e'
const CLARO = '#cfd6dc'
const HIERRO = '#3a4148'
const NEGRO = '#23252a'
const OLIVA = '#5d6248'
const OLIVA2 = '#4a4f3a'
const MURO = '#cbc4b4'
const LADOS = [-1, 1]

/** Una cadena: la banda, sus tacos y las ruedas que asoman. `l` de largo, en (x, z). */
const cadena = (l, x, z, alto = 1.3, ancho = 1) => [
  C(HIERRO, l, alto, ancho, x, alto / 2 + 0.05, z, 0, 0, 0, 0.3),
  varios(Math.round(l / 0.5), (k) => C(NEGRO, 0.26, alto + 0.14, ancho + 0.08, x - l / 2 + 0.3 + k * 0.5, alto / 2 + 0.05, z)),
  varios(Math.max(2, Math.round(l / 1.3)), (k, _, n = Math.max(2, Math.round(l / 1.3))) => (
    T(ACERO, [x - l / 2 + 0.6 + (k * (l - 1.2)) / (n - 1), alto / 2 + 0.05, z - ancho / 2 - 0.06], [x - l / 2 + 0.6 + (k * (l - 1.2)) / (n - 1), alto / 2 + 0.05, z + ancho / 2 + 0.06], alto * 0.3, alto * 0.3, 10))),
]
/** Franjas de aviso sobre un canto: negras sobre ámbar. */
const franjas = (n, l, x, y, z, w = 0.12) => varios(n, (k) => C(NEGRO, (l / n) * 0.45, w, 0.08, x - l / 2 + (l / n) * (k + 0.5), y, z, 0, 0, 0.5))

const DISENOS = {
  /** La de siempre: una caja con cadenas. */
  clasica: () => ({
    cuerpo: une(
      C(AMBAR, 5, 1.7, 3, 0, 1.75, 0), C(CLARO, 1.7, 1.3, 2.3, 1.4, 3.1, 0), C(ACERO, 2.4, 0.9, 2.6, -1.2, 3, 0),
      varios(2, (k) => C(HIERRO, 5.8, 1.3, 1, 0, 0.7, k ? 1.75 : -1.75)),
      varios(12, (k) => C(NEGRO, 0.3, 1.45, 1.08, -2.5 + (k >> 1), 0.7, k % 2 ? 1.75 : -1.75)),
      T(ACERO, [2.6, 1.2, -1.2], [3.7, 0.4, -1.2], 0.25), T(ACERO, [2.6, 1.2, 1.2], [3.7, 0.4, 1.2], 0.25), C(AMBAR, 0.3, 1.2, 3.6, 3.7, 0.7, 0)),
    luces: luces(C('#fff', 0.2, 0.5, 1.9, 2.3, 3.3, 0), C('#fff', 0.7, 0.25, 0.4, 3.1, 1.9, 1.2), C('#fff', 0.7, 0.25, 0.4, 3.1, 1.9, -1.2)),
    patas: une(varios(4, (k) => T(AMBAR, [k < 2 ? 1.6 : -1.6, 1.4, 0], [k < 2 ? 2.9 : -2.9, 0, k % 2 ? 3.6 : -3.6], 0.28, 0.4, 8)),
      T('#5a636c', [-1.2, 3.2, 0], [-1.2, 6.4, 0], 0.4, 0.28), C(CLARO, 1.2, 0.8, 1.2, -1.2, 6.6, 0)),
    baliza: [-1.2, 3.7, 0],
    torre: [1.2, 6.6],
  }),

  /**
   * Convoy: una oruga de verdad, en tres vagones. La cabeza blindada con pala, el vagón del reactor
   * y el de los bloques del muro, con su grúa.
   */
  convoy: () => ({
    cuerpo: une(
      // La cabeza: cabina baja, con rendijas, y la pala.
      LADOS.map((s) => cadena(2.3, 2.3, s * 1.5, 1.1, 0.8)),
      C(OLIVA, 2.2, 1.3, 2.6, 2.3, 1.55, 0, 0, 0, 0, 0.12), C(OLIVA2, 1.5, 0.9, 2.2, 2.1, 2.6, 0, 0, 0, 0.12, 0.1),
      C(NEGRO, 0.1, 0.28, 1.7, 2.9, 2.7, 0, 0, 0, 0.12), C(AMBAR, 2.24, 0.14, 2.64, 2.3, 2.1, 0),
      C(ACERO, 0.35, 1.5, 3.7, 3.85, 0.85, 0, 0, 0, -0.25, 0.1), LADOS.map((s) => T(ACERO, [3.2, 1.3, s * 1], [3.8, 0.9, s * 1.2], 0.16)),

      // Los fuelles entre vagones.
      varios(2, (k) => [C(NEGRO, 0.5, 1, 1.5, k ? -1.25 : 1.05, 1.5, 0, 0, 0, 0, 0.2), T(HIERRO, [k ? -1.5 : 0.8, 0.8, 0], [k ? -1 : 1.3, 0.8, 0], 0.2)]),
      // El reactor: un tambor tumbado, con sus aros.
      LADOS.map((s) => cadena(2, -0.1, s * 1.5, 1.1, 0.8)),
      C(HIERRO, 2, 0.5, 2.6, -0.1, 1.3, 0), T(CLARO, [-1, 2.45, 0], [0.8, 2.45, 0], 1.05, 1.05, 14),
      varios(3, (k) => T(AMBAR, [-0.85 + k * 0.75, 2.45, 0], [-0.7 + k * 0.75, 2.45, 0], 1.12, 1.12, 14)),
      LADOS.map((s) => T(ACERO, [-0.1, 2.2, s * 0.9], [-0.1, 3.9, s * 0.9], 0.14, 0.1)),
      // El vagón de los bloques, con la grúa.
      LADOS.map((s) => cadena(2.3, -2.5, s * 1.5, 1.1, 0.8)),
      C(OLIVA, 2.3, 0.6, 2.7, -2.5, 1.35, 0), LADOS.map((s) => C(OLIVA2, 2.3, 0.9, 0.14, -2.5, 2, s * 1.3)),
      varios(6, (k) => C(MURO, 0.95, 0.55, 0.75, -3.05 + (k % 2) * 1.05, 1.95 + Math.floor(k / 2) * 0.58, (k % 3 - 1) * 0.5, 0, (k % 3) * 0.1)),
      T(AMBAR, [-3.3, 1.6, 1], [-3.3, 4.2, 1], 0.16), T(AMBAR, [-3.3, 4.2, 1], [-1.9, 4.6, 0.2], 0.13), T(NEGRO, [-1.9, 4.6, 0.2], [-1.9, 3.9, 0.2], 0.04)),
    luces: luces(C('#fff', 0.12, 0.3, 0.5, 3.42, 1.75, 0.95), C('#fff', 0.12, 0.3, 0.5, 3.42, 1.75, -0.95),
      varios(2, (k) => T('#fff', [-0.48 + k * 0.75, 2.45, 0], [-0.4 + k * 0.75, 2.45, 0], 1.08, 1.08, 14))),
    patas: une(varios(4, (k) => [T(ACERO, [k < 2 ? 2.3 : -2.5, 1.2, k % 2 ? 1.6 : -1.6], [k < 2 ? 2.6 : -2.8, 0.1, k % 2 ? 3.3 : -3.3], 0.2, 0.26, 8),
      C(HIERRO, 0.9, 0.16, 0.9, k < 2 ? 2.6 : -2.8, 0.08, k % 2 ? 3.3 : -3.3)]),
      T(HIERRO, [-0.1, 3.3, 0], [-0.1, 6.3, 0], 0.34, 0.2), LADOS.map((s) => T(ACERO, [-0.1, 5.2, 0], [-0.1, 3.6, s * 1.1], 0.07)),
      B(CLARO, 0.55, -0.1, 6.6, 0, 1, 0.8, 1)),
    baliza: [2, 3.25, 0],
    torre: [0.1, 6.6],
  }),

  /**
   * Fortaleza: una plataforma ancha sobre cuatro carros de cadenas, con la cabina delante, el
   * pórtico del haz en medio y los faldones blindados.
   */
  fortaleza: () => ({
    cuerpo: une(
      varios(4, (k) => [cadena(2.2, k < 2 ? 1.75 : -1.75, k % 2 ? 1.75 : -1.75, 1.5, 1.05),
        T(HIERRO, [k < 2 ? 1.75 : -1.75, 1.3, k % 2 ? 1.3 : -1.3], [k < 2 ? 1.75 : -1.75, 2.1, k % 2 ? 1.1 : -1.1], 0.3)]),
      // La cubierta y sus faldones.
      C(OLIVA, 6.2, 0.6, 3.9, 0, 2.25, 0, 0, 0, 0, 0.1), C(AMBAR, 6.26, 0.14, 3.96, 0, 2.5, 0),
      LADOS.map((s) => [C(OLIVA2, 5.2, 0.9, 0.16, 0, 1.75, s * 1.98, s * 0.12), franjas(7, 4.8, 0, 1.45, s * 2.08)]),
      C(OLIVA2, 0.2, 1, 3.4, 3.15, 1.8, 0, 0, 0, -0.3),
      // La cabina, delante, con el visor.
      C(OLIVA, 1.7, 1.25, 2.4, 2, 3.2, 0, 0, 0, 0, 0.14), C(OLIVA2, 1.2, 0.3, 2, 1.85, 3.95, 0),
      C(NEGRO, 0.1, 0.36, 2, 2.87, 3.35, 0, 0, 0, 0.15),
      // El generador y las cajas, detrás.
      C(HIERRO, 1.6, 1, 2.6, -2.1, 3.05, 0), varios(4, (k) => C(NEGRO, 0.1, 0.8, 2.3, -2.7 + k * 0.4, 3.1, 0)),
      LADOS.map((s) => T(ACERO, [-2.6, 3.5, s * 0.9], [-2.6, 4.5, s * 0.9], 0.16, 0.2)),
      // El pórtico: dos caballetes y la viga, con el carro del emisor.
      LADOS.map((s) => [T(AMBAR, [0.5, 2.5, s * 1.7], [-0.1, 5, s * 1.25], 0.16), T(AMBAR, [-0.9, 2.5, s * 1.7], [-0.3, 5, s * 1.25], 0.16)]),
      C(AMBAR, 0.5, 0.4, 2.9, -0.2, 5.1, 0), C(HIERRO, 0.8, 0.5, 0.8, -0.2, 4.75, 0),
      // Dos torretas pequeñas a los lados.
      LADOS.map((s) => [T(HIERRO, [0.9, 2.5, s * 1.5], [0.9, 2.9, s * 1.5], 0.34), C(ACERO, 0.6, 0.36, 0.5, 0.9, 3.05, s * 1.5), T(NEGRO, [1.1, 3.05, s * 1.5], [1.9, 3.05, s * 1.5], 0.06)])),
    luces: luces(C('#fff', 0.1, 0.22, 1.7, 2.9, 3.35, 0), LADOS.map((s) => C('#fff', 0.14, 0.3, 0.5, 3.12, 2.3, s * 1.5)),
      C('#fff', 0.5, 0.1, 0.5, -0.2, 4.47, 0)),
    patas: une(varios(4, (k) => [T(ACERO, [k < 2 ? 2.9 : -2.9, 2.2, k % 2 ? 1.9 : -1.9], [k < 2 ? 3.3 : -3.3, 0.15, k % 2 ? 3.2 : -3.2], 0.22, 0.3, 8),
      C(HIERRO, 1.1, 0.2, 1.1, k < 2 ? 3.3 : -3.3, 0.1, k % 2 ? 3.2 : -3.2)]),
      T(HIERRO, [-0.2, 5.2, 0], [-0.2, 6.5, 0], 0.3, 0.22), C(CLARO, 1, 0.5, 1, -0.2, 6.7, 0), varios(3, (k) => T(ACERO, [-0.2, 6.7, 0], [-0.2 + Math.cos(k * 2.1) * 0.9, 7.1, Math.sin(k * 2.1) * 0.9], 0.05))),
    baliza: [1.85, 4.3, 0],
    torre: [0.2, 6.7],
  }),

  /**
   * Tuneladora: un casco redondo y anillado, con el arado delante y la tolva que escupe el muro
   * detrás. La más de bicho de las tres.
   */
  tuneladora: () => ({
    cuerpo: une(
      LADOS.map((s) => cadena(5.4, -0.1, s * 1.55, 1.2, 0.95)),
      C(HIERRO, 5, 0.7, 2.4, -0.1, 1.2, 0),
      // El casco, en anillos que se estrechan hacia la cola.
      varios(5, (k) => T(k % 2 ? OLIVA2 : OLIVA, [1.9 - k * 0.95, 2.25, 0], [0.95 - k * 0.95, 2.25, 0], 1.5 - k * 0.07, 1.43 - k * 0.07, 16)),
      varios(4, (k) => T(AMBAR, [1 - k * 0.95, 2.25, 0], [0.9 - k * 0.95, 2.25, 0], 1.5 - k * 0.07, 1.5 - k * 0.07, 16)),
      // El morro y el arado en cuña.
      T(HIERRO, [1.9, 2.25, 0], [2.7, 2, 0], 1.5, 0.9, 16), T(NEGRO, [2.7, 2, 0], [2.85, 1.95, 0], 0.9, 0.7, 16),
      LADOS.map((s) => C(ACERO, 2.2, 1.5, 0.22, 3.2, 0.85, s * 0.95, 0, s * 0.55, 0, 0.06)), C(AMBAR, 0.3, 1.6, 0.3, 4.05, 0.85, 0),
      // Las chimeneas y las aletas del lomo.
      LADOS.map((s) => [T(NEGRO, [-1.2, 3.2, s * 0.8], [-1.5, 4.5, s * 0.8], 0.2, 0.26), C(HIERRO, 0.5, 0.2, 0.5, -1.5, 4.5, s * 0.8)]),
      varios(4, (k) => C(ACERO, 0.5, 0.7, 0.1, 1.3 - k * 0.9, 3.85 - k * 0.07, 0, 0, 0, -0.5)),
      // La tolva de atrás: por donde sale el muro.
      C(OLIVA2, 1.2, 1.7, 2.5, -3.1, 1.9, 0, 0, 0, 0, 0.1), C(NEGRO, 0.14, 0.9, 1.7, -3.72, 1.7, 0),
      C(MURO, 0.9, 0.7, 1.5, -4.05, 1.25, 0, 0, 0, 0.18), C(HIERRO, 1.3, 0.14, 1.9, -4.1, 0.8, 0, 0, 0, 0.18)),
    luces: luces(T('#fff', [2.86, 1.95, 0], [2.9, 1.94, 0], 0.55, 0.55, 14), LADOS.map((s) => C('#fff', 0.2, 0.2, 0.3, 2.3, 3.3, s * 0.9)),
      C('#fff', 0.1, 0.16, 1.5, -3.74, 2.35, 0)),
    patas: une(varios(4, (k) => [T(ACERO, [k < 2 ? 1.8 : -1.8, 1.9, k % 2 ? 1.3 : -1.3], [k < 2 ? 2.4 : -2.4, 2.4, k % 2 ? 2.7 : -2.7], 0.2),
      T(ACERO, [k < 2 ? 2.4 : -2.4, 2.4, k % 2 ? 2.7 : -2.7], [k < 2 ? 2.7 : -2.7, 0, k % 2 ? 3.4 : -3.4], 0.2, 0.08, 8)]),
      T(HIERRO, [-0.5, 3.5, 0], [-0.5, 6.2, 0], 0.32, 0.2), B(CLARO, 0.6, -0.5, 6.5, 0, 1, 0.7, 1),
      LADOS.map((s) => T(ACERO, [-0.5, 6.5, 0], [-0.5, 6.9, s * 0.9], 0.06))),
    baliza: [0.3, 4.05, 0],
    torre: [0.5, 6.5],
  }),
}

export const ORUGAS = Object.keys(DISENOS)
export const cuerpoOruga = (diseno = 'clasica') => (DISENOS[diseno] ?? DISENOS.clasica)()
