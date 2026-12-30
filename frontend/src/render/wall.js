/**
 * La muralla del recinto y los muros a medias de las celdas libres: la «Presa» de la batalla,
 * sacada del 3D a imagen (`piezas3d.js`).
 *
 * La lógica es la que el servidor impone en `Player.touches_colony`: un tramo por cada lado que da
 * a terreno que no es del recinto, y una torre donde se cruzan dos de esos lados. El Núcleo entra en
 * el recinto solo cuando ninguna celda de su alrededor tiene candado (`nucleoEncerrado`, en
 * `game/city.js`): mientras tanto la muralla pasa entre él y la colonia; después, por fuera de él.
 *
 * Cada pieza tiene su sombra aparte: se pintan todas las sombras y luego los muros, de norte a sur.
 */

import { tramos } from '../game/muralla/geometria'
import { CELDA, ESCALA_TRAMOS, GIROS } from './medidas'
import { pintaPieza } from './piezas3d'

/** A partir de esta altura un tramo está cerrado, como en `motor/muralla.py`. */
const CERRADO = 0.99
const TRAMOS = tramos()

/** Pinta `piezas` (`[nombre, x, y, orden]`, en casillas). */
function levanta(ctx, piezas, tile) {
  const unidad = tile / CELDA
  piezas.sort((a, b) => a[3] - b[3])
  piezas.forEach(([nombre, x, y]) => pintaPieza(ctx, `${nombre}-sombra`, x * tile, y * tile, unidad))
  piezas.forEach(([nombre, x, y]) => pintaPieza(ctx, nombre, x * tile, y * tile, unidad))
}

/** La muralla de las celdas del recinto que se ven. */
export function drawWalls(ctx, cells, tile, isInside) {
  const piezas = []
  const torres = new Map()
  cells.forEach(({ x, y }) => {
    const t = !isInside(x, y - 1)
    const b = !isInside(x, y + 1)
    const l = !isInside(x - 1, y)
    const r = !isInside(x + 1, y)
    if (t) piezas.push(['muro-t', x + 0.5, y, y])
    if (l) piezas.push(['muro-l', x, y + 0.5, y + 0.5])
    if (r) piezas.push(['muro-r', x + 1, y + 0.5, y + 0.5])
    if (b) piezas.push(['muro-b', x + 0.5, y + 1, y + 1])
    for (const [hay, cx, cy] of [[t && l, x, y], [t && r, x + 1, y], [b && l, x, y + 1], [b && r, x + 1, y + 1]]) {
      // La torre tapa el muro que sale de ella hacia el sur.
      if (hay) torres.set(`${cx},${cy}`, ['torre', cx, cy, cy + 0.6])
    }
  })
  levanta(ctx, piezas.concat([...torres.values()]), tile)
}

/**
 * El muro a medias de una celda libre: lo que quedó en pie de una conquista perdida (§18).
 *
 * Son los siete tramos de la partida, abiertos hacia la colonia, cada uno a su altura.
 */
export function drawHalfWall(ctx, x, y, tile, alturas, isInside) {
  // La partida tiene el lado abierto a la izquierda: se gira hacia donde está la colonia.
  const lado = Math.max(0, [[-1, 0], [0, -1], [1, 0], [0, 1]]
    .findIndex(([dx, dy]) => isInside(x + dx, y + dy)))
  const cos = Math.cos(GIROS[lado])
  const sen = Math.sin(GIROS[lado])
  const piezas = []
  TRAMOS.forEach((t, i) => {
    const altura = alturas[i] ?? 0
    if (altura < 0.05) return
    const nivel = altura >= CERRADO ? 3 : altura < 0.375 ? 0 : altura < 0.625 ? 1 : 2
    const px = x + 0.5 + (t.mx * cos - t.mz * sen) * ESCALA_TRAMOS
    const py = y + 0.5 + (t.mx * sen + t.mz * cos) * ESCALA_TRAMOS
    piezas.push([`tramo-${lado}-${i}-${nivel}`, px, py, py])
  })
  levanta(ctx, piezas, tile)
}
