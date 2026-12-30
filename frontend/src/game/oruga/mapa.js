/**
 * El mapa de la oruga (`docs/diseno.md` §21): un campo abierto, el camino hasta la muralla de la
 * colonia, las madrigueras que lo rondan, los recambios y el arco donde levanta el muro nuevo.
 */
import { azar } from '../muralla/geometria.js'
import { siembra } from '../pilones/mapas.js'

const { cos, sin, PI, hypot } = Math

export function creaMapa(semilla, tramos) {
  const R = azar(semilla)
  const lado = R() < 0.5 ? 1 : -1
  const radio = 22
  const muralla = -42
  // Llega hasta nuestra muralla y se planta pegada a ella: se aguanta con el muro a la espalda.
  const ruta = [[60, 14 * lado], [40, 10 * lado], [22, -9 * lado], [2, -7 * lado], [muralla + 5, 0]]
  // El muro nuevo: un arco delante del viejo, que la envuelve.
  const arco = Array.from({ length: tramos + 1 }, (_, i) => {
    const a = -PI / 2 + (i * PI) / tramos
    return [muralla + cos(a) * radio, sin(a) * radio]
  })
  const madrigueras = [[36, 20 * lado, 12], [27, -20 * lado, 14], [8, 7 * lado, 15], [-6, -17 * lado, 14]]
  const recambios = [[47, -14 * lado], [15, 25 * lado], [-3, 21 * lado]]
  // El camino queda libre de peñascos.
  const cerca = ruta.slice(1).flatMap(([x, z], i) => Array.from({ length: 9 }, (_, k) => [
    ruta[i][0] + (x - ruta[i][0]) * k / 8, ruta[i][1] + (z - ruta[i][1]) * k / 8, 6.5]))
  return {
    ruta, arco, muralla, radio, madrigueras, recambios, salida: [55, 15 * lado],
    claros: [[34, 0, 38], [0, 0, 36], [-20, 0, 36], [-47, 0, 28]],
    penas: siembra(R, 16, {
      q0: 4, q1: 62, r0: 1.8,
      libre: [[muralla, 0, 30], ...cerca, ...madrigueras.map(([x, z]) => [x, z, 6]), ...recambios.map((p) => [...p, 4])],
    }).filter(([x, z]) => hypot(x, z) < 34 || hypot(x - 34, z) < 36),
  }
}
