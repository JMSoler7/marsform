/**
 * Las marcas del mapa en 3D: lo que se elige, se señala o se lee, en un lienzo transparente encima.
 *
 * Son los mismos dibujos que en el mapa en 2D (`render/overlay.js` y compañía), que pintan en
 * coordenadas de una rejilla plana. Aquí solo se tumba el lienzo para que cada uno caiga en su sitio.
 */
import { drawHint } from '../../render/fog'
import { cellKey } from '../city'
import { inFog } from '../niebla'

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

const VERDE = '#d4f04a'

/** Lo que se intuye en la niebla y el contorno de la zona que tapa cada nido a tiro. */
export function marcaNiebla(ctx, lente, c, s, tile, reloj) {
  const { pistas = [], nidos = [] } = s.player?.niebla ?? {}
  pistas.forEach((p) => deFrente(ctx, lente, c, p.x + 0.5, p.y + 0.5, 0, tile, () => drawHint(ctx, p, tile, reloj)))
  const oculta = (x, y) => inFog(s.known, x, y)
  nidos.forEach(({ celdas }) => {
    const zona = new Set(celdas.map(([x, y]) => cellKey(x, y)))
    ctx.save()
    ctx.beginPath()
    celdas.forEach(([x, y]) => {
      if (!oculta(x, y)) return
      for (const [dx, dy, x0, y0, x1, y1] of [[0, -1, 0, 0, 1, 0], [1, 0, 1, 0, 1, 1], [0, 1, 0, 1, 1, 1], [-1, 0, 0, 0, 0, 1]]) {
        if (zona.has(cellKey(x + dx, y + dy)) && oculta(x + dx, y + dy)) continue
        const a = enPantalla(lente, c, x + x0, y + y0)
        const b = enPantalla(lente, c, x + x1, y + y1)
        ctx.moveTo(a.x, a.y)
        ctx.lineTo(b.x, b.y)
      }
    })
    ctx.lineCap = 'round'
    ctx.strokeStyle = 'rgba(30,14,8,.55)'
    ctx.lineWidth = Math.max(3, tile * 0.07)
    ctx.stroke()
    ctx.setLineDash([tile * 0.14, tile * 0.1])
    ctx.strokeStyle = VERDE
    ctx.lineWidth = Math.max(1.5, tile * 0.03)
    ctx.stroke()
    ctx.restore()
  })
}
