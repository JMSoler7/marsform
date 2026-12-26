/**
 * **La marca de un yacimiento**: un afloramiento pequeño en la esquina suroeste de la celda.
 *
 * Es paisaje y no algo que se pulse, así que va con contorno fino y poco saturado, y en una esquina
 * para no pisar el hallazgo, el cofre ni el edificio, que van en el centro. Las tres clases se
 * distinguen por la **silueta** y no solo por el color (sol a 315°: la cara clara, arriba-izquierda):
 *
 * * hielo: cubos claros, vistos de esquina;
 * * metales: lingotes de cobre apilados;
 * * minerales: prismas en punta, de pie.
 */

import { contactShadow, ink, poly } from './shapes'

const TONOS = {
  hielo: { base: '#5FB8DA', luz: '#D9F6FF' },
  metales: { base: '#8A4F24', luz: '#D08443' },
  minerales: { base: '#9A3F93', luz: '#E57FDC' },
}

/** Rellena un polígono, en unidades de la celda, y le pone contorno. */
function cara(ctx, u, puntos, color) {
  poly(ctx, puntos.map(([x, y]) => [x * u, y * u]))
  ctx.fillStyle = color
  ctx.fill()
  ink(ctx, Math.max(1, u * 1.2))
}

function cubos(ctx, u, tono) {
  ;[[-5, -1, 8], [8, 3, 5.5]].forEach(([x, y, r]) => {
    const m = r / 2
    cara(ctx, u, [[x - r, y - m], [x, y], [x, y + r], [x - r, y + m]], tono.base)
    cara(ctx, u, [[x + r, y - m], [x, y], [x, y + r], [x + r, y + m]], tono.base)
    // La tapa, al sol.
    cara(ctx, u, [[x, y - r], [x + r, y - m], [x, y], [x - r, y - m]], tono.luz)
  })
}

function lingotes(ctx, u, tono) {
  ;[[-7, 6], [7, 6], [0, -1]].forEach(([x, y]) => {
    cara(ctx, u, [[x - 7, y], [x - 4, y - 7], [x + 4, y - 7], [x + 7, y]], tono.base)
    // El canto de arriba, al sol.
    cara(ctx, u, [[x - 4, y - 7], [x + 4, y - 7], [x + 5, y - 4.5], [x - 5, y - 4.5]], tono.luz)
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

const FORMAS = { hielo: cubos, metales: lingotes, minerales: prismas }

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
