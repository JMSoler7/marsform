/** PROTOTIPO. Las celdas que se conquistan andando: tres nidos y la oruga. */
import { azar } from '../muralla/geometria.js'
const { cos, sin, PI, hypot } = Math
const polar = (a, q, x = 0, z = 0) => [x + cos(a) * q, z + sin(a) * q]

/** Peñascos repartidos por un anillo, sin tapar lo de `libre` (`[x, z, hueco]`). */
function siembra(R, cuantos, { q0, q1, r0 = 1.7, r1 = 3.4, libre }) {
  const penas = []
  for (let i = 0; i < 1500 && penas.length < cuantos; i++) {
    const [x, z] = polar(R() * 6.3, q0 + R() * (q1 - q0))
    const r = r0 + R() * (r1 - r0)
    if (penas.some((p) => hypot(p[0] - x, p[1] - z) < p[2] + r + 4.5) || libre.some((p) => hypot(p[0] - x, p[1] - z) < p[2] + r)) continue
    penas.push([x, z, r])
  }
  return penas
}

export const SITIOS = {
  enjambre: {
    modo: 'nido', nombre: 'El enjambre', lema: 'Un nido en medio y cinco pilones alrededor. Salen a cientos', color: '#8a4229',
    // `ritmo`: bichos por segundo al empezar y lo que suma cada pilón; `gordos`, de cada cien.
    reglas: { ritmo: 3.6, sube: 1.1, gordos: 0.07, tope: 130, tarda: 6, aguanta: 18 },
    crea(semilla) {
      const pilones = Array.from({ length: 5 }, (_, i) => polar(PI + (i + 0.5) * (2 * PI / 5), 20))
      const nido = [0, 0]
      return {
        claros: [[0, 0, 42], [-38, 0, 12]], salida: [-37, 0], casa: -49, pilones, nidos: [{ x: 0, z: 0, r: 4.6, pilones: [0, 1, 2, 3, 4] }],
        penas: siembra(azar(semilla), 11, { q0: 26, q1: 38, libre: [[-38, 0, 12], ...pilones.map((p) => [...p, 6])] }),
        muros: [0, 1, 2, 3, 4].map((i) => [i, (i + 1) % 5]), nido,
      }
    },
  },
  blindados: {
    modo: 'nido', nombre: 'Los blindados', lema: 'Pocos y acorazados. Las balas les hacen poco: a cañonazos', color: '#5a636c',
    reglas: { ritmo: 1.15, sube: 0.4, gordos: 1, coraza: 0.45, vida: 1.4, menudos: 0.9, tope: 70, tarda: 8, aguanta: 18 },
    crea(semilla) {
      const c = [32, 0]
      const angulos = [PI - 1.05, PI, PI + 1.05]
      const pilones = angulos.map((a) => polar(a, 27, ...c))
      return {
        claros: [[0, 0, 40], [-38, 0, 12]], salida: [-37, 0], casa: -49, pilones, nidos: [{ x: c[0], z: c[1], r: 4.6, pilones: [0, 1, 2] }],
        penas: siembra(azar(semilla), 9, { q0: 8, q1: 36, r0: 2.2, libre: [[-38, 0, 14], [...c, 13], ...pilones.map((p) => [...p, 7])] }),
        muros: [[[24, 38], 0], [0, 1], [1, 2], [2, [24, -38]]],
      }
    },
  },
  gemelos: {
    modo: 'nido', nombre: 'Los gemelos', lema: 'Dos nidos con tres pilones cada uno. Al cerrar el segundo despierta algo enorme', color: '#6b2f24',
    reglas: { ritmo: 3.6, sube: 1.2, gordos: 0.1, tope: 120, tarda: 6, aguanta: 8, jefe: true },
    crea(semilla) {
      const c = [[6, -22], [6, 22]]
      const pilones = c.flatMap(([x, z], k) => [0, 1, 2].map((i) => polar((k ? -PI / 2 : PI / 2) + i * (2 * PI / 3), 13.5, x, z)))
      return {
        claros: [[0, 0, 34], [6, -22, 24], [6, 22, 24], [-34, 0, 12]], salida: [-33, 0], casa: -45, pilones,
        nidos: c.map(([x, z], k) => ({ x, z, r: 3.6, pilones: [0, 1, 2].map((i) => k * 3 + i) })),
        penas: siembra(azar(semilla), 8, { q0: 8, q1: 33, r0: 1.6, r1: 2.6, libre: [[-34, 0, 14], [3, 0, 6], ...c.map((p) => [...p, 16]), ...pilones.map((p) => [...p, 5])] }),
        muros: [0, 3].flatMap((k) => [[k, k + 1], [k + 1, k + 2], [k + 2, k]]),
      }
    },
  },
  oruga: {
    modo: 'oruga', nombre: 'La oruga', lema: 'Tráela viva hasta la muralla y protégela mientras levanta la nueva', color: '#a9582f',
    crea(semilla) {
      const R = azar(semilla)
      const lado = R() < 0.5 ? 1 : -1
      const ruta = [[60, 14 * lado], [40, 10 * lado], [22, -9 * lado], [2, -7 * lado], [-20, 0]]
      const radio = 22
      const muralla = -42
      // El muro nuevo: un arco delante del viejo, con la oruga en la punta.
      const arco = Array.from({ length: 11 }, (_, i) => polar(-PI / 2 + (i * PI) / 10, radio, muralla, 0))
      const madrigueras = [[36, 20 * lado, 12], [27, -20 * lado, 14], [8, 7 * lado, 15], [-6, -17 * lado, 14]]
      const recambios = [[47, -14 * lado], [15, 25 * lado], [-3, 21 * lado]]
      const cerca = ruta.slice(1).flatMap(([x, z], i) => Array.from({ length: 9 }, (_, k) => [ruta[i][0] + (x - ruta[i][0]) * k / 8, ruta[i][1] + (z - ruta[i][1]) * k / 8, 6.5]))
      return {
        ruta, arco, muralla, radio, madrigueras, recambios, salida: [55, 15 * lado], casa: -51,
        claros: [[34, 0, 38], [0, 0, 36], [-20, 0, 36], [-47, 0, 28]],
        penas: siembra(R, 16, { q0: 4, q1: 62, r0: 1.8, libre: [[-42, 0, 30], ...cerca, ...madrigueras.map(([x, z]) => [x, z, 6]), ...recambios.map((p) => [...p, 4])] }).filter(([x, z]) => hypot(x, z) < 34 || hypot(x - 34, z) < 36),
      }
    },
  },
}
