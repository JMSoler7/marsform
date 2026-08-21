/**
 * El tablero de asedio, con el mismo material que el mapa.
 *
 * Antes era un plano CAD: rellenos planos, rejilla de 1 px, círculos rojos y rectángulos
 * discontinuos. Y sobre todo no se parecía a nada del resto del juego, así que entrar en un
 * asedio era salir del mundo y aterrizar en una hoja de cálculo.
 *
 * La ficción que fija todo lo demás: **este tablero es el interior del asentamiento que se
 * ve en el mapa.** Así que está hecho literalmente de las mismas piezas - tiendas, sacos,
 * empalizada, cabañas de `holdings.js` - sobre el mismo regolito, con la misma tinta y la
 * misma luz a 315°. Los escombros del motor no son piedras genéricas: son las estructuras del
 * campamento, y por eso desvían la ruta.
 *
 * ### Cómo se le aplica un diseño mejor después
 *
 * Todo lo que dibuja está aquí y en `fighters.js`, en funciones puras que reciben
 * `(ctx, ..., tile)` y escalan por `u = tile / BASE_UNIT`. Nada tiene medidas absolutas. Para
 * cambiar el aspecto se sustituyen estas funciones sin tocar `SiegeCanvas`, que solo ordena
 * capas y reproduce la grabación. Y para cambiar el tamaño de celda basta con mover
 * `TILE_RANGE` en `SiegeCanvas`: la escena se recompone sola.
 */

import { P } from './palette'
import { arch, boneHeap, eggs, mound, spire, tunnelMouth } from './holdings'
import { blobInto, blobPath, contactShadow, flag, ink, poly, roundRect } from './shapes'
import { h01 } from './terrain'

/**
 * Sacos terreros. Humanos: son de *mi* cabeza de puente, así que viven aquí y no entre las
 * piezas de nido de `holdings.js`.
 */
function sandbags(ctx, cx, cy, w, u) {
  const n = Math.max(2, Math.round(w / (13 * u)))
  for (let i = 0; i < n; i++) {
    ctx.beginPath()
    ctx.ellipse(cx - w / 2 + i * 13 * u + 6 * u, cy, 8 * u, 5.5 * u, 0, 0, Math.PI * 2)
    ctx.fillStyle = i % 2 ? '#B09A72' : '#9D8760'
    ctx.fill()
    ink(ctx, 2 * u)
  }
}

/** La celda de referencia para la que están escritas las medidas de este fichero. */
export const BASE_UNIT = 64

/* ─────────────────────────────── el suelo ─────────────────────────────── */

/**
 * El regolito del campamento.
 *
 * Se pinta una vez a un lienzo aparte y se reutiliza: es estático, y repintar cuatrocientas
 * manchas por fotograma mientras corre una oleada es lo que hundiría la reproducción.
 */
export function paintArenaGround(board, tile, seed) {
  const width = board.width * tile
  const height = board.height * tile
  const canvas = document.createElement('canvas')
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  canvas.width = Math.round(width * dpr)
  canvas.height = Math.round(height * dpr)
  const ctx = canvas.getContext('2d')
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  const u = tile / BASE_UNIT

  ctx.fillStyle = P.regolith
  ctx.fillRect(0, 0, width, height)

  // Grano en manchas, como en el mapa: el relleno plano es lo que hacía que una casilla
  // pareciese una celda de tabla.
  for (let i = 0; i < 120; i++) {
    const a = h01(seed + i, 1, 7)
    const b = h01(seed, i + 2, 9)
    const c = h01(seed + i, i + 3, 17)
    ctx.globalAlpha = 0.05 + c * 0.08
    ctx.fillStyle = c > 0.5 ? P.dune : P.oxideLo
    blobPath(ctx, a * width, b * height, tile * (0.3 + c * 0.9), i * 0.17, 0.4)
    ctx.fill()
  }
  ctx.globalAlpha = 1

  // Piedrecillas sueltas, para que el suelo tenga escala.
  for (let i = 0; i < board.width * board.height; i++) {
    const x = i % board.width
    const y = Math.floor(i / board.width)
    if (h01(seed + x, y, 31) > 0.45) continue
    const px = x * tile + tile * (0.2 + h01(seed + x, y, 32) * 0.6)
    const py = y * tile + tile * (0.2 + h01(seed + x, y, 33) * 0.6)
    const r = tile * (0.03 + h01(seed + x, y, 34) * 0.04)
    ctx.fillStyle = 'rgba(28,20,16,.28)'
    ctx.beginPath()
    ctx.ellipse(px + r * 0.3, py + r * 0.3, r * 1.1, r * 0.55, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = P.basaltHi
    ctx.beginPath()
    ctx.arc(px, py, r, 0, Math.PI * 2)
    ctx.fill()
  }

  return { canvas, width, height, u }
}

/**
 * La ruta, como un camino de verdad.
 *
 * Recibe los recorridos **ordenados** que manda el servidor y los dibuja como curva suave,
 * no como una unión de casillas. Antes se pintaba uniendo centros contiguos con trazos
 * rectos y remates redondos, y el resultado era un pasillo de ancho constante con esquinas
 * de noventa grados: cuadriculado, aunque el dato de debajo fuera el mismo.
 *
 * Tres cosas lo convierten en camino:
 *
 * 1. **Serpentea.** Cada punto de paso se desplaza del centro de su casilla por hash, así que
 *    el camino ondula dentro del corredor en vez de ir clavado por la mitad.
 * 2. **Se curva.** Se traza con cuadráticas por los puntos medios, la técnica de siempre para
 *    suavizar una polilínea: las esquinas se redondean solas.
 * 3. **No tiene ancho constante.** Encima del trazo se añaden manchas al borde, así que el
 *    contorno queda irregular como la tierra pisada y no como una carretera.
 *
 * El desplazamiento es pequeño a propósito. La franja de peligro se calcula con el conjunto
 * de casillas, no con este dibujo, así que serpentear demasiado haría que el jugador juzgara
 * mal qué casillas son peligrosas - y esa es *la* lectura del tablero.
 */
export function paintTrack(ctx, paths, tile, seed = 0) {
  if (!paths || paths.length === 0) return

  // Cuánto se aparta del centro, en fracción de casilla. Con más de esto el camino empieza a
  // mentir sobre por dónde pasa.
  const WANDER = 0.11

  const waypoints = (path) => path.map(([x, y], index) => [
    x * tile + tile / 2 + (h01(seed + x, y, 71) - 0.5) * tile * WANDER * 2,
    y * tile + tile / 2 + (h01(seed + x, y, 72) - 0.5) * tile * WANDER * 2,
    index,
  ])

  const curve = (points, width, colour) => {
    if (points.length < 2) return
    ctx.strokeStyle = colour
    ctx.lineWidth = width
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.beginPath()
    ctx.moveTo(points[0][0], points[0][1])
    // Cuadráticas por los puntos medios: cada casilla aporta su punto de control y la curva
    // pasa suavemente entre uno y el siguiente.
    for (let i = 1; i < points.length - 1; i++) {
      const mx = (points[i][0] + points[i + 1][0]) / 2
      const my = (points[i][1] + points[i + 1][1]) / 2
      ctx.quadraticCurveTo(points[i][0], points[i][1], mx, my)
    }
    const last = points[points.length - 1]
    ctx.lineTo(last[0], last[1])
    ctx.stroke()
  }

  const tracks = paths.map(waypoints)

  // Reborde hundido, cuerpo de tierra, y una veta más clara por el centro donde más se pisa.
  ctx.save()
  ctx.globalAlpha = 0.55
  tracks.forEach((points) => curve(points, tile * 0.78, '#7C4C30'))
  ctx.globalAlpha = 1
  tracks.forEach((points) => curve(points, tile * 0.62, '#9D6A44'))
  tracks.forEach((points) => curve(points, tile * 0.4, '#B8895C'))
  ctx.restore()

  // Manchas al borde: rompen el ancho constante, que es lo que delataba el pasillo.
  ctx.save()
  tracks.forEach((points) => {
    points.forEach(([px, py], i) => {
      for (let k = 0; k < 2; k++) {
        const a = h01(seed + i, k, 81) * Math.PI * 2
        const r = tile * (0.16 + h01(seed + i, k, 82) * 0.14)
        const d = tile * 0.28
        ctx.globalAlpha = 0.5
        ctx.fillStyle = h01(seed + i, k, 83) > 0.5 ? '#9D6A44' : '#8A5A3C'
        blobPath(ctx, px + Math.cos(a) * d, py + Math.sin(a) * d, r, i * 0.7 + k, 0.34)
        ctx.fill()
      }
    })
  })
  ctx.restore()

  // Huellas a lo largo del recorrido: es lo que dice que por aquí pasa gente.
  ctx.save()
  ctx.fillStyle = 'rgba(28,20,16,.22)'
  tracks.forEach((points) => {
    points.forEach(([px, py], i) => {
      for (let k = 0; k < 3; k++) {
        const ox = (h01(seed + i, k, 91) - 0.5) * tile * 0.5
        const oy = (h01(seed + i, k, 92) - 0.5) * tile * 0.5
        ctx.beginPath()
        ctx.ellipse(px + ox, py + oy, tile * 0.05, tile * 0.032, h01(seed + i, k, 93) * 3, 0, Math.PI * 2)
        ctx.fill()
      }
    })
  })
  ctx.restore()
}

/**
 * Reserva para asedios ya empezados: su tablero se congeló en la base de datos antes de que
 * existieran los recorridos ordenados, así que solo tienen el conjunto de casillas.
 */
export function paintTrackFromCells(ctx, route, tile) {
  ctx.save()
  ctx.globalAlpha = 0.85
  ctx.fillStyle = '#9D6A44'
  route.forEach(([x, y]) => {
    blobPath(ctx, x * tile + tile / 2, y * tile + tile / 2, tile * 0.42, x * 3 + y, 0.2)
    ctx.fill()
  })
  ctx.restore()
}

/* ─────────────────────────────── las estructuras ─────────────────────────────── */

/**
 * Un «escombro» del motor: en realidad una pieza del nido.
 *
 * El tablero es el interior de la colonia de bichos que se ve en el mapa, así que lo que
 * desvía la ruta son montículos, torres de quitina, arcos y huesos - no cajas de madera. Cinco
 * variantes elegidas por hash, y el montículo bajo se lleva casi la mitad: con todas las
 * casillas llevando torre, el laberinto se convertía en un bosque de bultos idénticos y volvía
 * a leerse como cuadrícula.
 */
export function paintObstacles(ctx, cells, tile, seed) {
  const keys = cellSet(cells)
  if (keys.size === 0) return

  // ── la masa ───────────────────────────────────────────────────────
  //
  // Un grupo conectado de escombro se dibuja como **una formación**: manchas solapadas, una por
  // casilla, unidas en un solo trazado. Al rellenar se fusionan sin costura, y el contorno se
  // consigue pintando la misma unión un poco más grande en tinta por debajo — el truco de siempre,
  // y el único que da un perfil limpio sin dibujar los arcos interiores.
  const mass = (group, grow, colour) => {
    ctx.beginPath()
    group.forEach((key) => {
      const [x, y] = key.split(',').map(Number)
      blobInto(ctx, x * tile + tile / 2, y * tile + tile * 0.52,
               tile * (0.56 + grow), seed + x * 3.7 + y * 1.9, 0.3)
    })
    ctx.fillStyle = colour
    ctx.fill()
  }

  const groups = clumps(keys)
  groups.forEach((group) => {
    mass(group, 0.045, P.ink)
    mass(group, 0, P.basalt)
    // Un lavado claro por arriba-izquierda, que es de donde viene la luz en todo el juego.
    ctx.save()
    ctx.globalAlpha = 0.22
    mass(group, -0.16, P.basaltHi)
    ctx.restore()
  })

  // ── las piezas del nido, encima ───────────────────────────────────
  //
  // **No una por casilla.** Eso era lo que volvía a leerse como cuadrícula por más variedad que se
  // le echara: la regularidad no estaba en las piezas, estaba en el paso. Ahora pasa poco más de la
  // mitad de las casillas, y las que pasan colocan su pieza desplazada dentro de su casilla, así
  // que la formación tiene bultos donde le toca y no donde manda la retícula.
  const props = [...keys]
    .map((key) => key.split(',').map(Number))
    .filter(([x, y]) => h01(seed + x, y, 61) < 0.58)
  props.sort((a, b) => a[1] - b[1])
  props.forEach(([x, y]) => paintStructure(ctx, x, y, tile, seed))
}

function paintStructure(ctx, x, y, tile, seed) {
  // Desplazada dentro de su casilla, por la misma razón que los edificios del mapa: centrada, la
  // pieza delata la retícula que la masa de debajo acaba de disimular.
  const cx = x * tile + tile * (0.5 + (h01(seed + x, y, 83) - 0.5) * 0.44)
  const base = y * tile + tile * (0.74 + (h01(seed + x, y, 97) - 0.5) * 0.3)
  const roll = h01(seed + x, y, 51)
  const local = seed + x * 3.1 + y * 1.7

  if (roll > 0.52) {
    // Montículo: plano pero con volumen y contorno, así que sigue leyendo «no se pasa» sin
    // competir con las piezas altas.
    mound(ctx, cx, base + tile * 0.06, tile * 0.34, local)
    return
  }
  const kind = Math.floor((roll / 0.52) * 4)
  if (kind === 0) spire(ctx, cx, base + tile * 0.1, tile * 0.62, local)
  else if (kind === 1) tunnelMouth(ctx, cx, base + tile * 0.04, tile * 0.32, local)
  else if (kind === 2) {
    mound(ctx, cx, base + tile * 0.06, tile * 0.3, local)
    eggs(ctx, cx, base - tile * 0.04, tile * 0.16, local, 3)
  } else {
    arch(ctx, cx, base + tile * 0.06, tile * 0.4, local)
    boneHeap(ctx, cx + tile * 0.14, base + tile * 0.1, tile * 0.16, local)
  }
}

/* ─────────────────────────── regiones de casillas ─────────────────────────── */

/**
 * Un conjunto de casillas dibujado como **una región**, no como casillas.
 *
 * Es el arreglo de la sensación de cuadrícula en todo lo que marca zonas: la franja de peligro, las
 * casillas donde se puede plantar, y la masa de escombro. Todas pintaban un rectángulo por casilla
 * — con su borde y su hueco — y un conjunto de treinta casillas así es un tablero de ajedrez.
 *
 * La técnica es la de siempre en este proyecto: **el relleno se hace con un solo trazado** —muchos rectángulos en el mismo `Path2D` se fusionan solos
 * al rellenar, sin costuras interiores— **y el contorno solo se traza en los lados que dan afuera**,
 * que son los que tienen un vecino que no está en el conjunto. Un cuadrado de 3×3 pasa de ser nueve
 * cuadrados a ser un cuadrado.
 */
function cellSet(cells) {
  const set = new Set()
  cells.forEach((cell) => {
    if (typeof cell === 'string') set.add(cell)
    else set.add(`${cell[0]},${cell[1]}`)
  })
  return set
}

/** El relleno de la unión, sin costuras. */
function regionFill(ctx, keys, tile) {
  ctx.beginPath()
  keys.forEach((key) => {
    const [x, y] = key.split(',').map(Number)
    ctx.rect(x * tile, y * tile, tile, tile)
  })
  ctx.fill()
}

/** El contorno de la unión: solo los lados que dan al exterior. */
function regionOutline(ctx, keys, tile) {
  ctx.beginPath()
  keys.forEach((key) => {
    const [x, y] = key.split(',').map(Number)
    const px = x * tile
    const py = y * tile
    if (!keys.has(`${x},${y - 1}`)) { ctx.moveTo(px, py); ctx.lineTo(px + tile, py) }
    if (!keys.has(`${x},${y + 1}`)) { ctx.moveTo(px, py + tile); ctx.lineTo(px + tile, py + tile) }
    if (!keys.has(`${x - 1},${y}`)) { ctx.moveTo(px, py); ctx.lineTo(px, py + tile) }
    if (!keys.has(`${x + 1},${y}`)) { ctx.moveTo(px + tile, py); ctx.lineTo(px + tile, py + tile) }
  })
  ctx.stroke()
}

/** Los grupos conectados de un conjunto de casillas, en ortogonal. */
function clumps(keys) {
  const seen = new Set()
  const groups = []
  keys.forEach((key) => {
    if (seen.has(key)) return
    const group = []
    const queue = [key]
    seen.add(key)
    while (queue.length) {
      const at = queue.pop()
      group.push(at)
      const [x, y] = at.split(',').map(Number)
      ;[[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy]) => {
        const next = `${x + dx},${y + dy}`
        if (keys.has(next) && !seen.has(next)) { seen.add(next); queue.push(next) }
      })
    }
    groups.push(group)
  })
  return groups
}

/* ─────────────────────────────── el borde ─────────────────────────────── */

/**
 * La empalizada del campamento, con una brecha en cada entrada.
 *
 * Es lo que convierte el tablero en un sitio: sin borde, la arena flotaba sobre el fondo y
 * no se entendía que estás *dentro* de algo. Y las brechas dicen por dónde entran mejor que
 * la flechita que había antes.
 */
export function paintPerimeter(ctx, board, tile) {
  const entries = new Set(board.entries.map(([x, y]) => `${x},${y}`))
  const width = board.width
  const height = board.height

  // Cresta de quitina: placas solapadas, más altas hacia el centro de cada tramo. Es lo que
  // convierte el tablero en un sitio - sin borde, la arena flotaba sobre el fondo.
  const ridge = (cx, cy, h, seed) => {
    poly(ctx, [
      [cx - h * 0.42, cy + h * 0.16],
      [cx - h * 0.16, cy - h],
      [cx + h * 0.24, cy - h * 0.72],
      [cx + h * 0.44, cy + h * 0.16],
    ])
    ctx.fillStyle = '#4A3226'
    ctx.fill()
    ink(ctx, Math.max(1.4, h * 0.14))
    poly(ctx, [
      [cx - h * 0.42, cy + h * 0.16],
      [cx - h * 0.16, cy - h],
      [cx - h * 0.02, cy - h * 0.5],
    ])
    ctx.fillStyle = '#6B4A34'
    ctx.fill()
  }

  for (let x = 0; x < width; x++) {
    for (const y of [0, height - 1]) {
      if (entries.has(`${x},${y}`)) continue
      const cy = y === 0 ? y * tile + tile * 0.58 : y * tile + tile * 0.86
      ridge(x * tile + tile * 0.32, cy, tile * 0.36, x + y)
      ridge(x * tile + tile * 0.72, cy, tile * 0.3, x + y + 1)
    }
  }
  for (let y = 0; y < height; y++) {
    for (const x of [0, width - 1]) {
      if (entries.has(`${x},${y}`)) continue
      const cx = x === 0 ? x * tile + tile * 0.34 : x * tile + tile * 0.7
      ridge(cx, y * tile + tile * 0.76, tile * 0.36, x + y)
    }
  }

  // Las brechas: la cresta rota y un boquete de tierra removida por donde salen.
  board.entries.forEach(([x, y]) => {
    const cx = x * tile + tile / 2
    const cy = y * tile + tile / 2
    ctx.globalAlpha = 0.55
    blobPath(ctx, cx, cy, tile * 0.46, x * 3 + y, 0.24)
    ctx.fillStyle = '#5A3A26'
    ctx.fill()
    ctx.globalAlpha = 1
    blobPath(ctx, cx, cy, tile * 0.26, x * 5 + y, 0.22)
    ctx.fillStyle = '#170F0B'
    ctx.fill()
    ink(ctx, Math.max(1.4, tile * 0.03))
  })

  // Una torre de quitina en cada esquina que no sea brecha: remata el recinto.
  const corners = [[0, 0], [width - 1, 0], [0, height - 1], [width - 1, height - 1]]
  corners.forEach(([x, y]) => {
    if (entries.has(`${x},${y}`)) return
    spire(ctx, x * tile + tile / 2, y * tile + tile * 0.86, tile * 0.78, x * 7 + y * 3)
  })
}

/**
 * La cabeza de puente: lo que plantas en el centro y lo que vienen a desalojar.
 *
 * Su color sigue el control, así que el estado de la partida se lee en el objeto en vez de
 * solo en la barra de la cabecera.
 */
export function paintBeachhead(ctx, x, y, tile, holding, clock) {
  const u = tile / BASE_UNIT
  const cx = x * tile + tile / 2
  const base = y * tile + tile * 0.78
  const colour = holding ? P.mine : P.rival

  contactShadow(ctx, cx, base + 2 * u, tile * 0.4, tile * 0.13)

  // Sacos y cajas alrededor: es un desembarco, no un monumento.
  sandbags(ctx, cx, base - tile * 0.02, tile * 0.66, u)

  roundRect(ctx, cx - tile * 0.16, base - tile * 0.34, tile * 0.32, tile * 0.34, tile * 0.04)
  ctx.fillStyle = P.metal
  ctx.fill()
  ink(ctx, Math.max(1.8, 2.6 * u))

  flag(ctx, cx, base - tile * 0.32, tile * 0.44, colour)

  // Latido: lento y suave, para que se note que está vivo sin distraer del combate.
  const pulse = 0.28 + Math.sin(clock * 2.2) * 0.1
  ctx.globalAlpha = holding ? pulse : pulse * 0.7
  ctx.fillStyle = colour
  ctx.beginPath()
  ctx.arc(cx, base - tile * 0.18, tile * 0.42, 0, Math.PI * 2)
  ctx.fill()
  ctx.globalAlpha = 1
}

/* ─────────────────────────────── las zonas ─────────────────────────────── */

/*
 * Aquí estaba `paintDangerZone`, la franja roja alrededor del camino. Dibujaba una regla que **no
 * existe**: un atacante no golpea a un autómata, así que estar pegado al camino no cuesta nada. Era
 * un resto de cuando los soldados tenían vida, y se ha ido con el cálculo que la alimentaba —ver el
 * epitafio en `SiegeCanvas`.
 *
 * Lo que sí importa de la cercanía al camino llegará con el alcance circular: con un cuadrado, estar
 * a distancia 1 o a distancia 2 cubre exactamente el mismo trozo de camino, así que hoy la distancia
 * no decide nada. Con un círculo sí. Ver el plan de la fase 7.
 */


/** Hasta dónde llega un autómata. Contorno y no relleno: debajo está el camino. */
export function paintCoverage(ctx, units, tile) {
  ctx.save()
  ctx.strokeStyle = 'rgba(111,168,220,.45)'
  ctx.lineWidth = Math.max(1.2, tile * 0.022)
  ctx.setLineDash([tile * 0.1, tile * 0.08])
  units.forEach((unit) => {
    // **Círculos.** El alcance dejó de ser distancia de Chebyshev: lo que cubre una máquina es un
    // radio en línea recta, así que dibujar el cuadrado de antes mentiría en las cuatro esquinas.
    const reach = Number(unit.reach ?? 3)
    ctx.beginPath()
    ctx.arc(unit.x * tile, unit.y * tile, reach * tile, 0, Math.PI * 2)
    ctx.stroke()
  })
  ctx.restore()
}

/*
 * Aquí estaban `paintSeams` —las esquinitas que marcaban dónde empieza cada casilla mientras se
 * colocaba— y más abajo `paintSpot`, el recuadro de estacas del hueco bajo el cursor. Las dos decían
 * lo mismo: «la unidad de colocación es la casilla». Y ya no lo es: un autómata ocupa un punto, el
 * cursor se engancha a octavos y lo que impide apilarlos es su huella. Las sustituye lo de abajo.
 */

/**
 * La huella de una máquina: el círculo que otra no puede pisar.
 *
 * Es **el límite de la colocación libre hecho visible**. Sin dibujarlo, «demasiado pegado a otro
 * autómata» es un error del servidor que aparece después de pulsar, y eso convierte una regla en una
 * sorpresa. Con el círculo, dónde cabe el siguiente se ve antes de intentarlo.
 *
 * Se dibuja a **radio medio**: la huella es una separación entre centros, así que el círculo que le
 * corresponde a cada máquina es la mitad, y dos que se tocan están exactamente al límite.
 */
export function paintFootprints(ctx, units, tile, footprint) {
  if (!units.length) return
  ctx.save()
  ctx.strokeStyle = 'rgba(240, 230, 215, 0.30)'
  ctx.lineWidth = Math.max(1, tile * 0.016)
  ctx.setLineDash([tile * 0.07, tile * 0.07])
  units.forEach((unit) => {
    ctx.beginPath()
    ctx.arc(unit.x * tile, unit.y * tile, (footprint / 2) * tile, 0, Math.PI * 2)
    ctx.stroke()
  })
  ctx.restore()
}

/** La huella del que se lleva en la mano, en verde si cabe y en rojo si no. */
export function paintFootprint(ctx, x, y, tile, footprint, state) {
  const colour = state === 'valid' ? '#8EE88E' : '#FF8A6A'
  const radius = (footprint / 2) * tile

  ctx.save()
  ctx.globalAlpha = state === 'valid' ? 0.22 : 0.18
  ctx.fillStyle = colour
  ctx.beginPath()
  ctx.arc(x * tile, y * tile, radius, 0, Math.PI * 2)
  ctx.fill()
  ctx.globalAlpha = 0.9
  ctx.strokeStyle = colour
  ctx.lineWidth = Math.max(1.5, tile * 0.03)
  ctx.beginPath()
  ctx.arc(x * tile, y * tile, radius, 0, Math.PI * 2)
  ctx.stroke()
  // Una cruz de puntería en el centro: es lo que dice **dónde exactamente**, que con la colocación
  // libre pasó a importar.
  ctx.lineWidth = Math.max(1, tile * 0.02)
  ctx.beginPath()
  ctx.moveTo(x * tile - radius * 0.4, y * tile)
  ctx.lineTo(x * tile + radius * 0.4, y * tile)
  ctx.moveTo(x * tile, y * tile - radius * 0.4)
  ctx.lineTo(x * tile, y * tile + radius * 0.4)
  ctx.stroke()
  ctx.restore()
}

/**
 * Una región de casillas encendida, para decir «aquí sí».
 *
 * Nació marcando dónde se podía plantar un autómata: en La Serpiente solo 18 de 143 casillas eran
 * legales y nada en pantalla lo decía, así que el jugador pulsaba donde parecía despejado y el
 * servidor le decía no. Con la colocación libre eso dejó de tener sentido —ya no hay casillas
 * legales, hay puntos, y lo legal es todo lo que no sea roca ni camino, que ya se ve— y su sitio lo
 * ocupa la huella del cursor.
 *
 * Sigue viva para lo único del asedio que **sí** va por casillas: la alambrada, que se clava en una
 * casilla del camino. Al armarla se enciende el camino entero, que es exactamente esta función.
 *
 * Deliberadamente tenue. Son muchas casillas a la vez, y un relleno sólido convertiría el
 * tablero en un tablero de ajedrez justo cuando hay que leer el recorrido.
 */
export function paintPlaceable(ctx, cells, tile) {
  const keys = cellSet(cells)
  if (keys.size === 0) return

  ctx.save()
  // **Una región, no treinta casillas.** Aquí se pintaba un cuadrado por casilla, con su margen y
  // su borde a trazos, y treinta de ésos son un tablero de ajedrez encima del tablero — justo
  // cuando lo que hay que leer es el recorrido. Fusionadas, lo que se ve es «esta galería vale»,
  // que es la frase que el jugador necesita.
  //
  // Fusionadas y no una por casilla: treinta cuadraditos con su borde son un tablero de ajedrez
  // encima del tablero, justo cuando lo que hay que leer es el recorrido.
  ctx.globalAlpha = 0.12
  ctx.fillStyle = '#8EE88E'
  regionFill(ctx, keys, tile)
  ctx.globalAlpha = 0.55
  ctx.strokeStyle = '#8EE88E'
  ctx.lineWidth = Math.max(1.2, tile * 0.022)
  ctx.setLineDash([tile * 0.1, tile * 0.1])
  regionOutline(ctx, keys, tile)
  ctx.setLineDash([])
  ctx.restore()
}


/**
 * La sombra del alcance de la unidad que se está colocando.
 *
 * Es la pieza que convierte colocar en una decisión informada. `paintCoverage` ya dibuja el
 * alcance de los que **están** en el tablero, pero eso llega tarde: la pregunta del jugador es
 * «¿desde aquí llego al camino?», y hasta ahora había que plantar para saberlo.
 *
 * Mancha rellena y no solo contorno, al contrario que `paintCoverage`: hay una sola a la vez -
 * la del cursor - así que puede permitirse pesar, y lo que hay que ver de un vistazo es cuánto
 * camino cae dentro. El color lo dice todo: verde si la casilla vale, rojo si no.
 */
export function paintReach(ctx, x, y, reach, tile, ok) {
  const colour = ok ? '#8EE88E' : '#FF8A6A'

  // **Un círculo, y ahora es la verdad.** Aquí se dibujaba un cuadrado, y estaba bien: el alcance
  // era distancia de Chebyshev, o sea un cuadrado, y un círculo habría mentido sobre cuatro
  // esquinas. Con el alcance medido en línea recta la honestidad cambió de forma.
  ctx.save()
  ctx.globalAlpha = 0.14
  ctx.fillStyle = colour
  ctx.beginPath()
  ctx.arc(x * tile, y * tile, reach * tile, 0, Math.PI * 2)
  ctx.fill()
  ctx.globalAlpha = 0.7
  ctx.strokeStyle = colour
  ctx.lineWidth = Math.max(1.5, tile * 0.03)
  ctx.setLineDash([tile * 0.16, tile * 0.12])
  ctx.beginPath()
  ctx.arc(x * tile, y * tile, reach * tile, 0, Math.PI * 2)
  ctx.stroke()
  ctx.restore()
}

/**
 * Las monedas que acaba de pagar una baja, subiendo desde donde cayó el bicho.
 *
 * Sin esto el presupuesto sube solo y el jugador no relaciona el número con lo que ha hecho. Es
 * la mitad de la economía que se ve: la otra es el coste al plantar, y ese ya se ve al pulsar.
 */
export function paintBounty(ctx, px, py, tile, amount, progress) {
  const rise = tile * 0.9 * progress
  const fade = progress < 0.15 ? progress / 0.15 : 1 - (progress - 0.15) / 0.85

  ctx.save()
  ctx.globalAlpha = Math.max(0, Math.min(1, fade))
  ctx.font = `700 ${Math.max(11, tile * 0.28)}px system-ui, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineWidth = Math.max(2, tile * 0.05)
  ctx.strokeStyle = 'rgba(28,20,16,.85)'
  ctx.strokeText(`+${amount}`, px, py - rise)
  ctx.fillStyle = '#F0C24B'
  ctx.fillText(`+${amount}`, px, py - rise)
  ctx.restore()
}


/**
 * Una alambrada en su casilla del camino.
 *
 * Dos estacas torcidas y un alambre con púas entre ellas, cruzando la casilla. Va **atravesada** al
 * corredor y no alineada con la celda: lo que tiene que decir es «esto corta el paso», y una línea
 * paralela al borde de la casilla se lee como parte de la retícula.
 *
 * Baja y fina a propósito. Es lo más barato que se puede comprar en un asedio y no puede competir
 * en peso visual con una máquina: si se leyera como una estructura, el jugador la contaría como una
 * pieza de su ejército y no como el gasto de una oleada.
 */
export function paintWire(ctx, x, y, tile, seed = 0) {
  const cx = x * tile + tile / 2
  const cy = y * tile + tile * 0.62
  const half = tile * 0.34
  // Inclinada por hash, así que dos alambradas seguidas no salen paralelas.
  const tilt = (h01(seed + x, y, 113) - 0.5) * 0.7
  const dx = Math.cos(tilt) * half
  const dy = Math.sin(tilt) * half * 0.5

  ctx.save()
  ctx.translate(cx, cy)

  // Las estacas, con su sombra al pie.
  ;[-1, 1].forEach((side) => {
    const px = dx * side
    const py = dy * side
    ctx.fillStyle = 'rgba(28,20,16,.35)'
    ctx.beginPath()
    ctx.ellipse(px + tile * 0.02, py + tile * 0.02, tile * 0.05, tile * 0.025, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = P.ink
    ctx.lineWidth = Math.max(2, tile * 0.05)
    ctx.beginPath()
    ctx.moveTo(px, py)
    ctx.lineTo(px + tile * 0.02 * side, py - tile * 0.24)
    ctx.stroke()
    ctx.strokeStyle = '#7A6A52'
    ctx.lineWidth = Math.max(1, tile * 0.028)
    ctx.beginPath()
    ctx.moveTo(px, py)
    ctx.lineTo(px + tile * 0.02 * side, py - tile * 0.24)
    ctx.stroke()
  })

  // Dos hilos entre las estacas, uno colgando más que el otro.
  ctx.strokeStyle = '#C3C4CC'
  ctx.lineWidth = Math.max(1.2, tile * 0.026)
  ;[0.06, 0.14].forEach((sag) => {
    ctx.beginPath()
    ctx.moveTo(-dx, -dy - tile * 0.24)
    ctx.quadraticCurveTo(0, -tile * 0.24 + tile * sag, dx, dy - tile * 0.24)
    ctx.stroke()
  })

  // Las púas: cruces cortas sobre el hilo de arriba.
  ctx.lineWidth = Math.max(1, tile * 0.018)
  for (let i = 1; i < 4; i++) {
    const t = i / 4
    const px = -dx + dx * 2 * t
    const py = -dy + dy * 2 * t - tile * 0.24 + tile * 0.06 * (1 - Math.abs(t - 0.5) * 2)
    ctx.beginPath()
    ctx.moveTo(px - tile * 0.035, py - tile * 0.035)
    ctx.lineTo(px + tile * 0.035, py + tile * 0.035)
    ctx.moveTo(px + tile * 0.035, py - tile * 0.035)
    ctx.lineTo(px - tile * 0.035, py + tile * 0.035)
    ctx.stroke()
  }
  ctx.restore()
}
