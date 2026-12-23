/**
 * **El cofre**: la marca de una celda con monedas de más, sin hallazgo dentro.
 *
 * Las celdas que esconden algo (ver `terrain.has_chest` en el servidor) son de dos clases: la
 * que guarda una pieza del convoy —ésa ya la dibuja `automata.drawCache`, con su máquina asomando de
 * la duna— y la que guarda **un cofre**. La segunda no tiene ninguna pieza que enseñar, así que
 * necesitaba su propio objeto.
 *
 * Y tiene que cumplir dos cosas a la vez, que es de donde sale el dibujo:
 *
 * 1. **Decir «aquí hay premio» desde lejos**, o el jugador no va: una caja de carga medio enterrada,
 *    con sus bandas y su cierre, y un destello cian que respira. El cian es el color de lo nuestro
 *    en todo el mapa —las ópticas de los autómatas— así que un punto cian ahí fuera se lee como
 *    «esto lo perdimos nosotros» y no como un bicho.
 * 2. **No confundirse con un edificio.** Nada de contorno recto grande ni de silueta alta: es una
 *    caja tumbada en una duna, del tamaño de media celda, y la duna es la misma arena barrida que
 *    lleva la máquina perdida. Lo que hay ahí no es una construcción, es algo que **cayó**.
 */

import { bolt, contactShadow, ink, plate, poly } from './shapes'
import { h01 } from './terrain'

const CRATE = '#8A6A42'
const CRATE_HI = '#B8905C'
const BAND = '#5E4A30'
const SEAL = '#7FD8F7'

/** El cofre de la celda (x, y), medio enterrado y con su destello. */
export function drawChest(ctx, x, y, tile, clock = 0) {
  const cx = x * tile + tile * 0.5
  const base = y * tile + tile * 0.66
  const u = tile / 96
  // El giro sale del hash de la celda: dos cofres seguidos con la caja en el mismo ángulo se leen
  // como una retícula, que es lo que este mapa se pelea con quitar en todas partes.
  const tilt = (h01(x, y, 617) - 0.5) * 0.5

  // La duna: arena barrida, la misma que la de una máquina perdida.
  ctx.fillStyle = 'rgba(206, 170, 126, .8)'
  ctx.beginPath()
  ctx.ellipse(cx, base + tile * 0.04, tile * 0.3, tile * 0.13, 0, 0, Math.PI * 2)
  ctx.fill()
  contactShadow(ctx, cx, base + tile * 0.02, tile * 0.2, tile * 0.07)

  ctx.save()
  ctx.translate(cx, base)
  ctx.rotate(tilt)

  const w = tile * 0.32
  const h = tile * 0.17
  const lid = tile * 0.06

  // La cara de arriba, en paralelogramo: es lo que convierte un rectángulo en una caja. Va primero y
  // más clara, con el sesgo hacia el noreste que tiene todo el mapa (sol a 315°).
  poly(ctx, [
    [-w / 2, -h],
    [-w / 2 + lid, -h - lid],
    [w / 2 + lid, -h - lid],
    [w / 2, -h],
  ])
  ctx.fillStyle = CRATE_HI
  ctx.fill()
  ink(ctx, Math.max(1.4, u * 2.2))

  // La cara de delante: la madera, con dos duelas marcadas y no un marco.
  plate(ctx, -w / 2, -h, w, h, u * 1.5, CRATE, CRATE_HI, Math.max(1.5, u * 2.4))
  ctx.strokeStyle = BAND
  ctx.lineWidth = Math.max(1.2, u * 2)
  ;[-0.2, 0.2].forEach((k) => {
    ctx.beginPath()
    ctx.moveTo(w * k, -h + u * 2)
    ctx.lineTo(w * k, -u * 2)
    ctx.stroke()
  })
  // El fleje de acero, horizontal y bajo: carga de convoy, no un baúl de tesoro.
  ctx.fillStyle = BAND
  ctx.fillRect(-w / 2 + u, -h * 0.52, w - u * 2, Math.max(1.6, u * 3))
  ;[-0.42, 0.42].forEach((k) => bolt(ctx, w * k, -h * 0.52, Math.max(1, u * 1.4)))

  // El precinto, encendido y respirando: pequeño, porque es una luz y no una pantalla.
  const beat = 0.55 + 0.45 * Math.sin(clock * 2 + h01(x, y, 311) * 6.28)
  ctx.globalAlpha = 0.22 * beat
  ctx.fillStyle = SEAL
  ctx.beginPath()
  ctx.ellipse(0, -h * 0.52, tile * 0.1, tile * 0.07, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.globalAlpha = 1
  ctx.fillStyle = SEAL
  ctx.beginPath()
  ctx.arc(0, -h * 0.52, Math.max(1.1, u * 2), 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}
