/**
 * What a cell of the map is worth defending, worked out from its coordinates.
 *
 * The map is mostly ground nobody has ever touched, and untouched cells have no row in
 * the database - seeding thousands of them just to say "still at full strength" would be
 * a waste. So the client derives their defence the same way the server does, and only
 * cells someone has actually attacked travel with a real number attached.
 *
 * cellHash MUST agree with `cell_hash` in backend/marsform/battle.py to the digit. That is
 * why it is written the way it is: no xor, no negative operands, and no intermediate
 * above 2^53, so both languages compute it exactly. Python's % already returns a
 * non-negative remainder and JavaScript's does not, which is the one place they differ
 * and the reason for the double modulo below.
 *
 * These numbers shade the map. The authority on any single cell is the server's
 * /parcels/battlefield/, which is what the battle panel asks before you commit.
 */

export function cellHash(x, y) {
  const hx = ((x % 65536) + 65536) % 65536
  const hy = ((y % 65536) + 65536) % 65536
  return (hx * 1103515245 + hy * 12820163 + 1013904223) % 4294967296
}

/** Chebyshev distance from the origin: ring 1 is the eight cells touching it. */
export function cellRing(x, y, origin) {
  return Math.max(Math.abs(x - (origin?.x ?? 0)), Math.abs(y - (origin?.y ?? 0)))
}

/**
 * Si esta celda existe.
 *
 * Espejo de `terrain.in_world` del servidor: el mapa es un cuadrado finito de radio
 * `config.world.radius`, y fuera de ahí no hay celdas. El cliente lo necesita para no dejar
 * seleccionar el vacío y para saber dónde pintar el borde; la autoridad sigue siendo el servidor,
 * que rechaza cualquier coordenada de fuera.
 *
 * Sin configuración devuelve `true`. Es lo correcto mientras `/config/` está en vuelo: un mapa que
 * empieza pareciendo infinito y se recorta al llegar la respuesta es un parpadeo; uno que empieza
 * vacío y se rellena es una pantalla en blanco.
 */
export function inWorld(x, y, config, origin) {
  const radius = Number(config?.world?.radius ?? 0)
  if (!radius) return true
  return cellRing(x, y, origin) <= radius
}

/**
 * Si esta celda es un nido de jefe.
 *
 * Espejo exacto de `terrain.is_boss` del servidor, y por el mismo motivo que `cellHash`: el
 * mapa es casi todo suelo que nadie ha tocado y no tiene fila en la base de datos, así que el
 * cliente tiene que poder saber dónde están los nidos sin preguntar. Los parámetros - tamaño de
 * bloque y anillo mínimo - llegan en `/config/`, para que un solo sitio los decida.
 *
 * Uno por bloque de `block` celdas de lado, con el hueco elegido por el hash del bloque pasado
 * dos veces: una sola pasada alinea los jefes en diagonales, porque `cellHash` es lineal y las
 * coordenadas de bloque van de uno en uno.
 */
export function isBossCell(x, y, config, origin) {
  const min = Number(config?.boss?.min_ring ?? 2)
  const block = Number(config?.boss?.block ?? 5)
  if (cellRing(x, y, origin) < min) return false
  const bx = Math.floor(x / block)
  const by = Math.floor(y / block)
  const seed = cellHash(bx * 31 + 7, by * 17 + 3)
  const mixed = cellHash(seed % 65536, Math.floor(seed / 65536) % 65536)
  return x - bx * block === mixed % block
    && y - by * block === Math.floor(mixed / block) % block
}

/**
 * La celda del perímetro de `ring` en la posición `step`, dando la vuelta desde el noreste.
 *
 * Espejo exacto de `terrain.ring_cell` del servidor. El recorrido concreto da igual mientras sea
 * **el mismo en los dos lados**: lo único que tiene que cumplir es cubrir el anillo entero y una
 * sola vez, y si los dos lados discreparan el jugador vería la máquina en una celda y la
 * encontraría en otra.
 */
export function ringCell(ring, step) {
  if (ring <= 0) return [0, 0]
  const side = 2 * ring
  const at = ((step % (8 * ring)) + 8 * ring) % (8 * ring)
  if (at < side) return [ring, -ring + at]
  if (at < side * 2) return [ring - (at - side), ring]
  if (at < side * 3) return [-ring, ring - (at - side * 2)]
  return [-ring + (at - side * 3), -ring]
}

/**
 * La posición de (x, y) en el perímetro de su anillo: la inversa de `ringCell`.
 *
 * Espejo de `terrain._step_of`. Hace falta para poder decir «la siguiente celda dando la vuelta»
 * cuando dos hallazgos chocan en la misma celda.
 */
function stepOf(ring, x, y) {
  if (ring <= 0) return 0
  const side = 2 * ring
  if (x === ring && y !== ring) return y + ring
  if (y === ring) return side + (ring - x)
  if (x === -ring) return side * 2 + (ring - y)
  return side * 3 + (x + ring)
}

/**
 * Dónde cae el hallazgo número `index` de esta banda, para esta colonia.
 *
 * Espejo de `terrain.cache_cell`. Está en un sitio distinto para cada partida — son piezas de tu
 * propio convoy — así que hace falta la semilla de la colonia además de la banda. El cliente lo
 * calcula para poder dibujar el hallazgo en la celda exacta en la que el servidor lo va a dar: si
 * discreparan, el jugador conquistaría lo que ve y no recibiría nada.
 */
function cacheCellOf(seed, band, index) {
  const lo = Number(band.from)
  const hi = Number(band.to)
  const mixed = cellHash(seed * 61 + 17, lo * 97 + 13 + index * 1009)
  const ring = lo + (mixed % Math.max(1, hi - lo + 1))
  const step = cellHash(mixed % 65536, ring * 31 + 7 + index * 71) % Math.max(1, 8 * ring)
  return ringCell(ring, step)
}

/**
 * Todo lo que hay enterrado en el mapa de esta colonia: `Map` de «x,y» a clave.
 *
 * Espejo de `terrain.cache_map`, y **hay que calcularlo entero**: con varios hallazgos y bandas que
 * se solapan, dos pueden caer en la misma celda, y entonces uno de los dos deja de existir en esa
 * partida. Repartiendo todo de una vez en el mismo orden que el servidor y empujando al de al lado
 * cuando la celda está ocupada, las dos mitades no pueden discrepar.
 *
 * Memoizado por semilla: el bucle de dibujo pregunta por cada celda de la pantalla y por fotograma,
 * y la respuesta solo cambia cuando cambia la partida.
 */
const cacheMemo = new Map()

export function cacheMap(bands, seed) {
  const memoKey = `${seed}|${bands.length}`
  const hit = cacheMemo.get(memoKey)
  if (hit) return hit

  const found = new Map()
  bands.forEach((band) => {
    const count = Number(band.count ?? 1)
    for (let index = 0; index < count; index++) {
      let [x, y] = cacheCellOf(seed, band, index)
      const ring = Math.max(Math.abs(x), Math.abs(y))
      const perimeter = Math.max(1, 8 * ring)
      let step = 0
      while (found.has(`${x},${y}`) && step < perimeter) {
        step += 1
        ;[x, y] = ringCell(ring, stepOf(ring, x, y) + step)
      }
      found.set(`${x},${y}`, band.key)
    }
  })
  cacheMemo.set(memoKey, found)
  return found
}

/**
 * Qué guarda esta celda para esta colonia, o `null`.
 *
 * La banda la decide el anillo, así que **qué** está a qué distancia es estable para todo el mundo
 * — la progresión se lee del mapa — y solo cambia *cuál* de las celdas de esa banda lo tiene.
 */
export function cacheKey(x, y, config, seed) {
  const bands = config?.caches?.bands ?? []
  if (bands.length === 0 || seed == null) return null
  // **Anillo absoluto, sin restar el origen**, porque es lo que hace `terrain.cell_ring` en el
  // servidor. Restarlo aquí sería más correcto en abstracto y peor en la práctica: las dos mitades
  // tienen que caer en la misma celda, y la única forma de garantizarlo es que hagan la misma
  // aritmética. El día que el origen se mueva de (0,0) habrá que cambiar los dos lados a la vez.
  return cacheMap(bands, Number(seed)).get(`${x},${y}`) ?? null
}

/**
 * Si esta celda esconde un **cofre**, y por tanto es una arena. Espejo de `terrain.has_chest`.
 *
 * La misma aritmética que el servidor, con el mismo hash y la misma semilla: es lo que permite que el
 * mapa marque la celda **exacta** en la que el servidor va a dar la pelea. Si las dos mitades se
 * separaran, el mapa señalaría una celda y al pulsarla no habría nada.
 */
export function hasChest(x, y, config, seed) {
  const odds = Math.max(2, Number(config?.arena?.chest_odds ?? 0))
  if (!odds || seed == null) return false
  if (cellRing(x, y) < 2) return false
  if (cacheKey(x, y, config, seed) != null) return false
  // Rebotado sobre sí mismo, igual que en el servidor: con una sola pasada el hash es lineal y los
  // cofres salen en diagonales. Ver el bloque de `terrain.has_chest`.
  const mixed = cellHash(x * 73 + (Number(seed) % 8192), y * 41 + 977)
  return cellHash(mixed % 65536, Math.floor(mixed / 65536) % 65536) % odds === 0
}

/** Si esta celda **se pelea a mano** en vez de trabajarse. Espejo de `terrain.arena_cell`. */
export function arenaCell(x, y, config, seed) {
  return cacheKey(x, y, config, seed) != null || hasChest(x, y, config, seed)
}

/** El tramo de dificultad de una arena. Espejo de `arena.tier_at`. */
export function arenaTier(x, y, config) {
  const step = Math.max(1, Number(config?.arena?.tier_ring ?? 8))
  const cap = Math.max(1, Number(config?.arena?.tier_cap ?? 6))
  return Math.max(1, Math.min(cap, 1 + Math.floor(cellRing(x, y) / step)))
}

/** Full defence of a cell before any damage. */
export function cellDefence(x, y, config, origin) {
  const ring = cellRing(x, y, origin)
  if (ring < 1) return 0
  const spread = Number(config?.defence?.spread ?? 0)
  const base = Number(config?.defence?.base ?? 0)
  const growth = Number(config?.defence?.growth ?? 1)
  const variation = 1 - spread + 2 * spread * (cellHash(x, y) / 4294967296)
  // Los jefes llevan su propio multiplicador, hoy 1: ver GAME_BOSS_DEFENCE en el servidor. Se
  // lee de la config y no se cablea aquí, para que subirlo no deje al mapa mintiendo.
  const boss = isBossCell(x, y, config, origin) ? Number(config?.boss?.defence ?? 1) : 1
  return Math.round(base * growth ** (ring - 1) * variation * boss * 10) / 10
}

/**
 * Defence right now, healing back since whatever the last assault left.
 *
 * A parcel only carries `defence` once someone has attacked it, so the common case falls
 * straight through to the coordinates. Extrapolated between syncs the same way the wallet
 * is: the server stays the authority, this only predicts what it will say next.
 */
export function liveDefence(parcel, x, y, config, origin) {
  const ceiling = cellDefence(x, y, config, origin)
  if (!parcel || parcel.defence == null) return ceiling
  const recovery = Number(config?.defence?.recovery_seconds ?? 0)
  const elapsed = parcel._syncedAt ? (Date.now() - parcel._syncedAt) / 1000 : 0
  if (!recovery) return Number(parcel.defence)
  return Math.min(ceiling, Number(parcel.defence) + (ceiling / recovery) * elapsed)
}

/**
 * Roughly how much defence an army of this strength can hold, for shading the map.
 *
 * An estimate, and openly one. What a siege really costs depends on where you put your
 * soldiers, so no formula can settle it in advance - this rate comes from playing sieges
 * out with a competent placer and reading off the curve. It is scaled down a little so the
 * map under-promises: a tile marked winnable that then loses is worse than a cautious one.
 * The honest answer is the briefing, which the panel fetches the moment a cell is selected.
 *
 * Measured against damage per tick rather than head count, because a soldier's worth is
 * his level: one level 3 raso and two level 1s are close to the same army, and a heat map
 * that counted helmets would call one of them red and the other green.
 */
const COMFORT_MARGIN = 0.85

export function reachableDefence(power, config) {
  const rate = Number(config?.siege?.hold_per_power ?? 0)
  if (!power || !rate) return 0
  return power * rate * COMFORT_MARGIN
}

/**
 * La dificultad de una celda dicha en palabras: fácil, media o difícil.
 *
 * ### Por qué una escala y no la cifra
 *
 * «4.5 de defensa» no es una dificultad, es un dato: para convertirlo en dificultad hay que
 * saberse de memoria lo que pega el ejército de uno, y eso es trabajo del juego, no del jugador.
 * La escala hace esa cuenta — la defensa contra lo que el parque puede aguantar — y dice el
 * resultado. La cifra sigue en el título del elemento, para quien la quiera.
 *
 * ### Es una estimación, y se dice
 *
 * `reachableDefence` sale de jugar asedios con un colocador competente y leer la curva; lo que un
 * asedio cuesta de verdad depende de **dónde** pones las máquinas, así que ninguna fórmula puede
 * cerrarlo por adelantado. Por eso los cortes son generosos hacia abajo: que una celda marcada
 * «fácil» se pierda es mucho peor que una «difícil» que caiga a la primera.
 *
 * Sin ejército todo es difícil, que es exactamente la verdad.
 */
export function difficultyBand(defence, power, config) {
  const reach = reachableDefence(power, config)
  const ratio = reach > 0 ? Number(defence) / reach : Infinity
  if (ratio <= 0.5) return { key: 'facil', label: 'Fácil', step: 1, color: '#7FD07F' }
  if (ratio <= 1) return { key: 'media', label: 'Media', step: 2, color: '#E8C15A' }
  return { key: 'dificil', label: 'Difícil', step: 3, color: '#FF9F7F' }
}
