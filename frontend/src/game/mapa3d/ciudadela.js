/**
 * El Núcleo, «Ciudadela»: la nave de aterrizaje de siempre (cuerpo claro, morro y banda naranjas),
 * ahora con detalle y fortificada como los reductos: una base hexagonal en dos alturas, el parapeto
 * con su luz azul y sus torreones, la pista con el aro, la rampa al sur, los depósitos, el radar y
 * los focos. Es el edificio más alto de la colonia.
 *
 * Devuelve `{ cuerpo, azul, calida }`: la geometría con color y lo que brilla.
 */
import { A, CANTO, D, K, SUELO, Z } from '../muralla/acero'
import { B, C, lados, luces, T, une, varios } from '../muralla/piezas'

const { PI, cos, sin } = Math
const O = '#d9a13a'; const W = '#e8e4da'; const N = '#c65f35'; const V = '#4f5a3a'; const S = '#b59a6a'
const R = 2
const lado = (i) => (i * PI) / 3 + PI / 6

/** La nave, más grande que como está modelada y posada en la pista: que mande sobre todo lo demás. */
const nave = (g) => g.translate(0, -0.4, 0).scale(1.2, 1.35, 1.2).translate(0, 0.4, 0)
/** El haz de la baliza, de la punta al cielo: se ve desde cualquier rincón del mapa. */
export const haz = () => {
  const g = T('#fff', [0, 5.6, 0], [0, 13, 0], 0.1, 0.3, 12)
  const { position: p, color: c } = g.attributes
  // Se apaga hacia arriba.
  for (let i = 0; i < p.count; i++) { const f = p.getY(i) > 9 ? 0 : 1; c.setXYZ(i, f, f, f) }
  return g
}

export function ciudadela() {
  const ojos = varios(8, (i) => (i * PI) / 4 + PI / 8)
  return {
    cuerpo: une(
      // La base, en dos alturas, con un lado al sur.
      T(Z, [0, 0, 0], [0, 0.2, 0], R + 0.14, R + 0.04, 6).rotateY(PI / 6), T(SUELO, [0, 0.18, 0], [0, 0.24, 0], R - 0.1, R - 0.1, 6).rotateY(PI / 6),
      // El parapeto (menos al sur), con almenas, y los seis torreones.
      varios(6, (i) => {
        const a = lado(i); const x = cos(a) * R * 0.87; const z = sin(a) * R * 0.87
        if (i === 1) return []
        return [C(W, R * 0.9, 0.42, 0.24, x, 0.44, z, 0, -a + PI / 2, 0, 0.04), C(Z, R * 0.96, 0.08, 0.32, x, 0.68, z, 0, -a + PI / 2, 0, 0.02),
          varios(3, (k) => C(N, 0.26, 0.13, 0.34, x + sin(a) * (k - 1) * 0.6, 0.78, z - cos(a) * (k - 1) * 0.6, 0, -a + PI / 2, 0, 0.02)),
          C(D, 0.44, 0.1, 0.28, x, 0.42, z, 0, -a + PI / 2, 0, 0.02)]
      }),
      varios(6, (i) => { const a = (i * PI) / 3; const x = cos(a) * R; const z = sin(a) * R
        return [T(Z, [x, 0.2, z], [x, 1.02, z], 0.22, 0.18, 6), T(N, [x, 1.02, z], [x, 1.11, z], 0.24, 0.24, 6), T(K, [x, 1.11, z], [x, 1.2, z], 0.18, 0.09, 6)] }),
      // La entrada: franja, rampa y sacos.
      varios(6, (k) => C(k % 2 ? O : D, 0.28, 0.1, 0.14, (k - 2.5) * 0.28, 0.27, 1.72, 0, 0, 0, 0.01)),
      C(Z, 1.5, 0.1, 0.7, 0, 0.13, 2.02, 0.22), lados((s) => C(O, 0.08, 0.12, 0.7, s * 0.75, 0.16, 2.02, 0.22, 0, 0, 0.01)),
      lados((s) => varios(3, (k) => B(k % 2 ? '#c4aa78' : S, 0.17, s * (1.15 + k * 0.16), 0.1 + (k === 1 ? 0.15 : 0), 1.98 - k * 0.1, 1.15, 0.55, 0.8, 1))),
      // La pista: el aro, las marcas y los cuatro anclajes.
      T(Z, [0, 0.22, 0], [0, 0.34, 0], 1.42, 1.36, 20), T(O, [0, 0.34, 0], [0, 0.37, 0], 1.28, 1.28, 20), T(CANTO, [0, 0.36, 0], [0, 0.4, 0], 1.16, 1.16, 20),
      varios(8, (i) => { const a = (i * PI) / 4; return C(W, 0.3, 0.02, 0.09, cos(a) * 0.98, 0.41, sin(a) * 0.98, 0, -a, 0, 0.005) }),
      nave(une(
      // Las cuatro patas, con su pistón y su zapata.
      varios(4, (i) => {
        const a = (i * PI) / 2 + PI / 4; const x = cos(a); const z = sin(a)
        return [T(K, [x * 1.12, 0.5, z * 1.12], [x * 0.62, 1.42, z * 0.62], 0.1, 0.08, 6), T(A, [x * 1.12, 0.5, z * 1.12], [x * 0.55, 0.9, z * 0.55], 0.05, 0.05, 5),
          T(D, [x * 0.84, 1, z * 0.84], [x * 0.7, 1.28, z * 0.7], 0.12, 0.12, 6), B(N, 0.13, x * 1.12, 0.52, z * 1.12, 1, 1, 1, 1),
          T(Z, [x * 1.12, 0.4, z * 1.12], [x * 1.12, 0.5, z * 1.12], 0.26, 0.2, 10)]
      }),
      // El motor: la tobera y sus tubos.
      T(D, [0, 0.55, 0], [0, 1, 0], 0.6, 0.36, 14), T(Z, [0, 0.98, 0], [0, 1.1, 0], 0.5, 0.74, 14),
      varios(6, (i) => { const a = (i * PI) / 3; return T(K, [cos(a) * 0.42, 1.02, sin(a) * 0.42], [cos(a) * 0.56, 0.62, sin(a) * 0.56], 0.03, 0.03, 4) }),
      // El cuerpo: anillos, paneles, la banda y la escotilla con su rampa.
      T(W, [0, 1.1, 0], [0, 2.45, 0], 0.88, 0.82, 16), T(K, [0, 1.1, 0], [0, 1.18, 0], 0.91, 0.91, 16), T(K, [0, 2.38, 0], [0, 2.46, 0], 0.85, 0.85, 16),
      T(N, [0, 1.58, 0], [0, 1.84, 0], 0.885, 0.875, 16),
      varios(8, (i) => { const a = (i * PI) / 4; return C(K, 0.03, 1.2, 0.04, cos(a) * 0.87, 1.76, sin(a) * 0.87, 0, -a, 0, 0.01) }),
      ojos.map((a) => T(D, [cos(a) * 0.8, 2.14, sin(a) * 0.8], [cos(a) * 0.87, 2.14, sin(a) * 0.87], 0.11, 0.11, 8)),
      C(Z, 0.56, 0.78, 0.1, 0, 1.52, 0.86), C(D, 0.42, 0.62, 0.08, 0, 1.5, 0.9), C(Z, 0.5, 0.06, 0.16, 0, 1.92, 0.9),
      C(A, 0.5, 0.06, 0.95, 0, 0.78, 1.3, 0.75), lados((s) => C(O, 0.05, 0.1, 0.95, s * 0.25, 0.8, 1.3, 0.75, 0, 0, 0.01)),
      // El morro, con su anillo, y lo de arriba: la antena, el radar y la baliza.
      T(N, [0, 2.45, 0], [0, 3.3, 0], 0.82, 0.24, 16), T(K, [0, 2.86, 0], [0, 2.92, 0], 0.62, 0.57, 16), T(Z, [0, 3.3, 0], [0, 3.42, 0], 0.24, 0.2, 10),
      T(K, [0, 3.42, 0], [0, 4.2, 0], 0.05, 0.03, 5), C(K, 0.4, 0.03, 0.03, 0, 3.85, 0, 0, 0, 0, 0.01), C(K, 0.26, 0.03, 0.03, 0, 4, 0, 0, 0, 0, 0.01),
      T(Z, [0.45, 2.9, -0.35], [0.62, 3.2, -0.48], 0.04, 0.04, 5), T(W, [0.62, 3.2, -0.48], [0.8, 3.3, -0.62], 0.08, 0.36, 12), T(D, [0.72, 3.26, -0.56], [0.95, 3.4, -0.74], 0.015, 0.015, 4),
      )),
      // Alrededor: los depósitos con su manguera, los cajones y el generador.
      lados((r) => [T(W, [-1.32, 0.24, r * 0.32 - 0.55], [-1.32, 0.95, r * 0.32 - 0.55], 0.24, 0.24, 10), B(W, 0.24, -1.32, 0.95, r * 0.32 - 0.55, 1, 0.55, 1, 1),
        T(N, [-1.32, 0.55, r * 0.32 - 0.55], [-1.32, 0.66, r * 0.32 - 0.55], 0.25, 0.25, 10)]),
      T(K, [-1.32, 1.08, -0.87], [-1.32, 1.08, -0.23], 0.04, 0.04, 5), T(D, [-1.2, 0.5, -0.4], [-0.6, 0.75, -0.2], 0.04, 0.04, 5),
      C(V, 0.44, 0.26, 0.3, 1.25, 0.37, 0.6, 0, 1.1), C(O, 0.46, 0.06, 0.32, 1.25, 0.42, 0.6, 0, 1.1, 0, 0.01), C('#5d6a44', 0.44, 0.26, 0.3, 1.38, 0.37, 0.1, 0, 1.4),
      C(V, 0.4, 0.24, 0.28, 1.3, 0.62, 0.36, 0, 1.2), C(Z, 0.55, 0.42, 0.42, 1.1, 0.45, -0.95, 0, -0.5), C(N, 0.6, 0.06, 0.47, 1.1, 0.68, -0.95, 0, -0.5, 0, 0.01),
      T(K, [1.2, 0.7, -0.9], [1.2, 1.05, -0.9], 0.06, 0.05, 6),
      // Dos focos.
      T(Z, [-1.15, 0.24, 1.3], [-1.15, 1.5, 1.3], 0.05, 0.045, 6), C(D, 0.28, 0.18, 0.18, -1.15, 1.57, 1.3, 0.35, 0.5),
      T(Z, [1.15, 0.24, -1.4], [1.15, 1.8, -1.4], 0.05, 0.045, 6), C(D, 0.28, 0.18, 0.18, 1.15, 1.87, -1.4, 0.35, 2.6),
    ),
    azul: luces(varios(6, (i) => {
      const a = lado(i)
      return i === 1 ? [] : C('#fff', R * 0.78, 0.05, 0.05, cos(a) * (R * 0.87 + 0.14), 0.56, sin(a) * (R * 0.87 + 0.14), 0, -a + PI / 2, 0, 0.01)
    })),
    calida: luces(nave(une(ojos.map((a) => B('#fff', 0.13, cos(a) * 0.87, 2.14, sin(a) * 0.87, 1, 1, 1, 1)), B('#fff', 0.2, 0, 4.25, 0, 1, 1, 1, 1),
      T('#fff', [0, 0.56, 0], [0, 0.6, 0], 0.5, 0.5, 14), C('#fff', 0.3, 0.1, 0.03, 0, 1.78, 0.95, 0, 0, 0, 0.01))),
      C('#fff', 0.22, 0.12, 0.03, -1.1, 1.53, 1.38, 0.35, 0.5, 0, 0.01), C('#fff', 0.22, 0.12, 0.03, 1.2, 1.83, -1.48, 0.35, 2.6, 0, 0.01)),
  }
}
