/**
 * La muralla del recinto.
 *
 * La lógica es la misma que ya tenía el mapa y que el servidor impone en
 * `Player.touches_colony`: un tramo por cada lado que da a terreno que no es del recinto, y una
 * torre donde se cruzan dos de esos lados. Aquí solo cambia el material.
 *
 * El Núcleo cuenta como parte del recinto de quien lo rodea, así que la muralla pasa por fuera
 * de él y la ciudad lo encierra.
 *
 * ### Cómo está construida
 *
 * Un tramo son cuatro capas, de abajo arriba: **zócalo de sillares**, **cuerpo de chapa
 * remachada**, **cornisa** y **merlones**. Las almenas van solo en el canto que da al exterior,
 * que es lo que hace que la muralla tenga un dentro y un fuera en vez de ser una cinta.
 *
 * La torre es la pieza que más se ve desde lejos, así que se lleva el detalle: base ensanchada,
 * fuste con juntas, matacán en voladizo, parapeto almenado, ventana iluminada, reflector y el
 * estandarte de la facción. Antes era un rectángulo redondeado con un triángulo encima.
 */

import { tramos } from '../game/muralla/geometria'
import { P } from './palette'
import { bolt, contactShadow, ink, plate, poly, roundRect } from './shapes'

/** A partir de esta altura un tramo está cerrado, como en `motor/muralla.py`. */
const CERRADO = 0.99

/** Los lados abiertos de una celda del recinto, y las esquinas donde se cruzan dos. */
function geometry(x, y, tile, isInside) {
  const t = Math.max(4, tile * 0.22)
  const px = x * tile
  const py = y * tile
  const open = {
    t: !isInside(x, y - 1),
    r: !isInside(x + 1, y),
    b: !isInside(x, y + 1),
    l: !isInside(x - 1, y),
  }

  const segments = []
  if (open.t) segments.push({ side: 't', rect: [px - t / 2, py - t / 2, tile + t, t] })
  if (open.b) segments.push({ side: 'b', rect: [px - t / 2, py + tile - t / 2, tile + t, t] })
  if (open.l) segments.push({ side: 'l', rect: [px - t / 2, py - t / 2, t, tile + t] })
  if (open.r) segments.push({ side: 'r', rect: [px + tile - t / 2, py - t / 2, t, tile + t] })

  const towers = []
  if (open.t && open.l) towers.push([px, py])
  if (open.t && open.r) towers.push([px + tile, py])
  if (open.b && open.l) towers.push([px, py + tile])
  if (open.b && open.r) towers.push([px + tile, py + tile])

  return { segments, towers, open, thickness: t }
}

/** Qué lados de esta celda tienen muralla. Lo usa el buscador de portón. */
export function openSides(x, y, isInside) {
  return geometry(x, y, 1, isInside).open
}

/** Merlones: los dientes del canto exterior. Es lo que da a la muralla dentro y fuera. */
function merlons(ctx, rect, side, tile) {
  const [rx, ry, rw, rh] = rect
  const horizontal = side === 't' || side === 'b'
  const step = Math.max(9, tile * 0.16)
  const size = step * 0.55
  const depth = Math.max(3, tile * 0.055)

  ctx.fillStyle = '#7A5638'
  if (horizontal) {
    // El canto exterior de un tramo horizontal es el de arriba si mira al norte.
    const y0 = side === 't' ? ry - depth : ry + rh
    for (let x = rx + step * 0.3; x < rx + rw - size; x += step) {
      roundRect(ctx, x, y0, size, depth + 1, 1.5)
      ctx.fill()
      ink(ctx, Math.max(1.2, tile * 0.018))
    }
  } else {
    const x0 = side === 'l' ? rx - depth : rx + rw
    for (let y = ry + step * 0.3; y < ry + rh - size; y += step) {
      roundRect(ctx, x0, y, depth + 1, size, 1.5)
      ctx.fill()
      ink(ctx, Math.max(1.2, tile * 0.018))
    }
  }
}

function paintSegment(ctx, rect, side, tile, almenas = true) {
  const [rx, ry, rw, rh] = rect
  const horizontal = side === 't' || side === 'b'

  if (almenas) merlons(ctx, rect, side, tile)

  // Zócalo de sillares.
  plate(ctx, rx, ry, rw, rh, 1.5, '#6B5546', '#8E7461', Math.max(1.8, tile * 0.028))
  ctx.save()
  roundRect(ctx, rx, ry, rw, rh, 1.5)
  ctx.clip()
  ctx.strokeStyle = 'rgba(28,20,16,.3)'
  ctx.lineWidth = Math.max(0.9, tile * 0.012)
  const block = Math.max(10, tile * 0.19)
  if (horizontal) {
    for (let x = rx + block; x < rx + rw; x += block) {
      ctx.beginPath()
      ctx.moveTo(x, ry + rh * 0.45)
      ctx.lineTo(x, ry + rh)
      ctx.stroke()
    }
  } else {
    for (let y = ry + block; y < ry + rh; y += block) {
      ctx.beginPath()
      ctx.moveTo(rx + rw * 0.45, y)
      ctx.lineTo(rx + rw, y)
      ctx.stroke()
    }
  }
  ctx.restore()

  // Cuerpo de chapa, sobre el zócalo.
  const inset = Math.max(2, rh * 0.14)
  if (horizontal) {
    plate(ctx, rx + 1, ry + 1, rw - 2, rh * 0.6, 1.5, P.wood, P.woodHi,
      Math.max(1.4, tile * 0.02))
  } else {
    plate(ctx, rx + 1, ry + 1, rw * 0.6, rh - 2, 1.5, P.wood, P.woodHi,
      Math.max(1.4, tile * 0.02))
  }

  // Postes verticales y remaches.
  ctx.fillStyle = 'rgba(28,20,16,.32)'
  const step = Math.max(12, tile * 0.2)
  if (horizontal) {
    for (let i = step / 2; i < rw - inset; i += step) {
      ctx.fillRect(rx + i, ry + 1, Math.max(2, tile * 0.026), rh * 0.6)
      if (tile > 60) bolt(ctx, rx + i + tile * 0.013, ry + rh * 0.22, Math.max(1, tile * 0.014))
    }
  } else {
    for (let i = step / 2; i < rh - inset; i += step) {
      ctx.fillRect(rx + 1, ry + i, rw * 0.6, Math.max(2, tile * 0.026))
      if (tile > 60) bolt(ctx, rx + rw * 0.3, ry + i + tile * 0.013, Math.max(1, tile * 0.014))
    }
  }

  // Cornisa: una línea clara en el canto superior. Remata y separa del merlón.
  ctx.strokeStyle = 'rgba(255,230,200,.35)'
  ctx.lineWidth = Math.max(1, tile * 0.016)
  ctx.beginPath()
  if (horizontal) {
    ctx.moveTo(rx + 2, ry + 2)
    ctx.lineTo(rx + rw - 2, ry + 2)
  } else {
    ctx.moveTo(rx + 2, ry + 2)
    ctx.lineTo(rx + 2, ry + rh - 2)
  }
  ctx.stroke()
}

/**
 * Una torre de la muralla.
 *
 * La pieza que se ve desde lejos, así que se lleva el detalle: base ensanchada, fuste con
 * juntas, matacán en voladizo, parapeto almenado, ventana encendida, reflector y estandarte.
 */
function paintTower(ctx, cx, cy, tile, colour, clock) {
  const s = Math.max(16, tile * 0.46)
  const h = s * 1.5

  contactShadow(ctx, cx, cy + s * 0.5, s * 0.72, s * 0.24)

  // Base ensanchada.
  plate(ctx, cx - s * 0.6, cy + s * 0.12, s * 1.2, s * 0.4, s * 0.06,
    '#6B5546', '#8E7461', Math.max(1.8, tile * 0.03))

  // Fuste, con juntas horizontales.
  plate(ctx, cx - s * 0.46, cy - h * 0.5, s * 0.92, h * 0.68, s * 0.08,
    '#7A6250', '#A08471', Math.max(1.9, tile * 0.032))
  ctx.save()
  roundRect(ctx, cx - s * 0.46, cy - h * 0.5, s * 0.92, h * 0.68, s * 0.08)
  ctx.clip()
  ctx.strokeStyle = 'rgba(28,20,16,.26)'
  ctx.lineWidth = Math.max(0.9, tile * 0.012)
  for (let i = 1; i < 4; i++) {
    const y = cy - h * 0.5 + (h * 0.68) * (i / 4)
    ctx.beginPath()
    ctx.moveTo(cx - s * 0.46, y)
    ctx.lineTo(cx + s * 0.46, y)
    ctx.stroke()
  }
  ctx.restore()

  // Ventana encendida: lo que dice que la torre está tripulada.
  roundRect(ctx, cx - s * 0.12, cy - h * 0.3, s * 0.24, s * 0.3, s * 0.1)
  ctx.fillStyle = '#1B2733'
  ctx.fill()
  ink(ctx, Math.max(1.2, tile * 0.017))
  ctx.fillStyle = '#FFD98A'
  ctx.globalAlpha = 0.85
  roundRect(ctx, cx - s * 0.07, cy - h * 0.25, s * 0.14, s * 0.18, s * 0.06)
  ctx.fill()
  ctx.globalAlpha = 1

  // Matacán: voladizo con canecillos.
  plate(ctx, cx - s * 0.66, cy - h * 0.62, s * 1.32, s * 0.28, s * 0.05,
    '#8E7461', '#B39781', Math.max(1.9, tile * 0.032))
  ctx.fillStyle = 'rgba(28,20,16,.35)'
  for (let i = 0; i < 5; i++) {
    ctx.fillRect(cx - s * 0.56 + i * s * 0.26, cy - h * 0.36, Math.max(2, s * 0.07), s * 0.07)
  }

  // Parapeto almenado.
  const merlonW = s * 0.2
  for (let i = 0; i < 5; i++) {
    const mx = cx - s * 0.6 + i * s * 0.3
    plate(ctx, mx, cy - h * 0.78, merlonW, s * 0.2, s * 0.03,
      '#7A6250', '#A08471', Math.max(1.4, tile * 0.02))
  }

  // Reflector, orientado hacia fuera y con su cono.
  const sweep = Math.sin(clock * 0.7) * 0.35
  ctx.save()
  ctx.translate(cx + s * 0.36, cy - h * 0.84)
  ctx.rotate(sweep)
  ctx.globalAlpha = 0.22
  poly(ctx, [[0, 0], [s * 1.5, -s * 0.4], [s * 1.5, s * 0.4]])
  ctx.fillStyle = '#FFE7A8'
  ctx.fill()
  ctx.globalAlpha = 1
  plate(ctx, -s * 0.1, -s * 0.1, s * 0.22, s * 0.2, s * 0.05,
    P.metalHi, '#E8E9EE', Math.max(1.2, tile * 0.017))
  ctx.restore()

  // Estandarte de la facción, en un mástil.
  ctx.strokeStyle = P.ink
  ctx.lineWidth = Math.max(1.4, tile * 0.02)
  ctx.beginPath()
  ctx.moveTo(cx - s * 0.5, cy - h * 0.78)
  ctx.lineTo(cx - s * 0.5, cy - h * 1.16)
  ctx.stroke()
  const wave = Math.sin(clock * 2.1) * s * 0.06
  poly(ctx, [
    [cx - s * 0.5, cy - h * 1.16],
    [cx - s * 0.02 + wave, cy - h * 1.06],
    [cx - s * 0.5, cy - h * 0.92],
  ])
  ctx.fillStyle = colour
  ctx.fill()
  ink(ctx, Math.max(1.3, tile * 0.019))
}

/**
 * La muralla de una celda del recinto.
 *
 * Se dibuja después de todo el suelo y antes de los edificios, porque está *sobre* la frontera
 * entre dos celdas: pintar el suelo de la vecina después le borraría la mitad.
 */
export function drawWallCell(ctx, x, y, tile, isInside, colour, clock = 0) {
  const { segments, towers } = geometry(x, y, tile, isInside)
  if (segments.length === 0) return

  ctx.fillStyle = 'rgba(28,20,16,.3)'
  segments.forEach(({ rect }) => {
    ctx.fillRect(rect[0] + tile * 0.05, rect[1] + tile * 0.07, rect[2], rect[3])
  })

  segments.forEach(({ side, rect }) => paintSegment(ctx, rect, side, tile))

  towers.forEach(([tx, ty]) => paintTower(ctx, tx, ty, tile, colour, clock))
}

/**
 * El muro a medias de una celda libre: lo que quedó en pie de una conquista perdida (§18).
 *
 * Son los siete tramos de la partida, con la misma piedra que la muralla y abiertos hacia la
 * colonia. Cada tramo es tan largo como alto se quedó, y solo el cerrado lleva almenas.
 */
export function drawHalfWall(ctx, x, y, tile, alturas, isInside) {
  // La partida tiene el lado abierto a la izquierda: se gira hacia donde está la colonia.
  const giro = [[-1, 0, 0], [0, -1, Math.PI / 2], [1, 0, Math.PI], [0, 1, -Math.PI / 2]]
    .find(([dx, dy]) => isInside(x + dx, y + dy))?.[2] ?? 0
  const escala = (tile * 0.8) / 24
  const t = Math.max(4, tile * 0.13)

  ctx.save()
  ctx.translate((x + 0.5) * tile, (y + 0.5) * tile)
  ctx.rotate(giro)
  tramos().forEach((tramo, i) => {
    const altura = alturas[i] ?? 0
    if (altura < 0.05) return
    const cerrado = altura >= CERRADO
    const largo = tramo.len * escala * (cerrado ? 1 : altura)
    const rect = [-(largo + t) / 2, -t / 2, largo + t, t]

    ctx.save()
    ctx.translate(tramo.mx * escala, tramo.mz * escala)
    ctx.fillStyle = 'rgba(28,20,16,.3)'
    ctx.save()
    ctx.translate(tile * 0.03, tile * 0.04)
    ctx.rotate(-tramo.giro)
    ctx.fillRect(...rect)
    ctx.restore()
    ctx.rotate(-tramo.giro)
    paintSegment(ctx, rect, 't', tile, cerrado)
    ctx.restore()
  })
  ctx.restore()
}

/*
 * Aquí vivían `findGate` y `paintGate`: el portón del recinto, en el lado sur más avanzado.
 *
 * Se han ido porque no aportaban nada. Un portón tiene sentido cuando **se usa para algo** —
 * cuando algo entra y sale por él, o cuando marca por dónde llegan los ataques — y aquí no era
 * ninguna de las dos cosas: los bichos asaltan cualquier tramo de muro y los autómatas no salen
 * por la puerta, se despliegan en un tablero aparte. Así que era un tramo de muralla dibujado
 * distinto en un sitio elegido por una regla que el jugador no podía deducir, y eso no se lee como
 * una entrada: se lee como una costura.
 */
