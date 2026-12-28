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

/*
 * ── la niebla de lo no reconocido ──────────────────────────────────────────
 *
 * Con la niebla del servidor (`docs/diseno.md` §13) no vale la bruma de arriba: sus agujeros de
 * visión son más anchos que la celda y dejaban medio a la vista a la vecina. Aquí **la celda en la
 * niebla se tapa entera y opaca**, y lo irregular del borde sale hacia lo reconocido, nunca hacia
 * dentro.
 */

const DUST = '#9C6A44'
let puffs = null

/** Una nube de polvo prerenderizada, de un color: maciza en el centro y deshecha en el borde. */
function puff(rgb, core) {
  const canvas = document.createElement('canvas')
  canvas.width = 96
  canvas.height = 96
  const ctx = canvas.getContext('2d')
  const gradient = ctx.createRadialGradient(48, 48, 48 * core, 48, 48, 48)
  gradient.addColorStop(0, `rgba(${rgb},1)`)
  gradient.addColorStop(1, `rgba(${rgb},0)`)
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 96, 96)
  return canvas
}

/** Un número entre 0 y 1 que solo depende de la celda y de `salt`: el polvo no baila al panear. */
function noise(x, y, salt) {
  const n = Math.sin(x * 127.1 + y * 311.7 + salt * 74.7) * 43758.5453
  return n - Math.floor(n)
}

/**
 * Pinta la niebla sobre las celdas para las que `hidden(x, y)` es cierto. `ctx` ya viene en
 * coordenadas del mundo. Junto a las celdas de `built` el polvo apenas asoma: ahí arriba hay
 * edificios con sus chapas.
 */
export function drawUnknown(ctx, { tile, startX, endX, startY, endY }, hidden, built, clock) {
  if (!puffs) {
    puffs = {
      edge: puff('156,106,68', 0.55),
      light: puff('192,138,92', 0),
      dark: puff('112,72,48', 0),
    }
  }
  const cells = []
  // Una celda de margen: las nubes de las de fuera de la vista asoman dentro.
  for (let x = startX - 1; x <= endX + 1; x++) {
    for (let y = startY - 1; y <= endY + 1; y++) {
      if (hidden(x, y)) cells.push([x, y])
    }
  }
  if (cells.length === 0) return
  const stamp = (sprite, cx, cy, r) => ctx.drawImage(sprite, cx - r, cy - r, r * 2, r * 2)

  ctx.save()
  // Un solo trazado para todas: rellenándolas una a una quedaban costuras, o sea una rejilla.
  ctx.beginPath()
  cells.forEach(([x, y]) => ctx.rect(x * tile - 0.5, y * tile - 0.5, tile + 1, tile + 1))
  ctx.fillStyle = DUST
  ctx.fill()

  // El cuerpo de la tormenta: manchas claras y oscuras que derivan despacio, recortadas a la niebla.
  ctx.save()
  ctx.clip()
  cells.forEach(([x, y]) => {
    for (let i = 0; i < 3; i++) {
      const sway = Math.sin(clock * 0.25 + noise(x, y, i) * 6.3) * 0.12
      ctx.globalAlpha = 0.35 + 0.35 * noise(x, y, i + 9)
      stamp(
        i === 1 ? puffs.dark : puffs.light,
        (x + noise(x, y, i + 3) + sway) * tile,
        (y + noise(x, y, i + 6)) * tile,
        (0.45 + 0.35 * noise(x, y, i + 12)) * tile,
      )
    }
  })
  ctx.restore()

  // El borde: nubes a lo largo de cada lado que da a suelo reconocido.
  cells.forEach(([x, y]) => {
    ;[[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy]) => {
      if (hidden(x + dx, y + dy)) return
      for (let i = 0; i < 4; i++) {
        const along = i / 3 - 0.5
        const salt = dx * 3 + dy * 5 + i
        const breath = Math.sin(clock * 0.6 + noise(x, y, salt) * 6.3) * 0.02
        const r = 0.14 + 0.1 * noise(x, y, salt + 20) + breath
        const out = built(x + dx, y + dy) ? 0.5 - r * 0.6 : 0.48
        stamp(
          puffs.edge,
          (x + 0.5 + dx * out + (dy ? along : 0)) * tile,
          (y + 0.5 + dy * out + (dx ? along : 0)) * tile,
          r * tile,
        )
      }
    })
  })
  ctx.restore()
}

/**
 * Lo que se intuye de una celda en la niebla pegada a lo conocido: un brillo (nido o gigante) y
 * una veta (depósito). Sin tipo: la veta es siempre del mismo color.
 */
export function drawHint(ctx, { x, y, brillo, veta }, tile, clock) {
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  if (veta) {
    // Una beta en diagonal, gruesa en el medio, con tres pepitas a lo largo.
    const path = (points) => {
      ctx.beginPath()
      points.forEach(([u, v], i) => ctx[i ? 'lineTo' : 'moveTo']((x + u) * tile, (y + v) * tile))
      ctx.closePath()
    }
    ctx.globalAlpha = 0.9
    ctx.strokeStyle = '#3B261C'
    ctx.lineWidth = Math.max(1, tile * 0.025)
    ctx.fillStyle = '#5A3A2A'
    path([[0.14, 0.82], [0.34, 0.68], [0.45, 0.55], [0.66, 0.47], [0.86, 0.24],
      [0.72, 0.52], [0.55, 0.64], [0.4, 0.76]])
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = '#E2C79C'
    ;[[0.3, 0.73, 0.075], [0.52, 0.58, 0.11], [0.73, 0.42, 0.065]].forEach(([u, v, r]) => {
      path([[u - r, v], [u, v - r * 0.8], [u + r, v - r * 0.1], [u + r * 0.2, v + r * 0.75]])
      ctx.fill()
      ctx.stroke()
    })
  }
  if (brillo) {
    const beat = 0.5 + 0.5 * Math.sin(clock * 2.2 + noise(x, y, 7) * 6.3)
    const cx = (x + 0.56) * tile
    const cy = (y + 0.36) * tile
    const r = tile * (0.11 + 0.07 * beat)
    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 2.2)
    glow.addColorStop(0, `rgba(255,214,120,${0.45 + 0.35 * beat})`)
    glow.addColorStop(1, 'rgba(255,214,120,0)')
    ctx.fillStyle = glow
    ctx.fillRect(cx - r * 2.2, cy - r * 2.2, r * 4.4, r * 4.4)
    // El destello: una estrella de cuatro puntas.
    ctx.fillStyle = '#FFF3CF'
    ctx.beginPath()
    for (let i = 0; i < 8; i++) {
      const long = i % 2 ? r * 0.22 : r
      const a = (i * Math.PI) / 4
      ctx[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * long, cy + Math.sin(a) * long)
    }
    ctx.closePath()
    ctx.fill()
  }
  ctx.restore()
}

/** Cuánto tarda en abrirse la niebla de las celdas recién despejadas, en segundos. */
export const OPENING_SECONDS = 1.8

/**
 * La niebla de las celdas recién despejadas, abriéndose: el polvo se deshace y se aparta hacia
 * fuera de la colonia. `cells` son `{ x, y, dx, dy }`, con hacia dónde se va; `t`, de 0 a 1.
 */
export function drawOpening(ctx, cells, tile, t) {
  if (!puffs) return
  const gone = 1 - (1 - t) ** 2
  ctx.save()
  ctx.globalAlpha = Math.max(0, 1 - t * 1.8)
  ctx.fillStyle = DUST
  ctx.beginPath()
  cells.forEach(({ x, y }) => ctx.rect(x * tile - 0.5, y * tile - 0.5, tile + 1, tile + 1))
  ctx.fill()
  cells.forEach(({ x, y, dx, dy }) => {
    for (let i = 0; i < 7; i++) {
      const u = noise(x, y, i + 30)
      const v = noise(x, y, i + 40)
      const r = tile * (0.28 + 0.2 * noise(x, y, i + 50)) * (1 + gone * 0.5)
      const cx = (x + u + (dx + (u - 0.5)) * gone * 0.8) * tile
      const cy = (y + v + (dy + (v - 0.5)) * gone * 0.8) * tile
      ctx.globalAlpha = 1 - t
      ctx.drawImage(i % 2 ? puffs.edge : puffs.light, cx - r, cy - r, r * 2, r * 2)
    }
  })
  ctx.restore()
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
