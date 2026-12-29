/**
 * El mundo pintado.
 *
 * La idea que gobierna este fichero es la ley II de la dirección: **la rejilla es lógica,
 * no dibujo**. El paisaje no sabe que existen celdas. Se pinta a partir de manchas
 * orgánicas colocadas en una retícula gruesa y desplazadas, con radios de dos a cuatro
 * celdas, así que cada mancha cruza varios bordes y no queda ni un canto recto.
 *
 * Todo sale de `cellHash`, que es el mismo hash que usa el servidor, así que el planeta es
 * idéntico para todos los jugadores sin almacenar una sola fila.
 *
 * Se pinta por *chunks* cacheados a resolución base y se escalan al zoom actual. Pintar
 * cuatrocientas manchas por fotograma es exactamente el tipo de cosa que hace que un mapa
 * de este tamaño no llegue a 60 fps.
 */

import { cellHash, cellRing } from '../game/terrain'
import { P } from './palette'
import { blobPath, contactShadow, ink, poly } from './shapes'

/** Píxeles por celda a los que se pinta un chunk, independientemente del zoom. */
export const BASE = 96
/** Lado de un chunk, en celdas. */
export const CHUNK = 6

/** Un [0,1) estable para una celda y un propósito. */
export function h01(x, y, salt) {
  return cellHash(x * 7 + salt * 131, y * 13 + salt * 17) / 4294967296
}

/* ─────────────────────────────── el cañón ─────────────────────────────── */

/**
 * Dónde pasa el cañón, en celdas, para una x del mundo.
 *
 * Es la pieza que más deja claro que el paisaje ignora la rejilla: cruza el mapa entero en
 * diagonal, ondulando, y no se alinea con nada. Definido como función de x en vez de como
 * una lista de tramos porque el mapa es infinito en las dos direcciones.
 */
export function canyonCentre(cellX) {
  return -0.52 * cellX + 7.5 * Math.sin(cellX * 0.075) + 3.2 * Math.sin(cellX * 0.021)
}

function paintCanyon(ctx, originCellX, originCellY, cells) {
  const from = originCellX - 3
  const to = originCellX + cells + 3
  const px = (cx) => (cx - originCellX) * BASE
  const py = (cy) => (cy - originCellY) * BASE

  const stroke = (width, colour, offset) => {
    ctx.beginPath()
    for (let cx = from; cx <= to; cx += 0.25) {
      const x = px(cx)
      const y = py(canyonCentre(cx)) + offset
      if (cx === from) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.strokeStyle = colour
    ctx.lineWidth = width
    ctx.lineCap = 'round'
    ctx.stroke()
  }

  // Cuatro pasadas superpuestas y desplazadas hacia arriba: pared en sombra, fondo, labio
  // y reflejo. Con menos contraste el cañón se leía como un borrón diagonal y no como un
  // surco - y el surco es precisamente la pieza que demuestra que el paisaje ignora la
  // rejilla, así que tiene que verse.
  stroke(BASE * 1.02, '#33211C', 0)             // sombra proyectada de la pared alta
  stroke(BASE * 0.78, '#4A3028', -BASE * 0.05)  // pared en sombra
  stroke(BASE * 0.5, '#7A4A32', -BASE * 0.13)   // fondo iluminado
  stroke(BASE * 0.16, P.duneHi, -BASE * 0.3)    // labio superior, a contraluz
  ctx.globalAlpha = 0.5
  stroke(BASE * 0.07, '#FFE6C0', -BASE * 0.34)
  ctx.globalAlpha = 1
}

/* ─────────────────────────────── biomas ─────────────────────────────── */

// Separación de la retícula de manchas, en celdas. Grande a propósito: si fuera 1 las
// manchas volverían a coincidir con las celdas y el paisaje se vería cuadriculado.
const LATTICE = 3

const BIOMES = {
  dune: { fill: P.dune, hi: P.duneHi, lo: P.oxideLo },
  basalt: { fill: P.basalt, hi: P.basaltHi, lo: '#3D2A24' },
  ice: { fill: P.ice, hi: P.iceHi, lo: '#5D7F8B' },
  oxide: { fill: P.oxide, hi: P.regolith, lo: P.oxideLo },
}

/**
 * Qué bioma toca en un punto de la retícula.
 *
 * Sesgado por el anillo, que es lo que cumple la promesa de que «el material informa»: las
 * dunas blandas caen cerca del centro y el basalto duro lejos, así que el paisaje ya dice
 * por dónde se empuja barato antes de leer un número. El sesgo es de grano grueso a
 * propósito — la dificultad exacta de *una* celda la dice su asentamiento, no el suelo.
 */
function biomeAt(latX, latY, origin) {
  const cellX = latX * LATTICE
  const cellY = latY * LATTICE
  const ring = Math.max(Math.abs(cellX - origin.x), Math.abs(cellY - origin.y))
  const pick = h01(latX, latY, 3)

  if (pick < 0.11) return 'ice'
  if (ring < 6) return pick < 0.52 ? 'dune' : pick < 0.7 ? 'oxide' : null
  if (ring > 13) return pick < 0.46 ? 'basalt' : pick < 0.64 ? 'oxide' : null
  return pick < 0.3 ? 'dune' : pick < 0.52 ? 'basalt' : pick < 0.68 ? 'oxide' : null
}

/** El terreno de una celda (`'dune'`, `'basalt'`, `'ice'`, `'oxide'` o `null`): el del punto de la
 * retícula que le cae más cerca, que es el que se ve pintado. */
export const biomeOfCell = (x, y, origin) => (
  biomeAt(Math.round(x / LATTICE), Math.round(y / LATTICE), origin))

function paintBiomes(ctx, originCellX, originCellY, cells, origin) {
  const px = (cx) => (cx - originCellX) * BASE
  const py = (cy) => (cy - originCellY) * BASE

  // Margen de dos retículas para que entren las manchas de los vecinos: sin él se vería
  // la costura del chunk, que es justo el canto recto que queremos evitar.
  const first = Math.floor((originCellX - LATTICE * 2) / LATTICE)
  const last = Math.ceil((originCellX + cells + LATTICE * 2) / LATTICE)
  const top = Math.floor((originCellY - LATTICE * 2) / LATTICE)
  const bottom = Math.ceil((originCellY + cells + LATTICE * 2) / LATTICE)

  for (let latX = first; latX <= last; latX++) {
    for (let latY = top; latY <= bottom; latY++) {
      const kind = biomeAt(latX, latY, origin)
      if (!kind) continue
      const pal = BIOMES[kind]
      const jx = (h01(latX, latY, 11) - 0.5) * LATTICE * 1.1
      const jy = (h01(latX, latY, 12) - 0.5) * LATTICE * 1.1
      const cx = px(latX * LATTICE + jx)
      const cy = py(latY * LATTICE + jy)
      const r = BASE * (1.5 + h01(latX, latY, 13) * 1.5)
      const seed = h01(latX, latY, 14) * 20

      // Sombra desplazada, mancha, y reborde claro arriba-izquierda: el volumen sale de
      // repetir la misma dirección de luz en todo, incluido el suelo.
      ctx.save()
      ctx.globalAlpha = 0.5
      ctx.translate(BASE * 0.07, BASE * 0.09)
      blobPath(ctx, cx, cy, r * 1.02, seed + 0.4, 0.3)
      ctx.fillStyle = pal.lo
      ctx.fill()
      ctx.restore()

      blobPath(ctx, cx, cy, r, seed, 0.3)
      ctx.fillStyle = pal.fill
      ctx.fill()

      ctx.save()
      blobPath(ctx, cx, cy, r, seed, 0.3)
      ctx.clip()
      blobPath(ctx, cx - r * 0.16, cy - r * 0.2, r * 0.86, seed + 1.9, 0.34)
      ctx.globalAlpha = 0.45
      ctx.fillStyle = pal.hi
      ctx.fill()
      ctx.restore()
    }
  }
}

/* ─────────────────────────────── cráteres y props ─────────────────────────────── */

const CRATER_LATTICE = 7

function paintCraters(ctx, originCellX, originCellY, cells) {
  const first = Math.floor((originCellX - CRATER_LATTICE) / CRATER_LATTICE)
  const last = Math.ceil((originCellX + cells + CRATER_LATTICE) / CRATER_LATTICE)
  const top = Math.floor((originCellY - CRATER_LATTICE) / CRATER_LATTICE)
  const bottom = Math.ceil((originCellY + cells + CRATER_LATTICE) / CRATER_LATTICE)

  for (let i = first; i <= last; i++) {
    for (let j = top; j <= bottom; j++) {
      if (h01(i, j, 21) > 0.2) continue
      const cx = ((i * CRATER_LATTICE + (h01(i, j, 22) - 0.5) * 4) - originCellX) * BASE
      const cy = ((j * CRATER_LATTICE + (h01(i, j, 23) - 0.5) * 4) - originCellY) * BASE
      const r = BASE * (0.7 + h01(i, j, 24) * 0.75)
      const seed = h01(i, j, 25) * 20

      blobPath(ctx, cx, cy, r, seed, 0.18)
      ctx.fillStyle = P.oxideLo
      ctx.fill()
      blobPath(ctx, cx, cy, r * 0.7, seed + 1, 0.2)
      ctx.fillStyle = '#6B3A24'
      ctx.fill()
      blobPath(ctx, cx - r * 0.1, cy - r * 0.16, r * 1.04, seed + 2, 0.18)
      ctx.strokeStyle = 'rgba(244,214,170,.26)'
      ctx.lineWidth = BASE * 0.055
      ctx.stroke()
    }
  }
}

function rock(ctx, cx, cy, r) {
  contactShadow(ctx, cx, cy + r * 0.5, r * 1.15, r * 0.4)
  poly(ctx, [
    [cx - r, cy + r * 0.45], [cx - r * 0.5, cy - r * 0.7],
    [cx + r * 0.35, cy - r * 0.55], [cx + r, cy + r * 0.45],
  ])
  ctx.fillStyle = P.basaltHi
  ctx.fill()
  ink(ctx, 2.4)
  poly(ctx, [[cx - r * 0.5, cy - r * 0.7], [cx + r * 0.35, cy - r * 0.55], [cx - r * 0.1, cy - r * 0.05]])
  ctx.fillStyle = '#9D7462'
  ctx.fill()
}

function scrub(ctx, cx, cy, r) {
  contactShadow(ctx, cx, cy + r * 0.4, r, r * 0.3)
  ctx.strokeStyle = '#5D4A2C'
  ctx.lineWidth = 2.6
  ctx.lineCap = 'round'
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i - 2) * 0.42
    ctx.beginPath()
    ctx.moveTo(cx, cy + r * 0.35)
    ctx.lineTo(cx + Math.cos(a) * r, cy + r * 0.35 + Math.sin(a) * r * 1.05)
    ctx.stroke()
  }
}

/**
 * Rocas y matojos sembrados por celda.
 *
 * Van dentro del chunk cacheado aunque la celda acabe siendo de alguien: una roca debajo
 * del verde de una parcela terraformada se ve bien y ahorra invalidar el chunk cada vez
 * que cambia un dueño en el mapa.
 */
function paintProps(ctx, originCellX, originCellY, cells) {
  for (let dx = -1; dx <= cells; dx++) {
    for (let dy = -1; dy <= cells; dy++) {
      const x = originCellX + dx
      const y = originCellY + dy
      const count = h01(x, y, 41) > 0.5 ? 3 : h01(x, y, 42) > 0.28 ? 2 : 1
      for (let i = 0; i < count; i++) {
        const px = dx * BASE + BASE * 0.14 + h01(x, y, 60 + i) * BASE * 0.72
        const py = dy * BASE + BASE * 0.18 + h01(x, y, 80 + i) * BASE * 0.66
        // Se deja libre el centro de la celda: ahí va el asentamiento o el edificio.
        if (Math.abs(px - (dx + 0.5) * BASE) < BASE * 0.34
          && Math.abs(py - (dy + 0.5) * BASE) < BASE * 0.3) continue
        const kind = h01(x, y, 100 + i)
        if (kind > 0.62) scrub(ctx, px, py, BASE * (0.08 + h01(x, y, 120 + i) * 0.06))
        else rock(ctx, px, py, BASE * (0.06 + h01(x, y, 140 + i) * 0.09))
      }
    }
  }
}

/* ─────────────────────────────── la infestación ─────────────────────────────── */

/**
 * La paleta de lo que los bichos dejan en el suelo. Oscura, cálida y de bajo contraste: es
 * suelo, no un objeto, y tiene que quedar por debajo de todo lo accionable.
 */
const ROT = {
  chew: '#6E3E26',
  tunnel: '#4A2818',
  // El negro de los bichos (`game/muralla/colores.js`).
  shell: '#2b272e',
  bone: '#C6B48E',
  spore: '#8A6A3C',
}

/**
 * Los rastros de la plaga, horneados en el terreno.
 *
 * **Esta es la capa de infestación más rentable que tiene el juego, y no cuesta nada.** Va dentro
 * del chunk cacheado — que se pinta una vez y se guarda para siempre, porque el planeta no cambia
 * — así que el suelo libre se ve tomado sin gastar ni un sprite por fotograma. Todo lo que se
 * mueve va aparte, en `render/swarm.js`, y con presupuesto; esto es lo que está debajo.
 *
 * Y tiene un efecto de diseño que sale de regalo: la terraformación se pinta **encima** con un
 * lavado opaco, así que conquistar una celda se ve literalmente como limpiarla. Ganar terreno
 * deja de ser un cambio de color y pasa a ser borrar los túneles.
 *
 * La densidad sale del anillo, igual que la defensa de la celda: cerca del Núcleo el suelo está
 * casi limpio y a doce anillos está devorado. Eso hace que el mapa avise de la dificultad con el
 * suelo, que es la ley V, y sin tocar un número.
 *
 * ### Los túneles conectan de verdad
 *
 * Cada celda elige dos de los **puntos medios de sus cuatro lados** y traza una curva entre
 * ellos. Los puntos medios son compartidos con las vecinas, así que cuando dos celdas contiguas
 * eligen su lado común los túneles empalman y aparece una red que cruza varias casillas. Es el
 * mismo truco que el resto del paisaje: nada se alinea con la rejilla porque nada la conoce, pero
 * la continuidad sale sola.
 */
function paintInfestation(ctx, originCellX, originCellY, cells, origin) {
  const SIDES = [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]]

  ctx.save()
  for (let dx = -1; dx <= cells; dx++) {
    for (let dy = -1; dy <= cells; dy++) {
      const x = originCellX + dx
      const y = originCellY + dy
      const ring = cellRing(x, y, origin)
      // El Núcleo y su primer anillo se quedan limpios: es donde aterriza todo el mundo y el
      // suelo de partida no puede leerse como territorio enemigo.
      if (ring < 2) continue
      const density = Math.min(1, (ring - 1) / 12) * (0.45 + h01(x, y, 701) * 0.55)
      const ox = dx * BASE
      const oy = dy * BASE

      // ── la red de túneles ──
      if (h01(x, y, 702) < 0.28 + density * 0.5) {
        const a = SIDES[Math.floor(h01(x, y, 703) * 4) % 4]
        const b = SIDES[(Math.floor(h01(x, y, 703) * 4) + 1 + Math.floor(h01(x, y, 704) * 3)) % 4]
        const jx = ox + BASE * (0.35 + h01(x, y, 705) * 0.3)
        const jy = oy + BASE * (0.35 + h01(x, y, 706) * 0.3)
        ctx.globalAlpha = 0.2 + density * 0.3
        ctx.strokeStyle = ROT.tunnel
        ctx.lineWidth = BASE * (0.05 + density * 0.05)
        ctx.lineCap = 'round'
        ctx.beginPath()
        ctx.moveTo(ox + a[0] * BASE, oy + a[1] * BASE)
        ctx.quadraticCurveTo(jx, jy, ox + b[0] * BASE, oy + b[1] * BASE)
        ctx.stroke()
        // Reborde claro arriba-izquierda: el túnel es un surco, y un surco tiene labio.
        ctx.globalAlpha = 0.14 + density * 0.12
        ctx.strokeStyle = P.duneHi
        ctx.lineWidth = BASE * 0.016
        ctx.beginPath()
        ctx.moveTo(ox + a[0] * BASE - BASE * 0.02, oy + a[1] * BASE - BASE * 0.03)
        ctx.quadraticCurveTo(jx - BASE * 0.02, jy - BASE * 0.03,
          ox + b[0] * BASE - BASE * 0.02, oy + b[1] * BASE - BASE * 0.03)
        ctx.stroke()
      }

      // ── suelo masticado ──
      const chews = Math.floor(density * 3 + h01(x, y, 707))
      for (let i = 0; i < chews; i++) {
        ctx.globalAlpha = 0.1 + density * 0.16
        ctx.fillStyle = ROT.chew
        blobPath(ctx, ox + h01(x, y, 710 + i) * BASE, oy + h01(x, y, 720 + i) * BASE,
          BASE * (0.14 + h01(x, y, 730 + i) * 0.2), h01(x, y, 740 + i) * 20, 0.42)
        ctx.fill()
      }

      // ── cascarones y huesos ──
      const shells = Math.floor(density * 3.2)
      for (let i = 0; i < shells; i++) {
        const sx = ox + BASE * (0.1 + h01(x, y, 750 + i) * 0.8)
        const sy = oy + BASE * (0.1 + h01(x, y, 760 + i) * 0.8)
        const r = BASE * (0.03 + h01(x, y, 770 + i) * 0.035)
        ctx.globalAlpha = 0.55
        ctx.fillStyle = ROT.shell
        ctx.beginPath()
        ctx.ellipse(sx, sy, r, r * 0.6, h01(x, y, 780 + i) * 3, 0, Math.PI * 2)
        ctx.fill()
        // El interior del caparazón, a contraluz: es lo que lo lee como vacío y no como piedra.
        ctx.globalAlpha = 0.3
        ctx.fillStyle = P.duneHi
        ctx.beginPath()
        ctx.ellipse(sx - r * 0.2, sy - r * 0.2, r * 0.5, r * 0.3, h01(x, y, 780 + i) * 3, 0, Math.PI * 2)
        ctx.fill()
      }
      if (h01(x, y, 790) > 0.93 - density * 0.13) {
        const bx = ox + BASE * (0.2 + h01(x, y, 791) * 0.6)
        const by = oy + BASE * (0.2 + h01(x, y, 792) * 0.6)
        ctx.globalAlpha = 0.5
        ctx.strokeStyle = ROT.bone
        ctx.lineWidth = BASE * 0.022
        ctx.lineCap = 'round'
        ctx.beginPath()
        for (let i = 0; i < 4; i++) {
          const a = h01(x, y, 793 + i) * Math.PI
          ctx.moveTo(bx, by)
          ctx.lineTo(bx + Math.cos(a) * BASE * 0.09, by + Math.sin(a) * BASE * 0.06)
        }
        ctx.stroke()
      }

      // ── esporas: puntos claros agrupados, lo único que brilla un poco ──
      if (density > 0.35 && h01(x, y, 800) > 0.62) {
        const cx = ox + BASE * (0.2 + h01(x, y, 801) * 0.6)
        const cy = oy + BASE * (0.2 + h01(x, y, 802) * 0.6)
        ctx.globalAlpha = 0.3
        ctx.fillStyle = ROT.spore
        ctx.beginPath()
        for (let i = 0; i < 7; i++) {
          const px = cx + (h01(x, y, 810 + i) - 0.5) * BASE * 0.26
          const py = cy + (h01(x, y, 820 + i) - 0.5) * BASE * 0.22
          ctx.moveTo(px, py)
          ctx.arc(px, py, BASE * 0.012, 0, Math.PI * 2)
        }
        ctx.fill()
      }
    }
  }
  ctx.restore()
}

/* ─────────────────────────────── el chunk ─────────────────────────────── */

/**
 * Pinta un chunk completo del planeta a resolución base.
 *
 * Sin dueños, sin edificios, sin niebla: solo el planeta, que no cambia nunca. Por eso se
 * puede cachear para siempre y escalar al zoom que toque.
 *
 * Los rastros de la plaga entran aquí y no en la capa viva, aunque hablen de los bichos: dónde
 * hay túneles y cascarones depende solo de las coordenadas, así que es planeta. Ver
 * `paintInfestation`.
 */
export function paintChunk(chunkX, chunkY, origin) {
  const size = CHUNK * BASE
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  const originCellX = chunkX * CHUNK
  const originCellY = chunkY * CHUNK

  ctx.fillStyle = P.regolith
  ctx.fillRect(0, 0, size, size)

  // Grano: manchas suaves, no ruido por píxel. El regolito plano lee como relleno de
  // celda, que es exactamente lo que estamos quitando.
  for (let i = 0; i < 90; i++) {
    const a = h01(chunkX * 31 + i, chunkY, 7)
    const b = h01(chunkX, chunkY * 31 + i, 9)
    const c = h01(chunkX + i, chunkY + i, 17)
    ctx.globalAlpha = 0.04 + c * 0.07
    ctx.fillStyle = c > 0.5 ? P.dune : P.oxideLo
    blobPath(ctx, a * size, b * size, BASE * (0.3 + c * 0.85), i * 0.13, 0.4)
    ctx.fill()
  }
  ctx.globalAlpha = 1

  paintBiomes(ctx, originCellX, originCellY, CHUNK, origin)
  paintCanyon(ctx, originCellX, originCellY, CHUNK)
  paintCraters(ctx, originCellX, originCellY, CHUNK)
  // La infestación va debajo de las rocas y los matojos: los túneles y el suelo masticado son
  // terreno, así que una roca encima está bien y una roca debajo se ve flotando.
  paintInfestation(ctx, originCellX, originCellY, CHUNK, origin)
  paintProps(ctx, originCellX, originCellY, CHUNK)

  return canvas
}

/* ─────────────────────────────── la colonia, en vivo ─────────────────────────────── */

/**
 * El suelo de la colonia: **un prado, no un mosaico de parcelas**.
 *
 * ### Qué estaba mal
 *
 * La versión anterior pintaba cada celda por su cuenta: un lavado radial, una mancha con su
 * propio contorno y su propio puñado de puntos verdes, más una explanada con estacas y cuerda en
 * las vacías. Cada pieza era correcta y el conjunto era una **cuadrícula**, porque toda la
 * variación estaba anclada a la celda: cada casilla tenía su borde, su centro y su reparto de
 * detalle, así que el ojo reconstruía la rejilla que la ley II se había molestado en quitar del
 * paisaje de fuera.
 *
 * ### Cómo se arregla
 *
 * Separando dos cosas que antes iban juntas:
 *
 * 1. **Qué es colonia** — eso sí es por celdas, y no hay nada orgánico que hacer con ello: el
 *    recinto es un polígono de casillas y su borde es la muralla. Así que se recorta a la unión
 *    de los rectángulos de las celdas propias y el relleno base es **un solo `fillRect`**. Sin
 *    bordes interiores no hay mosaico, y el borde exterior lo tapa la piedra.
 * 2. **Cómo se ve** — eso va en retículas **ancladas al mundo**, con su propia separación, que
 *    no sabe nada de dónde caen las celdas. Es exactamente lo que hace `paintBiomes` con los
 *    biomas de fuera, y por eso el interior y el exterior se leen como el mismo planeta.
 *
 * El recorte hace las dos cosas a la vez: deja que las manchas y las matas se salgan de su celda
 * — que es lo que rompe la rejilla — y las corta limpiamente en el límite del recinto, donde
 * hay un muro encima que esconde el corte.
 *
 * ### La etapa de terraformación sigue viva, y se lee mejor
 *
 * La etapa (la manda el servidor) no se ha tirado. Lo que cambió es **cómo** se muestra: antes era el color del
 * relleno de la celda, que es un canal con bordes duros, y ahora es la **densidad de las matas**.
 * Una celda recién tomada tiene hierba rala y el corazón de una ciudad madura está tupido de
 * arbustos y flores, y entre las dos hay un degradado sin una sola línea recta, porque lo que
 * cambia es cuántas marcas pequeñas hay y no de qué color está pintado el suelo.
 */

/**
 * Las tres retículas del prado, de gruesa a fina, en celdas.
 *
 * Tres y no una, y es lo que separa un prado de una alfombra. Con una sola escala de manchas el
 * interior salía **plano**: la variación existía pero toda al mismo tamaño, así que el ojo la
 * promediaba y veía un plano verde. Tres escalas encajadas — nubarrón, mancha y mata — es lo que
 * hace que haya algo que mirar de cerca y algo distinto que mirar de lejos.
 */
const CLOUD_LATTICE = 3.2
const TURF_LATTICE = 1.15
const TUFT_LATTICE = 0.26
/** Cuánto se pasa el relleno del borde de su celda, para que no queden costuras de un píxel. */
const BLEED = 0.02

/**
 * El verde de la colonia.
 *
 * **Desaturado y por debajo de los edificios en valor.** La primera versión iba en un verde
 * césped brillante y rompía la jerarquía que sostiene todo el mapa: el paisaje tiene que quedar
 * *debajo* de lo accionable, también en valor, o el suelo se lleva el ojo y los edificios pasan a
 * ser manchas sobre un fondo que brilla más que ellas.
 */
const TURF = {
  // El mismo en toda la colonia: dentro del muro hay aire y agua, así que no hay razón para que
  // una casilla sea más verde que su vecina.
  base: '#456F41',
  cloudLo: '#395E38',
  cloudHi: '#527E48',
  low: '#33552F',
  high: '#628F4E',
  // Calvas de tierra. Son lo que impide que el prado se lea como un fieltro: un verde
  // perfectamente uniforme no es más orgánico que una cuadrícula, solo más plano.
  bare: '#7E6E4A',
  blade: '#2E4F2A',
  bladeHi: '#6FA354',
  bloom: '#E8D06A',
  water: P.water,
}

/** Cuántas briznas de cada punto de retícula sobreviven, por etapa. De 1 (explanada) a 4 (verde). */
const TUFT_DENSITY = [0, 0.28, 0.55, 0.8, 0.97]

/**
 * Pinta el suelo de todas las celdas de colonia visibles, de una vez.
 *
 * `stages` es el mapa de `clave -> etapa` que ya construye quien dibuja, así que aquí no hay que
 * volver a preguntar de quién es cada celda. Y da igual de quién sea: la hierba es hierba, y lo
 * que distingue una colonia de otra es el color de su muralla.
 */
export function paintColonyGround(ctx, stages, tile) {
  if (stages.size === 0) return

  // Las coordenadas de celda se sacan una vez y se reusan en las cuatro pasadas: partir la clave
  // por la coma es lo único de aquí que se hacía cuatro veces por celda y por fotograma.
  const cells = []
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  stages.forEach((stage, key) => {
    const comma = key.indexOf(',')
    const x = Number(key.slice(0, comma))
    const y = Number(key.slice(comma + 1))
    cells.push(x, y, stage)
    if (x < minX) minX = x
    if (y < minY) minY = y
    if (x > maxX) maxX = x
    if (y > maxY) maxY = y
  })

  ctx.save()

  // ── el recorte: la unión de los rectángulos de las celdas ──
  // Un `rect` por celda en un solo trazado. Es la operación más barata que hay y define la forma
  // exacta del recinto, que es lo que las manchas de después necesitan para poder desbordarse
  // sin ensuciar el desierto.
  ctx.beginPath()
  for (let i = 0; i < cells.length; i += 3) {
    ctx.rect(
      (cells[i] - BLEED) * tile, (cells[i + 1] - BLEED) * tile,
      tile * (1 + BLEED * 2), tile * (1 + BLEED * 2),
    )
  }
  ctx.clip()

  // ── pasada 1: el prado, de un tirón ──
  ctx.fillStyle = TURF.base
  ctx.fillRect(minX * tile, minY * tile, (maxX - minX + 1) * tile, (maxY - minY + 1) * tile)

  // ── pasada 2: los nubarrones ──
  // La escala grande. Manchas de dos a cinco celdas y muy poco contraste: no se ven de una en
  // una, y sin ellas el prado es un plano.
  const cloudFrom = Math.floor((minX - CLOUD_LATTICE) / CLOUD_LATTICE)
  const cloudTo = Math.ceil((maxX + CLOUD_LATTICE) / CLOUD_LATTICE)
  const cloudTop = Math.floor((minY - CLOUD_LATTICE) / CLOUD_LATTICE)
  const cloudEnd = Math.ceil((maxY + CLOUD_LATTICE) / CLOUD_LATTICE)
  ctx.globalAlpha = 0.55
  for (let latX = cloudFrom; latX <= cloudTo; latX++) {
    for (let latY = cloudTop; latY <= cloudEnd; latY++) {
      const jx = latX * CLOUD_LATTICE + (h01(latX, latY, 801) - 0.5) * CLOUD_LATTICE
      const jy = latY * CLOUD_LATTICE + (h01(latX, latY, 802) - 0.5) * CLOUD_LATTICE
      const r = tile * (1.1 + h01(latX, latY, 803) * 1.5)
      ctx.fillStyle = h01(latX, latY, 804) > 0.5 ? TURF.cloudHi : TURF.cloudLo
      blobPath(ctx, jx * tile, jy * tile, r, h01(latX, latY, 805) * 20, 0.34, 22)
      ctx.fill()
    }
  }
  ctx.globalAlpha = 1

  // ── pasada 3: el tono, en retícula de mundo ──
  // De aquí sale que el prado no sea un fieltro. Las manchas miden más de una celda y están
  // desplazadas por hash, así que ni empiezan ni acaban donde empieza o acaba una casilla.
  const first = Math.floor((minX - TURF_LATTICE) / TURF_LATTICE)
  const last = Math.ceil((maxX + TURF_LATTICE) / TURF_LATTICE)
  const top = Math.floor((minY - TURF_LATTICE) / TURF_LATTICE)
  const bottom = Math.ceil((maxY + TURF_LATTICE) / TURF_LATTICE)
  for (let latX = first; latX <= last; latX++) {
    for (let latY = top; latY <= bottom; latY++) {
      const pick = h01(latX, latY, 811)
      const jx = latX * TURF_LATTICE + (h01(latX, latY, 812) - 0.5) * TURF_LATTICE * 1.2
      const jy = latY * TURF_LATTICE + (h01(latX, latY, 813) - 0.5) * TURF_LATTICE * 1.2
      const r = tile * (0.34 + h01(latX, latY, 814) * 0.5)
      const seed = h01(latX, latY, 815) * 20

      // Una de cada cinco es calva de tierra, y son las que más trabajan: el ojo necesita algo
      // que **no** sea verde para creerse que el verde es hierba y no pintura.
      ctx.globalAlpha = pick < 0.8 ? 0.42 : 0.5
      ctx.fillStyle = pick < 0.4 ? TURF.low : pick < 0.8 ? TURF.high : TURF.bare
      blobPath(ctx, jx * tile, jy * tile, r, seed, 0.36, 18)
      ctx.fill()
    }
  }
  ctx.globalAlpha = 1

  // ── pasada 4: la hierba, en retícula fina y con la densidad de la etapa ──
  //
  // **Una brizna por punto de retícula, no una mata de tres hojas.** La primera versión ponía
  // tres hojas abriéndose desde el mismo punto, y a tamaño de celda eso no se lee como hierba: se
  // lee como una marca con forma de «V» — y encima se confundía con los galones que marcan el
  // nivel de un edificio, que son literalmente «Λ». Miles de rayitas cortas e inclinadas cada una
  // por su lado sí se leen como hierba, y de paso cuestan un tercio: una operación de trazado por
  // marca en vez de tres.
  //
  // Y todas van a **un solo trazado por color**, dos `stroke()` en total. Sueltas serían miles de
  // llamadas por fotograma con una ciudad crecida.
  const dark = []
  const light = []
  const bushes = []
  const blooms = []
  for (let i = 0; i < cells.length; i += 3) {
    const x = cells[i]
    const y = cells[i + 1]
    const stage = cells[i + 2]
    const density = TUFT_DENSITY[stage] ?? 0
    if (density <= 0) continue
    // Los índices de retícula son **globales**, no relativos a la celda: es lo que hace que dos
    // celdas vecinas no repartan su hierba de la misma manera.
    const fromX = Math.ceil(x / TUFT_LATTICE)
    const toX = Math.floor((x + 1) / TUFT_LATTICE)
    const fromY = Math.ceil(y / TUFT_LATTICE)
    const toY = Math.floor((y + 1) / TUFT_LATTICE)
    for (let latX = fromX; latX <= toX; latX++) {
      for (let latY = fromY; latY <= toY; latY++) {
        const pick = h01(latX, latY, 821)
        if (pick > density) continue
        const px = (latX * TUFT_LATTICE + (h01(latX, latY, 822) - 0.5) * TUFT_LATTICE) * tile
        const py = (latY * TUFT_LATTICE + (h01(latX, latY, 823) - 0.5) * TUFT_LATTICE) * tile
        const tall = h01(latX, latY, 824)

        // Matojos: uno de cada veinte y solo en suelo maduro. Son los que dan escala a la
        // hierba - sin nada más grande al lado, mil rayas iguales vuelven a ser un fieltro.
        if (stage >= 3 && tall > 0.95) {
          bushes.push(px, py, tile * (0.035 + h01(latX, latY, 826) * 0.03))
          continue
        }

        const h = tile * (0.03 + tall * 0.045)
        // Inclinación propia, de −30° a +30°: es lo que hace que sea hierba y no una trama.
        const lean = (h01(latX, latY, 825) - 0.5) * 1.05
        const into = tall > 0.6 ? light : dark
        into.push(px, py, px + Math.sin(lean) * h, py - Math.cos(lean) * h)

        // Flores: solo en lo más maduro, y contadas. Es el premio de la partida, no un patrón.
        if (stage === 4 && tall > 0.9) blooms.push(px, py - h)
      }
    }
  }

  const blades = (list, colour, width) => {
    if (list.length === 0) return
    ctx.strokeStyle = colour
    ctx.lineWidth = Math.max(1, tile * width)
    ctx.lineCap = 'round'
    ctx.beginPath()
    for (let i = 0; i < list.length; i += 4) {
      ctx.moveTo(list[i], list[i + 1])
      ctx.lineTo(list[i + 2], list[i + 3])
    }
    ctx.stroke()
  }
  blades(dark, TURF.blade, 0.013)
  blades(light, TURF.bladeHi, 0.012)

  // Los matojos van encima de la hierba, que es donde arraigan.
  if (bushes.length) {
    for (let i = 0; i < bushes.length; i += 3) {
      ctx.fillStyle = TURF.blade
      blobPath(ctx, bushes[i], bushes[i + 1], bushes[i + 2], bushes[i] + bushes[i + 1], 0.34, 12)
      ctx.fill()
      ctx.globalAlpha = 0.55
      ctx.fillStyle = TURF.high
      blobPath(ctx, bushes[i] - bushes[i + 2] * 0.2, bushes[i + 1] - bushes[i + 2] * 0.28,
        bushes[i + 2] * 0.62, bushes[i] * 1.7, 0.36, 12)
      ctx.fill()
      ctx.globalAlpha = 1
    }
  }

  if (blooms.length) {
    ctx.fillStyle = TURF.bloom
    ctx.beginPath()
    for (let i = 0; i < blooms.length; i += 2) {
      ctx.moveTo(blooms[i], blooms[i + 1])
      ctx.arc(blooms[i], blooms[i + 1], tile * 0.014, 0, Math.PI * 2)
    }
    ctx.fill()
  }

  // ── pasada 5: charcas, solo en lo más verde y raras ──
  for (let i = 0; i < cells.length; i += 3) {
    const x = cells[i]
    const y = cells[i + 1]
    if (cells[i + 2] < 4 || h01(x, y, 831) < 0.82) continue
    const wx = (x + 0.2 + h01(x, y, 832) * 0.6) * tile
    const wy = (y + 0.2 + h01(x, y, 833) * 0.6) * tile
    blobPath(ctx, wx, wy, tile * 0.17, h01(x, y, 834) * 20, 0.26, 24)
    ctx.fillStyle = TURF.water
    ctx.fill()
    ink(ctx, Math.max(1.4, tile * 0.02))
    ctx.globalAlpha = 0.5
    blobPath(ctx, wx - tile * 0.04, wy - tile * 0.03, tile * 0.08, 1.1, 0.2, 16)
    ctx.fillStyle = '#7FC4D4'
    ctx.fill()
    ctx.globalAlpha = 1
  }

  ctx.restore()
}

/**
 * Sendas de tierra dentro del recinto.
 *
 * ### Por qué no salen todas del Núcleo
 *
 * La primera versión trazaba una senda del Núcleo a **cada** celda construida. Con una colonia
 * pequeña pasaba desapercibido y con una grande era un desastre de otro tipo: ciento veinte
 * curvas convergiendo en un punto es un **girasol**, y encima el prado quedaba cortado en gajos.
 * El problema de fondo era el mismo que tenían las escuadras a las que sustituyó — la forma del
 * dibujo la decidía un detalle de implementación y no cómo es una red de caminos.
 *
 * Ahora es un **árbol que crece hacia el centro**: cada celda construida se une a la vecina
 * construida que esté más cerca del Núcleo, y solo a ella. Los tramos son de una casilla, se
 * apoyan unos en otros y confluyen al acercarse, así que salen troncos anchos donde pasa mucha
 * gente y ramas finas en el borde. Es lo que hace una red de caminos de verdad, y sale de
 * ocho comparaciones por celda.
 *
 * Los tramos van curvados y con la panza al lado que dice su hash, para que dos tramos seguidos
 * no formen una línea recta: sigue siendo la rejilla lo que decide *qué* se conecta, y no se ve
 * en absoluto en *cómo* se dibuja.
 */
/**
 * **La rampa de una cochera**: el hormigón que la une a su taller.
 *
 * `links` es una lista plana `[gx, gy, tx, ty, …]` con **una entrada por cochera**: la que va a su
 * taller, el que tiene apuntado en `attached_to`.
 *
 * Existe porque la regla es invisible sin ella. Una cochera es parte de **un** taller, y eso no se
 * puede deducir mirando dos edificios que comparten frontera: un jugador puso seis cocheras
 * alrededor de un Trípode y no tenía forma de saber cuáles contaban. La rampa lo dice sin una
 * palabra — dos cosas unidas por hormigón trabajan juntas.
 *
 * Y por eso es una y no una por vecino. Mientras la pertenencia se deducía de la adyacencia, una
 * cochera en la esquina entre dos talleres se dibujaba unida a los dos, que era exactamente lo que
 * el servidor hacía mal: cobrarla una vez y contarla dos.
 *
 * Y va en hormigón y no en tierra pisada, a diferencia de las sendas: una senda es prado desgastado
 * de pasar por encima, y esto es **obra civil**. Con las huellas de rodadura encima, que es lo que
 * dice que por aquí entran y salen máquinas.
 */
export function paintAprons(ctx, links, tile) {
  if (links.length === 0) return
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  const run = (width, colour, alpha, dash) => {
    ctx.globalAlpha = alpha
    ctx.strokeStyle = colour
    ctx.lineWidth = width
    if (dash) ctx.setLineDash(dash)
    ctx.beginPath()
    for (let i = 0; i < links.length; i += 4) {
      ctx.moveTo((links[i] + 0.5) * tile, (links[i + 1] + 0.58) * tile)
      ctx.lineTo((links[i + 2] + 0.5) * tile, (links[i + 3] + 0.58) * tile)
    }
    ctx.stroke()
    if (dash) ctx.setLineDash([])
  }

  // Tres pasadas: el borde sucio, la losa y las dos huellas. Las huellas van en una sola línea de
  // trazos por el eje y no en dos paralelas — a tamaño de celda, dos huellas de un píxel se ven como
  // una sola sucia, y una discontinua se lee mejor como rodadura.
  run(tile * 0.23, 'rgba(40, 32, 26, .3)', 1, null)
  run(tile * 0.19, '#9C958A', 0.8, null)
  run(tile * 0.04, 'rgba(52, 44, 36, .5)', 1, [tile * 0.07, tile * 0.06])
  ctx.globalAlpha = 1
  ctx.restore()
}


export function paintPaths(ctx, hub, cells, tile) {
  if (!hub || cells.length === 0) return

  // Lo que puede sostener un tramo: las celdas construidas y el propio Núcleo.
  const built = new Set(cells.map(({ x, y }) => `${x},${y}`))
  built.add(`${hub.x},${hub.y}`)
  const toHub = (x, y) => Math.max(Math.abs(x - hub.x), Math.abs(y - hub.y))

  // Un tramo por celda: hacia la vecina construida más cercana al centro. Si no hay ninguna más
  // cerca, la celda es un cabo suelto y no dibuja nada — pasa en una colonia partida en dos, y
  // dibujar un camino que no llega a ningún sitio sería mentir sobre la forma de la ciudad.
  //
  // **El empate lo rompe el hash, y esa línea es la que hace que la red sea una red.** Cogiendo
  // siempre la primera candidata, todas las celdas elegían la misma dirección relativa y el
  // resultado era una trama de diagonales paralelas: una regla codiciosa sobre una rejilla
  // regular da un patrón regular, y da igual lo curvado que se dibuje después. Con el desempate
  // al azar estable, la misma regla serpentea y confluye como confluye un camino.
  const legs = []
  const near = []
  cells.forEach(({ x, y }) => {
    near.length = 0
    let bestD = toHub(x, y)
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        if (!dx && !dy) continue
        const nx = x + dx
        const ny = y + dy
        if (!built.has(`${nx},${ny}`)) continue
        const d = toHub(nx, ny)
        if (d > bestD) continue
        if (d < bestD) { bestD = d; near.length = 0 }
        near.push(nx, ny)
      }
    }
    if (near.length === 0) return
    const pick = Math.floor(h01(x, y, 842) * (near.length / 2)) * 2
    legs.push(x, y, near[pick], near[pick + 1])
  })

  const run = (width, colour) => {
    ctx.strokeStyle = colour
    ctx.lineWidth = width
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.beginPath()
    for (let i = 0; i < legs.length; i += 4) {
      const ax = (legs[i] + 0.5) * tile
      const ay = (legs[i + 1] + 0.5) * tile
      const bx = (legs[i + 2] + 0.5) * tile
      const by = (legs[i + 3] + 0.5) * tile
      // La panza va perpendicular al tramo y con el signo del hash de su celda: dos tramos
      // seguidos no se curvan hacia el mismo lado, y eso es lo que los saca de la línea recta.
      const bend = (h01(legs[i], legs[i + 1], 841) - 0.5) * 0.34
      ctx.moveTo(ax, ay)
      ctx.quadraticCurveTo(
        (ax + bx) / 2 - (by - ay) * bend,
        (ay + by) / 2 + (bx - ax) * bend,
        bx, by,
      )
    }
    ctx.stroke()
  }

  // Dos pasadas: la sombra del surco y la tierra pisada encima. Y con poca opacidad, que es lo
  // que las deja en su sitio: un camino aquí es **prado desgastado de pisarlo**, no una carretera
  // pintada encima. Con más contraste, la red se convertía en el dibujo principal del interior y
  // volvíamos a tener una trama por encima de la hierba en vez de hierba con caminos.
  ctx.globalAlpha = 0.42
  run(tile * 0.15, '#8A7454')
  run(tile * 0.1, P.path)
  ctx.globalAlpha = 1

  // La explanada del centro: donde confluye todo, el suelo está pelado.
  blobPath(ctx, (hub.x + 0.5) * tile, (hub.y + 0.5) * tile, tile * 0.34, 2.7, 0.16, 24)
  ctx.globalAlpha = 0.7
  ctx.fillStyle = P.pathHi
  ctx.fill()
  ctx.globalAlpha = 1
}
