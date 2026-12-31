/**
 * Las marcas del mapa en 3D: lo que se elige, se señala o se lee, en un lienzo transparente encima.
 *
 * Son los mismos dibujos que en el mapa en 2D (`render/overlay.js` y compañía), que pintan en
 * coordenadas de una rejilla plana. Aquí solo se tumba el lienzo para que cada uno caiga en su sitio.
 */
import { NIVELES } from '../dificultad'

/**
 * Dónde cae el punto (x, y) del mapa en la pantalla. `lente` es de `vista.js` y `c`, la cámara.
 */
export const enPantalla = (lente, c, x, y, alto = 0) => lente.aPantalla(x - c.x, y - c.y, alto)

/** Tumba el lienzo sobre el suelo de `cells` y dibuja: lo que ahí va en (x, y) · `tile` cae en su casilla. */
export function tumbado(ctx, lente, c, cells, tile, dibuja) {
  const x0 = Math.min(...cells.map((o) => o.x))
  const y0 = Math.min(...cells.map((o) => o.y))
  const x1 = Math.max(...cells.map((o) => o.x)) + 1
  const y1 = Math.max(...cells.map((o) => o.y)) + 1
  const mx = (x0 + x1) / 2
  const my = (y0 + y1) / 2
  const [oeste, este, norte, sur] = [[x0, my], [x1, my], [mx, y0], [mx, y1]].map(([x, y]) => enPantalla(lente, c, x, y))
  const a = [(este.x - oeste.x) / (x1 - x0) / tile, (este.y - oeste.y) / (x1 - x0) / tile]
  const b = [(sur.x - norte.x) / (y1 - y0) / tile, (sur.y - norte.y) / (y1 - y0) / tile]
  const px = (oeste.x + este.x) / 2
  const py = (norte.y + sur.y) / 2
  ctx.save()
  ctx.transform(a[0], a[1], b[0], b[1], px - (a[0] * mx + b[0] * my) * tile, py - (a[1] * mx + b[1] * my) * tile)
  dibuja()
  ctx.restore()
}

/** De frente, sin tumbar: el punto (x, y) · `tile` del dibujo cae donde el mapa, a `alto` del suelo. */
export function deFrente(ctx, lente, c, x, y, alto, tile, dibuja) {
  const p = enPantalla(lente, c, x, y, alto)
  const s = p.k / tile
  ctx.save()
  ctx.transform(s, 0, 0, s, p.x - x * tile * s, p.y - y * tile * s)
  dibuja()
  ctx.restore()
}

/**
 * El rótulo del sector señalado, junto al ratón: qué da entrar, o que todavía no se llega. `en` es la
 * casilla señalada.
 */
export function rotulaSector(ctx, lente, c, sector, en) {
  const { nido, celdas } = sector
  const p = enPantalla(lente, c, en.x + 0.5, en.y + 0.2)
  const texto = nido ? `Nido ${NIVELES[nido.dificultad]} · ${celdas.length} ${celdas.length === 1 ? 'celda' : 'celdas'}` : 'Aún no colinda'
  ctx.save()
  ctx.font = '600 13px "Chakra Petch", sans-serif'
  const w = ctx.measureText(texto).width + 20
  const x = p.x - w / 2
  const y = p.y - 44
  ctx.fillStyle = 'rgba(16,10,12,.86)'
  ctx.strokeStyle = nido ? '#58d8e8' : '#8a7f92'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.roundRect(x, y, w, 26, 4)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = nido ? '#e8fbff' : '#c9c0cf'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(texto, p.x, y + 13.5)
  ctx.restore()
}
