/**
 * La capa 3: la superposición de interacción.
 *
 * Ley II de la dirección, y el cambio de sensación más grande de toda la v2: **la rejilla
 * es lógica, no dibujo**. En reposo el mapa no tiene ni una línea de cuadrícula - es
 * paisaje. La iluminación de una casilla aparece solo cuando hay algo que colocar, el marco de
 * objetivo solo sobre la celda que se va a atacar, y las dos desaparecen solas.
 *
 * Todo lo que se dibuja aquí va *encima* de la niebla, porque es interfaz sobre el mundo y
 * no parte del mundo.
 */

import { P } from './palette'
import { ink, poly } from './shapes'

/**
 * La marca de un solar: **cal en el suelo**, un óvalo de trazos.
 *
 * `state` es 'valid' donde se puede soltar, 'invalid' donde no, 'idle' en el resto de celdas
 * candidatas.
 *
 * Antes era una valla: un cuadrado de cuerda con cuatro estacas de madera en las esquinas. Tenía la
 * intención correcta —objetos clavados en el suelo y no un wireframe— y salía mal por dos motivos.
 * Uno es que **era un cuadrado**, o sea la retícula que el resto del mapa se pelea por esconder,
 * repetida en cada celda libre de la ciudad en cuanto abrías el catálogo. Y el otro es que competía
 * con lo que hay que mirar: una valla dibujada con tinta y madera pesa lo mismo que un edificio.
 *
 * Un óvalo de trazos es lo que este juego usa para hablar del suelo en todas partes —el corro de una
 * obra, la cinta de peligro, el anillo de progreso— así que es lo que se lee sin pensar: «aquí cabe
 * algo». Y se apaga en las celdas que no son la elegida, que es lo que le devuelve el sitio a la
 * ciudad.
 */
/**
 * **El aro del foco**: este edificio produce lo que acabas de pulsar en el HUD.
 *
 * Un aro en el color del recurso, en el suelo y latiendo despacio. Es la respuesta a «¿cuáles son
 * mis fábricas de piezas?», que el HUD no podía contestar: la fila de recursos daba el caudal y para
 * encontrar de dónde salía había que pasar el ratón por cincuenta edificios.
 *
 * En el suelo y no encima del edificio, y sin cifra: lo que se está preguntando es *dónde*, y el
 * cuánto ya está en el HUD que se acaba de pulsar. Dos aros del mismo color a dos celdas de
 * distancia también dicen «éstas dos son lo mismo», que es la otra mitad de la pregunta.
 */
export function spotlightRing(ctx, x, y, tile, colour, clock = 0) {
  const cx = x * tile + tile / 2
  const cy = y * tile + tile * 0.86
  const beat = 0.62 + 0.38 * Math.sin(clock * 2.2)
  ctx.save()
  ctx.lineCap = 'round'
  // El halo, para que el aro se separe del suelo sea del color que sea el suelo.
  ctx.globalAlpha = 0.22 * beat
  ctx.fillStyle = colour
  ctx.beginPath()
  ctx.ellipse(cx, cy, tile * 0.44, tile * 0.2, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.globalAlpha = 1
  ctx.strokeStyle = 'rgba(20,14,11,.5)'
  ctx.lineWidth = Math.max(3, tile * 0.05)
  ctx.beginPath()
  ctx.ellipse(cx, cy, tile * 0.4, tile * 0.18, 0, 0, Math.PI * 2)
  ctx.stroke()
  ctx.strokeStyle = colour
  ctx.lineWidth = Math.max(2, tile * 0.03)
  ctx.globalAlpha = 0.55 + 0.45 * beat
  ctx.beginPath()
  ctx.ellipse(cx, cy, tile * 0.4, tile * 0.18, 0, 0, Math.PI * 2)
  ctx.stroke()
  ctx.restore()
}

export function cellGlow(ctx, cells, tile, colour, { fill = 0.18, phase = null } = {}) {
  if (!cells || cells.length === 0) return
  const inside = new Set(cells.map(({ x, y }) => `${x},${y}`))
  const has = (x, y) => inside.has(`${x},${y}`)
  const beat = phase == null ? 1 : 0.82 + 0.18 * Math.sin(phase * 2.2)

  ctx.save()
  // El relleno, celda entera y sin redondear: dos casillas contiguas se fusionan, que es lo que hace
  // que un edificio de 2×2 se marque como **una** cosa.
  ctx.globalAlpha = fill * beat
  ctx.fillStyle = colour
  cells.forEach(({ x, y }) => ctx.fillRect(x * tile, y * tile, tile, tile))
  ctx.globalAlpha = 1

  // Y el borde, **solo por fuera**: el lado que toca a otra casilla marcada no se dibuja, así que lo
  // que queda es la silueta del conjunto y no una rejilla.
  ctx.strokeStyle = colour
  ctx.lineWidth = Math.max(2, tile * 0.03)
  ctx.lineJoin = 'round'
  ctx.beginPath()
  cells.forEach(({ x, y }) => {
    const left = x * tile + ctx.lineWidth / 2
    const right = (x + 1) * tile - ctx.lineWidth / 2
    const top = y * tile + ctx.lineWidth / 2
    const bottom = (y + 1) * tile - ctx.lineWidth / 2
    if (!has(x, y - 1)) { ctx.moveTo(left, top); ctx.lineTo(right, top) }
    if (!has(x, y + 1)) { ctx.moveTo(left, bottom); ctx.lineTo(right, bottom) }
    if (!has(x - 1, y)) { ctx.moveTo(left, top); ctx.lineTo(left, bottom) }
    if (!has(x + 1, y)) { ctx.moveTo(right, top); ctx.lineTo(right, bottom) }
  })
  ctx.stroke()
  ctx.restore()
}

/** Los tres colores de la iluminación. Verde cabe, rojo no cabe, cian es lo elegido. */
export const GLOW = {
  ok: '#8EE88E',
  no: '#FF8A6A',
  pick: '#9FE6FF',
}

/** Marco de objetivo: galón en las esquinas, forma además de color. */
/**
 * Una celda encendida, sin cerco: una losa de luz con un resquicio alrededor, para que un bloque de
 * varias se lea como celdas y no como una mancha. En el 3D se pinta celda a celda: un cerco común
 * a un 3×3 no casa con la perspectiva y salía torcido.
 */
export function cellLight(ctx, { x, y }, tile, colour, { fill = 0.3, phase = null } = {}) {
  const beat = phase == null ? 1 : 0.85 + 0.15 * Math.sin(phase * 2.2)
  const gap = tile * 0.035
  ctx.save()
  ctx.globalAlpha = fill * beat
  ctx.fillStyle = colour
  ctx.fillRect(x * tile + gap, y * tile + gap, tile - gap * 2, tile - gap * 2)
  ctx.restore()
}

export function targetFrame(ctx, x, y, tile, colour = '#FFE08A') {
  const px = x * tile
  const py = y * tile
  const inset = tile * 0.08

  ctx.globalAlpha = 0.13
  ctx.fillStyle = colour
  ctx.fillRect(px + inset / 2, py + inset / 2, tile - inset, tile - inset)
  ctx.globalAlpha = 1

  ctx.strokeStyle = colour
  ctx.lineWidth = Math.max(2.5, tile * 0.04)
  ctx.lineCap = 'round'
  corners(ctx, x, y, tile)
}

/** Los cuatro galones de las esquinas de una casilla, con el trazo que traiga el lienzo. */
function corners(ctx, x, y, tile) {
  const px = x * tile
  const py = y * tile
  const inset = tile * 0.08
  const arm = tile * 0.27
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
 * Una celda que se puede atacar: las esquinas del marco de objetivo, finas y tenues, sin relleno. El
 * filo oscuro debajo es para que se lean también sobre la arena clara.
 */
export function targetCorners(ctx, x, y, tile) {
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = 'rgba(20,14,11,.3)'
  ctx.lineWidth = Math.max(3, tile * 0.038)
  corners(ctx, x, y, tile)
  ctx.strokeStyle = 'rgba(255,241,194,.65)'
  ctx.lineWidth = Math.max(1.25, tile * 0.018)
  corners(ctx, x, y, tile)
  ctx.restore()
}

/**
 * La celda seleccionada.
 *
 * Un aro de tierra removida a los pies en vez de un rectángulo blanco: el rectángulo era
 * interfaz dentro del mundo, y esto es una marca en el suelo.
 */
export function selectionRing(ctx, cells, tile, phase) {
  cellGlow(ctx, cells, tile, GLOW.pick, { fill: 0.2, phase })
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

/**
 * **Dónde caería lo que se está arrastrando: verde si cabe, rojo si no.**
 *
 * Y el cuadrado entero, no una elipse en el suelo. Antes esto y «las casillas donde cabe algo»
 * compartían dibujo —una rejilla de agrimensor, elipses de tiza punteadas— y de las dos se ha ido la
 * segunda: con el catálogo abierto, media ciudad se llenaba de elipses que decían lo que ya se sabe
 * (que tu suelo vacío es tu suelo vacío). Lo que hace falta es una respuesta **sobre la casilla que
 * estás señalando**, y en el color que todo el mundo lee sin aprender.
 *
 * Recibe una lista porque lo que se arrastra puede ocupar más de una casilla: un edificio de 2×2 se
 * marca entero, y si el cuadrado no cabe se pone rojo entero.
 */
export function dropIndicator(ctx, cells, tile, valid) {
  cellGlow(ctx, cells, tile, valid ? GLOW.ok : GLOW.no, { fill: 0.22 })
}
