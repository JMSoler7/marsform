/**
 * El mapa de la oruga (`docs/diseno.md` §21): un campo abierto, el camino hasta la muralla de la
 * colonia, las madrigueras que lo rondan, los recambios y el arco donde levanta el muro nuevo.
 */
import { azar } from '../muralla/geometria.js'
import { siembra } from '../pilones/mapas.js'

const { cos, sin, PI, hypot, ceil } = Math

/**
 * Los recorridos de la travesía. Cuál toca lo manda el servidor (`recorrido`, su puesto en esta
 * lista). Van escritos para un lado; el espejo cambia el signo de la z. Todos acaban pegados a la
 * muralla, y ninguno puede ser tan corto que la travesía dure menos que `duracion.travesia`.
 * `madrigueras`, `[x, z, bichos]`; `rocas`, peñascos fijos, `[x, z, radio]`.
 */
const RECORRIDOS = [
  // El de siempre.
  {
    salida: [55, 15],
    ruta: [[60, 14], [40, 10], [22, -9], [2, -7]],
    madrigueras: [[36, 20, 12], [27, -20, 14], [8, 7, 15], [-6, -17, 14]],
    recambios: [[47, -14], [15, 25], [-3, 21]],
  },
  // El paso estrecho: entre peñascos, con una madriguera a cada lado.
  {
    salida: [57, -5],
    ruta: [[62, -6], [44, -1], [28, 0], [6, 0], [-16, 7]],
    madrigueras: [[17, 11, 17], [17, -11, 17], [45, 17, 11], [-8, -19, 11]],
    recambios: [[45, -19], [19, 25], [-2, -23]],
    rocas: [[25, 12, 3.2], [9, 12, 3.2], [25, -12, 3.2], [9, -12, 3.2], [17, 18.5, 3.4], [17, -18.5, 3.4]],
  },
  // El rodeo largo: una ese que se puede atajar a pie.
  {
    salida: [55, -20],
    ruta: [[60, -20], [36, -22], [14, -17], [6, 4], [13, 22], [-9, 26], [-23, 11]],
    madrigueras: [[31, -7, 13], [-6, -13, 14], [28, 14, 14], [-14, 10, 14]],
    recambios: [[47, 5], [-9, -24], [34, 28]],
  },
  // Los recambios, muy apartados del camino.
  {
    salida: [55, 5],
    ruta: [[60, 4], [38, -5], [18, 6], [-4, -5], [-20, 0]],
    madrigueras: [[39, 13, 13], [23, -14, 14], [3, 13, 14], [-12, -17, 14]],
    recambios: [[52, -28], [20, 32], [-14, -30]],
  },
]

export function creaMapa(semilla, tramos, recorrido = 0) {
  const R = azar(semilla)
  const lado = R() < 0.5 ? 1 : -1
  const de = RECORRIDOS[recorrido]
  const espejo = ([x, z, ...resto]) => [x, z * lado, ...resto]
  const radio = 22
  const muralla = -42
  // Llega hasta nuestra muralla y se planta pegada a ella: se aguanta con el muro a la espalda.
  const ruta = [...de.ruta.map(espejo), [muralla + 5, 0]]
  // El muro nuevo: un arco delante del viejo, que la envuelve.
  const arco = Array.from({ length: tramos + 1 }, (_, i) => {
    const a = -PI / 2 + (i * PI) / tramos
    return [muralla + cos(a) * radio, sin(a) * radio]
  })
  const madrigueras = de.madrigueras.map(espejo)
  const recambios = de.recambios.map(espejo)
  const rocas = (de.rocas ?? []).map(espejo)
  // El camino queda libre de peñascos.
  const cerca = ruta.slice(1).flatMap(([x, z], i) => {
    const n = Math.max(8, ceil(hypot(x - ruta[i][0], z - ruta[i][1]) / 4))
    return Array.from({ length: n + 1 }, (_, k) => [
      ruta[i][0] + (x - ruta[i][0]) * k / n, ruta[i][1] + (z - ruta[i][1]) * k / n, 6.5])
  })
  return {
    ruta, arco, muralla, radio, madrigueras, recambios, salida: espejo(de.salida),
    claros: [[34, 0, 38], [0, 0, 36], [-20, 0, 36], [-47, 0, 28]],
    penas: [...rocas, ...siembra(R, 16, {
      q0: 4, q1: 62, r0: 1.8,
      libre: [[muralla, 0, 30], ...cerca, ...madrigueras.map(([x, z]) => [x, z, 6]), ...recambios.map((p) => [...p, 4]), ...rocas],
    }).filter(([x, z]) => hypot(x, z) < 34 || hypot(x - 34, z) < 36)],
  }
}
