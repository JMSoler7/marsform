/**
 * La capa 3: la superposición de interacción.
 *
 * Ley II de la dirección, y el cambio de sensación más grande de toda la v2: **la rejilla
 * es lógica, no dibujo**. En reposo el mapa no tiene ni una línea de cuadrícula - es
 * paisaje. La rejilla de agrimensor aparece solo cuando hay algo que colocar, el marco de
 * objetivo solo sobre la celda que se va a atacar, y las dos desaparecen solas.
 *
 * Todo lo que se dibuja aquí va *encima* de la niebla, porque es interfaz sobre el mundo y
 * no parte del mundo.
 */

import { P } from './palette'
import { ink, poly } from './shapes'

/**
 * Rejilla de agrimensor: cuerda entre estacas.
 *
 * `state` es 'valid' donde se puede soltar, 'invalid' donde no, 'idle' en el resto de
 * celdas candidatas. Deliberadamente no es una cuadrícula de líneas finas: son objetos
 * clavados en el suelo, así que sigue siendo el mundo y no un wireframe encima de él.
 */
export function surveyorGrid(ctx, x, y, tile, state) {
  const px = x * tile
  const py = y * tile
  const colour = state === 'valid' ? '#8EE88E'
    : state === 'invalid' ? '#FF8A6A'
      : 'rgba(240,230,215,.5)'

  ctx.save()
  if (state === 'valid') {
    ctx.globalAlpha = 0.2
    ctx.fillStyle = '#8EE88E'
    ctx.fillRect(px + 3, py + 3, tile - 6, tile - 6)
    ctx.globalAlpha = 1
  }

  ctx.strokeStyle = colour
  ctx.lineWidth = state === 'valid' ? 3 : 2
  ctx.setLineDash([tile * 0.095, tile * 0.073])
  ctx.strokeRect(px + tile * 0.065, py + tile * 0.065, tile * 0.87, tile * 0.87)
  ctx.setLineDash([])

  const stake = tile * 0.065
  ;[
    [px + stake, py + stake], [px + tile - stake, py + stake],
    [px + stake, py + tile - stake], [px + tile - stake, py + tile - stake],
  ].forEach(([sx, sy]) => {
    ctx.fillStyle = P.wood
    ctx.fillRect(sx - 2.5, sy - tile * 0.09, 5, tile * 0.15)
    ctx.strokeStyle = P.ink
    ctx.lineWidth = 1.8
    ctx.strokeRect(sx - 2.5, sy - tile * 0.09, 5, tile * 0.15)
  })
  ctx.restore()
}

/** Marco de objetivo: galón en las esquinas, forma además de color. */
export function targetFrame(ctx, x, y, tile, colour = '#FFE08A') {
  const px = x * tile
  const py = y * tile
  const inset = tile * 0.08
  const arm = tile * 0.27

  ctx.globalAlpha = 0.13
  ctx.fillStyle = colour
  ctx.fillRect(px + inset / 2, py + inset / 2, tile - inset, tile - inset)
  ctx.globalAlpha = 1

  ctx.strokeStyle = colour
  ctx.lineWidth = Math.max(2.5, tile * 0.04)
  ctx.lineCap = 'round'
  ;[
    [px + inset, py + inset, 1, 1],
    [px + tile - inset, py + inset, -1, 1],
    [px + inset, py + tile - inset, 1, -1],
    [px + tile - inset, py + tile - inset, -1, -1],
  ].forEach(([cx, cy, sx, sy]) => {
    ctx.beginPath()
    ctx.moveTo(cx + sx * arm, cy)
    ctx.lineTo(cx, cy)
    ctx.lineTo(cx, cy + sy * arm)
    ctx.stroke()
  })
}

/**
 * La celda seleccionada.
 *
 * Un aro de tierra removida a los pies en vez de un rectángulo blanco: el rectángulo era
 * interfaz dentro del mundo, y esto es una marca en el suelo.
 */
export function selectionRing(ctx, x, y, tile, phase) {
  const cx = x * tile + tile / 2
  const cy = y * tile + tile * 0.82
  const r = tile * 0.42

  ctx.save()
  ctx.strokeStyle = 'rgba(255,255,255,.9)'
  ctx.lineWidth = Math.max(2, tile * 0.028)
  ctx.setLineDash([tile * 0.12, tile * 0.09])
  ctx.lineDashOffset = -phase * tile * 0.21
  ctx.beginPath()
  ctx.ellipse(cx, cy, r, r * 0.42, 0, 0, Math.PI * 2)
  ctx.stroke()
  ctx.setLineDash([])
  ctx.restore()
}

/**
 * Se puede tomar ya: la frontera dentro de lo que el ejército aguanta.
 *
 * Es la invitación a jugar, así que tiene que verse desde lejos - y va como galón, no solo
 * como color, porque la lectura no puede depender del tono.
 */
export function takeableMark(ctx, x, y, tile, phase) {
  const cx = x * tile + tile / 2
  const py = y * tile + tile * 0.1
  const bob = Math.sin(phase * 2) * tile * 0.02

  ctx.save()
  ctx.globalAlpha = 0.9
  poly(ctx, [
    [cx - tile * 0.1, py + bob],
    [cx + tile * 0.1, py + bob],
    [cx, py + tile * 0.13 + bob],
  ])
  ctx.fillStyle = '#8EE88E'
  ctx.fill()
  ink(ctx, Math.max(1.5, tile * 0.022))
  ctx.restore()
}

/** Dónde caería lo que se está arrastrando. */
export function dropIndicator(ctx, x, y, tile, valid) {
  surveyorGrid(ctx, x, y, tile, valid ? 'valid' : 'invalid')
}

/** Texto flotante: ganancias, avisos. El único efecto que el mapa ya tenía. */
export function floatingText(ctx, text, cx, cy, colour, age, life) {
  const t = Math.min(1, age / life)
  // easeOutCubic a la subida y desvanecido al final, en vez de lineal en las dos cosas.
  const rise = (1 - (1 - t) ** 3) * 34
  ctx.save()
  ctx.globalAlpha = t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4
  ctx.font = '700 15px ui-monospace, Menlo, monospace'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineWidth = 3.5
  ctx.strokeStyle = 'rgba(28,20,16,.85)'
  ctx.strokeText(text, cx, cy - rise)
  ctx.fillStyle = colour
  ctx.fillText(text, cx, cy - rise)
  ctx.restore()
}

/**
 * La línea de puntería de una batería, del cañón a la celda que está machacando.
 *
 * Es la única cosa del mapa que **une dos celdas** para decir que una actúa sobre la otra, así que
 * tiene que leerse como una trayectoria y no como una carretera: un arco, no una recta. Va a
 * trazos, y los trazos corren hacia el objetivo con el reloj, que es lo que dice que sigue
 * disparando ahora mismo.
 *
 * `share` es cuánto lleva ablandada la celda, de 0 a 1 del techo. Engorda la línea: una batería que
 * acaba de apuntar apenas se ve, y una a punto de completar el trabajo se ve gruesa.
 */
export function aimLine(ctx, from, to, tile, clock, share = 0) {
  const ax = from.x * tile + tile / 2
  const ay = from.y * tile + tile * 0.5
  const bx = to.x * tile + tile / 2
  const by = to.y * tile + tile * 0.5
  // La comba, perpendicular a la línea: un obús no va recto.
  const dx = bx - ax
  const dy = by - ay
  const arc = Math.hypot(dx, dy) * 0.18
  const mx = (ax + bx) / 2 - (dy / Math.hypot(dx, dy || 1)) * arc
  const my = (ay + by) / 2 + (dx / Math.hypot(dx, dy || 1)) * arc

  ctx.save()
  ctx.strokeStyle = `rgba(216, 168, 74, ${0.45 + share * 0.4})`
  ctx.lineWidth = Math.max(1.6, tile * (0.025 + share * 0.03))
  ctx.lineCap = 'round'
  ctx.setLineDash([tile * 0.13, tile * 0.1])
  ctx.lineDashOffset = -(clock * 0.03) % (tile * 0.23)
  ctx.beginPath()
  ctx.moveTo(ax, ay)
  ctx.quadraticCurveTo(mx, my, bx, by)
  ctx.stroke()
  ctx.restore()
}

/**
 * El alcance de una batería mientras se elige objetivo: las celdas a las que llega.
 *
 * Un borde y nada más. Rellenar las casillas una a una habría sido el mosaico que la ley II
 * prohíbe; lo que hace falta es saber **hasta dónde**, y eso es un contorno.
 */
export function aimRange(ctx, x, y, range, tile, clock) {
  const px = (x - range) * tile
  const py = (y - range) * tile
  const side = (range * 2 + 1) * tile

  ctx.save()
  ctx.globalAlpha = 0.5 + 0.15 * Math.sin(clock * 0.004)
  ctx.strokeStyle = '#D8A84A'
  ctx.lineWidth = Math.max(2, tile * 0.035)
  ctx.setLineDash([tile * 0.2, tile * 0.14])
  ctx.lineDashOffset = -(clock * 0.02) % (tile * 0.34)
  ctx.strokeRect(px, py, side, side)
  ctx.restore()
}
