/**
 * Primitivas de dibujo del mundo.
 *
 * Todo lo que se dibuja en el mapa sale de aquí, y hay una razón: el registro ilustrado
 * depende de que el contorno, la sombra de contacto y el redondeo sean *iguales* en todas
 * las piezas. Un grosor de línea suelto en un edificio se nota más que un dibujo mediocre.
 */

import { P } from './palette'

/**
 * Una mancha orgánica, cerrada, estable para una semilla dada.
 *
 * Es la forma que hace que el paisaje ignore la rejilla: tres armónicos de distinta
 * frecuencia sobre un radio, achatados en Y para que se lean como vistos desde arriba.
 * Nada de ruido aleatorio - la semilla viene del hash de la celda, así que el mismo
 * trozo de planeta sale igual para siempre y para todo el mundo.
 *
 * `steps` baja para las manchas grandes que se solapan entre sí: ahí el detalle del contorno no
 * se ve - lo tapa la vecina - y son cuarenta segmentos por mancha que sí se pagan.
 */
export function blobPath(ctx, cx, cy, r, seed, wobble = 0.3, steps = 40) {
  ctx.beginPath()
  blobInto(ctx, cx, cy, r, seed, wobble, steps)
}

/**
 * La misma mancha, **añadida al trazado que haya** en vez de empezando uno nuevo.
 *
 * Existe para poder unir varias en una sola figura: muchas manchas solapadas en un mismo trazado se
 * fusionan al rellenar y dan una masa sin costuras — es así como un grupo de casillas de escombro se
 * dibuja como una formación y no como una casilla detrás de otra. Ver `paintObstacles`.
 *
 * Separarlas fue el arreglo de un fallo real: `blobPath` llama a `beginPath`, así que un bucle de
 * `blobPath` no dibuja una masa, dibuja **la última mancha del bucle**.
 */
export function blobInto(ctx, cx, cy, r, seed, wobble = 0.3, steps = 40) {
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * Math.PI * 2
    const m = 1
      + wobble * 0.55 * Math.sin(3 * t + seed * 6.1)
      + wobble * 0.34 * Math.sin(5 * t + seed * 11.7)
      + wobble * 0.20 * Math.sin(8 * t + seed * 3.3)
    const px = cx + Math.cos(t) * r * m
    const py = cy + Math.sin(t) * r * m * 0.82
    if (i === 0) ctx.moveTo(px, py)
    else ctx.lineTo(px, py)
  }
  ctx.closePath()
}

/** Contorno de tinta sobre el trazado actual. La jerarquía del mapa es esto. */
export function ink(ctx, width = 3) {
  ctx.strokeStyle = P.ink
  ctx.lineWidth = width
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.stroke()
}

/**
 * Sombra de contacto. Desplazada abajo-derecha porque el sol está a 315°, y esa
 * dirección no cambia nunca en todo el juego - es lo que hace que el set parezca un set.
 */
export function contactShadow(ctx, cx, cy, rx, ry) {
  ctx.fillStyle = 'rgba(28,20,16,.34)'
  ctx.beginPath()
  ctx.ellipse(cx + rx * 0.18, cy, rx, ry, 0, 0, Math.PI * 2)
  ctx.fill()
}

export function poly(ctx, points) {
  ctx.beginPath()
  ctx.moveTo(points[0][0], points[0][1])
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1])
  ctx.closePath()
}

export function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
}

/** Un depósito con nivel: lo que sustituye a la barra de progreso del borde de la celda. */
export function tank(ctx, x, y, w, h, ratio, colour) {
  roundRect(ctx, x, y, w, h, 3)
  ctx.fillStyle = 'rgba(20,14,11,.72)'
  ctx.fill()
  const fill = Math.max(0, Math.min(1, ratio)) * (h - 4)
  if (fill > 0.5) {
    roundRect(ctx, x + 2, y + h - 2 - fill, w - 4, fill, 2)
    ctx.fillStyle = colour
    ctx.fill()
  }
  roundRect(ctx, x, y, w, h, 3)
  ink(ctx, 2)
  // Marca de capacidad, para que «lleno» sea una posición y no un color.
  ctx.strokeStyle = 'rgba(242,226,200,.5)'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(x + 1, y + 3)
  ctx.lineTo(x + w - 1, y + 3)
  ctx.stroke()
}

/** El nivel como galones grabados. «Lv7» es una etiqueta de formulario, no un juego. */
export function chevrons(ctx, cx, y, level, colour = 'rgba(242,226,200,.85)') {
  const n = Math.min(level, 5)
  const w = 5
  const gap = 3
  const total = n * w + (n - 1) * gap
  for (let i = 0; i < n; i++) {
    const x = cx - total / 2 + i * (w + gap)
    poly(ctx, [[x, y + 4], [x + w / 2, y], [x + w, y + 4], [x + w / 2, y + 2.5]])
    ctx.fillStyle = colour
    ctx.fill()
    ink(ctx, 1.2)
  }
  // Un galón grueso por cada cinco, así el nivel 10 sigue siendo legible de un vistazo.
  if (level > 5) {
    const bars = Math.floor(level / 5)
    for (let i = 0; i < bars; i++) {
      ctx.fillStyle = colour
      ctx.fillRect(cx - total / 2 - 6 - i * 4, y, 2.5, 5)
    }
  }
}

/** Bandera de facción: quién tiene esto, visible desde lejos. */
export function flag(ctx, x, base, h, colour) {
  ctx.strokeStyle = P.ink
  ctx.lineWidth = 2.6
  ctx.beginPath()
  ctx.moveTo(x, base)
  ctx.lineTo(x, base - h)
  ctx.stroke()
  poly(ctx, [[x, base - h], [x + h * 0.62, base - h * 0.82], [x, base - h * 0.62]])
  ctx.fillStyle = colour
  ctx.fill()
  ink(ctx, 2)
}

/**
 * Una placa con volumen: base, faceta iluminada arriba-izquierda, y contorno.
 *
 * Es el ladrillo del que están hechos casi todos los edificios y los blindajes. Existe para
 * que la dirección de la luz no se decida pieza a pieza: el sol está a 315° y la faceta clara
 * va siempre en la misma esquina, que es lo que hace que un set parezca un set y no una
 * colección de dibujos.
 */
export function plate(ctx, x, y, w, h, r, base, light, lineWidth = 2) {
  roundRect(ctx, x, y, w, h, r)
  ctx.fillStyle = base
  ctx.fill()
  if (light) {
    ctx.save()
    roundRect(ctx, x, y, w, h, r)
    ctx.clip()
    // La faceta cubre el tercio superior y un cuarto del lado izquierdo: leída junta, la
    // pieza parece torneada en vez de plana.
    ctx.fillStyle = light
    ctx.fillRect(x, y, w, h * 0.34)
    ctx.globalAlpha = 0.5
    ctx.fillRect(x, y, w * 0.22, h)
    ctx.restore()
  }
  roundRect(ctx, x, y, w, h, r)
  ink(ctx, lineWidth)
}

/** Un remache. Diminuto a propósito: a tamaño de mapa se lee como textura, no como pieza. */
export function bolt(ctx, x, y, r) {
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(28,20,16,.55)'
  ctx.fill()
  ctx.beginPath()
  ctx.arc(x - r * 0.3, y - r * 0.3, r * 0.5, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(255,235,205,.5)'
  ctx.fill()
}

/**
 * El brillo del borde iluminado sobre un trazado ya definido.
 *
 * Se dibuja recortando: el trazo cae por dentro de la silueta, así que engorda la pieza cero
 * y solo insinúa de dónde viene la luz.
 */
export function rimLight(ctx, drawPath, width, colour = 'rgba(255,236,208,.55)') {
  ctx.save()
  drawPath()
  ctx.clip()
  drawPath()
  ctx.strokeStyle = colour
  ctx.lineWidth = width * 2
  ctx.setLineDash([])
  ctx.stroke()
  ctx.restore()
}
