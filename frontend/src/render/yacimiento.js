/**
 * **La marca de un yacimiento**: un afloramiento pequeño en la esquina suroeste de la celda.
 *
 * Es paisaje y no algo que se pulse, así que va con contorno fino y poco saturado, y en una esquina
 * para no pisar el hallazgo, el cofre ni el edificio, que van en el centro. Las tres clases se
 * distinguen por la **silueta** y no solo por el color (sol a 315°: la cara clara, arriba-izquierda):
 *
 * * hielo: placas bajas y angulosas, claras;
 * * metales: nódulos redondeados y oscuros, con un brillo;
 * * minerales: prismas en punta, de pie.
 */

import { contactShadow, ink, poly } from './shapes'

const TONOS = {
  hielo: { base: '#8FB8C4', luz: '#E4F2F5' },
  metales: { base: '#5F606B', luz: '#C3C4CC' },
  minerales: { base: '#8A5C93', luz: '#C9A0CF' },
}

function placas(ctx, u, tono) {
  ;[
    [[-12, 2], [-9, -5], [0, -7], [3, 0], [-3, 4]],
    [[0, 3], [3, -3], [11, -2], [12, 3], [5, 6]],
  ].forEach((puntos) => {
    poly(ctx, puntos.map(([x, y]) => [x * u, y * u]))
    ctx.fillStyle = tono.base
    ctx.fill()
    ink(ctx, Math.max(1, u * 1.2))
    // La arista que coge el sol.
    ctx.strokeStyle = tono.luz
    ctx.lineWidth = Math.max(1, u * 1.8)
    ctx.beginPath()
    ctx.moveTo(puntos[0][0] * u + u, puntos[0][1] * u)
    ctx.lineTo(puntos[1][0] * u + u, puntos[1][1] * u + u)
    ctx.lineTo(puntos[2][0] * u, puntos[2][1] * u + u)
    ctx.stroke()
  })
}

function nodulos(ctx, u, tono) {
  ;[[-6, -2, 6.5], [5, -1, 5], [0, 3, 4.5]].forEach(([x, y, r]) => {
    ctx.beginPath()
    ctx.arc(x * u, y * u, r * u, 0, Math.PI * 2)
    ctx.fillStyle = tono.base
    ctx.fill()
    ink(ctx, Math.max(1, u * 1.2))
    ctx.beginPath()
    ctx.arc((x - r * 0.35) * u, (y - r * 0.35) * u, r * 0.3 * u, 0, Math.PI * 2)
    ctx.fillStyle = tono.luz
    ctx.fill()
  })
}

function prismas(ctx, u, tono) {
  ;[[-7, 3, 13, -3], [7, 3, 11, 3], [0, 5, 19, 0]].forEach(([x, y, alto, sesgo]) => {
    const punta = [(x + sesgo) * u, (y - alto) * u]
    poly(ctx, [
      [(x - 4) * u, y * u], [(x - 4 + sesgo * 0.7) * u, (y - alto * 0.65) * u], punta,
      [(x + 4 + sesgo * 0.7) * u, (y - alto * 0.65) * u], [(x + 4) * u, y * u],
    ])
    ctx.fillStyle = tono.base
    ctx.fill()
    ink(ctx, Math.max(1, u * 1.2))
    // La cara de la izquierda, al sol.
    poly(ctx, [
      [(x - 3) * u, y * u], [(x - 3 + sesgo * 0.7) * u, (y - alto * 0.63) * u], punta,
      [x * u, y * u],
    ])
    ctx.fillStyle = tono.luz
    ctx.fill()
  })
}

const FORMAS = { hielo: placas, metales: nodulos, minerales: prismas }

/** El afloramiento de `clase` centrado en (cx, cy), para una celda de lado `tile`. */
export function drawAfloramiento(ctx, cx, cy, tile, clase) {
  const forma = FORMAS[clase]
  if (!forma) return
  const u = tile / 96
  ctx.save()
  contactShadow(ctx, cx + 2 * u, cy + 4 * u, 14 * u, 5 * u)
  ctx.translate(cx, cy)
  forma(ctx, u, TONOS[clase])
  ctx.restore()
}

/** La marca de la celda (x, y) en el mapa. */
export function drawYacimiento(ctx, x, y, tile, clase) {
  drawAfloramiento(ctx, (x + 0.2) * tile, (y + 0.8) * tile, tile, clase)
}
