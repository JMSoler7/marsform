/**
 * El borde del mundo.
 *
 * El mapa es finito — 101 × 101 celdas, ver `GAME_WORLD_RADIUS` — y eso hay que **verlo**, no
 * enterarse al pulsar. Fuera del sector no se dibuja «terreno más difícil»: se dibuja que ahí no
 * hay nada que hacer.
 *
 * La ficción es una tormenta que no cesa. Se eligió eso y no un acantilado por una razón práctica:
 * el sector es un cuadrado, porque los anillos son distancias de Chebyshev, y un cuadrado de
 * doscientos kilómetros de lado no se explica con geología. Una tormenta permanente sí: es donde el
 * reconocimiento se detuvo, y por tanto donde el sector acaba.
 *
 * Tres decisiones de dibujo, y las tres se tomaron mirando la primera versión:
 *
 * 1. **Clara, no oscura.** La primera era un marrón casi negro y se leía como más niebla — la
 *    niebla ya es polvo cálido oscuro, así que el borde del mundo y «esto no lo has explorado»
 *    parecían lo mismo. Una masa de polvo iluminada por el sol contrasta con las dos cosas.
 * 2. **Con frente.** Una línea nítida justo en el límite, más clara. Es lo que la convierte en una
 *    pared que está *ahí* en vez de un degradado que se apaga.
 * 3. **Por encima de la niebla.** Que el mundo se acabe es un hecho del mapa, no información que
 *    la niebla deba esconder. Debajo de la niebla el frente se veía lavado.
 *
 * Cuesta cuatro rectángulos, cuatro degradados y cuatro líneas por fotograma, sea el mapa del
 * tamaño que sea: lo de fuera se pinta *por encima* de todo lo demás en vez de recortar lo de
 * dentro. Lo contrario — que cada capa supiera dónde está el borde — habría metido una
 * comprobación en cada bucle del mapa por algo que solo se ve al final de la partida.
 */

// La masa de polvo, y el frente que la delimita.
//
// **Fría.** Es la decisión de color que más costó y la que más se nota: toda la paleta del juego es
// cálida — óxido, duna, verde — así que un exterior cálido se lee como más desierto con una línea
// pintada encima, y un exterior *claro* se lee como sitio al que ir. Un gris azulado apagado no es
// ninguna de las dos cosas: no pertenece a este mundo, y no invita.
const DUST_NEAR = 'rgba(122, 118, 128, 0.98)'
const DUST_FAR = 'rgba(64, 62, 72, 1)'
const FRONT = 'rgba(186, 190, 204, 0.85)'
// Cuánto polvo entra hacia dentro del sector, en celdas. Dos y media: lo justo para que el mundo
// se pierda en la tormenta sin comerse las celdas del último anillo, que son jugables.
const HAZE_CELLS = 2.5

/**
 * Tapa todo lo que queda fuera del sector, y dibuja el frente.
 *
 * `bounds` es la ventana visible en celdas (`startX`…`endY`): sirve para no pedirle al lienzo
 * rectángulos de un millón de píxeles cuando la cámara está lejos del borde.
 */
export function paintBeyond(ctx, radius, tile, bounds) {
  if (!Number.isFinite(radius) || radius <= 0) return
  const { startX, endX, startY, endY } = bounds
  // Nada del borde a la vista: el caso normal durante toda la partida, y sale por aquí sin dibujar.
  if (startX >= -radius && endX <= radius && startY >= -radius && endY <= radius) return

  // El sector ocupa las celdas -radius..radius, y una celda empieza en su propia coordenada.
  const lo = -radius * tile
  const hi = (radius + 1) * tile
  // Recortado a la vista, con un margen de celda para que ni el degradado ni el frente se corten.
  const vx0 = (startX - 1) * tile
  const vx1 = (endX + 2) * tile
  const vy0 = (startY - 1) * tile
  const vy1 = (endY + 2) * tile
  const haze = HAZE_CELLS * tile
  const spanX = Math.min(vx1, hi) - Math.max(vx0, lo)

  ctx.save()

  // ── la masa, fuera ──────────────────────────────────────────────
  // Un degradado que se aclara hacia el mundo: la tormenta tiene profundidad, y sin ella el
  // exterior era un plano de color que se leía como un recorte del lienzo.
  const mass = (x, y, w, h, gx0, gy0, gx1, gy1) => {
    const gradient = ctx.createLinearGradient(gx0, gy0, gx1, gy1)
    gradient.addColorStop(0, DUST_NEAR)
    gradient.addColorStop(1, DUST_FAR)
    ctx.fillStyle = gradient
    ctx.fillRect(x, y, w, h)
  }
  if (vx0 < lo) mass(vx0, vy0, lo - vx0, vy1 - vy0, lo, 0, lo - haze * 2, 0)
  if (vx1 > hi) mass(hi, vy0, vx1 - hi, vy1 - vy0, hi, 0, hi + haze * 2, 0)
  if (vy0 < lo) mass(Math.max(vx0, lo), vy0, spanX, lo - vy0, 0, lo, 0, lo - haze * 2)
  if (vy1 > hi) mass(Math.max(vx0, lo), hi, spanX, vy1 - hi, 0, hi, 0, hi + haze * 2)

  // ── la bruma, hacia dentro ──────────────────────────────────────
  const drift = (x, y, w, h, gx0, gy0, gx1, gy1) => {
    const gradient = ctx.createLinearGradient(gx0, gy0, gx1, gy1)
    gradient.addColorStop(0, 'rgba(122, 118, 128, 0.8)')
    gradient.addColorStop(1, 'rgba(122, 118, 128, 0)')
    ctx.fillStyle = gradient
    ctx.fillRect(x, y, w, h)
  }
  if (startX < -radius) drift(lo, vy0, haze, vy1 - vy0, lo, 0, lo + haze, 0)
  if (endX > radius) drift(hi - haze, vy0, haze, vy1 - vy0, hi, 0, hi - haze, 0)
  if (startY < -radius) drift(Math.max(vx0, lo), lo, spanX, haze, 0, lo, 0, lo + haze)
  if (endY > radius) drift(Math.max(vx0, lo), hi - haze, spanX, haze, 0, hi, 0, hi - haze)

  // ── el frente ───────────────────────────────────────────────────
  ctx.strokeStyle = FRONT
  ctx.lineWidth = Math.max(1.5, tile * 0.06)
  ctx.beginPath()
  if (startX < -radius) { ctx.moveTo(lo, vy0); ctx.lineTo(lo, vy1) }
  if (endX > radius) { ctx.moveTo(hi, vy0); ctx.lineTo(hi, vy1) }
  if (startY < -radius) { ctx.moveTo(vx0, lo); ctx.lineTo(vx1, lo) }
  if (endY > radius) { ctx.moveTo(vx0, hi); ctx.lineTo(vx1, hi) }
  ctx.stroke()

  ctx.restore()
}
