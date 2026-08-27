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

/**
 * **El contorno de un área**: la línea que la cierra, sin dibujar sus celdas.
 *
 * Se recorre cada celda y se traza solo el lado que da al exterior —el que toca a otra celda del área
 * no existe, porque por ahí no hay fuera— y eso da la silueta. Es la misma idea que el cerco de un
 * barrido en marcha (`worksite.drawSweepFence`) dicha en una línea: aquí el área **todavía no
 * existe**, así que no lleva estacas ni alambre, lleva la línea de cian que este mapa usa para «esto
 * es lo que vas a hacer».
 */
export function areaOutline(ctx, cells, tile, colour) {
  const inside = new Set(cells.map(({ x, y }) => `${x},${y}`))
  const has = (x, y) => inside.has(`${x},${y}`)
  ctx.save()
  ctx.strokeStyle = colour
  ctx.lineWidth = Math.max(2.5, tile * 0.045)
  ctx.lineJoin = 'round'
  ctx.setLineDash([tile * 0.16, tile * 0.1])
  ctx.beginPath()
  cells.forEach(({ x, y }) => {
    const left = x * tile
    const right = left + tile
    const top = y * tile
    const bottom = top + tile
    if (!has(x, y - 1)) { ctx.moveTo(left, top); ctx.lineTo(right, top) }
    if (!has(x, y + 1)) { ctx.moveTo(left, bottom); ctx.lineTo(right, bottom) }
    if (!has(x - 1, y)) { ctx.moveTo(left, top); ctx.lineTo(left, bottom) }
    if (!has(x + 1, y)) { ctx.moveTo(right, top); ctx.lineTo(right, bottom) }
  })
  ctx.stroke()
  ctx.setLineDash([])
  ctx.restore()
}

/**
 * **La marca de una celda en la cola**: un marco cian con su número de orden.
 *
 * Es lo que se dibuja al marcar celdas con Ctrl para abrirlas todas de una vez. Dos decisiones:
 *
 * * **Lleva número**, y el número es el orden en el que se abrirán. Cuando la brigada no llega para
 *   todas se abren las primeras, así que sin el número «abre 4 de 7» no dice *cuáles* cuatro.
 * * **En cian y no en ámbar.** El ámbar es el reloj de este juego —obras, progreso, dinero— y esto
 *   no es una obra todavía: es una intención. El cian es lo que ya significa «tú, ahora» en el mapa
 *   (la selección, las ópticas de tus máquinas, el edificio levantado para mudarlo).
 *
 * `ready` en falso apaga el marco y pone el número en gris: la celda está marcada pero **no entra**
 * con la brigada de ahora. Es la misma información que da el botón, dicha en el sitio donde el
 * jugador está mirando.
 */
export function queueMark(ctx, x, y, tile, order, ready = true) {
  const colour = ready ? '#7FD8F7' : 'rgba(185,168,196,.85)'
  targetFrame(ctx, x, y, tile, colour)
  const size = Math.max(9, tile * 0.15)
  const cx = x * tile + tile * 0.5
  const cy = y * tile + tile * 0.28
  ctx.save()
  ctx.fillStyle = 'rgba(20,14,11,.8)'
  ctx.beginPath()
  ctx.arc(cx, cy, size * 0.85, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = colour
  ctx.lineWidth = Math.max(1.5, tile * 0.018)
  ctx.stroke()
  ctx.fillStyle = colour
  ctx.font = `700 ${size}px ui-monospace, SFMono-Regular, Menlo, monospace`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(String(order), cx, cy + size * 0.06)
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
