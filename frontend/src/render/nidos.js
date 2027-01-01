/**
 * Los nidos a tiro, latiendo **encima de la niebla** (`docs/diseno.md` §19), y el sector que se
 * señala. `ctx` viene en coordenadas del mundo.
 */
const ROJO = '#ff2a10'
const DIENTE = '#d8cdb8'

/** El sector señalado (`sectorAt`), teñido: azul si se puede entrar, gris si aún no colinda. */
export function drawSector(ctx, { nido, celdas }, tile) {
  ctx.fillStyle = nido ? 'rgba(88,216,232,.42)' : 'rgba(138,127,146,.36)'
  ctx.beginPath()
  celdas.forEach(([x, y]) => ctx.rect(x * tile, y * tile, tile, tile))
  ctx.fill()
}

export function drawNests(ctx, nidos, tile, clock) {
  if (nidos.length === 0) return
  const calma = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ctx.save()
  ctx.lineCap = 'round'
  for (const { x, y } of nidos) {
    nido(ctx, (x + 0.5) * tile, (y + 0.5) * tile, tile, calma ? 0.5 : 0.5 + 0.5 * Math.sin(clock * 2.4))
  }
  ctx.restore()
}

/** El nido, como las fauces de la incursión: la boca, las costillas, los dientes y la brasa. */
function nido(ctx, cx, cy, tile, late) {
  const r = tile * 0.34
  const brillo = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 1.9)
  brillo.addColorStop(0, `rgba(255,42,16,${0.35 + 0.25 * late})`)
  brillo.addColorStop(1, 'rgba(255,42,16,0)')
  ctx.fillStyle = brillo
  ctx.fillRect(cx - r * 1.9, cy - r * 1.9, r * 3.8, r * 3.8)
  ctx.fillStyle = '#0c0607'
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = '#22100f'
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
  ctx.fillStyle = DIENTE
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2
    const largo = r * (i % 2 ? 0.42 : 0.28)
    ctx.beginPath()
    ctx.moveTo(cx + Math.cos(a - 0.11) * r, cy + Math.sin(a - 0.11) * r)
    ctx.lineTo(cx + Math.cos(a + 0.11) * r, cy + Math.sin(a + 0.11) * r)
    ctx.lineTo(cx + Math.cos(a) * (r - largo), cy + Math.sin(a) * (r - largo))
    ctx.fill()
  }
  ctx.fillStyle = ROJO
  ctx.beginPath()
  ctx.arc(cx, cy, r * (0.32 + 0.07 * late), 0, Math.PI * 2)
  ctx.fill()
}
