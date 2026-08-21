/**
 * La niebla, que ahora es una tormenta de polvo.
 *
 * Antes era un rectángulo opaco por celda con un ruido dentro, y se leía como «datos sin
 * cargar». Ahora son dos capas de bruma cálida con los agujeros de visión abiertos en
 * degradado, así que el borde es irregular y lo que hay detrás se insinúa sin llegar a
 * verse. Sigue siendo opaca a la información - de quién es la celda y qué hay construido es
 * exactamente lo que la niebla oculta - pero deja de parecer un error de carga.
 *
 * Se compone a un cuarto de resolución. Los bordes son degradados suaves, así que la
 * pérdida no se ve, y en cambio ahorra rehacer dos lienzos del tamaño de la ventana en cada
 * fotograma del paneo.
 *
 * Los agujeros de visión se abren con un sprite prerenderizado y no con un degradado por celda.
 * `createRadialGradient` construye un objeto nuevo cada vez que se llama, y con la colonia
 * crecida eran centenares por capa y por fotograma — el mismo error que la capa de bichos tenía
 * con los trazados. El disco es siempre el mismo dibujo, así que se pinta una vez.
 */

const SCALE = 0.25

let scratch = null
let disc = null

/**
 * El disco de visión: opaco en el centro y desvanecido en el borde, en blanco sobre nada.
 *
 * Se usa con `destination-out` para abrir el agujero de la niebla, y también como máscara de la
 * marea de bichos — de ahí que esté exportado. Se guarda a 128 px porque nunca se ve nítido:
 * siempre acaba emborronado contra la bruma o reducido a un cuarto de resolución.
 */
export function visionDisc() {
  if (disc) return disc
  const size = 128
  disc = document.createElement('canvas')
  disc.width = size
  disc.height = size
  const ctx = disc.getContext('2d')
  const r = size / 2
  const gradient = ctx.createRadialGradient(r, r, r * 0.17, r, r, r)
  gradient.addColorStop(0, 'rgba(255,255,255,1)')
  gradient.addColorStop(0.6, 'rgba(255,255,255,.9)')
  gradient.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, size, size)
  return disc
}

function buffer(w, h) {
  const bw = Math.max(1, Math.ceil(w * SCALE))
  const bh = Math.max(1, Math.ceil(h * SCALE))
  if (!scratch) scratch = document.createElement('canvas')
  if (scratch.width !== bw || scratch.height !== bh) {
    scratch.width = bw
    scratch.height = bh
  }
  return scratch
}

/**
 * Estampa un disco de visión por cada celda que se vea a `radius` o menos.
 *
 * Exportado porque la marea de bichos necesita la misma silueta irregular como máscara: si la
 * dibujara con otra forma, el borde de la marea y el borde de la niebla no coincidirían y se
 * verían dos líneas donde tiene que haber una.
 *
 * El radio del disco es 1,15 celdas, así que solapa de sobra con el de sus vecinas. Eso importa
 * más de lo que parece: quien quiera la banda de fuera **tiene que seleccionar las celdas de la
 * banda**, no estampar todo y restar las de dentro. Con discos que solapan, la resta deja una
 * retícula de agujeros justo en las esquinas donde no llegan cuatro discos — que es una rejilla
 * dibujada, o sea lo que la ley II prohíbe.
 */
export function punchVision(ctx, view, radius, scale = 1) {
  const { offsetX, offsetY, tile, startX, endX, startY, endY, sightDistance } = view
  const sprite = visionDisc()
  const r = tile * 1.15 * scale
  for (let x = startX; x <= endX; x++) {
    for (let y = startY; y <= endY; y++) {
      if (sightDistance(x, y) > radius) continue
      const cx = (offsetX + x * tile + tile / 2) * scale
      const cy = (offsetY + y * tile + tile / 2) * scale
      ctx.drawImage(sprite, cx - r, cy - r, r * 2, r * 2)
    }
  }
}

function layer(ctx, view, colour, alpha, radius) {
  const { w, h, offsetX, offsetY, tile, startX, endX, startY, endY, sightDistance } = view
  const canvas = buffer(w, h)
  const bctx = canvas.getContext('2d')
  bctx.setTransform(1, 0, 0, 1, 0, 0)
  bctx.clearRect(0, 0, canvas.width, canvas.height)
  bctx.fillStyle = colour
  bctx.fillRect(0, 0, canvas.width, canvas.height)

  // Los agujeros se abren en degradado y solapados, así que el límite de la visión no es
  // un contorno de celdas sino una silueta irregular.
  bctx.globalCompositeOperation = 'destination-out'
  punchVision(bctx, view, radius, SCALE)
  bctx.globalCompositeOperation = 'source-over'

  ctx.globalAlpha = alpha
  ctx.drawImage(canvas, 0, 0, canvas.width, canvas.height, 0, 0, w, h)
  ctx.globalAlpha = 1
}

/**
 * `sight` es el alcance de visión de la colonia en celdas, el mismo que usa `city.js`.
 * La capa cercana deja ver el terreno pero no el detalle; la lejana es opaca.
 */
export function drawFog(ctx, view, sight) {
  layer(ctx, view, '#C08A5C', 0.45, sight)
  layer(ctx, view, '#9C6A44', 0.9, sight + 0.6)
}

/** Viñeta: el mundo no debe terminar en un corte recto contra el borde del lienzo. */
export function drawVignette(ctx, w, h) {
  const gradient = ctx.createRadialGradient(
    w / 2, h / 2, Math.min(w, h) * 0.38,
    w / 2, h / 2, Math.max(w, h) * 0.76,
  )
  gradient.addColorStop(0, 'rgba(0,0,0,0)')
  gradient.addColorStop(1, 'rgba(30,14,8,.5)')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, w, h)
}
