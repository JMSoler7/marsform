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

/**
 * **La barra de una obra**: cuánto lleva y cuánto le queda, encima de la celda.
 *
 * Aquí había un **anillo** —un arco ámbar pintado en el suelo, alrededor de la obra— con el
 * argumento de que una barra es interfaz y un anillo es una marca de agrimensor. Y era verdad, y
 * daba igual: **un arco no se lee**. Para saber si una obra va por la mitad o por tres cuartos hay
 * que estimar un ángulo en perspectiva, sobre una elipse, con las máquinas encima. Una barra
 * horizontal se lee de un vistazo y desde lejos, y es lo que todo el mundo sabe leer sin aprender.
 *
 * Y lleva **el tiempo que falta** escrito. Que es interfaz dentro del mundo, sí — igual que la
 * chapa de monedas del banco, que es la otra cifra que decide algo. Lo que un jugador quiere saber
 * de una obra no es la fracción, es *si le da tiempo a hacer otra cosa*: «3 m» contesta eso y un
 * arco al 60 % no.
 *
 * `seconds` a `null` es una obra que no avanza —sin brigada, o le falta un oficio— y entonces la
 * barra se pinta en rojo apagado y el hueco del reloj dice «—»: parada no es lenta.
 */
export function workBar(ctx, cx, y, tile, { share = 0, seconds = null, blocked = false } = {}) {
  const done = Math.max(0, Math.min(1, share))
  const label = seconds == null ? '—' : shortClock(seconds)
  const fontSize = Math.max(8, tile * 0.115)
  ctx.save()
  ctx.font = `700 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`
  const textWidth = ctx.measureText(label).width
  const pad = tile * 0.05
  const barW = tile * 0.46
  const barH = Math.max(3.5, tile * 0.062)
  const w = barW + textWidth + pad * 3
  const h = Math.max(barH + pad * 1.6, fontSize * 1.5)
  const x = cx - w / 2
  const top = y - h / 2

  // La misma chapa que el contador de monedas: en el mapa, todo lo que es una cifra vive en una
  // pastilla oscura con sombra corta. Dos lenguajes distintos para dos cifras serían dos cosas.
  ctx.fillStyle = 'rgba(20,14,11,.4)'
  roundRect(ctx, x + tile * 0.012, top + tile * 0.016, w, h, h * 0.3)
  ctx.fill()
  ctx.fillStyle = 'rgba(24,18,14,.9)'
  roundRect(ctx, x, top, w, h, h * 0.3)
  ctx.fill()
  ctx.strokeStyle = blocked ? 'rgba(224,104,76,.6)' : 'rgba(224,163,58,.45)'
  ctx.lineWidth = Math.max(1, tile * 0.012)
  ctx.stroke()

  // El surco, con el mismo negro que las canaletas del panel: una barra vacía tiene que verse
  // **vacía**, que es distinto de no estar.
  const barX = x + pad
  const barY = y - barH / 2
  ctx.fillStyle = '#33241a'
  roundRect(ctx, barX, barY, barW, barH, barH / 2)
  ctx.fill()
  if (done > 0.004) {
    const grad = ctx.createLinearGradient(0, barY, 0, barY + barH)
    if (blocked) {
      grad.addColorStop(0, '#E0684C')
      grad.addColorStop(1, '#8E3A28')
    } else {
      grad.addColorStop(0, '#F0C98E')
      grad.addColorStop(0.55, P.amber)
      grad.addColorStop(1, '#B8862F')
    }
    ctx.fillStyle = grad
    roundRect(ctx, barX, barY, Math.max(barH, barW * done), barH, barH / 2)
    ctx.fill()
  }

  ctx.fillStyle = blocked ? '#F2B8A6' : '#E8DCC4'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(label, barX + barW + pad, y + fontSize * 0.06)
  ctx.restore()
}

/**
 * El reloj de la barra: **dos caracteres y una unidad**, porque va dentro del mapa.
 *
 * `game/clock.js` tiene el formato largo («1 h 12 m») para los paneles. Aquí no cabe: la chapa se
 * dibuja a 96 píxeles de celda y compite con el edificio, así que se redondea a la unidad grande.
 */
function shortClock(seconds) {
  const s = Math.max(0, Math.ceil(seconds))
  if (s < 60) return `${s}s`
  const m = Math.round(s / 60)
  if (m < 60) return `${m}m`
  const h = Math.round(m / 60)
  return h < 48 ? `${h}h` : `${Math.round(h / 24)}d`
}

/**
 * ## La norma del nivel: **zócalo y galones**
 *
 * El problema, dicho por quien juega: «los upgrades no se ven; no sé en qué tramo está cada
 * edificio, y me pasa con todos». Y era verdad por tres motivos a la vez:
 *
 * 1. El edificio crecía un 4 % por nivel y **hasta el 4 solamente** — o sea nada que se pueda ver
 *    sin dos capturas al lado.
 * 2. Los galones se dibujaban a **tamaño fijo** (5 píxeles de ancho) mientras la celda pasó a medir
 *    96: eran tres motas de polvo debajo de la silueta.
 * 3. Y eran del mismo hueso que todo lo demás, así que ni el número ni el color decían nada.
 *
 * La norma nueva es **la misma para todos los edificios** —eso era lo que se pedía— y usa dos
 * canales, forma y color, para que valga de lejos y de cerca:
 *
 * * **El zócalo** dice el tramo con **masa**: una terraza de hormigón por tramo, apiladas. Un
 *   edificio de tramo 4 está subido a una plataforma de cuatro escalones y se ve desde el otro lado
 *   del mapa sin contar nada. Es la lectura de lejos, y es diegética: quien sube una fábrica le
 *   levanta el firme.
 * * **Los galones** dicen el mismo tramo con **cuenta y color**, ya escalados a la celda, sobre el
 *   escalón de abajo. Es la lectura de cerca y el desempate: cuatro escalones y cuatro galones
 *   dorados son lo mismo dicho dos veces, que es la regla de accesibilidad de este proyecto — el
 *   color nunca es el único canal.
 *
 * El nivel exacto **no** está en el mapa a propósito: eso es una cifra de panel. Lo que el mapa
 * tiene que contestar es «¿cuál de mis fábricas voy retrasada?», y para eso el tramo basta.
 */
export const TIERS = [
  '#9A8C7A', // 1 · hormigón
  '#C0794A', // 2 · cobre
  '#C9CCD2', // 3 · plata
  '#E3B23C', // 4 · oro
  '#7FE0C0', // 5 · aleación
]

/** Los escalones del zócalo: uno por tramo. Se dibuja **antes** del edificio. */
export function tierPad(ctx, cx, base, tile, tier) {
  const steps = Math.max(0, Math.min(TIERS.length, tier) - 1)
  if (steps <= 0) return
  // De fuera hacia dentro, y cada escalón un poco más arriba: la terraza de abajo es la más ancha,
  // así que el edificio queda **subido** y la silueta gana altura con el tramo. La sombra del
  // canto va al sureste como todo en este mapa (`contactShadow`, ley del sol a 315°).
  for (let i = steps; i >= 1; i--) {
    const rx = tile * (0.25 + i * 0.055)
    const ry = rx * 0.42
    const y = base + tile * 0.05 - (steps - i) * tile * 0.028
    ctx.fillStyle = 'rgba(28,20,16,.3)'
    ctx.beginPath()
    ctx.ellipse(cx + tile * 0.012, y + tile * 0.016, rx, ry, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = i % 2 === 0 ? '#A5967F' : '#8C7F6E'
    ctx.beginPath()
    ctx.ellipse(cx, y, rx, ry, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = 'rgba(28,20,16,.5)'
    ctx.lineWidth = Math.max(1.2, tile * 0.014)
    ctx.stroke()
  }
}

/**
 * El tramo como **pastillas grabadas en el canto del zócalo**, a escala de celda.
 *
 * Eran galones —chevrones— y a este tamaño no valían: un chevrón de siete píxeles con dos de
 * contorno negro a cada lado es contorno y nada más, y una fila de ellos se leía como una palabra
 * escrita en el mapa («A A A»), que es justo lo que el mapa de este juego no tiene. Una pastilla
 * rellena del color del tramo es una marca: se ve el color, se cuentan, y no parecen letras.
 *
 * «Lv7» sigue siendo una etiqueta de formulario, y el nivel exacto sigue viviendo en el panel.
 */
export function tierMarks(ctx, cx, y, tier, tile = 96) {
  const n = Math.max(0, Math.min(TIERS.length, tier))
  if (n <= 0) return
  const w = Math.max(4, tile * 0.062)
  const h = Math.max(2.5, tile * 0.026)
  const gap = w * 0.42
  const total = n * w + (n - 1) * gap
  ctx.save()
  for (let i = 0; i < n; i++) {
    const x = cx - total / 2 + i * (w + gap)
    roundRect(ctx, x, y, w, h, h * 0.45)
    ctx.fillStyle = TIERS[n - 1]
    ctx.fill()
    ctx.strokeStyle = 'rgba(28,20,16,.75)'
    ctx.lineWidth = 1
    ctx.stroke()
  }
  ctx.restore()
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
