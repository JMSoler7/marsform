/**
 * Arnés desechable para mirar el mapa sin pasar por el login.
 *
 * El mapa es un canvas, así que un cambio visual solo se puede comprobar mirándolo. Esto
 * monta MapCanvas con props a mano y el servidor de Vite lo sirve sin tocar configuración.
 * Borrar cuando el mapa esté cerrado - no forma parte de `vite build`.
 *
 *   ?placing  saca la rejilla de agrimensor
 *   ?fresh    una colonia recién aterrizada, con una sola parcela
 *   ?big      una colonia grande: el caso malo de rendimiento, con cientos de celdas libres
 *             a la vista alrededor de un recinto ancho
 *   ?perf     el contador de fotograma (también con la tecla `p`)
 *   ?parque   un taller de cada chasis, para comprobar las seis chapas de función
 *   ?obras    uno de cada edificio de apoyo, para comprobar las nueve siluetas nuevas
 *   ?solo=k   un único edificio en el mapa, para mirar su silueta sin vecinos
 */

import React from 'react'
import ReactDOM from 'react-dom/client'
import MapCanvas from './components/MapCanvas'
import BattleScreen from './components/BattleScreen'
import DebugToggle from './components/DebugToggle'
import { setInstant } from './game/debug'
import ResourceBar from './components/ResourceBar'
import SidePanel, { SECTIONS } from './components/SidePanel'
import { CELL, cellAction, opensPanel } from './game/selection'
import './index.css'

const now = Date.now()
const params = new URLSearchParams(window.location.search)
const fresh = params.has('fresh')
const big = params.has('big')
const parque = params.has('parque')
const obras = params.has('obras')
// ?still apaga las animaciones. Es para las capturas: el navegador headless congela el reloj de
// CSS, así que la animación de entrada al asedio se queda en su primer fotograma y sale la
// pantalla lavada de polvo — una captura que no dice nada de lo que se quería mirar.
if (params.has('still')) document.documentElement.classList.add('no-anim')
// ?instant arranca con el interruptor de obra instantánea encendido, para poder mirarlo puesto.
if (params.has('instant')) setInstant(true)

const CONFIG = {
  defence: { base: '5', growth: '1.25', spread: '0.3', recovery_seconds: '300' },
  siege: { control: '100', hold_at: '50', drain: '1.5', pressure: '14', hold_per_power: '3.5',
    track_half: 0.5, footprint: 0.8, snap: 0.125 },
  origin: { x: 0, y: 0, name: 'Núcleo de la Colonia' },
  boss: { block: '5', min_ring: '2', defence: '1', loot: '1' },
  caches: {
    bands: [
      { from: 3, to: 5, key: 'cryo' },
      { from: 6, to: 8, key: 'mortero' },
      { from: 10, to: 12, key: 'zumbador' },
      { from: 14, to: 16, key: 'rodillo' },
      { from: 19, to: 21, key: 'remachadora' },
    ],
  },
  market: { food_price: '0.25', stipend_rate: '0.1', stipend_cap: '200' },
  // El arnés concede las herramientas de depuración: es lo que hace aparecer el interruptor de
  // obra instantánea en la esquina del mapa.
  debug: { tools: true },
  support: { watchtower_sight: 7 },
  // ?edge=N acerca el borde del mundo para poder mirarlo sin recorrer cincuenta anillos. En la
  // partida de verdad el radio es 50 y el borde solo se ve al final.
  world: (() => {
    const radius = Number(params.get('edge') ?? 50)
    return { radius, cells: (2 * radius + 1) ** 2 }
  })(),
}

const ME = 'joan'

/**
 * Una colonia grande, generada: un bloque de once por once alrededor del Núcleo.
 *
 * Es el caso que hundía el mapa. Un recinto así deja a la vista todo su perímetro más dos
 * anillos de suelo libre — del orden de doscientas celdas infestadas — y a tres artrópodos
 * vectoriales por celda eso eran decenas de miles de trazados por fotograma. Con `?perf` se ve
 * en números lo que cuesta ahora.
 */
const SPREAD = 5
const BIG_CITY = []
for (let x = -SPREAD; x <= SPREAD; x++) {
  for (let y = -SPREAD; y <= SPREAD; y++) {
    if (x === 0 && y === 0) continue
    const pick = (Math.abs(x * 7 + y * 3) + 11) % 5
    // Una de cada siete se deja como explanada sin construir, que es lo que se ve de verdad.
    const empty = (x + y) % 7 === 0
    const key = ['solar', 'pozo', 'huerto', 'banco', 'raso'][pick]
    BIG_CITY.push([x, y, empty ? null : key, empty ? 0 : 1 + ((x * y + 9) % 5), false])
  }
}

/** Un taller de cada chasis, en fila: la comprobación de las seis chapas de función. */
const PARQUE = [
  // La fila del Núcleo se salta: (0,0) es el módulo de aterrizaje y se lo come.
  [-1, 1, 'raso', 2, false], [0, 1, 'cryo', 3, false], [1, 1, 'mortero', 1, false],
  [-1, 2, 'zumbador', 4, false], [0, 2, 'rodillo', 2, false], [1, 2, 'remachadora', 5, false],
  [-1, 3, 'solar', 3, false], [0, 3, 'huerto', 2, false], [1, 3, 'banco', 1, false],
]

/**
 * Uno de cada edificio de los que no producen, para comprobar las ocho siluetas nuevas.
 *
 * En dos filas y con la batería en el medio de la de abajo: las tres siluetas altas — grúa, vigía
 * y batería — tienen que poder separarse de un vistazo, así que se ponen a la vista una junto a
 * otra en vez de repartidas.
 */
const OBRAS = [
  [-1, 1, 'grua', 1, false], [0, 1, 'vigia', 1, false], [1, 1, 'bateria', 1, false],
  [-1, 2, 'almacen', 1, false], [0, 2, 'bunker', 1, false], [1, 2, 'cargas', 1, false],
  [-1, 3, 'depuradora', 1, false], [0, 3, 'arsenal', 1, false], [1, 3, 'cochera', 1, false],
]

// ?solo=clave deja un único edificio en el mapa, para mirar una silueta sin nada al lado.
const solo = params.get('solo')

// El edificio en el centro y ocho parcelas vacías alrededor, para que la muralla quede a un anillo
// de distancia y no le tape media silueta.
const SOLO = solo ? [[0, 2, solo, 1, false], ...[[-1, 1], [0, 1], [1, 1], [-1, 2], [1, 2],
  [-1, 3], [0, 3], [1, 3]].map(([x, y]) => [x, y, null, 0, false])] : []

/** [x, y, clave, nivel, parado] */
const CITY = solo ? SOLO : fresh
  ? [[0, 1, 'raso', 1, false]]
  : obras ? OBRAS : parque ? PARQUE : big ? BIG_CITY : [
    [-1, 0, 'solar', 3, false],
    [1, 0, 'pozo', 2, false],
    [0, 1, 'raso', 2, false],
    [1, 1, 'huerto', 4, false],
    [-1, 1, 'huerto', 1, true],
    [0, 2, 'banco', 2, false],
    [1, 2, 'solar', 1, false],
    [-1, 2, null, 0, false],
    [0, 3, 'raso', 3, false],
    [1, 3, null, 0, false],
  ]

const ROLES = {
  raso: 'shooter', cryo: 'freezer', mortero: 'mortar',
  zumbador: 'scout', rodillo: 'roller', remachadora: 'mender',
}
const WORKSHOP_KEYS = new Set(Object.keys(ROLES))

/** Lo que el servidor manda como nombre. Aquí a mano, para que la captura no mienta. */
const NAMES = {
  solar: 'Placa solar', pozo: 'Pozo de hielo', huerto: 'Huerto', banco: 'Banco',
  grua: 'Grúa', almacen: 'Almacén', depuradora: 'Depuradora', arsenal: 'Arsenal',
  bunker: 'Búnker', vigia: 'Torre de vigía', cargas: 'Silo de cargas',
  bateria: 'Batería de sitio', cochera: 'Cochera',
  raso: 'Taller del Trípode', cryo: 'Taller de la Nevera', mortero: 'Taller de la Oruga',
  zumbador: 'Taller del Zumbador', rodillo: 'Taller del Rodillo',
  remachadora: 'Taller de la Remachadora',
}

const parcels = new Map()

CITY.forEach(([x, y, key, level, stopped]) => {
  parcels.set(`${x},${y}`, {
    x, y, owner: ME, blueprint: key, blueprint_name: NAMES[key] ?? key, blueprint_icon: '',
    blueprint_kind: WORKSHOP_KEYS.has(key) ? 'soldier' : 'producer',
    resource: key === 'huerto' ? 'food' : key === 'solar' ? 'energy'
      : key === 'pozo' ? 'water' : key === 'banco' ? 'money' : null,
    level,
    pending: key === 'banco' ? '512' : '0',
    capacity: key === 'banco' ? '600' : '0',
    rate: key === 'banco' ? '0.2' : '0.0139',
    running: !stopped,
    soldier: WORKSHOP_KEYS.has(key)
      ? { id: x * 10 + y, x, y, level, power: String(2 * level), role: ROLES[key],
        reach: 2, supplied: !stopped, slots: level >= 5 ? 2 : 1, out: 0 }
      : null,
    _syncedAt: now,
  })
})

// La batería, apuntando a una celda libre de fuera: es lo que dibuja la línea de puntería.
if (obras) {
  const battery = parcels.get('1,1')
  if (battery) {
    battery.battery = {
      range: 2, ceiling: '0.20', ammo_per_hour: '120',
      target: { x: 3, y: 0 }, suppression: '0.13',
    }
  }
}

// Dos obras: una a medias y otra recién empezada, para ver el andamio a dos alturas.
if (obras) {
  parcels.set('2,1', {
    x: 2, y: 1, owner: ME, blueprint: 'banco', blueprint_name: 'Banco',
    blueprint_kind: 'producer', resource: 'money', level: 0, pending: '0', capacity: '0',
    rate: '0.2', building: { to: 1, left: 1800, total: 3600, rush: '900' }, _syncedAt: now,
  })
  parcels.set('2,2', {
    x: 2, y: 2, owner: ME, blueprint: 'vigia', blueprint_name: 'Torre de vigía',
    blueprint_kind: 'support', resource: null, level: 0, pending: '0', capacity: '0',
    rate: '0', building: { to: 1, left: 13000, total: 14400, rush: '4200' }, _syncedAt: now,
  })
}

// Una celda libre castigada por un asedio anterior: se ve con brechas y humo, y se cura sola.
parcels.set('2,3', { x: 2, y: 3, owner: null, defence: '2.4', max_defence: '9.1', ring: 3, _syncedAt: now })

// Aquí había otra colonia al lado, para comprobar que su muralla salía de otro color. Se ha ido con
// el multijugador: el mapa solo devuelve lo tuyo y lo libre, así que una colonia ajena en el arnés
// sería una comprobación de algo que ya no puede pasar.

const PLAYER = {
  username: ME,
  // La semilla decide dónde cayó cada máquina perdida. Con la 1, el servidor las pone en
  // (-3,3) cryo · (6,8) mortero · (-12,-6) zumbador: es la comprobación de que las dos mitades
  // del cálculo caen en la misma celda, que es el único fallo aquí que rompería el juego en
  // silencio - el jugador conquistaría lo que ve y no recibiría nada.
  map_seed: 1,
  unlocked: [],
  level: 7,
  xp: 2100,
  xp_into: 190,
  xp_next: 840,
  siege_funds: '390',
  money: '1840',
  // Las cuadrillas: dos, una ocupada, para ver el indicador en su estado normal.
  crews: 2,
  crews_busy: 1,
  // Cargas de demolición fabricadas, para ver el mando en la bandeja del asedio.
  charges: 2,
  // Producción y consumo por hora, como los manda el servidor.
  production: { energy: '180.0', water: '100.0', food: '45.0' },
  consumption: { energy: '96.0', water: '40.0', food: '30.0' },
  headroom: { energy: '84.0', water: '60.0', food: '15.0' },
  stipend: '42', buildings: CITY.length,
  soldiers: CITY.filter(([, , k]) => WORKSHOP_KEYS.has(k)).map(([x, y, k, level]) => ({
    id: x * 10 + y, x, y, level, role: ROLES[k],
    slots: level >= 5 ? 2 : 1, out: level >= 5 ? 1 : 0,
    type: { key: k, name: NAMES[k].replace(/^Taller (del |de la ) ?/, ''), icon: '' },
    power: String(2 * level), reach: 2,
    deployed: false, supplied: true,
  })),
  _syncedAt: now,
}

// El catálogo tal y como lo manda el servidor: **solo productores**, precios en monedas y tasas
// por segundo. Los talleres no se listan — se encuentran por el mapa — así que aquí tampoco.
const BLUEPRINTS = [
  { key: 'solar', name: 'Placa solar', kind: 'producer', produces: 'energy', description: 'Convierte el sol en electricidad. No consume nada, así que siempre se puede empezar por aquí.', build_cost: { money: '120' }, upkeep_lvl1: {}, capacity_lvl1: '0', rate_lvl1: '0.0167', max_level: 10, build_seconds: 60 },
  { key: 'pozo', name: 'Pozo de hielo', kind: 'producer', produces: 'water', description: 'Saca agua del hielo del subsuelo con electricidad.', build_cost: { money: '280' }, upkeep_lvl1: { energy: '0.0083' }, capacity_lvl1: '0', rate_lvl1: '0.0139', max_level: 10, build_seconds: 300 },
  { key: 'huerto', name: 'Huerto', kind: 'producer', produces: 'food', description: 'Invernadero hidropónico. Riega con agua y da comida.', build_cost: { money: '250' }, upkeep_lvl1: { water: '0.0111' }, capacity_lvl1: '0', rate_lvl1: '0.0125', max_level: 10, build_seconds: 900 },
  { key: 'banco', name: 'Banco', kind: 'producer', produces: 'money', description: 'La única fuente de monedas de la colonia, y lo único que se acumula.', build_cost: { money: '700' }, upkeep_lvl1: { food: '0.0083', energy: '0.0069' }, capacity_lvl1: '600', rate_lvl1: '0.2', max_level: 10, build_seconds: 3600 },
  // Los ocho que no producen. Las mismas cifras que la migración 0024, para que la captura del
  // menú no mienta: es la pantalla donde se compara tiempo contra caudal contra precio.
  { key: 'almacen', name: 'Almacén', kind: 'support', produces: null, description: 'Dobla el silo de los bancos que tenga pegados.', build_cost: { money: '600' }, upkeep_lvl1: { energy: '0.0056' }, capacity_lvl1: '0', rate_lvl1: '0', max_level: 1, build_seconds: 2700 },
  { key: 'grua', name: 'Grúa', kind: 'support', produces: null, description: 'Una cuadrilla más: otra obra a la vez.', build_cost: { money: '900' }, upkeep_lvl1: { energy: '0.0111', food: '0.0056' }, capacity_lvl1: '0', rate_lvl1: '0', max_level: 1, build_seconds: 7200 },
  { key: 'depuradora', name: 'Depuradora', kind: 'support', produces: null, description: 'Baja un 20 % el consumo de los edificios que tenga pegados.', build_cost: { money: '1400' }, upkeep_lvl1: { energy: '0.0167' }, capacity_lvl1: '0', rate_lvl1: '0', max_level: 1, build_seconds: 10800 },
  { key: 'bunker', name: 'Búnker', kind: 'support', produces: null, description: 'Tus asedios empiezan con un 25 % más de terreno que perder.', build_cost: { money: '2200' }, upkeep_lvl1: { food: '0.0167' }, capacity_lvl1: '0', rate_lvl1: '0', max_level: 1, unique: true, build_seconds: 10800 },
  { key: 'arsenal', name: 'Arsenal', kind: 'support', produces: null, description: 'Tus asedios empiezan con más presupuesto.', build_cost: { money: '2500' }, upkeep_lvl1: { energy: '0.0139', food: '0.0111' }, capacity_lvl1: '0', rate_lvl1: '0', max_level: 1, unique: true, build_seconds: 10800 },
  { key: 'vigia', name: 'Torre de vigía', kind: 'support', produces: null, description: 'Ve siete celdas a la redonda, niebla incluida.', build_cost: { money: '1600' }, upkeep_lvl1: { energy: '0.0194' }, capacity_lvl1: '0', rate_lvl1: '0', max_level: 1, build_seconds: 14400 },
  { key: 'cargas', name: 'Silo de cargas', kind: 'support', produces: null, description: 'Fabrica una carga de demolición cada cuatro horas.', build_cost: { money: '3000' }, upkeep_lvl1: { energy: '0.0222', water: '0.0139' }, capacity_lvl1: '0', rate_lvl1: '0', max_level: 1, unique: true, build_seconds: 18000 },
  { key: 'bateria', name: 'Batería de sitio', kind: 'support', produces: null, description: 'Bombardea una celda enemiga y la ablanda un anillo entero.', build_cost: { money: '4000' }, upkeep_lvl1: { energy: '0.0333' }, capacity_lvl1: '0', rate_lvl1: '0', max_level: 1, build_seconds: 21600 },
  { key: 'cochera', name: 'Cochera', kind: 'support', produces: null, description: 'Pegada a un taller, le da una plaza más.', build_cost: { money: '2200' }, upkeep_lvl1: { energy: '0.0111', food: '0.0083' }, capacity_lvl1: '0', rate_lvl1: '0', max_level: 1, build_seconds: 14400 },
]

/* ── ?arena : el tablero de asedio con la Serpiente ───────────────────── */

const SERPIENTE = [
  '#############', 'E...........#', '###########.#', '##..........#',
  '###########.#', '#...........#', '#.###########', '#..........##',
  '#..........##', '#.###########', '#.....O######', '#############',
]

function parseTemplate(rows) {
  const rubble = []; const entries = []; let centre = null
  rows.forEach((row, y) => [...row].forEach((ch, x) => {
    if (ch === '#') rubble.push([x, y])
    else if (ch === 'E') entries.push([x, y])
    else if (ch === 'O') centre = [x, y]
  }))
  return { width: rows[0].length, height: rows.length, centre, entries, rubble }
}

/** La ruta: mismo recorrido que calcula el servidor, replicado para la sonda. */
function routeOf(board) {
  const blocked = new Set(board.rubble.map(([x, y]) => `${x},${y}`))
  const field = new Map([[board.centre.join(','), 0]])
  const queue = [board.centre]
  while (queue.length) {
    const [x, y] = queue.shift()
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx; const ny = y + dy; const k = `${nx},${ny}`
      if (nx < 0 || ny < 0 || nx >= board.width || ny >= board.height) continue
      if (field.has(k) || blocked.has(k)) continue
      field.set(k, field.get(`${x},${y}`) + 1)
      queue.push([nx, ny])
    }
  }
  const paths = []
  board.entries.forEach(([ex, ey]) => {
    let [x, y] = [ex, ey]
    const walk = [[x, y]]
    for (let i = 0; i < 400; i++) {
      let best = null; let bestD = field.get(`${x},${y}`)
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const d = field.get(`${x + dx},${y + dy}`)
        if (d != null && d < bestD) { bestD = d; best = [x + dx, y + dy] }
      }
      if (!best) break
      ;[x, y] = best
      walk.push([x, y])
    }
    paths.push(walk)
  })
  return paths
}

/*
 * El informe de una celda atacable, para el panel de batalla.
 *
 * Su tablero es **el de verdad**: la misma plantilla y las mismas funciones que usa la sonda de la
 * arena, así que la miniatura del informe se prueba con la forma que va a tener en la partida —
 * trece por doce y con el recorrido entero. Antes era un 9×7 inventado, y con la miniatura dibujada
 * a pincel eso dejaba sin probar justo lo que hay que mirar: si la roca y el camino se distinguen a
 * veinte píxeles de celda.
 */
const BRIEFING = (() => {
  const board = parseTemplate(SERPIENTE)
  board.paths = routeOf(board)
  board.route = [...new Set(board.paths.flat().map((c) => c.join(',')))]
    .map((k) => k.split(',').map(Number))
  return {
    x: 2, y: 3, ring: 3, defence: '2.4', max_defence: '9.1', loot: '364',
    total_waves: 3, hold_at: '50', adjacent: true, siege_elsewhere: null, soldiers: 2, power: '10',
    force: [
      { attackers: 3, health: '25.4', power: '1' },
      { attackers: 4, health: '40.6', power: '1' },
      { attackers: 6, health: '61.0', power: '1' },
    ],
    board,
  }
})()

function ArenaHarness() {
  const board = React.useMemo(() => {
    const b = parseTemplate(SERPIENTE)
    b.paths = routeOf(b)
    b.route = [...new Set(b.paths.flat().map((c) => c.join(',')))].map((k) => k.split(',').map(Number))
    b.track = b.paths.map((path) => path.map(([x, y]) => [x + 0.5, y + 0.5]))
    b.archetype = 'serpiente'
    b.archetype_name = 'La Serpiente'
    return b
  }, [])
  const playing = params.has('playing')

  const siege = {
    id: 1, x: 2, y: 3, ring: 3, board, wave: playing ? 1 : 0, total_waves: 3,
    control: '86', ceiling: '100', hold_at: '50', holding: true, outcome: '', active: true,
    force: [], next_wave: [],
    // Dos alambradas puestas en el camino, para ver el dibujo y el mando de la bandeja.
    wires: [[11, 3], [3, 5]],
    wire_cost: '12',
    // Un chasis de cada uno de los seis roles: es la única forma de comprobar de un vistazo que
    // las seis siluetas se distinguen en el tablero y no solo en la hoja de contactos.
    // En **puntos** y no en casillas, con decimales: es lo que manda el servidor desde la
    // colocación libre. Dos de ellas van pegadas a propósito —a 0,8 de distancia, el mínimo legal— para ver que la
    // huella deja ponerlas casi juntas y no más.
    units: [
      { id: 1, soldier: 1, x: 5.5, y: 3.5, level: 3, type: 'raso', role: 'shooter', power: '6', reach: 3 },
      { id: 2, soldier: 2, x: 6.3, y: 3.5, level: 1, type: 'cryo', role: 'freezer', power: '0', reach: 3 },
      { id: 3, soldier: 3, x: 4.5, y: 8.5, level: 2, type: 'mortero', role: 'mortar', power: '6', reach: 6 },
      { id: 4, soldier: 4, x: 7.5, y: 8.5, level: 4, type: 'zumbador', role: 'scout', power: '0', reach: 4 },
      { id: 5, soldier: 5, x: 3.5, y: 5.5, level: 2, type: 'rodillo', role: 'roller', power: '9', reach: 1.5 },
      { id: 6, soldier: 6, x: 9.5, y: 3.5, level: 1, type: 'remachadora', role: 'mender', power: '4.5', reach: 2 },
    ],
  }

  const CHASSIS = [
    ['raso', 'Trípode', 'shooter'], ['cryo', 'Nevera', 'freezer'],
    ['mortero', 'Oruga', 'mortar'], ['zumbador', 'Zumbador', 'scout'],
    ['rodillo', 'Rodillo', 'roller'], ['remachadora', 'Remachadora', 'mender'],
  ]
  const troops = CHASSIS.map(([key, name, role], i) => ({
    id: i + 1, x: i + 1, y: 1, level: (i % 4) + 1,
    type: { key, name },
    role,
    power: String((i + 1) * 2), reach: role === 'roller' || role === 'mender' ? 1 : 2,
    deployed: i < 3, supplied: true,
  }))

  const frames = playing ? [
    {
      t: 12,
      enemies: [
        { i: 10, x: 5, y: 1, h: '24' }, { i: 11, x: 3, y: 1, h: '9' },
        { i: 12, x: 10, y: 5, h: '22' }, { i: 13, x: 2, y: 5, h: '14' },
      ],
      shots: [], killed: [], control: '90',
    },
    {
      t: 13,
      enemies: [
        { i: 10, x: 6, y: 1, h: '18' }, { i: 11, x: 4, y: 1, h: '9' },
        { i: 12, x: 9, y: 5, h: '22' }, { i: 13, x: 3, y: 5, h: '14' },
      ],
      shots: [[1, 10], [2, 12]], killed: [], control: '86',
    },
  ] : []

  const wave = playing ? { frames, enemies: [10, 11, 12, 13].map((id) => ({ id, health: '24' })), loot: '0' } : null

  return (
    <BattleScreen
      siege={siege}
      player={{ ...PLAYER, soldiers: troops }}
      wave={wave}
      busy={false}
      error={null}
      onPlace={() => {}}
      onRecall={() => {}}
      onWave={() => {}}
      onAbandon={() => {}}
      onLeave={() => {}}
    />
  )
}

function Harness() {
  const [selected, setSelected] = React.useState(() => {
    const raw = params.get('sel')
    if (!raw) return { x: 1, y: 1 }
    const [x, y] = raw.split(',').map(Number)
    return { x, y }
  })
  const [section, setSection] = React.useState(params.get('tab') ?? SECTIONS.PARCEL)
  const [dockOpen, setDockOpen] = React.useState(params.get('dock') !== 'closed')

  // ?out=N aleja el mapa N pasos, para poder mirar los niveles de detalle en una captura. El
  // zoom vive en un ref dentro de MapCanvas, así que la vía más corta es pulsarle el botón.
  React.useEffect(() => {
    const steps = Number(params.get('out') ?? 0)
    if (!steps) return
    const button = [...document.querySelectorAll('.map-btn')].find((b) => b.textContent === '−')
    for (let i = 0; i < steps; i++) button?.click()
  }, [])
  const [texts, setTexts] = React.useState([])

  const spawn = (x, y) => {
    const id = Math.random()
    setTexts((prev) => [...prev, {
      id, x, y, text: '+340', color: '#7FC96B', createdAt: Date.now(),
    }])
    setTimeout(() => setTexts((prev) => prev.filter((t) => t.id !== id)), 1400)
  }

  const key = selected ? `${selected.x},${selected.y}` : null
  const parcel = key ? parcels.get(key) : null
  const free = !parcel?.owner && !(selected?.x === 0 && selected?.y === 0)

  return (
    <div className="game-shell" style={{ '--dock-w': dockOpen ? '348px' : '48px' }}>
      <MapCanvas
        parcels={parcels}
        username={ME}
        player={PLAYER}
        config={CONFIG}
        selected={selected}
        onSelect={(x, y) => {
          setSelected({ x, y })
          spawn(x, y)
          const action = cellAction(parcels.get(`${x},${y}`), {
            username: ME, origin: CONFIG.origin, x, y,
          })
          setSection(action === CELL.BUILD ? SECTIONS.BUILDINGS : SECTIONS.PARCEL)
          if (opensPanel(action)) setDockOpen(true)
        }}
        onDropBuild={() => {}}
        onRelocate={(from, to) => {
          const src = parcels.get(`${from.x},${from.y}`)
          parcels.set(`${to.x},${to.y}`, { ...src, x: to.x, y: to.y })
          parcels.set(`${from.x},${from.y}`, {
            ...src, x: from.x, y: from.y, blueprint: null, level: 0, soldier: null,
          })
          setSelected({ ...to })
        }}
        floatingTexts={texts}
        origin={CONFIG.origin}
        placing={section === SECTIONS.BUILDINGS}
      />
      <div className="hud-layer">
        <ResourceBar player={PLAYER} config={CONFIG} />
        <DebugToggle config={CONFIG} />
        <SidePanel
          section={section}
          onSection={setSection}
          error={null}
          selected={selected}
          parcel={parcel}
          player={PLAYER}
          config={CONFIG}
          blueprints={BLUEPRINTS}
          soldierTypes={[]}
          busy={false}
          buildTarget={parcel?.owner === ME && parcel.level < 1 ? selected : null}
          briefing={free ? BRIEFING : null}
          onSiege={() => {}}
          onShowSoldier={(x, y) => setSelected({ x, y })}
          onBuild={() => {}}
          onUpgrade={() => {}}
          onCollect={() => {}}
          onClaim={() => {}}
          onLogout={() => {}}
          collapsed={!dockOpen}
          onToggle={() => setDockOpen((open) => !open)}
        />
      </div>
    </div>
  )
}

ReactDOM.createRoot(document.getElementById('root')).render(
  params.has('arena') ? <ArenaHarness /> : <Harness />,
)
