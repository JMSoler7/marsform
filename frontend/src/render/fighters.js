/**
 * Los bichos del mapa y los efectos de la pelea.
 *
 * ### Los mismos bichos que en la batalla
 *
 * Son el «Guerrero» de `game/muralla/bichos.js` (variante D, #593) pasado a 2D: cabeza en huso
 * con pico ganchudo y cresta hacia atrás, mandíbula dentada, dos brazos plegados por encima y
 * patas de guadaña; negro con franjas naranjas. El mediano lleva la cresta más larga, púas y
 * franjas rojas. Las coordenadas son las del modelo 3D (mirando a +x, `y` arriba, `z` a un lado),
 * vistas de costado y un poco desde arriba: si se retoca el modelo, se retoca aquí.
 *
 * El gigante no está: en el mapa no sale.
 *
 * ### El trazo
 *
 * El del resto del mapa: color plano y contorno de tinta en la silueta. Cada grupo de piezas se
 * entinta entero antes de rellenarse, así las juntas no ensucian el bicho cuando mide poco.
 */

import { BICHOS } from '../game/muralla/colores'
import { P } from './palette'
import { contactShadow, poly } from './shapes'

/* ══════════════════════════════ los bichos ══════════════════════════════ */

/**
 * Las tres que salen en el mapa. `scale` es lo grande que se ven; el resto, las medidas que en el
 * modelo distinguen al menudo del mediano.
 */
export const CASTES = {
  milicia: { ...BICHOS.menudo, scale: 1, cresta: 0.85, puas: 0, brazo: 0.95 },
  // El mismo menudo, más pequeño.
  corredor: { ...BICHOS.menudo, scale: 0.82, cresta: 0.85, puas: 0, brazo: 0.95 },
  soldado: { ...BICHOS.alfa, scale: 1.18, cresta: 1.25, puas: 3, brazo: 1.15 },
}

/** El ámbar de los ojos. */
const EYE = '#FFC24A'

/** Cuánto sobresale el pico por delante del centro, en unidades del modelo. */
const NOSE = 2.7

/**
 * Cuánto sobresale el morro de un bicho por delante de su centro, como fracción del `tile` que
 * se le pasa a `drawAttacker`.
 *
 * Existe porque un bicho asaltando la muralla tiene que **parar contra la piedra**: sin esto se
 * posiciona el centro y la cabeza aparece atravesando el muro.
 */
export function bugNose(kind) {
  const c = CASTES[kind] ?? CASTES.milicia
  return 0.23 * c.scale * NOSE
}

/** Las piezas de un bicho en tres capas, de atrás adelante. `phase` mueve patas y brazos. */
function warrior(c, phase, at, k) {
  const { negro, raya, cresta, puas, brazo } = c
  const far = []
  const body = []
  const near = []

  /** Un tramo de `p` a `q`, de grueso `a` a grueso `b`. */
  const tramo = (layer, p, q, a, b, color) => {
    const [px, py] = at(p)
    const [qx, qy] = at(q)
    const d = Math.hypot(qx - px, qy - py) || 1
    const nx = (py - qy) / d
    const ny = (qx - px) / d
    const ra = a * k
    const rb = b * k
    layer.push({
      color,
      points: [[px + nx * ra, py + ny * ra], [qx + nx * rb, qy + ny * rb],
        [qx - nx * rb, qy - ny * rb], [px - nx * ra, py - ny * ra]],
    })
  }
  const mix = (p, q, u) => p.map((v, i) => v + (q[i] - v) * u)
  /** Un tramo con su franja en medio. */
  const rayado = (layer, p, q, a, b, desde, hasta) => {
    tramo(layer, p, q, a, b, negro)
    tramo(layer, mix(p, q, desde), mix(p, q, hasta),
      a + (b - a) * desde, a + (b - a) * hasta, raya)
  }
  /** Una fila de dientes de `p` a `q` que apuntan hacia `d`. */
  const dientes = (layer, p, q, d, n, r, color) => {
    for (let i = 0; i < n; i++) {
      const o = mix(p, q, i / (n - 1))
      tramo(layer, o, o.map((v, j) => v + d[j] * (i % 2 ? 0.65 : 1)), r, 0, color)
    }
  }

  // Muslo caído, fémur que sube y guadaña hasta el suelo, con una sola franja.
  const pata = (layer, f, s) => {
    const t = phase * Math.PI * 2 + ((f % 2) ^ (s > 0 ? 1 : 0) ? Math.PI : 0)
    const abre = (f === 0 ? 0.6 : -0.72) + Math.sin(t) * 0.22
    const alza = Math.max(0, Math.cos(t)) * 0.35
    const p = (y, z, up = 1) => [
      (f === 0 ? 0 : -0.5) + Math.sin(abre) * z, 1 + y + alza * up,
      s * (0.25 + Math.cos(abre) * z),
    ]
    tramo(layer, p(0, 0, 0), p(-0.3, 0.5, 0), 0.2, 0.18, negro)
    rayado(layer, p(-0.3, 0.5, 0), p(0.5, 1.4, 0.5), 0.19, 0.27, 0.4, 0.66)
    tramo(layer, p(0.5, 1.4, 0.5), p(-0.35, 2.08), 0.27, 0.21, negro)
    tramo(layer, p(-0.33, 2.07), p(-1.3, 2.25), 0.22, 0, negro)
  }
  // Los brazos, plegados justo por encima de la cabeza, con la hoja por delante.
  const garra = (layer, s) => {
    const sube = Math.sin(phase * Math.PI * 2 + s) * 0.1
    const p = (x, y) => [x, y + (x > 0 ? sube : 0), 0.5 * s]
    const codo = p(-0.5, 3.45)
    const muneca = p(0.7 * brazo, 3.6)
    tramo(layer, p(-0.2, 2.6), codo, 0.14, 0.17, negro)
    rayado(layer, codo, muneca, 0.18, 0.2, 0.4, 0.65)
    tramo(layer, muneca, p(2.35 * brazo, 2.95), 0.24, 0, negro)
  }

  pata(far, 0, -1)
  pata(far, 1, -1)
  garra(far, -1)

  // ── el cuerpo y la cabeza en huso, que es lo que se tiene que reconocer ──
  const punta = [-2.15 * cresta, 2.5 + 0.85 * cresta, 0]
  for (let i = 0; i < puas; i++) {
    tramo(body, [-0.2 - i * 0.45, 2.75 + i * 0.12, 0],
      [-0.85 - i * 0.55, 3.75 + i * 0.1, 0], 0.2, 0, raya)
  }
  const [ax, ay] = at([-0.3, 1.25, 0])
  body.push({ color: negro, oval: [ax, ay, 0.75 * k, 0.5 * k] })
  tramo(body, [-0.6, 1.3, 0], [-1.45, 0.75, 0], 0.36, 0, negro)
  tramo(body, [-0.1, 1.3, 0], [0.2, 2.25, 0], 0.36, 0.46, negro)
  // La mandíbula, abierta por debajo, con tres dientes.
  tramo(body, [0.25, 1.9, 0], [1.75, 1.35, 0], 0.3, 0.16, negro)
  tramo(body, [1.65, 1.36, 0], [2.3, 1.75, 0], 0.17, 0, negro)
  dientes(body, [0.95, 1.8, 0], [1.75, 1.52, 0], [0.08, 0.38, 0], 3, 0.11, raya)
  // La cresta hacia atrás, el morro y el pico ganchudo.
  tramo(body, [0.3, 2.45, 0], punta, 0.62, 0, negro)
  tramo(body, [0.2, 2.45, 0], [2.15, 2.45, 0], 0.66, 0.3, negro)
  tramo(body, [2.05, 2.5, 0], [2.75, 2.2, 0], 0.32, 0.2, negro)
  tramo(body, [2.68, 2.3, 0], [2.85, 1.25, 0], 0.24, 0, negro)
  // Una franja a lo largo de la cabeza, de la cresta al morro.
  tramo(body, [-1.3 * cresta, 2.5 + 0.48 * cresta, 0], [0.5, 2.3, 0], 0.02, 0.24, raya)
  tramo(body, [0.5, 2.3, 0], [2.1, 2.3, 0], 0.24, 0.1, raya)
  const [ex, ey] = at([1.15, 2.68, 0])
  body.push({ color: EYE, oval: [ex, ey, 0.17 * k, 0.17 * k] })

  pata(near, 0, 1)
  pata(near, 1, 1)
  garra(near, 1)

  return [far, body, near]
}

/** El contorno de la capa entera y después sus rellenos: queda tinta solo en la silueta. */
function paintLayer(ctx, pieces, width) {
  const trace = (piece) => {
    if (!piece.oval) { poly(ctx, piece.points); return }
    const [x, y, rx, ry] = piece.oval
    ctx.beginPath()
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
  }
  ctx.strokeStyle = P.ink
  ctx.lineWidth = width * 2
  ctx.lineJoin = 'round'
  pieces.forEach((piece) => { trace(piece); ctx.stroke() })
  pieces.forEach((piece) => {
    trace(piece)
    ctx.fillStyle = piece.color
    ctx.fill()
  })
}

/**
 * Un bicho. `px`/`py` van en píxeles porque se interpola entre ticks.
 *
 * `phase` mueve las patas, cruzadas como en la batalla. El mapa no lo llama fotograma a
 * fotograma: lo prerenderiza el atlas (`render/atlas.js`).
 */
export function drawAttacker(ctx, px, py, tile, options = {}) {
  const {
    kind = 'milicia', facing = -1, phase = 0,
    // `angle` gira el bicho entero sobre su punto de apoyo: trepando apunta al muro.
    angle = 0,
    // Si proyecta sombra de contacto. El atlas la pide o no sin pasar un ángulo.
    shadow = !angle,
  } = options
  const c = CASTES[kind] ?? CASTES.milicia
  const s = tile * 0.23 * c.scale
  const ground = py + tile * 0.2
  // Donde queda el `y = 0` del modelo: las patas de este lado caen por debajo y las otras, por
  // encima. Las patas nacen más abajo que en el modelo para que la cabeza se separe de ellas.
  const base = ground - s * 0.55
  const at = ([x, y, z]) => [px + x * s, base - (y * 0.85 - z * 0.5) * s]

  ctx.save()
  if (shadow) contactShadow(ctx, px, ground, s * 1.9, s * 0.55)
  ctx.translate(px, ground)
  if (angle) ctx.rotate(angle)
  ctx.scale(facing, 1)
  ctx.translate(-px, -ground)
  const width = Math.max(0.5, s * 0.07)
  warrior(c, phase, at, s).forEach((layer) => paintLayer(ctx, layer, width))
  ctx.restore()
}

/**
 * Un bicho a lo lejos, visto desde arriba: la cabeza larga con el pico, los dos brazos por delante
 * y las cuatro patas de guadaña. A este tamaño manda la silueta, y va en tres trazados porque se
 * dibuja a mano cada fotograma (ver `render/atlas.js`).
 */
export function drawBugSpeck(ctx, px, py, size, options = {}) {
  const { kind = 'milicia', phase = 0, angle = 0, facing = 1 } = options
  const c = CASTES[kind] ?? CASTES.milicia
  const r = size * 0.5 * c.scale

  ctx.save()
  ctx.translate(px, py)
  if (angle) ctx.rotate(angle)
  if (facing < 0) ctx.scale(-1, 1)

  ctx.strokeStyle = c.negro
  ctx.lineWidth = Math.max(1, r * 0.22)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  for (let i = 0; i < 2; i++) {
    const swing = Math.sin(phase * Math.PI * 2 + i * Math.PI) * r * 0.18
    const reach = i ? -0.75 : 0.45
    for (let side = -1; side <= 1; side += 2) {
      ctx.moveTo(r * (0.05 - i * 0.3), 0)
      ctx.lineTo(r * reach * 0.45 + swing * side, side * r * 0.8)
      ctx.lineTo(r * reach * 1.25 + swing * side, side * r * 0.95)
    }
  }
  // Los brazos, plegados hacia delante.
  for (let side = -1; side <= 1; side += 2) {
    ctx.moveTo(r * 0.15, side * r * 0.15)
    ctx.lineTo(r * 0.5, side * r * 0.55)
    ctx.lineTo(r * 1.1, side * r * 0.36)
  }
  ctx.stroke()

  // El huso: cresta en punta atrás, pico delante.
  ctx.fillStyle = c.negro
  ctx.beginPath()
  ctx.moveTo(-r * 1.15 * c.cresta, 0)
  ctx.lineTo(-r * 0.1, -r * 0.62)
  ctx.lineTo(r * 1.3, 0)
  ctx.lineTo(-r * 0.1, r * 0.62)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = c.raya
  ctx.beginPath()
  ctx.moveTo(-r * 0.5, 0)
  ctx.lineTo(r * 0.1, -r * 0.2)
  ctx.lineTo(r * 0.9, 0)
  ctx.lineTo(r * 0.1, r * 0.2)
  ctx.closePath()
  ctx.fill()

  ctx.restore()
}

/* ══════════════════════════════ efectos ══════════════════════════════ */

/**
 * La sangre.
 *
 * Tres valores como cualquier material del juego, y **granate**: la hemolinfa de un artrópodo de
 * este tamaño es oscura, y oscura es además lo único que se lee sobre regolito naranja sin
 * parecer un icono pegado encima. El verde lima que había antes en `drawImpact` era exactamente
 * eso — un color que no existe en el planeta — y encima no decía «herida».
 */
export const GORE = { wet: '#B3213A', core: '#7E0F22', dark: '#41060F' }

/**
 * El reventón: lo que se ve en el instante en que un bicho muere de un disparo.
 *
 * `t` va de 0 a 1 a lo largo de su vida, que es corta. Tres capas, por la misma razón que las
 * tres de `drawBlast`: una sola lee como un círculo que crece.
 *
 * 1. **El chorro**, en la dirección del disparo. Es lo que dice que la muerte viene de un sitio
 *    concreto y no de una casualidad: un abanico simétrico se lee como una explosión.
 * 2. **Las gotas**, que salen en todas direcciones y caen. Cada una lleva su propia velocidad
 *    del hash, así que dos reventones no se ven iguales.
 * 3. **La mancha**, que crece a la vez y **se queda** — la pinta `drawStain`, porque vive mucho
 *    más que esto.
 */
export function drawGore(ctx, px, py, tile, t, angle = 0, seed = 0) {
  const e = 1 - (1 - t) ** 2.2
  ctx.save()

  // El chorro: un abanico corto en la dirección del disparo, que se estira y se apaga.
  ctx.globalAlpha = (1 - t) * 0.85
  ctx.fillStyle = GORE.core
  for (let i = 0; i < 5; i++) {
    const spread = ((i / 4) - 0.5) * 1.1
    const a = angle + spread
    const d = tile * e * (0.2 + (i % 2) * 0.12)
    ctx.beginPath()
    ctx.ellipse(px + Math.cos(a) * d, py + Math.sin(a) * d,
      tile * (0.075 - t * 0.03), tile * (0.045 - t * 0.02), a, 0, Math.PI * 2)
    ctx.fill()
  }

  // Las gotas. Salen radiales y caen: la parábola es lo que las separa de un destello.
  ctx.fillStyle = GORE.wet
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + seed
    const speed = 0.28 + ((i * 7 + seed * 13) % 5) * 0.07
    const d = tile * e * speed
    const fall = tile * t * t * 0.22
    ctx.globalAlpha = (1 - t) * 0.9
    ctx.beginPath()
    ctx.arc(px + Math.cos(a) * d, py + Math.sin(a) * d * 0.7 + fall,
      tile * (0.035 - t * 0.015), 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
}

/**
 * La mancha que queda en el suelo, y **es la mitad que importa**.
 *
 * El reventón dura un tercio de segundo: quien no esté mirando esa celda en ese momento no ve
 * nada. La mancha dura lo que dura el cadáver, así que el mapa acaba contando lo que ha pasado
 * ahí fuera aunque nadie lo haya visto pasar — que es lo mismo que hace el suelo masticado de la
 * infestación, y por eso se lee como parte del planeta.
 *
 * Orgánica y no un círculo: cinco lóbulos de radio distinto, del hash de la posición.
 */
export function drawStain(ctx, px, py, tile, alpha, seed = 0) {
  if (alpha <= 0.01) return
  ctx.save()
  ctx.globalAlpha = Math.min(1, alpha) * 0.72
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + seed
    const d = tile * (0.03 + ((i * 5 + seed * 11) % 4) * 0.02)
    // Dos valores, como cualquier material del juego: el charco oscuro y el borde más encendido.
    // Con un solo granate muy oscuro la mancha se lee como una sombra sobre la arena, que es
    // justo lo que no tiene que parecer.
    ctx.fillStyle = i % 2 ? GORE.core : GORE.dark
    ctx.beginPath()
    ctx.ellipse(px + Math.cos(a) * d, py + Math.sin(a) * d * 0.6,
      tile * (0.075 + ((i * 3 + seed * 7) % 5) * 0.014),
      tile * (0.04 + ((i * 3 + seed * 7) % 5) * 0.008), a, 0, Math.PI * 2)
    ctx.fill()
  }
  // Y unas gotas sueltas alrededor, que es lo que separa «una mancha» de «aquí ha reventado algo».
  ctx.fillStyle = GORE.wet
  ctx.globalAlpha = Math.min(1, alpha) * 0.5
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + seed * 1.7
    const d = tile * (0.12 + ((i * 7 + seed * 5) % 3) * 0.05)
    ctx.beginPath()
    ctx.arc(px + Math.cos(a) * d, py + Math.sin(a) * d * 0.55, tile * 0.022, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
}


/** Restos en el suelo: el guerrero volcado, negro con su franja y las patas encogidas. */
export function drawFallen(ctx, px, py, tile, seed = 0) {
  const { negro, raya } = BICHOS.menudo
  ctx.save()
  ctx.globalAlpha = 0.75
  ctx.fillStyle = 'rgba(40,24,18,.7)'
  ctx.beginPath()
  ctx.ellipse(px, py + tile * 0.22, tile * 0.19, tile * 0.09, seed, 0, Math.PI * 2)
  ctx.fill()
  ctx.translate(px, py + tile * 0.18)
  ctx.rotate(Math.sin(seed) * 0.5)
  // Las patas de guadaña, dobladas hacia arriba: un bicho muerto se reconoce por eso.
  ctx.strokeStyle = negro
  ctx.lineWidth = Math.max(1, tile * 0.024)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ;[-0.07, 0.03].forEach((x) => {
    ;[-1, 1].forEach((side) => {
      ctx.moveTo(x * tile, 0)
      ctx.lineTo((x + side * 0.05) * tile, -tile * 0.13)
      ctx.lineTo((x - side * 0.01) * tile, -tile * 0.07)
    })
  })
  ctx.stroke()
  // El cuerpo en huso, con la cabeza larga y el pico.
  ctx.fillStyle = negro
  poly(ctx, [[-0.17, 0], [-0.04, -0.05], [0.1, -0.035], [0.18, 0.02], [0.17, 0.07], [0.12, 0.025],
    [-0.02, 0.04]].map(([x, y]) => [x * tile, y * tile]))
  ctx.fill()
  ctx.fillStyle = raya
  poly(ctx, [[-0.1, 0], [0.1, 0], [-0.01, 0.028]].map(([x, y]) => [x * tile, y * tile]))
  ctx.fill()
  ctx.restore()
}

/**
 * El disparo, con tiempo de vuelo dentro del tick: se ve *viajar* en vez de aparecer como una
 * línea de un fotograma. `t` va de 0 a 1 dentro del tick.
 */
export function drawTracer(ctx, from, to, tile, t) {
  const head = Math.min(1, t * 1.8)
  const tail = Math.max(0, head - 0.4)
  const hx = from[0] + (to[0] - from[0]) * head
  const hy = from[1] + (to[1] - from[1]) * head
  const tx = from[0] + (to[0] - from[0]) * tail
  const ty = from[1] + (to[1] - from[1]) * tail

  ctx.save()
  ctx.lineCap = 'round'
  // Dos trazos: un halo ancho y tenue, y el núcleo fino. Un trazador de un solo grosor se lee
  // como una raya de bolígrafo.
  ctx.strokeStyle = 'rgba(255,196,96,.3)'
  ctx.lineWidth = Math.max(2.5, tile * 0.075)
  ctx.beginPath()
  ctx.moveTo(tx, ty)
  ctx.lineTo(hx, hy)
  ctx.stroke()
  ctx.strokeStyle = 'rgba(255,243,206,.95)'
  ctx.lineWidth = Math.max(1.2, tile * 0.028)
  ctx.beginPath()
  ctx.moveTo(tx, ty)
  ctx.lineTo(hx, hy)
  ctx.stroke()
  ctx.restore()
}

/** Chispa de impacto, cuando el disparo llega. */
export function drawImpact(ctx, px, py, tile, t) {
  const size = tile * (0.1 + t * 0.18)
  ctx.save()
  ctx.globalAlpha = 1 - t
  ctx.strokeStyle = '#FFE7A8'
  ctx.lineWidth = Math.max(1.5, tile * 0.03)
  ctx.lineCap = 'round'
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + t * 2
    ctx.beginPath()
    ctx.moveTo(px + Math.cos(a) * size * 0.35, py + Math.sin(a) * size * 0.35)
    ctx.lineTo(px + Math.cos(a) * size, py + Math.sin(a) * size)
    ctx.stroke()
  }
  // Salpicadura de sangre. Aquí decía «los bichos no sangran rojo humano» y salía un verde
  // lima, y era la decisión equivocada por dos razones: un chartreuse sobre regolito naranja es
  // el único color de la pantalla que no pertenece al planeta —se lee como un icono— y encima
  // no dice lo que tiene que decir. Un impacto tiene que leerse como una herida. La hemolinfa
  // de estos bichos es **granate oscuro**, que contra la arena clara es el contraste más
  // legible que hay y sigue siendo un color de este mundo. Ver `GORE`.
  ctx.globalAlpha = (1 - t) * 0.8
  ctx.fillStyle = GORE.wet
  for (let i = 0; i < 3; i++) {
    const a = i * 2.1 + t * 3
    ctx.beginPath()
    ctx.arc(px + Math.cos(a) * size * 0.7, py + Math.sin(a) * size * 0.7, size * 0.12, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
}
