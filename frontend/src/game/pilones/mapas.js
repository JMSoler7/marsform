/**
 * El mapa de un nido (`docs/diseno.md` §21). La forma la decide la celda y la manda el servidor: 0 y
 * 1, el nido en medio con cinco o cuatro pilones; 2, con tres, más lejos. A un lado está nuestra
 * muralla (`muralla`, su x): el cerco siempre sale de ella y vuelve a ella.
 */
import { azar } from '../muralla/geometria.js'

const { cos, sin, PI, hypot } = Math
const polar = (a, q, x = 0, z = 0) => [x + cos(a) * q, z + sin(a) * q]

/** Peñascos repartidos por un anillo, sin tapar lo de `libre` (`[x, z, hueco]`). */
export function siembra(R, cuantos, { q0, q1, r0 = 1.7, r1 = 3.4, libre }) {
  const penas = []
  for (let i = 0; i < 1500 && penas.length < cuantos; i++) {
    const [x, z] = polar(R() * 6.3, q0 + R() * (q1 - q0))
    const r = r0 + R() * (r1 - r0)
    if (penas.some((p) => hypot(p[0] - x, p[1] - z) < p[2] + r + 4.5) || libre.some((p) => hypot(p[0] - x, p[1] - z) < p[2] + r)) continue
    penas.push([x, z, r])
  }
  return penas
}

/** `muros`, los tramos de luz: cada punta es el número de un pilón o un punto de la pared. */
export function creaMapa(semilla, forma) {
  const R = azar(semilla)
  // Nuestra muralla, a un lado del campo: se sale de ella y el cerco se le anexiona.
  const muralla = -41
  const base = { salida: [-35, 0], muralla }
  const n = 5 - forma
  // Con tres, el cerco es más grande y hay peñascos también por dentro.
  // Cada celda, su cerco (#971): girado a un lado o a otro y con cada pilón más cerca o más lejos.
  // Con azar propio, para no mover los peñascos.
  const G = azar(semilla ^ 0x5e1)
  const gira = (G() - 0.5) * 0.5 * (2 * PI / n)
  const pilones = Array.from({ length: n }, (_, i) => polar(
    PI + (i + 0.5) * (2 * PI / n) + gira, (forma === 2 ? 25 : 20) + (G() - 0.5) * 5))
  return {
    ...base, claros: [[0, 0, 42], [-38, 0, 12]], pilones, nido: { x: 0, z: 0, r: 4.6 },
    penas: siembra(R, 11, {
      q0: forma === 2 ? 9 : 26, q1: 38, r0: forma === 2 ? 2.2 : 1.7,
      libre: [[-38, 0, 12], [0, 0, 9], ...pilones.map((p) => [...p, 6])],
    }),
    // El cerco sale de nuestra muralla y vuelve a ella: lo que encierra pasa a ser colonia.
    muros: [[[muralla, -13], 0], ...pilones.slice(1).map((_, i) => [i, i + 1]), [n - 1, [muralla, 13]]],
  }
}
