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
 * /parcels/briefing/, which is what the parcel panel asks before you commit.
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
function cacheCellOf(seed, band, index, orden) {
  const lo = Number(band.from)
  const hi = Number(band.to)
  // `orden`: el puesto de la banda en la lista, para que dos con los mismos anillos no coincidan.
  const mixed = cellHash(seed * 61 + 17, lo * 97 + 13 + index * 1009 + orden * 7919)
  const ring = lo + (mixed % Math.max(1, hi - lo + 1))
  const step = cellHash(mixed % 65536, ring * 31 + 7 + index * 71) % Math.max(1, 8 * ring)
  return ringCell(ring, step)
}

/**
 * Todo lo que hay enterrado en el mapa de esta colonia: `Map` de «x,y» a clave. `caches` es el de
 * `/config/`.
 *
 * Espejo de `terrain.cache_map`, y **hay que calcularlo entero**: cada taller tiene que dejar sitio
 * a su 3×3, así que dónde cae uno depende de los anteriores. Repartiendo todo de una vez en el mismo
 * orden que el servidor, las dos mitades no pueden discrepar.
 *
 * Memoizado por semilla: el bucle de dibujo pregunta por cada celda de la pantalla y por fotograma,
 * y la respuesta solo cambia cuando cambia la partida.
 */
const cacheMemo = new Map()

export function cacheMap(caches, seed) {
  const { bands, radius, landing, separation } = caches
  const memoKey = `${seed}|${bands.length}|${radius}`
  const hit = cacheMemo.get(memoKey)
  if (hit) return hit

  const found = new Map()
  const ocupadas = [landing]
  // Sus ocho huecos dentro del sector, sin el Núcleo y sin compartirlos. Como `terrain._cabe`.
  const cabe = ([x, y]) => Math.max(Math.abs(x), Math.abs(y)) < radius
    && Math.max(Math.abs(x), Math.abs(y)) > 1
    && ocupadas.every(([a, b]) => Math.max(Math.abs(x - a), Math.abs(y - b)) >= separation)
  bands.forEach((band, orden) => {
    const count = Number(band.count ?? 1)
    const lo = Number(band.from)
    const hi = Math.min(Number(band.to), radius - 1)
    for (let index = 0; index < count; index++) {
      const [x, y] = cacheCellOf(seed, { from: lo, to: Math.max(lo, hi) }, index, orden)
      const cell = sitio(x, y, lo, hi, radius, cabe)
      if (cell) {
        found.set(`${cell[0]},${cell[1]}`, band.key)
        ocupadas.push(cell)
      }
    }
  })
  cacheMemo.set(memoKey, found)
  return found
}

/** La primera celda que vale dando la vuelta desde (x, y). Como `terrain._sitio`. */
function sitio(x, y, lo, hi, radius, cabe) {
  const ring = Math.max(Math.abs(x), Math.abs(y))
  const anillos = []
  for (let k = 0; k <= hi - lo; k++) anillos.push(lo + ((ring - lo + k) % (hi - lo + 1)))
  for (let r = Math.max(lo, hi + 1); r < radius; r++) anillos.push(r)
  for (const r of anillos) {
    const start = Math.floor((stepOf(ring, x, y) * r) / ring)
    for (let step = 0; step < 8 * r; step++) {
      const cell = ringCell(r, start + step)
      if (cabe(cell)) return cell
    }
  }
  return null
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
  return cacheMap(config.caches, Number(seed)).get(`${x},${y}`) ?? null
}

/**
 * Si esta celda esconde un **cofre**. Espejo de `terrain.has_chest`.
 *
 * La misma aritmética que el servidor, con el mismo hash y la misma semilla: es lo que permite que el
 * mapa marque la celda **exacta** en la que el servidor va a dar el cofre. Si las dos mitades se
 * separaran, el mapa señalaría una celda y al conquistarla no habría nada.
 */
export function hasChest(x, y, config, seed) {
  const odds = Math.max(2, Number(config?.chests?.odds ?? 0))
  if (!odds || seed == null) return false
  if (cellRing(x, y) < 2) return false
  if (cacheKey(x, y, config, seed) != null) return false
  // Rebotado sobre sí mismo, igual que en el servidor: con una sola pasada el hash es lineal y los
  // cofres salen en diagonales. Ver el bloque de `terrain.has_chest`.
  const mixed = cellHash(x * 73 + (Number(seed) % 8192), y * 41 + 977)
  return cellHash(mixed % 65536, Math.floor(mixed / 65536) % 65536) % odds === 0
}

/**
 * La clase de yacimiento que hay bajo esta celda (`'hielo'`, `'metales'`...), o `null`.
 *
 * Espejo de `terrain.yacimiento` del servidor; `tests_yacimientos.py` ejecuta este fichero con Node
 * y comprueba que las dos mitades coinciden. Las clases y sus frecuencias llegan en `/config/`.
 */
export function yacimiento(x, y, config, seed) {
  const datos = config?.yacimientos
  if (!datos || seed == null) return null
  if (cellRing(x, y) < 1 || !inWorld(x, y, config)) return null
  return garantizados(datos, Number(seed)).get(`${x},${y}`)
    ?? natural(x, y, datos, Number(seed))
}

/** El yacimiento que le toca a la celda por sorteo. Espejo de `terrain._natural`. */
function natural(x, y, datos, seed) {
  let mixed = cellHash(x * 97 + 11, y * 89 + 5)
  mixed = cellHash((mixed % 65536) + (seed % 65536), Math.floor(mixed / 65536))
  mixed = cellHash(mixed % 65536, Math.floor(mixed / 65536))
  const roll = Math.floor((mixed * 1000) / 4294967296)
  let tope = 0
  for (const clase of datos.clases) {
    tope += clase.por_mil
    if (roll < tope) return clase.key
  }
  return null
}

// Por catálogo y semilla: el bucle de dibujo pregunta por cada celda y por fotograma.
const garantizadosMemo = new WeakMap()

/** Los que se ponen para que no falte ninguna clase cerca. Espejo de `terrain._garantizados`. */
function garantizados(datos, seed) {
  if (!garantizadosMemo.has(datos)) garantizadosMemo.set(datos, new Map())
  const porSemilla = garantizadosMemo.get(datos)
  const hecho = porSemilla.get(seed)
  if (hecho) return hecho

  const hay = new Map()
  for (let ring = 1; ring <= datos.anillo_cercano; ring++) {
    for (let step = 0; step < 8 * ring; step++) {
      const [x, y] = ringCell(ring, step)
      hay.set(`${x},${y}`, natural(x, y, datos, seed))
    }
  }
  const puestos = new Map()
  datos.clases.forEach((clase, index) => {
    const clases = [...hay.values()]
    if (clases.includes(clase.key)) return
    const cerca = [...hay.keys()]
    let libres = cerca.filter((cell) => hay.get(cell) === null)
    if (libres.length === 0) {
      libres = cerca.filter((cell) => clases.filter((c) => c === hay.get(cell)).length > 1)
    }
    let mixed = cellHash(seed * 61 + 17, 4001 + index * 1009)
    mixed = cellHash(mixed % 65536, Math.floor(mixed / 65536))
    const cell = libres[Math.floor((mixed * libres.length) / 4294967296)]
    hay.set(cell, clase.key)
    puestos.set(cell, clase.key)
  })
  porSemilla.set(seed, puestos)
  return puestos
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
 * straight through to the coordinates.
 */
export function liveDefence(parcel, x, y, config, origin) {
  if (parcel?.defence == null) return cellDefence(x, y, config, origin)
  return Number(parcel.defence)
}

