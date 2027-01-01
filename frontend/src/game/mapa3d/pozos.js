/**
 * Los extractores (§23), «Pozos»: de la misma familia que los reductos y los bastiones. Una
 * plataforma hexagonal con bordillo y postes del color de lo que saca, la torre de perforación en
 * celosía con su motor y su broca, la bomba con su depósito y la cinta que sube a la tolva. Lo
 * extraído se amontona al pie de la tolva (lo pone `piezas.js`, en `MONTON`). Miran a +z.
 *
 * Devuelve `{ cuerpo, azul, calida }`: la geometría con color y lo que brilla.
 */
import { B, C, lados, luces, T, une, varios } from '../muralla/piezas'

const { PI, cos, sin } = Math
const D = '#2f3138'; const Z = '#5c616c'; const A = '#98a0ab'; const K = '#b9bec7'
const O = '#d9a13a'; const W = '#efe8da'
export const COLOR = { hielo: '#7fc4d8', metales: '#c65f35', minerales: '#b0569a' }
const R = 1.85
const lado = (i) => (i * PI) / 3 + PI / 6
/** Dónde va el montón de lo extraído, y a qué escala. */
export const MONTON = { x: 0.95, z: 0.8, s: 1.05 }

export function pozo(material) {
  const c = COLOR[material]
  // Las cuatro patas de la torre, de (±0,8; 0,15) a (±0,2; 2,6).
  const pata = (s, r, y) => { const k = 0.8 - ((y - 0.15) / 2.45) * 0.6; return [s * k - 0.35, y, r * k - 0.3] }
  return {
    cuerpo: une(
      T(Z, [0, 0, 0], [0, 0.14, 0], R + 0.1, R, 6).rotateY(PI / 6), T('#3a3d45', [0, 0.13, 0], [0, 0.17, 0], R - 0.14, R - 0.14, 6).rotateY(PI / 6),
      // El bordillo, con su franja al sur, y los postes.
      varios(6, (i) => {
        const a = lado(i); const x = cos(a) * R * 0.87; const z = sin(a) * R * 0.87
        if (i === 1) return varios(6, (k) => C(k % 2 ? O : D, 0.27, 0.1, 0.16, (k - 2.5) * 0.27, 0.19, z - 0.02, 0, 0, 0, 0.01))
        return [C(A, R * 0.9, 0.22, 0.18, x, 0.25, z, 0, -a + PI / 2, 0, 0.03), C(Z, R * 0.96, 0.06, 0.25, x, 0.38, z, 0, -a + PI / 2, 0, 0.02)]
      }),
      varios(6, (i) => { const a = (i * PI) / 3; const x = cos(a) * R; const z = sin(a) * R
        return [T(Z, [x, 0.14, z], [x, 0.7, z], 0.17, 0.14, 6), T(c, [x, 0.7, z], [x, 0.79, z], 0.19, 0.19, 6), T(K, [x, 0.79, z], [x, 0.86, z], 0.14, 0.08, 6)] }),
      // La torre: cuatro patas, tres cercos, las cruces y la pasarela.
      lados((s) => lados((r) => T(O, pata(s, r, 0.15), pata(s, r, 2.6), 0.07, 0.055, 5))),
      varios(3, (n) => { const y = 0.85 + n * 0.62
        return lados((s) => [T('#b98a34', pata(s, -1, y), pata(s, 1, y), 0.035, 0.035, 4), T('#b98a34', pata(-1, s, y), pata(1, s, y), 0.035, 0.035, 4)]) }),
      varios(3, (n) => { const y = 0.24 + n * 0.62
        return lados((s) => [T('#b98a34', pata(s, -1, y), pata(s, 1, y + 0.6), 0.025, 0.025, 4), T('#b98a34', pata(-1, s, y), pata(1, s, y + 0.6), 0.025, 0.025, 4)]) }),
      lados((s) => lados((r) => T(Z, [s * 0.82 - 0.35, 0.14, r * 0.82 - 0.3], [s * 0.82 - 0.35, 0.24, r * 0.82 - 0.3], 0.16, 0.13, 6))),
      // El motor en lo alto, con su volante, y el balancín.
      C(A, 0.78, 0.46, 0.7, -0.35, 2.8, -0.3, 0, 0, 0, 0.06), C(c, 0.86, 0.08, 0.78, -0.35, 3.06, -0.3, 0, 0, 0, 0.02),
      T(O, [0.06, 2.8, -0.3], [0.14, 2.8, -0.3], 0.3, 0.3, 12), T(D, [0.14, 2.8, -0.3], [0.17, 2.8, -0.3], 0.12, 0.12, 8),
      varios(3, (i) => C(D, 0.5, 0.04, 0.06, -0.35, 2.68 + i * 0.1, 0.06, 0, 0, 0, 0.01)),
      T(K, [-0.62, 3.1, -0.5], [-0.62, 3.55, -0.5], 0.07, 0.06, 6), T(D, [-0.62, 3.55, -0.5], [-0.62, 3.6, -0.5], 0.09, 0.09, 6),
      T(K, [-0.1, 3.1, -0.15], [-0.1, 3.75, -0.15], 0.025, 0.015, 4),
      // La broca: el vástago, el collar y la boca del pozo.
      T(K, [-0.35, 2.58, -0.3], [-0.35, 0.75, -0.3], 0.07, 0.07, 8), T(D, [-0.35, 1.7, -0.3], [-0.35, 1.5, -0.3], 0.13, 0.13, 8),
      varios(4, (i) => T(i % 2 ? K : Z, [-0.35, 0.78 - i * 0.14, -0.3], [-0.35, 0.64 - i * 0.14, -0.3], 0.3 - i * 0.055, 0.24 - i * 0.055, 8)),
      T(D, [-0.35, 0.16, -0.3], [-0.35, 0.22, -0.3], 0.46, 0.46, 12), T(Z, [-0.35, 0.17, -0.3], [-0.35, 0.3, -0.3], 0.52, 0.48, 12).scale(1, 1, 1),
      T(D, [-0.35, 0.29, -0.3], [-0.35, 0.31, -0.3], 0.4, 0.4, 12),
      // La bomba y su depósito, detrás.
      T(W, [0.85, 0.17, -0.95], [0.85, 1.05, -0.95], 0.32, 0.32, 12), B(W, 0.32, 0.85, 1.05, -0.95, 1, 0.5, 1, 1), T(c, [0.85, 0.55, -0.95], [0.85, 0.68, -0.95], 0.33, 0.33, 12),
      C(Z, 0.5, 0.4, 0.4, 0.2, 0.37, -1.15), T(K, [0.2, 0.57, -1.15], [0.2, 0.75, -1.15], 0.1, 0.1, 8), T(K, [0.2, 0.72, -1.15], [0.62, 0.9, -0.98], 0.05, 0.05, 6),
      T(K, [-0.05, 0.4, -1.15], [-0.35, 0.4, -0.75], 0.05, 0.05, 6),
      // La cinta, del pozo a la tolva, y la tolva sobre sus patas.
      C(Z, 0.34, 0.07, 1.5, 0.5, 0.72, 0.15, -0.42, 0.9), C(D, 0.26, 0.03, 1.46, 0.5, 0.77, 0.15, -0.42, 0.9, 0, 0.01),
      lados((s) => C(O, 0.04, 0.1, 1.5, 0.5 + s * 0.11, 0.78, 0.15 - s * 0.14, -0.42, 0.9, 0, 0.01)),
      lados((s) => T(K, [0.1 + s * 0.1, 0.17, -0.18], [0.1 + s * 0.1, 0.45, -0.18], 0.035, 0.035, 4)),
      T(A, [1.05, 1.25, 0.6], [1.05, 0.85, 0.6], 0.4, 0.14, 8), T(c, [1.05, 1.25, 0.6], [1.05, 1.32, 0.6], 0.43, 0.43, 8),
      varios(3, (i) => { const a = (i * PI * 2) / 3 + 0.5; return T(Z, [1.05 + cos(a) * 0.5, 0.17, 0.6 + sin(a) * 0.5], [1.05 + cos(a) * 0.3, 1.1, 0.6 + sin(a) * 0.3], 0.04, 0.04, 4) }),
      // El cuadro de mandos, junto a la entrada.
      C(Z, 0.36, 0.5, 0.22, -1.05, 0.42, 0.85, 0, 0.5), C(D, 0.28, 0.2, 0.05, -1, 0.52, 0.95, -0.3, 0.5),
    ),
    azul: luces(varios(6, (i) => {
      const a = lado(i)
      return i === 1 ? [] : C('#fff', R * 0.78, 0.04, 0.04, cos(a) * (R * 0.87 + 0.1), 0.2, sin(a) * (R * 0.87 + 0.1), 0, -a + PI / 2, 0, 0.01)
    })),
    calida: luces(B('#fff', 0.06, -0.1, 3.78, -0.15, 1, 1, 1, 0), C('#fff', 0.2, 0.12, 0.03, -0.98, 0.53, 0.98, -0.3, 0.5, 0, 0.01),
      lados((s) => B('#fff', 0.05, -0.35 + s * 0.42, 2.62, 0.08, 1, 1, 1, 0))),
  }
}
