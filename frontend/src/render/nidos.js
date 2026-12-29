/**
 * Los nidos a tiro, **encima de la niebla** (`docs/diseno.md` §19): el contorno de la zona que
 * tapa cada uno y el nido, latiendo. `ctx` viene en coordenadas del mundo.
 */
const VERDE = '#d4f04a'

export function drawNests(ctx, nidos, tile, clock, hidden) {
  if (nidos.length === 0) return
  const calma = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ctx.save()
  ctx.lineCap = 'round'
  for (const { x, y, celdas } of nidos) {
    const zona = new Set(celdas.map(([cx, cy]) => `${cx},${cy}`))
    const tapada = (cx, cy) => zona.has(`${cx},${cy}`) && hidden(cx, cy)
    // El borde de lo que todavía tapa: cada lado que no da a otra celda suya.
    ctx.beginPath()
    for (const [cx, cy] of celdas) {
      if (!hidden(cx, cy)) continue
      for (const [dx, dy, x0, y0, x1, y1] of [
        [0, -1, 0, 0, 1, 0], [1, 0, 1, 0, 1, 1], [0, 1, 0, 1, 1, 1], [-1, 0, 0, 0, 0, 1],
      ]) {
        if (tapada(cx + dx, cy + dy)) continue
        ctx.moveTo((cx + x0) * tile, (cy + y0) * tile)
        ctx.lineTo((cx + x1) * tile, (cy + y1) * tile)
      }
    }
    ctx.setLineDash([])
    ctx.strokeStyle = 'rgba(30,14,8,.55)'
    ctx.lineWidth = Math.max(3, tile * 0.07)
    ctx.stroke()
    ctx.setLineDash([tile * 0.14, tile * 0.1])
    ctx.strokeStyle = VERDE
    ctx.lineWidth = Math.max(1.5, tile * 0.03)
    ctx.stroke()
    ctx.setLineDash([])
    nido(ctx, (x + 0.5) * tile, (y + 0.5) * tile, tile, calma ? 0.5 : 0.5 + 0.5 * Math.sin(clock * 2.4))
  }
  ctx.restore()
}

/** El nido: la boca, las costillas alrededor y el núcleo encendido. */
function nido(ctx, cx, cy, tile, late) {
  const r = tile * 0.34
  const brillo = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 1.9)
  brillo.addColorStop(0, `rgba(212,240,74,${0.35 + 0.25 * late})`)
  brillo.addColorStop(1, 'rgba(212,240,74,0)')
  ctx.fillStyle = brillo
  ctx.fillRect(cx - r * 1.9, cy - r * 1.9, r * 3.8, r * 3.8)
  ctx.fillStyle = '#2a1224'
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = '#4a2440'
  ctx.lineWidth = Math.max(2, tile * 0.07)
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2
    ctx.beginPath()
    ctx.moveTo(cx + Math.cos(a) * r * 1.3, cy + Math.sin(a) * r * 1.3)
    ctx.quadraticCurveTo(
      cx + Math.cos(a + 0.45) * r, cy + Math.sin(a + 0.45) * r,
      cx + Math.cos(a + 0.2) * r * 0.55, cy + Math.sin(a + 0.2) * r * 0.55)
    ctx.stroke()
  }
  ctx.fillStyle = VERDE
  ctx.beginPath()
  ctx.arc(cx, cy, r * (0.32 + 0.07 * late), 0, Math.PI * 2)
  ctx.fill()
}
