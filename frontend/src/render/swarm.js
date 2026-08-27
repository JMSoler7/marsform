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
 * 3. **La cacería.** Un asaltante sale del polvo, llega a la muralla, y la máquina del taller
 *    más cercano lo revienta desde dentro: trazador, sangre, cadáver y mancha. Un puñado de
 *    sprites cada varios segundos, y es la única de las tres que **cuenta algo** — que la colonia
 *    se defiende, y que ahí fuera pasan cosas cuando nadie mira. Aquí estaban las oleadas, que
 *    cruzaban el campo sin consecuencia y además se metían dentro de la ciudad; el porqué de las
 *    dos cosas está en el encabezado de su sección.
 *
 * La cuarta capa no está aquí porque no cuesta nada: los túneles, los cascarones y el suelo
 * masticado van **horneados en el chunk de terreno** — ver `paintInfestation` en `terrain.js` —
 * así que el suelo ya se ve tomado sin dibujar ni un sprite.
 */

import { drawBug } from './atlas'
import {
  bugNose, drawBugSpeck, drawFallen, drawGore, drawImpact, drawStain, drawTracer,
} from './fighters'
import { WALL_FACE, drawProwlers } from './holdings'
import { budgetScale, frameOverBudget } from './perf'
import { cellHash } from '../game/terrain'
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
  ciudad: { detail: 'full', budget: 460, caps: [8, 5, 3] },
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

  return { climbers, detail: policy.detail, drawn, patched }
}

/** Los trepadores, encima de la muralla que están intentando pasar. */
export function drawClimbers(ctx, climbers, detail, dpr = 1) {
  const paint = PAINTERS[detail] ?? drawBug
  climbers.forEach(([px, py, options]) => paint(ctx, px, py, options.size, { ...options, dpr }))
}

/* ═════════════════════════════ la cacería ═════════════════════════════ */

/*
 * Aquí vivían **las oleadas**: cada tres cuartos de minuto, un río de treinta y cuatro bichos
 * cruzaba el campo desde la niebla hasta un punto de la muralla y se apelotonaba ahí.
 *
 * Se ha ido por dos razones, y la primera es un fallo.
 *
 * **Entraban en la ciudad.** La columna nacía apuntando «hacia fuera» del lado de muralla que su
 * celda destino asaltaba, y eso solo es hacia fuera si la colonia es convexa — que no lo es nunca.
 * En un entrante, la celda libre toca colonia por dos o tres lados, `wallSide` elige uno, y el
 * opuesto es *otro trozo de ciudad*: la oleada nacía dentro del muro y salía marchando de la
 * plaza. El punto de control de la curva —hasta dos casillas y media de desvío perpendicular—
 * podía meterla dentro incluso naciendo bien. Y no había nada que lo impidiera: los bichos
 * sueltos se recortan contra `mask`, casilla por casilla, pero la oleada no se recortaba contra
 * nada.
 *
 * **Y no contaba nada.** Un río de bichos que cruza el campo, se apelotona contra la piedra y se
 * desvanece a los trece segundos es movimiento sin consecuencia: nadie los para, no pasa nada, y
 * al minuto siguiente vuelve a pasar. La infestación ya se lee en las tres capas que se quedan.
 *
 * Lo que hay ahora en su sitio dice algo: **la colonia se defiende**. Un asaltante sale del polvo,
 * llega al muro, y la máquina del taller más cercano lo mata. Queda el cadáver y queda la mancha,
 * así que el suelo de fuera acaba contando lo que ha pasado ahí aunque nadie estuviera mirando —
 * lo mismo que hace el suelo masticado, y por eso se lee como parte del planeta y no como un
 * efecto.
 *
 * ### Por qué esto no puede volver a meter un bicho en la ciudad
 *
 * No por cuidado, por construcción: **el asaltante viaja por una recta de casillas comprobadas.**
 * Se parte de una casilla de la muralla —libre y pegada a la colonia—, se camina hacia fuera en
 * línea recta *mientras las casillas sigan siendo libres*, y ése es su carril. Todo el recorrido
 * está dentro de casillas que se han preguntado una por una, la recta es ortogonal así que no
 * atraviesa esquinas, y el sprite mide menos de media casilla de ancho, así que no asoma a las de
 * al lado. Sin margen de confianza: si no hay dos casillas libres seguidas por donde venir, no
 * hay cacería en ese ciclo.
 */

/**
 * Un `[0,1)` **bien mezclado**, y hace falta uno propio.
 *
 * `h01` es la muestra directa de `cellHash`, que es lineal, así que en argumentos pequeños es casi
 * afín: dos talleres separados por dos celdas sacaban dos números que se diferenciaban en la
 * milésima, y dos ciclos consecutivos bajaban exactamente el mismo escalón. Medido, con once
 * casillas de muralla: **las dos máquinas de la colonia cazaban en la misma casilla, ciclo tras
 * ciclo**, y el mapa se leía como una coreografía y no como dos máquinas haciendo su trabajo.
 *
 * El arreglo es el mismo que ya usa el sorteo de los jefes en `game/terrain.js`: pasar el hash dos
 * veces, la segunda con las dos mitades del primero. Una sola pasada de `cellHash` **alinea**.
 */
function pick01(a, b, salt) {
  // **La sal entra en la primera pasada**, y no solo en la segunda. `h01` es afín en sus dos
  // argumentos, así que si la mezcla no depende de la sal, la distancia entre dos entradas se
  // conserva *idéntica en todas las sales*: dos talleres que sacaran periodos parecidos sacaban
  // también desfases parecidos, y volvían a caer sincronizados después de arreglarlo. Medido: la
  // diferencia era 0,0023 en las dos sales. Con la sal aquí, cada pregunta es un sorteo aparte.
  const seed = cellHash(a * 31 + 7 + salt * 97, b * 17 + 3 + salt * 43)
  return h01(seed % 65536, Math.floor(seed / 65536) % 65536, salt)
}

/** Cada cuánto caza una máquina, en segundos, y cuánto varía de una a otra. */
const HUNT_PERIOD = 9
const HUNT_SPREAD = 6
/**
 * Hasta dónde llega el fuego de un taller, en celdas.
 *
 * Cinco, que es lo que hay del centro de una ciudad pequeña a su muralla. No tiene nada que ver
 * con el alcance del asedio y no debe tenerlo: aquí no se decide nada, se cuenta algo. Un número
 * mayor pondría a la máquina disparando a un punto del muro que no se ve en la misma pantalla que
 * ella, y entonces el trazador sale de la nada.
 */
const HUNT_REACH = 5
/** Desde cuántas casillas de distancia viene el asaltante, como mucho. */
const APPROACH = 4
/** Y cuántas hacen falta como mínimo para que la cacería ocurra. */
const APPROACH_MIN = 2

/** Los tramos del ciclo, en fracción de ciclo: marcha, aprieta, disparo, reventón, cadáver. */
const MARCH_END = 0.52
const PRESS_END = 0.66
const SHOT_END = 0.72
const BURST_END = 0.80

/** Lo grande que se ve un asaltante. El mismo tamaño que un merodeador. */
const RAIDER = 0.3

/**
 * Una cacería: quién viene, por dónde, y desde dónde le disparan.
 *
 * Sin estado y sin simulación, como el resto del planeta: el índice del ciclo sale de dividir el
 * reloj por el periodo de esa máquina, y de ese índice sale por hash todo lo demás. Dos pestañas
 * del mismo jugador ven la misma cacería.
 *
 * `posts` son las casillas de la muralla — libres, pegadas a la colonia, con la dirección en la
 * que les queda la piedra — y las calcula quien dibuja **una vez por colonia**, no por fotograma:
 * si la lista dependiera de lo que se ve, girar la cámara cambiaría el objetivo a mitad de la
 * marcha y el asaltante daría un salto.
 */
function huntEvent(guard, index, candidates, isFree, tile, gx = guard.x, gy = guard.y) {
  if (candidates.length === 0) return null
  const post = candidates[
    Math.floor(pick01(gx * 7 + index, gy * 13 + index * 31, 771) * candidates.length)
    % candidates.length
  ]

  // El carril: hacia fuera desde la casilla de muralla, mientras haya suelo libre. Es la pieza
  // que garantiza que nada de esto entra en la ciudad.
  const away = { x: -post.toward.x, y: -post.toward.y }
  let clearance = 0
  for (let n = 1; n <= APPROACH; n++) {
    if (!isFree(post.x + away.x * n, post.y + away.y * n)) break
    clearance = n
  }
  if (clearance < APPROACH_MIN) return null

  const kind = pick01(gx + index * 17, gy, 772) > 0.78 ? 'soldado'
    : pick01(gx, gy + index * 13, 773) > 0.6 ? 'corredor' : 'milicia'
  // El morro para en la cara exterior de la piedra, igual que los merodeadores: se resta lo que
  // el sprite saca por delante, o el bicho muere pintado dentro del muro.
  const stop = WALL_FACE - bugNose(kind) * RAIDER
  const from = [
    (post.x + 0.5 + away.x * clearance) * tile,
    (post.y + 0.5 + away.y * clearance) * tile,
  ]
  const at = [
    (post.x + 0.5 + post.toward.x * stop) * tile,
    (post.y + 0.5 + post.toward.y * stop) * tile,
  ]
  // La boca del cañón: el centro de la celda del taller, un poco arriba, que es donde le queda
  // la óptica a la máquina dibujada.
  const muzzle = [(guard.x + 0.5) * tile, (guard.y + 0.42) * tile]
  return {
    post, kind, from, at, muzzle,
    seed: pick01(gx, gy + index * 7, 774) * 6.28,
  }
}

/**
 * Todo lo que la cacería quiere dibujar este fotograma, repartido por capas.
 *
 * Dos listas y no una porque el orden de dibujo las separa: los restos son calcomanías del suelo
 * y van **debajo** de la muralla, y el trazador sale de dentro de la ciudad, así que va **encima**
 * de todo. Es la misma razón por la que `drawInfestation` devuelve los trepadores sin pintar.
 */
export function planHunt({ guards, posts, isFree, tile, clock }) {
  const raiders = []
  const remains = []
  const shots = []
  if (guards.length === 0 || posts.length === 0) return { raiders, remains, shots }

  guards.forEach((guard) => {
    /*
     * **La semilla no es la celda: es el guardián.**
     *
     * En la muralla hay un taller por celda y con las coordenadas basta. En una obra hay **una
     * máquina por plaza en la misma celda**, y todas sacarían el mismo periodo y el mismo desfase:
     * tres Trípodes disparando al unísono para siempre. Así que cada guardián puede traer su propia
     * semilla, y con ella se hacen todos los sorteos menos uno — la boca del cañón, que sí es la
     * celda.
     */
    const seed = guard.seed ?? 0
    const gx = guard.x + seed * 41
    const gy = guard.y + seed * 7
    // Y su propio ritmo. Una obra en limpieza es **la fase en la que se pelea**, así que ahí se
    // dispara el doble de a menudo que en la muralla: en el muro la cacería es un detalle de fondo,
    // en la obra es lo que está pasando.
    const period = (HUNT_PERIOD + pick01(gx, gy, 770) * HUNT_SPREAD) * (guard.pace ?? 1)
    // Y un desfase propio, además del periodo propio. Dos talleres pueden sacar periodos casi
    // iguales por casualidad —medido: 9,618 y 9,604 en dos celdas de la misma colonia— y entonces
    // disparan al mismo tiempo durante toda la partida, que es la coreografía que esto evita.
    const when = clock + pick01(gx, gy, 769) * period
    const index = Math.floor(when / period)
    const t = (when - index * period) / period
    const candidates = posts.filter(
      (post) => Math.max(Math.abs(post.x - guard.x), Math.abs(post.y - guard.y)) <= HUNT_REACH,
    )

    // El cadáver del ciclo anterior, que se apaga durante este. Es lo que hace que el campo
    // enseñe las bajas de hace un rato y no solo la de ahora mismo.
    const before = huntEvent(guard, index - 1, candidates, isFree, tile, gx, gy)
    if (before) {
      remains.push({ at: before.at, alpha: 1 - t, seed: before.seed, corpse: t < 0.7 })
    }

    const event = huntEvent(guard, index, candidates, isFree, tile, gx, gy)
    if (!event) return

    if (t < MARCH_END) {
      // La marcha. Con arranque suave y con el vaivén de un bicho que anda, no de un objeto que
      // interpola: se acelera al principio y llega apretando.
      const u = t / MARCH_END
      const eased = u * u * (3 - 2 * u)
      const trudge = Math.sin(clock * 5 + event.seed) * 0.04
      const walk = Math.min(1, Math.max(0, eased + trudge * (1 - eased)))
      raiders.push({
        px: event.from[0] + (event.at[0] - event.from[0]) * walk,
        py: event.from[1] + (event.at[1] - event.from[1]) * walk,
        kind: event.kind, facing: event.at[0] >= event.from[0] ? 1 : -1,
        phase: (clock * 1.6 + event.seed) % 1,
      })
    } else if (t < SHOT_END) {
      // Apretando contra la piedra: martillea el muro, adelante y atrás, con las patas rápidas.
      const hammer = Math.abs(Math.sin(clock * 9 + event.seed)) * 0.06
      raiders.push({
        px: event.at[0] - event.post.toward.x * hammer * tile,
        py: event.at[1] - event.post.toward.y * hammer * tile,
        kind: event.kind, facing: event.post.toward.x >= 0 ? 1 : -1,
        phase: (clock * 3.2 + event.seed) % 1,
      })
    }

    if (t >= PRESS_END && t < SHOT_END) {
      // El disparo, con su tiempo de vuelo dentro del tramo.
      shots.push({
        from: event.muzzle, to: event.at,
        t: (t - PRESS_END) / (SHOT_END - PRESS_END),
      })
    } else if (t >= SHOT_END && t < BURST_END) {
      // El reventón, en la dirección en la que venía el disparo.
      shots.push({
        burst: event.at,
        t: (t - SHOT_END) / (BURST_END - SHOT_END),
        angle: Math.atan2(event.at[1] - event.muzzle[1], event.at[0] - event.muzzle[0]),
        seed: event.seed,
      })
    } else if (t >= BURST_END) {
      remains.push({ at: event.at, alpha: 1, seed: event.seed, corpse: true })
    }
  })

  return { raiders, remains, shots }
}

/** Los restos: la mancha y el cascarón. Calcomanías del suelo, así que van debajo de la piedra. */
export function drawRemains(ctx, remains, tile) {
  remains.forEach((r) => {
    drawStain(ctx, r.at[0], r.at[1] + tile * 0.16, tile, r.alpha, r.seed)
    if (r.corpse) {
      ctx.save()
      ctx.globalAlpha = Math.min(1, r.alpha * 1.4)
      drawFallen(ctx, r.at[0], r.at[1], tile, r.seed)
      ctx.restore()
    }
  })
}

/** Los asaltantes vivos, con los merodeadores: van debajo de la muralla, como ellos. */
export function drawRaiders(ctx, raiders, tile, detail, dpr = 1) {
  const paint = PAINTERS[detail] ?? drawBug
  raiders.forEach((r) => {
    paint(ctx, r.px, r.py, tile * RAIDER, { kind: r.kind, facing: r.facing, phase: r.phase, dpr })
  })
}

/**
 * El disparo y la muerte: **encima de todo**.
 *
 * El trazador sale de dentro de la muralla y acaba fuera, así que cualquier capa que se dibuje
 * después lo cortaría por la mitad justo en el borde — que es el punto entero de la imagen.
 */
export function drawKills(ctx, shots, tile) {
  shots.forEach((s) => {
    if (s.burst) {
      drawGore(ctx, s.burst[0], s.burst[1], tile, s.t, s.angle, s.seed)
      drawImpact(ctx, s.burst[0], s.burst[1], tile, s.t)
      return
    }
    drawTracer(ctx, s.from, s.to, tile, s.t)
  })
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
