/**
 * La infestación: todo lo que se mueve fuera de la muralla.
 *
 * Antes esto era un bucle en `MapCanvas` que recorría las celdas libres visibles y pedía tres
 * bichos por celda. Funcionaba con una colonia pequeña y se caía con una grande, que es la peor
 * curva posible: el mapa se ponía lento justo cuando la partida iba bien.
 *
 * La regla que gobierna este fichero es que **el coste es un presupuesto y no una consecuencia**.
 * Hay un número máximo de sprites por fotograma, se reparte por prioridades, y lo que no cabe se
 * degrada a algo más barato en vez de desaparecer. Así el desierto se ve más infestado que antes
 * *y* el fotograma está acotado, que era lo que no se podía tener a la vez.
 *
 * ### Las tres capas, de la más cara a la más barata
 *
 * 1. **Los bichos sueltos.** Artrópodos del atlas, con la coreografía de `drawProwlers`: los de
 *    la frontera asaltan la muralla, los de detrás rondan. Un `drawImage` cada uno.
 * 2. **Los parches de enjambre.** Una celda entera de bichos, prerenderizada, con tres fotogramas
 *    de animación. Un `drawImage` por **celda**. Es lo que recibe una casilla cuando el
 *    presupuesto se ha gastado, y a partir de cierto zoom es lo que reciben todas: a doce píxeles
 *    nadie distingue un bicho simulado de uno horneado.
 * 3. **Las oleadas.** Cada tres cuartos de minuto, un río de bichos cruza el campo desde la
 *    niebla hasta un punto de la muralla y se apelotona ahí. La sensación de infestación la dan
 *    los picos, no la media: cuarenta bichos durante diez segundos impresionan más que mil
 *    quinientos constantes, y cuestan mil veces menos.
 *
 * La cuarta capa no está aquí porque no cuesta nada: los túneles, los cascarones y el suelo
 * masticado van **horneados en el chunk de terreno** — ver `paintInfestation` en `terrain.js` —
 * así que el suelo ya se ve tomado sin dibujar ni un sprite.
 */

import { drawBug } from './atlas'
import { drawBugSpeck } from './fighters'
import { WALL_FACE, drawProwlers } from './holdings'
import { budgetScale, frameOverBudget } from './perf'
import { h01 } from './terrain'

/**
 * Qué se puede permitir cada nivel de detalle.
 *
 * `budget` son sprites de bicho por fotograma y `caps` el techo por celda en cada banda de
 * prioridad — frontera, cerca de la cámara, resto. Los tres números de `caps` son la política
 * entera: la frontera se lleva casi todo porque es donde está la historia, y el fondo del mapa
 * se conforma con parches.
 */
const POLICY = {
  ciudad: { detail: 'full', budget: 360, caps: [6, 4, 2] },
  region: { detail: 'speck', budget: 220, caps: [4, 2, 0] },
  orbita: { detail: 'speck', budget: 110, caps: [2, 0, 0] },
}

/** Radio en celdas alrededor del centro de cámara que cuenta como «cerca». */
const NEAR = 6

/* ═════════════════════════════ los parches de enjambre ═════════════════════════════ */

/** Lado del parche en el atlas, en píxeles. El mismo que `BASE` del terreno, y por lo mismo. */
const PATCH_CELL = 96
const PATCH_VARIANTS = 8
const PATCH_FRAMES = 3
/** Fotogramas por segundo del parche. Bajo a propósito: a este tamaño es un hormigueo. */
const PATCH_FPS = 7

const CHITIN_DARK = '#2A1C14'
const CHITIN_BODY = '#3E2A1E'

let patchSheet = null

/**
 * La hoja de parches: ocho densidades × tres fotogramas.
 *
 * Cada marca son cinco operaciones — un cuerpo, una cabeza y tres patas — y no un artrópodo
 * completo, porque el parche solo se pinta a tamaño de celda o menos. La animación no mueve a
 * los bichos de sitio: les cambia las patas y los desplaza un píxel. A esta escala el ojo lee
 * «eso hormiguea» con eso, y tres fotogramas caben en un atlas diminuto.
 */
function patches() {
  if (patchSheet) return patchSheet
  patchSheet = document.createElement('canvas')
  patchSheet.width = PATCH_CELL * PATCH_VARIANTS
  patchSheet.height = PATCH_CELL * PATCH_FRAMES
  const ctx = patchSheet.getContext('2d')

  for (let v = 0; v < PATCH_VARIANTS; v++) {
    const count = 6 + Math.round(v * 1.5)
    for (let f = 0; f < PATCH_FRAMES; f++) {
      ctx.save()
      ctx.translate(v * PATCH_CELL, f * PATCH_CELL)
      ctx.beginPath()
      ctx.rect(0, 0, PATCH_CELL, PATCH_CELL)
      ctx.clip()
      for (let i = 0; i < count; i++) {
        // **El sitio no puede depender del fotograma.** Con `f` en el hash de la posición, cada
        // bicho aparecía en otro punto de la celda siete veces por segundo: en vez de hormiguear,
        // teletransportaba. Entre fotogramas solo cambian las patas y un píxel de vaivén.
        const bx = 7 + h01(v * 13 + i, 5, 401) * (PATCH_CELL - 14)
        const by = 7 + h01(i, v * 7 + i, 402) * (PATCH_CELL - 14)
        const r = 4 + h01(v, i, 403) * 3.4
        const wobble = (f - 1) * 1.1
        const dir = h01(v, i, 404) > 0.5 ? 1 : -1
        drawMark(ctx, bx + wobble * dir, by, r, dir, f)
      }
      ctx.restore()
    }
  }
  return patchSheet
}

/** Una marca de bicho: cuerpo, cabeza y tres patas por lado. Cinco trazos, y se acabó. */
function drawMark(ctx, cx, cy, r, dir, frame) {
  ctx.strokeStyle = CHITIN_DARK
  ctx.lineWidth = Math.max(0.9, r * 0.3)
  ctx.lineCap = 'round'
  ctx.beginPath()
  for (let i = 0; i < 3; i++) {
    const swing = Math.sin((frame / PATCH_FRAMES) * Math.PI * 2 + i * 2.1) * r * 0.5
    const hx = cx + (r * 0.5 - i * r * 0.5) * dir
    ctx.moveTo(hx, cy)
    ctx.lineTo(hx + swing, cy + r * 0.85)
    ctx.moveTo(hx, cy)
    ctx.lineTo(hx - swing, cy - r * 0.85)
  }
  ctx.stroke()

  ctx.fillStyle = CHITIN_BODY
  ctx.beginPath()
  ctx.ellipse(cx - r * 0.2 * dir, cy, r, r * 0.55, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = CHITIN_DARK
  ctx.beginPath()
  ctx.ellipse(cx + r * 0.8 * dir, cy, r * 0.42, r * 0.34, 0, 0, Math.PI * 2)
  ctx.fill()
}

/**
 * El parche de una celda. Un `drawImage`.
 *
 * La variante la elige el hash de la celda y el fotograma va desfasado por celda: sin el desfase
 * el desierto entero parpadea al mismo tiempo y se lee como un error de vídeo.
 */
function drawPatch(ctx, x, y, tile, clock, dense) {
  const pick = h01(x, y, 907)
  // Las celdas de la frontera se llevan la mitad densa de las variantes.
  const v = Math.min(PATCH_VARIANTS - 1, Math.floor(
    (dense ? PATCH_VARIANTS / 2 + pick * PATCH_VARIANTS / 2 : pick * PATCH_VARIANTS * 0.7),
  ))
  const f = Math.floor(clock * PATCH_FPS + h01(x, y, 908) * PATCH_FRAMES) % PATCH_FRAMES
  ctx.drawImage(
    patches(), v * PATCH_CELL, f * PATCH_CELL, PATCH_CELL, PATCH_CELL,
    x * tile, y * tile, tile, tile,
  )
}

/* ═════════════════════════════ la capa de bichos ═════════════════════════════ */

/**
 * Cómo se pinta un bicho en cada nivel de detalle.
 *
 * El completo va por el atlas, que es nueve veces más barato que trazarlo. La mancha de lejos va
 * **a mano**, y es medido: son ocho trazados, y un `drawImage` con reducción cuesta dieciocho
 * veces más que eso. Prerenderizar no es gratis por definición — solo gana cuando lo que
 * sustituye es caro. Ver el encabezado de `render/atlas.js`.
 */
const PAINTERS = { full: drawBug, speck: drawBugSpeck }

/**
 * Dibuja la infestación de las celdas libres visibles.
 *
 * `cells` son las celdas libres a la vista, cada una con dos cosas: `mask`, qué vecinos suyos son
 * colonia — de ahí sale que un bicho no entre nunca, ver `drawProwlers` — y `toward`, el lado de
 * muralla contra el que se lanzan, o `null` si no toca ninguno. Devuelve los trepadores sin pintar: van
 * *encima* de la muralla, así que quien llama tiene que dibujar la piedra primero y pasárselos
 * después a `drawClimbers`. Que la cabeza asome por el parapeto es el punto entero de la
 * animación, y pintarlos aquí lo taparía justo en el instante que hay que ver.
 */
export function drawInfestation(ctx, {
  cells, tile, clock, lod, dpr = 1, camera,
}) {
  const policy = POLICY[lod] ?? POLICY.ciudad
  const paint = PAINTERS[policy.detail]
  const climbers = []
  let budget = Math.round(policy.budget * budgetScale())
  let drawn = 0
  let patched = 0

  // Tres cubos y un recorrido por cubo, en vez de ordenar: ordenar cientos de celdas cada
  // fotograma cuesta más que lo que se ahorra dibujando.
  const bands = [[], [], []]
  cells.forEach((cell) => {
    if (cell.toward) { bands[0].push(cell); return }
    const near = Math.max(
      Math.abs(cell.x + 0.5 - camera.x), Math.abs(cell.y + 0.5 - camera.y),
    ) <= NEAR
    bands[near ? 1 : 2].push(cell)
  })

  const onBug = (px, py, options) => {
    if (options.climbing) { climbers.push([px, py, options]); return }
    paint(ctx, px, py, options.size, { ...options, dpr })
  }

  bands.forEach((band, i) => {
    const cap = policy.caps[i]
    band.forEach((cell) => {
      const give = Math.min(cap, budget)
      const count = give > 0
        ? drawProwlers(
          ctx, cell.x, cell.y, tile, clock, cell.mask, cell.toward,
          cell.x * 3 + cell.y, onBug, give,
        )
        : 0
      budget -= count
      drawn += count
      // Una casilla sin presupuesto no se queda vacía: se lleva el parche. Vacía se leería
      // como «aquí no hay nada», que es lo contrario de lo que dice el resto del mapa.
      if (count === 0) { drawPatch(ctx, cell.x, cell.y, tile, clock, !!cell.toward); patched++ }
    })
  })

  const wave = drawWave(ctx, { frontier: bands[0], tile, clock, dpr, paint })

  return { climbers, detail: policy.detail, drawn: drawn + wave, patched }
}

/** Los trepadores, encima de la muralla que están intentando pasar. */
export function drawClimbers(ctx, climbers, detail, dpr = 1) {
  const paint = PAINTERS[detail] ?? drawBug
  climbers.forEach(([px, py, options]) => paint(ctx, px, py, options.size, { ...options, dpr }))
}

/* ═════════════════════════════ las oleadas ═════════════════════════════ */

/** Cada cuánto sale una oleada, y cuánto tarda en cruzar. En segundos. */
const WAVE_PERIOD = 46
const WAVE_LEN = 13
/** Cuántos bichos van en la columna, y qué fracción de la marcha los separa. */
const WAVE_BUGS = 34
const WAVE_LAG = 0.55
/**
 * Desde cuántas celdas de distancia aparece.
 *
 * Cinco, no nueve. La primera versión la lanzaba desde lejos para que se viera venir, y el efecto
 * era el contrario: la niebla opaca empieza a tres celdas de la muralla, así que dos tercios de la
 * columna marchaban donde nadie los ve y solo asomaban los cuatro últimos. Naciendo cerca, la
 * oleada entera cae dentro de la banda que la niebla insinúa — sale del polvo, cruza y se
 * apelotona — que es lo que se quería ver.
 */
const WAVE_FROM = 5

/**
 * El río de bichos.
 *
 * Sin estado y sin simulación: la oleada es una función del reloj. El índice de la oleada sale de
 * dividir el reloj por el periodo, y de ese índice sale por hash todo lo demás — a qué punto de
 * la muralla va, por dónde entra y cuánto se curva. Eso lo hace gratis de mantener, igual que el
 * resto del planeta, y de paso idéntico para dos pestañas del mismo jugador.
 *
 * Sale de la niebla y **se apelotona contra la muralla**: los que llegan se quedan clavados en el
 * destino en vez de desaparecer, así que al final de la oleada hay un tapón de bichos en un punto
 * concreto del muro. Eso es lo que convierte la animación en información.
 */
function drawWave(ctx, { frontier, tile, clock, dpr, paint }) {
  if (frontier.length === 0) return 0

  const index = Math.floor(clock / WAVE_PERIOD)
  const t = (clock - index * WAVE_PERIOD) / WAVE_LEN
  if (t > 1) return 0

  const target = frontier[Math.floor(h01(index, 17, 511) * frontier.length) % frontier.length]
  // Se apunta a la cara exterior del muro, no al centro de la celda: el tapón tiene que formarse
  // *contra* la piedra. Media casilla antes se lee como una cola en medio del desierto.
  const tx = target.x * tile + tile / 2 + (target.toward?.x ?? 0) * WALL_FACE * tile
  const ty = target.y * tile + tile / 2 + (target.toward?.y ?? 0) * WALL_FACE * tile

  // Entra por una dirección cualquiera menos la de la colonia: se le da la vuelta al lado por
  // el que sus bichos asaltan el muro, que es justo por donde no puede venir.
  const away = Math.atan2(-(target.toward?.y ?? 1), -(target.toward?.x ?? 0))
  const angle = away + (h01(index, 29, 512) - 0.5) * 1.6
  const sx = tx + Math.cos(angle) * WAVE_FROM * tile
  const sy = ty + Math.sin(angle) * WAVE_FROM * tile

  // Punto de control perpendicular a la recta: una columna recta se lee como una regla.
  const bend = (h01(index, 41, 513) - 0.5) * 5 * tile
  const mx = (sx + tx) / 2 - (ty - sy) / WAVE_FROM / tile * bend
  const my = (sy + ty) / 2 + (tx - sx) / WAVE_FROM / tile * bend

  const fade = t < 0.08 ? t / 0.08 : t > 0.9 ? Math.max(0, (1 - t) / 0.1) : 1
  const size = tile * 0.42
  let drawn = 0

  ctx.save()
  ctx.globalAlpha = fade
  for (let i = 0; i < WAVE_BUGS; i++) {
    const u = Math.min(1, t * (1 + WAVE_LAG) - (i / WAVE_BUGS) * WAVE_LAG)
    if (u <= 0) continue
    const v = 1 - u
    const px = v * v * sx + 2 * v * u * mx + u * u * tx
    const py = v * v * sy + 2 * v * u * my + u * u * ty
    // La tangente da la orientación. Se mira hacia donde se va, no hacia el destino: en una
    // curva no es lo mismo y la diferencia se nota.
    const dx = 2 * v * (mx - sx) + 2 * u * (tx - mx)
    // Un pesado cada seis, para que la columna tenga siluetas de dos tamaños.
    const kind = i % 6 === 3 ? 'soldado' : h01(index, i, 514) > 0.82 ? 'corredor' : 'milicia'
    // Ondulación lateral: cada bicho se aparta un poco de la línea, con su propia fase.
    const off = Math.sin(clock * 1.6 + i * 1.9) * tile * 0.16
    paint(ctx, px - (py > sy ? off : -off) * 0.2, py + off, size, {
      kind, facing: dx >= 0 ? 1 : -1, phase: (clock * 2 + i * 0.31) % 1, dpr,
    })
    drawn++
  }
  ctx.restore()
  return drawn
}

/*
 * Aquí vivía **la marea**: dos capas de una textura de siluetas de quitina que se deslizaban en
 * diagonal por el borde de la niebla, una hacia arriba y otra hacia abajo, para decir «detrás del
 * polvo hay millones».
 *
 * Se ha ido, y la razón se ve mirando el mapa y no leyendo la idea: dos tramas moviéndose en
 * diagonal sobre un paisaje cuyas manchas son todas orgánicas se leen como **dos sombras
 * diagonales**, no como una masa de bichos. La dirección constante las delataba — nada más en este
 * planeta se mueve en línea recta — así que en vez de sumar profundidad, restaban: parecían un
 * defecto de composición.
 *
 * Lo que sí dice «esto está infestado» y se queda son las tres capas que no mienten: los bichos
 * sueltos con su vagabundeo, los parches de enjambre y las oleadas. Y de paso el fotograma se
 * ahorra dos rellenos de pantalla completa, que en un navegador sin aceleración eran seis
 * milisegundos.
 */
