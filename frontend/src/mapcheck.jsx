/**
 * Arnés desechable para mirar el mapa sin pasar por el login.
 *
 * El mapa es un canvas, así que un cambio visual solo se puede comprobar mirándolo. Esto
 * monta MapCanvas con props a mano y el servidor de Vite lo sirve sin tocar configuración.
 * Borrar cuando el mapa esté cerrado - no forma parte de `vite build`.
 *
 *   ?tab=…    la sección de la consola, en castellano: recursos | piezas | otros | parque | ayuda
 *   ?sel=x,y  la celda elegida, que es lo que abre su popup (ver `ParcelPopup`)
 *   ?mano=k   una ficha cogida: el modo de plantar a clics, con su marca en el catálogo
 *   ?fresh    una colonia recién aterrizada, con una sola parcela
 *   ?big      una colonia grande: el caso malo de rendimiento, con cientos de celdas libres
 *             a la vista alrededor de un recinto ancho
 *   ?perf     el contador de fotograma (también con la tecla `p`)
 *   ?parque   un taller de cada chasis, para comprobar las seis chapas de función
 *   ?obras    uno de cada edificio de apoyo, para comprobar las nueve siluetas nuevas
 *   ?solo=k   un único edificio en el mapa, para mirar su silueta sin vecinos
 *
 * **Lo que este arnés no tiene: Escape.** La pila de Escape vive en `GamePage` (ver `useEscape`) y
 * aquí no se copia a propósito: una segunda escalera de «qué deshace Escape» se desincronizaría con
 * la de verdad y las capturas dirían que funciona algo que en el juego no. Se comprueba contra el
 * juego real con `probe-lift.html?esc=x,y&go=/`, que pulsa la celda, pulsa la tecla y cuenta qué
 * queda en pantalla.
 */

import React from 'react'
import ReactDOM from 'react-dom/client'
import ArenaScreen from './components/ArenaScreen'
import MarkQueue from './components/MarkQueue'
import SweepDialog from './components/SweepDialog'
import { planFronts } from './game/operations'
import MapCanvas from './components/MapCanvas'
import BattleScreen from './components/BattleScreen'
import DebugToggle from './components/DebugToggle'
import DebugReset from './components/DebugReset'
import DebugSkip from './components/DebugSkip'
import DebugClock from './components/DebugClock'
import { setInstant } from './game/debug'
import ResourceBar from './components/ResourceBar'
import SidePanel, { SECTIONS, isBuildSection } from './components/SidePanel'
import ParcelPopup from './components/ParcelPopup'
import { CELL, cellAction, opensCatalogue, opensDetail } from './game/selection'
import Coach from './components/Coach'
import { cellLocked } from './game/locks'
import { suggestedCell, tutorialStep } from './game/tutorial'
import './index.css'

const now = Date.now()
const params = new URLSearchParams(window.location.search)
const fresh = params.has('fresh')
const big = params.has('big')
const parque = params.has('parque')
const obras = params.has('obras')
// ?bloque: un taller rodeado de sus ocho cocheras, que es el edificio de 3×3 del que habla
// `models.Parcel.attached_to`. Es donde se miran las ocho rampas y la mudanza del conjunto.
const bloque = params.has('bloque')
// `?boveda`: el informe y la arena de una celda guardada, con reina.
const guarded = params.has('boveda')
// ?still apaga las animaciones. Es para las capturas: el navegador headless congela el reloj de
// CSS, así que la animación de entrada al asedio se queda en su primer fotograma y sale la
// pantalla lavada de polvo — una captura que no dice nada de lo que se quería mirar.
if (params.has('still')) document.documentElement.classList.add('no-anim')
/*
 * ?clock=N adelanta el reloj del mapa N segundos.
 *
 * Hace falta para capturar animaciones largas: la cacería dura entre nueve y quince segundos y el
 * navegador headless corta el tiempo virtual a los pocos segundos, así que sin esto solo se puede
 * fotografiar el principio de la marcha y nunca el disparo. Se envuelve `requestAnimationFrame`
 * porque el reloj del mapa **es** su marca de tiempo: así se mueve todo lo que depende de él —el
 * bicho, el trazador, la sangre, el aro del recolector— sin que el mapa sepa que hay un arnés.
 */
const skew = Number(params.get('clock') ?? 0) * 1000
if (skew) {
  const raf = window.requestAnimationFrame.bind(window)
  window.requestAnimationFrame = (cb) => raf((t) => cb(t + skew))
}

// ?instant arranca con el interruptor de obra instantánea encendido, para poder mirarlo puesto.
if (params.has('instant')) setInstant(true)

const CONFIG = {
  // La curva de la defensa, con las cifras del sector recalibrado (radio 20, ×1,45): de aquí sale el
  // mapa de calor, así que un crecimiento viejo aquí pinta un mapa que el juego no tiene.
  defence: { base: '5', growth: '1.45', spread: '0.3', recovery_seconds: '300' },
  siege: { control: '100', hold_at: '50', drain: '1.5', pressure: '14', hold_per_power: '3.5',
    track_half: 0.5, footprint: 0.8, snap: 0.125,
    // Lo que cuesta cada rasgo, como lo manda el servidor: es de donde la ayuda saca los
    // porcentajes de los tres bichos con llave.
    traits: { veil_share: '0.35', plate_resist: '0.4', brood_count: 2, brood_share: '0.3' } },
  origin: { x: 0, y: 0, name: 'Núcleo de la Colonia' },
  boss: { block: '5', min_ring: '2', defence: '1', loot: '1' },
  // Las mismas bandas que `GAME_CACHE_BANDS`, con los edificios enterrados incluidos: es lo que
  // deja mirar el recolector, la grúa y la vigía medio hundidos en la arena sin jugar hasta el
  // anillo cinco. Si se mueven ahí, hay que moverlas aquí.
  caches: {
    bands: [
      { from: 3, to: 5, key: 'cryo', count: 1 },
      { from: 4, to: 6, key: 'recolector', count: 1 },
      { from: 2, to: 6, key: 'grua', count: 2 },
      { from: 5, to: 7, key: 'mortero', count: 1 },
      { from: 7, to: 9, key: 'zumbador', count: 1 },
      { from: 6, to: 10, key: 'vigia', count: 2 },
      { from: 10, to: 12, key: 'rodillo', count: 1 },
      { from: 13, to: 17, key: 'grua', count: 1 },
      { from: 14, to: 16, key: 'remachadora', count: 1 },
      { from: 16, to: 19, key: 'vigia', count: 1 },
    ],
  },
  market: { stipend_rate: '0.1', stipend_cap: '200' },
  // Cómo se conquista. `?asedio` devuelve el tower defence, que es lo que hace el interruptor de
  // verdad: el panel de una celda libre cambia entero y el resto del juego no se entera.
  conquest: {
    mode: params.has('asedio') ? 'siege' : 'operations',
    work: '60', fronts: 3, yield_step: '0.4', verb_factor: '2', setback: '0.25',
    // La escalera de fases y las guarniciones, **en el mismo orden que las tuplas del servidor**: el
    // sorteo de la celda es por índice, así que reordenarlas aquí marcaría el mapa con las llaves de
    // otras celdas. Si se mueven en `operations.PHASES` o `bichos.ROSTERS`, se mueven aquí.
    // Con su **peso**, como lo manda el servidor: es lo que reparte el trabajo de una celda entre
    // sus fases, y de ahí sale el mapa de calor. Sin él, las capturas del calor mentirían.
    phases: [
      { key: 'prospeccion', name: 'Prospección', role: 'scout', ring: 10, weight: '1.5' },
      { key: 'enfriado', name: 'Enfriado', role: 'freezer', ring: 6, weight: '1.5' },
      { key: 'brecha', name: 'Brecha', role: 'mortar', ring: 8, weight: '3' },
      { key: 'limpieza', name: 'Limpieza', role: 'shooter', ring: 0, weight: '4' },
      { key: 'apuntalado', name: 'Apuntalado', role: 'mender', ring: 17, weight: '1.5' },
      { key: 'consolidacion', name: 'Consolidación', role: 'roller', ring: 13, weight: '1.5' },
    ],
    rosters: [
      { key: 'horda', name: 'Horda', min_ring: 0, forces: [] },
      { key: 'avanzada', name: 'Avanzada', min_ring: 3, forces: [] },
      { key: 'enjambre', name: 'Enjambre', min_ring: 5, forces: [] },
      { key: 'falange', name: 'Falange', min_ring: 7, forces: [] },
      { key: 'zapa', name: 'Zapa', min_ring: 9, forces: [] },
      { key: 'ariete', name: 'Ariete', min_ring: 12, forces: [] },
      { key: 'velo', name: 'El Velo', min_ring: 10, forces: ['prospeccion'] },
      { key: 'coraza', name: 'La Coraza', min_ring: 12, forces: ['brecha'] },
      { key: 'prole', name: 'La Prole', min_ring: 14, forces: ['consolidacion'] },
    ],
  },
  // El arnés concede las herramientas de depuración: es lo que hace aparecer el interruptor de
  // obra instantánea en la esquina del mapa.
  debug: { tools: true },
  support: { watchtower_sight: 7 },
  // ?edge=N acerca el borde del mundo para poder mirarlo sin recorrer el sector. Con el sector
  // recalibrado a radio 20 el borde ya se ve jugando, así que el valor por omisión es el de verdad.
  world: (() => {
    const radius = Number(params.get('edge') ?? 20)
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
    const key = ['solar', 'piezas', 'refrigerante', 'banco', 'raso'][pick]
    BIG_CITY.push([x, y, empty ? null : key, empty ? 0 : 1 + ((x * y + 9) % 5), false])
  }
}

/** Un taller de cada chasis, en fila: la comprobación de las seis chapas de función. */
const PARQUE = [
  // La fila del Núcleo se salta: (0,0) es el módulo de aterrizaje y se lo come.
  [-1, 1, 'raso', 2, false], [0, 1, 'cryo', 3, false], [1, 1, 'mortero', 1, false],
  [-1, 2, 'zumbador', 4, false], [0, 2, 'rodillo', 2, false], [1, 2, 'remachadora', 5, false],
  [-1, 3, 'solar', 3, false], [0, 3, 'opticas', 2, false], [1, 3, 'banco', 1, false],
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

/**
 * De qué taller es cada cochera, copiando el reparto del servidor: **el taller que toca**, y si toca
 * dos, el primero. Lo que importa aquí es que sea *uno*: la pertenencia es un dato
 * (`models.Parcel.attached_to`), no la adyacencia, y el arnés tiene que montar el mismo dato o las
 * capturas mienten sobre las rampas y sobre las plazas.
 */
const hostOf = (gx, gy) => CITY.find(
  ([x, y, key, lvl]) => WORKSHOP_KEYS.has(key) && lvl >= 1
    && Math.max(Math.abs(x - gx), Math.abs(y - gy)) === 1,
) ?? null

/** Cuántas cocheras **son** de esta celda. */
const garagesBy = (x, y) => CITY.filter(([gx, gy, key, lvl]) => {
  if (key !== 'cochera' || lvl < 1) return false
  const host = hostOf(gx, gy)
  return host !== null && host[0] === x && host[1] === y
}).length

/**
 * **La Fragua y su patio**: el edificio de 2×2, con sitio alrededor para mirarlo.
 *
 * La esquina de arriba a la izquierda es la que lleva el plano; las otras tres son patio. Aquí se
 * comprueba lo único que puede salir mal con una huella: que el edificio se dibuje **una vez y
 * centrado en su cuadrado**, y no cuatro veces o descolgado en una esquina.
 */
const FORGE_CITY = [
  [0, 1, 'fragua', 1, false],
  [1, 1, null, 0, false],
  [0, 2, null, 0, false],
  [1, 2, null, 0, false],
  [-1, 1, 'raso', 3, false],
  [-1, 2, 'banco', 2, false],
  [0, 3, 'solar', 4, false],
  [1, 3, 'piezas', 3, false],
]

/**
 * **La escalera del nivel, en fila**: la vista donde se juzga la norma del tramo.
 *
 * Una fábrica y un taller a cinco alturas cada uno, en el orden de su escalera. Es la única forma de
 * mirar «¿se ve en qué tramo está?», porque la pregunta no es cómo se ve un edificio suelto: es si
 * **dos edificios distintos se distinguen**. Ver `shapes.tierPad` y `buildings.tierOf`.
 */
const TIERS_ROW = [
  ...[1, 3, 5, 8, 10].map((level, i) => [i - 2, 1, 'piezas', level, false]),
  ...[1, 5, 10, 15, 20].map((level, i) => [i - 2, 3, 'raso', level, false]),
  ...[-2, -1, 0, 1, 2].map((x) => [x, 2, null, 0, false]),
]

/** [x, y, clave, nivel, parado] */
/**
 * El taller de (0,2) con sus ocho cocheras: el bloque de 3×3 entero.
 *
 * Y un solar de 3×3 vacío justo encima, en (0,-2), que es lo que hace falta para **mudarlo**: el
 * conjunto se mueve entero o no se mueve, así que sin nueve casillas libres el gesto no tiene dónde
 * aterrizar. Ahí arriba y no abajo para que quepan los dos en la misma captura; el gesto lo prueba
 * `probe-lift.html`.
 */
const BLOCK = [
  [0, 2, 'raso', 3, false],
  ...[[-1, 1], [0, 1], [1, 1], [-1, 2], [1, 2], [-1, 3], [0, 3], [1, 3]]
    .map(([x, y]) => [x, y, 'cochera', 1, false]),
  ...[[-1, -3], [0, -3], [1, -3], [-1, -2], [0, -2], [1, -2], [-1, -1], [0, -1], [1, -1]]
    .map(([x, y]) => [x, y, null, 0, false]),
]

const CITY = solo ? SOLO : fresh
  ? [[0, 1, 'raso', 1, false]]
  : params.has('fragua') ? FORGE_CITY
    : params.has('tramos') ? TIERS_ROW
    : bloque ? BLOCK : obras ? OBRAS : parque ? PARQUE : big ? BIG_CITY : [
    [-1, 0, 'solar', 3, false],
    [1, 0, 'piezas', 2, false],
    [0, 1, 'raso', 2, false],
    [1, 1, 'refrigerante', 4, false],
    [-1, 1, 'hidraulica', 1, true],
    [0, 2, 'banco', 2, false],
    // El recolector, al lado del banco: es donde se comprueba su señal. Cobra toda la colonia al
    // pulsarlo, así que lleva aro, flechas entrando y la chapa con el total — y el total sale de
    // los bancos de esta lista más la subvención del jugador. Ver `harvestSignal`.
    [-2, 2, 'recolector', 1, false],
    // Dos cocheras pegadas al taller del Trípode de (0,1): es donde se mira la **rampa** que las
    // une a él, que es la única forma de ver a qué taller le da plaza cada cochera. Ver
    // `paintAprons`.
    [1, 2, 'cochera', 1, false],
    [-1, 2, 'cochera', 1, false],
    [0, 3, 'raso', 3, false],
    [1, 3, null, 0, false],
  ]

const ROLES = {
  raso: 'shooter', cryo: 'freezer', mortero: 'mortar',
  zumbador: 'scout', rodillo: 'roller', remachadora: 'mender',
}
const WORKSHOP_KEYS = new Set(Object.keys(ROLES))

/**
 * La escalera de los componentes: qué produce cada fábrica. Es la copia de
 * `settings.GAME_COMPONENT_LADDER` que necesita el arnés para montar parcelas creíbles.
 */
const FACTORY_OF = {
  piezas: 'parts',
  refrigerante: 'coolant',
  explosivos: 'blast',
  opticas: 'optics',
  hidraulica: 'fluid',
  remaches: 'rivets',
}

/** Lo que el servidor manda como nombre. Aquí a mano, para que la captura no mienta. */
const NAMES = {
  solar: 'Placa solar', banco: 'Banco',
  piezas: 'Fábrica de piezas', refrigerante: 'Planta de refrigerante',
  explosivos: 'Fábrica de explosivos', opticas: 'Taller óptico',
  hidraulica: 'Planta hidráulica', remaches: 'Forja de remaches',
  grua: 'Grúa', almacen: 'Almacén', depuradora: 'Depuradora', arsenal: 'Arsenal',
  bunker: 'Búnker', vigia: 'Torre de vigía', cargas: 'Silo de cargas',
  bateria: 'Batería de sitio', cochera: 'Cochera', recolector: 'Recolector',
  fragua: 'La Fragua',
  raso: 'Taller del Trípode', cryo: 'Taller de la Nevera', mortero: 'Taller de la Oruga',
  zumbador: 'Taller del Zumbador', rodillo: 'Taller del Rodillo',
  remachadora: 'Taller de la Remachadora',
}

/*
 * Lo que valdría el nivel siguiente, como lo manda el servidor.
 *
 * La sonda no lo traía, así que el botón de subir de nivel y las cifras atenuadas del «→ después»
 * no se podían mirar nunca aquí. Hacen falta desde que los productores tienen escalera: es la
 * pantalla donde se juzga si el trato —más producción por más consumo, a un precio que crece más
 * deprisa que las dos— se lee de un vistazo. Los números son los de la 0033.
 */
/**
 * **Las escaleras de niveles**, como las manda `views.list_ladders`: la tabla que el panel de la
 * parcela dibuja abajo.
 *
 * Aquí las filas se **generan** con las curvas del plano en vez de copiarse del servidor, y esto es
 * lo que esa decisión significa: esta pantalla comprueba **el dibujo** —veinte filas dentro de 348
 * px, la fila de ahora marcada, los millares alineados, la columna de daño en un taller— y no la
 * aritmética. De que el precio de la fila sea el que se cobra responde `tests.LevelTableTests`, que
 * lo pide por la API. Un arnés que además garantizara las cifras estaría comprobando su propia
 * multiplicación, que es lo que pasó con el patio de La Fragua: montaba el dato mejor que el
 * servidor y tapó el fallo durante toda una tarde.
 *
 * Salen todas las edificaciones con techo, talleres incluidos: el catálogo de construir los esconde
 * —no se compran— y son justo los que llegan al nivel 20.
 */
const LADDERS = {}
const OUTPUT_GROWTH = {}
/* clave, techo, levantarlo, base del upgrade, crecimiento del precio, caudal nivel 1, daño nivel 1 */
;[
  ['banco', 10, 700, 500, 1.8, 0.2, null],
  ['solar', 10, 120, 90, 1.8, 0.0167, null],
  ['piezas', 10, 200, 140, 1.8, 0.0111, null],
  ['refrigerante', 10, 350, 250, 1.8, 0.0111, null],
  ['explosivos', 10, 500, 350, 1.8, 0.0111, null],
  ['opticas', 10, 650, 460, 1.8, 0.0111, null],
  ['hidraulica', 10, 800, 560, 1.8, 0.0111, null],
  ['remaches', 10, 950, 670, 1.8, 0.0111, null],
  // La cochera: cinco niveles a ×3, y su tercera columna son plazas y no caudal. Ver
  // `0054_las_cocheras_se_amplian`.
  ['cochera', 5, 2200, 2200, 3, 0, null],
  ['zumbador', 20, 280, 350, 1.35, 0, 0],
  ['raso', 20, 320, 420, 1.35, 0, 2],
  ['cryo', 20, 400, 500, 1.35, 0, 0],
  ['remachadora', 20, 520, 520, 1.35, 0, 4.5],
  ['mortero', 20, 540, 570, 1.35, 0, 6],
  ['rodillo', 20, 600, 710, 1.35, 0, 9],
].forEach(([key, top, build, base, price, rate, power]) => {
  // La salida crece a 1,75 en un productor y a 1,35 en un taller — la del taller es la misma que su
  // precio, la del productor no lo es a propósito (ver `BuildingBlueprint.output_growth`).
  const output = power === null ? 1.75 : 1.35
  OUTPUT_GROWTH[key] = output
  LADDERS[key] = Array.from({ length: top }, (unused, i) => ({
    level: i + 1,
    cost: { money: String(Math.round(i === 0 ? build : base * price ** i)) },
    rate: (rate * output ** i).toFixed(4),
    capacity: '0.00',
    upkeep: {},
    ...(power === null ? {} : { power: (power * output ** i).toFixed(2) }),
  }))
})

/**
 * Y **el trato del nivel siguiente sale de la misma tabla**.
 *
 * Aquí había una segunda escalera —otras bases, otro crecimiento (1,6 contra 1,8) y ningún taller—
 * que alimentaba las cifras «→ atenuadas» del panel. Con la tabla dibujada debajo, las dos salían
 * en la misma foto diciendo cosas distintas: el botón cobraba 2.304 por el nivel 3 y la tabla
 * pedía 1.620. Justo la mentira que la tabla existe para no contar.
 */
function nextLevelOf(key, level, rate, capacity, upkeep) {
  // Índice 0 = nivel 1, así que la fila `level` es la del nivel siguiente.
  const row = LADDERS[key]?.[level]
  if (!row || level < 1) return { next: null, cost: null }
  const factor = OUTPUT_GROWTH[key] ?? 1
  return {
    next: {
      level: row.level,
      rate: row.rate,
      capacity: String(Number(capacity) * factor),
      upkeep: Object.fromEntries(
        Object.entries(upkeep ?? {}).map(([k, v]) => [k, String(Number(v) * factor)])),
    },
    cost: row.cost,
  }
}

/** El caudal y el silo que le tocan a este nivel, de la misma tabla. */
function rateOf(key, level, fallback) {
  return LADDERS[key]?.[level - 1]?.rate ?? fallback
}

const parcels = new Map()

CITY.forEach(([x, y, key, level, stopped]) => {
  parcels.set(`${x},${y}`, {
    x, y, owner: ME, blueprint: key, blueprint_name: NAMES[key] ?? key, blueprint_icon: '',
    blueprint_kind: WORKSHOP_KEYS.has(key) ? 'soldier'
      : key === 'fragua' ? 'support' : 'producer',
    // La huella: dos en La Fragua, uno en todo lo demás. Es lo que hace que el mapa la dibuje
    // centrada en su cuadrado. Ver `models.BuildingBlueprint.footprint`.
    footprint: key === 'fragua' ? 2 : 1,
    resource: FACTORY_OF[key] ?? (key === 'solar' ? 'energy'
      : key === 'banco' ? 'money' : null),
    level,
    pending: key === 'banco' ? '512' : '0',
    // Del nivel que tiene, no del 1: con la tabla debajo, un banco de nivel 2 que dijera el caudal
    // del 1 se contradice consigo mismo dentro de la misma tarjeta.
    capacity: key === 'banco' ? String(600 * 1.75 ** (level - 1)) : '0',
    rate: rateOf(key, level, key === 'banco' ? '0.2' : '0.0139'),
    upkeep: FACTORY_OF[key] ? { energy: '0.0083' }
      : key === 'banco' ? { energy: '0.0111' } : {},
    running: !stopped,
    soldier: WORKSHOP_KEYS.has(key)
      ? {
        // El daño, de la misma tabla que la escalera del panel: ver `LADDERS`.
        id: x * 10 + y, x, y, level, power: LADDERS[key]?.[level - 1]?.power ?? String(2 * level),
        role: ROLES[key],
        reach: 2, supplied: !stopped, out: 0,
        // Las cocheras pegadas cuentan, aquí igual que en el servidor: cada una es una plaza, y el
        // panel las nombra. Ver `support.garage_bonus` y `paintAprons`.
        garage: garagesBy(x, y),
        slots: (level >= 5 ? 2 : 1) + garagesBy(x, y),
      }
      : null,
    _syncedAt: now,
  })
  // Y el trato del nivel siguiente, para que el panel pueda enseñarlo.
  const parcel = parcels.get(`${x},${y}`)
  const step = nextLevelOf(key, level, parcel.rate, parcel.capacity, parcel.upkeep)
  parcel.next_level = step.next
  parcel.next_upgrade_cost = step.cost
})

/*
 * El patio de La Fragua: las tres celdas que su huella ocupa se marcan **cubiertas**, que es lo que
 * el servidor manda (ver `serialize_parcel`) y lo que hace que el mapa no dibuje ni ofrezca nada en
 * ellas.
 */
/*
 * Las dos caras del dato, **como las manda el servidor**: el patio dice de quién es (`covered` +
 * `attached_to`) y el edificio dice qué cuelga de él (`annexes`). Las dos, porque el arnés que monta
 * un dato mejor que el real no comprueba nada: aquí el patio ya traía su dueño mientras el servidor
 * no lo mandaba —iba dentro de un «si tienes plano», y el patio no tiene plano— y por eso el
 * cuadrado se iluminaba entero en la foto y no en el juego. Lo fija
 * `tests.ForgeTests.test_the_yard_arrives_at_the_map_knowing_whose_it_is`.
 */
CITY.forEach(([x, y, key, level]) => {
  if (key !== 'fragua' || level < 1) return
  const host = parcels.get(`${x},${y}`)
  host.annexes = []
  ;[[1, 0], [0, 1], [1, 1]].forEach(([dx, dy]) => {
    const yard = parcels.get(`${x + dx},${y + dy}`)
    if (!yard) return
    yard.covered = true
    yard.attached_to = { x, y, name: NAMES.fragua ?? 'La Fragua' }
    host.annexes.push({ x: x + dx, y: y + dy })
  })
})

/*
 * Y la pertenencia, en las dos direcciones: la cochera nombra su taller y el taller lista sus
 * anexos. Es lo que el servidor manda (ver `serialize_parcel`) y de lo que salen las rampas del
 * mapa y el fantasma del bloque al mudarlo.
 */
CITY.forEach(([x, y, key, level]) => {
  if (level < 1) return
  const parcel = parcels.get(`${x},${y}`)
  if (!parcel) return
  if (key === 'cochera') {
    const host = hostOf(x, y)
    if (host) {
      parcel.attached_to = { x: host[0], y: host[1], name: NAMES[host[2]] ?? host[2] }
    }
  }
  if (WORKSHOP_KEYS.has(key)) {
    const annexes = CITY.filter(([gx, gy, other, lvl]) => {
      if (other !== 'cochera' || lvl < 1) return false
      const host = hostOf(gx, gy)
      return host !== null && host[0] === x && host[1] === y
    }).map(([gx, gy]) => ({ x: gx, y: gy }))
    if (annexes.length > 0) parcel.annexes = annexes
  }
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
  // `?sincuadrilla` deja las dos ocupadas: es el catálogo cuando no se puede construir nada, que
  // es el caso en el que un gesto tiene que contestar algo. Ver `BuildingCard`.
  crews_busy: params.has('sincuadrilla') ? 2 : 1,
  // Cargas de demolición fabricadas, para ver el mando en la bandeja del asedio.
  charges: 2,
  // Producción y consumo por hora, como los manda el servidor.
  // Tres pozos de caudal y no siete: la barra solo enseña los componentes que la colonia toca, y
  // esta ciudad de prueba tiene fábrica de piezas y de refrigerante. Ver `ResourceBar`.
  production: { energy: '180.0', parts: '80.0', coolant: '40.0' },
  consumption: { energy: '96.0', parts: '35.0', coolant: '10.0' },
  headroom: { energy: '84.0', parts: '45.0', coolant: '30.0' },
  stipend: '42', buildings: CITY.length,
  fronts: 3,
  /*
   * Una obra abierta en (2,1): suelo libre pegado a la ciudad y lejos de las torres, que es donde
   * se puede mirar el corro entero sin que la muralla le tape media máquina.
   *
   * Con la fase de limpieza puesta a propósito: es la única en la que el corro dispara y en la que
   * la cacería se muda a la obra, así que es la captura que hay que mirar. `?fase=brecha` (o
   * cualquier otra clave) mueve el progreso a esa fase para ver las otras tres.
   */
  operations: (() => {
    const total = 1200
    const bands = [
      ['prospeccion', 'Prospección', 'scout', 0.15],
      ['brecha', 'Brecha', 'mortar', 0.3],
      ['limpieza', 'Limpieza', 'shooter', 0.4],
      ['consolidacion', 'Consolidación', 'roller', 0.15],
    ]
    let running = 0
    const phases = bands.map(([key, name, role, share]) => {
      const from = running
      running += total * share
      return {
        key, name, role, note: '', from: String(from), to: String(running),
        // **Listas**, como en el servidor: `needs` es una lista de roles por fase y `blocked` una
        // lista de los que faltan. El mock decía un string y una lista vacía es `true`, así que el
        // aviso rojo de «no avanza» salía siempre en el juego y nunca aquí.
        needs: key === 'limpieza' ? ['shooter'] : key === 'prospeccion' ? ['scout'] : [],
      }
    })
    /*
     * `?apertura` es la obra del tutorial: **una sola fase**, limpieza, con su contratiempo de
     * escolta y los dos Trípodes dentro. Es el caso que enseñó que el panel sacaba dos líneas rojas
     * donde no pasaba nada, así que se queda aquí para que no vuelva.
     */
    /*
     * `?abierta` es el primer instante de una obra: fase abierta y **ninguna máquina dentro**. Es
     * el caso del aviso ámbar, y por qué existe está en `OperationPanel`.
     */
    if (params.has('abierta')) {
      return [{
        id: 1, x: 2, y: 1,
        defence: '4.4', progress: '0', total: String(total), lost: '0',
        phase: 'limpieza', rate: '0.00', blocked: ['shooter'], eta: null,
        phases: [{
          key: 'limpieza', name: 'Limpieza', role: 'shooter', from: '0', to: String(total),
          note: 'Vaciar el nido.', needs: ['shooter'],
        }],
        machines: [],
        setbacks: [
          { phase: 'limpieza', key: 'eclosion', name: 'Eclosión', needs: 'shooter',
            note: 'Ha eclosionado una puesta dentro de la obra. Sin escolta, se rehace el tramo.',
            at: '0.5', done: false, paid: false, covered: false },
        ],
        setback: {
          key: 'eclosion', name: 'Eclosión', needs: 'shooter',
          note: 'Ha eclosionado una puesta dentro de la obra. Sin escolta, se rehace el tramo.',
          covered: false,
        },
        loot: '176',
        started_at: new Date(now).toISOString(),
        synced_at: new Date(now).toISOString(),
        _syncedAt: now,
      }]
    }
    if (params.has('apertura')) {
      const one = {
        key: 'limpieza', name: 'Limpieza', role: 'shooter', from: '0', to: String(total),
        note: 'Vaciar el nido.', needs: ['shooter'],
      }
      // `?avance=0.6` fija el trabajo hecho: la obra se ve vaciarse con el progreso, así que para
      // mirarla hay que poder pararla en un punto. Ver `render/worksite.js`.
      const at = Number(params.get('avance') ?? 0.1)
      return [{
        id: 1, x: 2, y: 1,
        defence: '4.4', progress: String(Math.round(total * at)), total: String(total), lost: '0',
        phase: 'limpieza', phases: [one], rate: '4.00', blocked: [], eta: 120,
        machines: [
          { unit: 1, soldier: 1, role: 'shooter', level: 1, x: 0, y: 1, yield: '2.00' },
          { unit: 2, soldier: 1, role: 'shooter', level: 1, x: 0, y: 1, yield: '2.00' },
        ],
        setbacks: [
          { phase: 'limpieza', key: 'eclosion', name: 'Eclosión', needs: 'shooter',
            note: 'Ha eclosionado una puesta dentro de la obra. Sin escolta, se rehace el tramo.',
            at: '0.5', done: false, paid: false, covered: true },
        ],
        setback: {
          key: 'eclosion', name: 'Eclosión', needs: 'shooter',
          note: 'Ha eclosionado una puesta dentro de la obra. Sin escolta, se rehace el tramo.',
          covered: true,
        },
        loot: '176',
        started_at: new Date(now - 30000).toISOString(),
        synced_at: new Date(now).toISOString(),
        _syncedAt: now,
      }]
    }
    /*
     * `?barrido` monta una **obra masiva**: siete celdas del mismo lote, en L, con su gente dentro.
     * Es la vista donde se juzga lo único que esta escena tiene que cumplir — que el área se lea como
     * **una obra** y no como siete vallas pegadas. Ver `render/worksite.drawSweepFence`.
     */
    if (params.has('barrido')) {
      const area = [[2, 0], [2, 1], [2, 2], [3, 2], [4, 2], [4, 1], [3, 0]]
      const one = {
        key: 'limpieza', name: 'Limpieza', role: 'shooter', from: '0', to: String(total),
        note: 'Vaciar el nido.', needs: ['shooter'],
      }
      const at = Number(params.get('avance') ?? 0.35)
      return area.map(([x, y], index) => ({
        id: 10 + index, x, y,
        defence: '4.4', progress: String(Math.round(total * at * (1 - index * 0.08))),
        total: String(total), lost: '0',
        phase: 'limpieza', phases: [one], rate: '2.00', blocked: [], eta: 180 + index * 40,
        batch: 'b-1', waiting: false,
        machines: index < 4
          ? [{ unit: index, soldier: 1, role: 'shooter', level: 2, x: 0, y: 1, yield: '2.80' }]
          : [],
        setbacks: [], setback: null, loot: '176',
        started_at: new Date(now - 60000).toISOString(),
        synced_at: new Date(now).toISOString(),
        _syncedAt: now,
      }))
    }
    const want = params.get('fase') ?? 'limpieza'
    const band = phases.find((phase) => phase.key === want) ?? phases[2]
    const progress = Number(band.from) + (Number(band.to) - Number(band.from)) * 0.45
    return [{
      id: 1, x: 2, y: 1,
      defence: '20.0', progress: String(progress), total: String(total), lost: '48',
      phase: band.key, phases,
      rate: '4.60', blocked: params.has('bloqueada') ? ['mortar'] : [], eta: 260,
      machines: [
        { unit: 1, soldier: 1, role: 'shooter', level: 2, x: 0, y: 1, yield: '2.80' },
        { unit: 2, soldier: 3, role: 'mortar', level: 1, x: 1, y: 1, yield: '1.00' },
        { unit: 3, soldier: 2, role: 'freezer', level: 3, x: 0, y: 2, yield: '1.80' },
      ],
      setbacks: [
        { phase: 'prospeccion', key: 'polvareda', name: 'Polvareda', needs: 'scout',
          note: 'El polvo lo tapa todo. Sin ojos, la brigada trabaja a ciegas.',
          at: '0.5', done: true, paid: true, covered: false },
        { phase: 'brecha', key: 'basalto', name: 'Roca madre', needs: 'mortar',
          note: 'Basalto macizo. Sin nada que lo rompa, se pica a mano.',
          at: '0.4', done: true, paid: false, covered: true },
        { phase: 'limpieza', key: 'derrumbe', name: 'Derrumbe', needs: 'roller',
          note: 'El túnel se ha hundido. Sin un Rodillo que lo allane, hay que rodearlo.',
          at: '0.7', done: false, paid: false, covered: false },
        { phase: 'consolidacion', key: 'averia', name: 'Avería', needs: 'mender',
          note: 'Una máquina se ha atascado. Sin remaches, se pierde lo que llevaba hecho.',
          at: '0.5', done: false, paid: false, covered: false },
      ],
      setback: {
        key: 'derrumbe', name: 'Derrumbe', needs: 'roller',
        note: 'El túnel se ha hundido. Sin un Rodillo que lo allane, hay que rodearlo.',
        covered: false,
      },
      loot: '800',
      started_at: new Date(now - 600000).toISOString(),
      synced_at: new Date(now).toISOString(),
      _syncedAt: now,
    }]
  })(),
    // **El autómata humanoide**, como lo manda `serialize_robot`. `?piezas=N` lo viste: es lo que
  // permite fotografiar el taller con el muñeco a medio montar y al tope. Ver `ForgePanel`.
  robot: (() => {
    const level = Math.max(1, Math.min(10, Number(params.get('piezas') ?? 4)))
    const parts = { head: level, armour: level, hands: level, legs: level }
    const cost = (base) => String(Math.round(base * 1.55 ** (level - 1)))
    return {
      name: params.get('nombre') ?? 'Capataz',
      level: 3,
      xp: 260,
      xp_next: 120,
      xp_into: 20,
      parts,
      part_max: 10,
      part_names: { head: 'Cabeza', armour: 'Coraza', hands: 'Manos', legs: 'Piernas' },
      costs: level >= 10
        ? { head: null, armour: null, hands: null, legs: null }
        : { head: cost(900), armour: cost(700), hands: cost(800), legs: cost(600) },
      stats: {
        health: 60 + 22 * level,
        damage: 6 + 3 * level,
        armour: Math.min(0.42, 0.035 * level),
        speed: 2.6 + 0.22 * level,
        sprint: level >= 3 ? 1.55 : 1,
        reach: 0.95,
        swing: 0.8,
      },
      at: { x: 0, y: 1 },
    }
  })(),
  soldiers: CITY.filter(([, , k]) => WORKSHOP_KEYS.has(k)).map(([x, y, k, level]) => ({
    id: x * 10 + y, x, y, level, role: ROLES[k],
    // Con `?plazas` los talleres traen tres plazas y ninguna fuera: es el estado en el que el
    // «máx» de la brigada está encendido, que si no no hay forma de mirarlo ni de probarlo.
    slots: params.has('plazas') ? 3 : (level >= 5 ? 2 : 1),
    out: params.has('plazas') ? 0 : (level >= 5 ? 1 : 0),
    // Las plazas que vienen de cochera, contadas de la propia ciudad de prueba: es lo que el
    // servidor manda en `serialize_soldier.garage`, y lo que el panel enseña como «de ésas, dos las
    // dan sus cocheras».
    garage: CITY.filter(([gx, gy, key, lvl]) => key === 'cochera' && lvl >= 1
      && Math.max(Math.abs(gx - x), Math.abs(gy - y)) === 1).length,
    type: { key: k, name: NAMES[k].replace(/^Taller (del |de la ) ?/, ''), icon: '' },
    power: String(2 * level), reach: 2,
    deployed: false, supplied: true,
  })),
  _syncedAt: now,
}

// El catálogo tal y como lo manda el servidor, y eso es más corto de lo que parece: no salen los
// talleres (se encuentran), ni los edificios enterrados —grúa, vigía, recolector—, ni los tres que
// solo sirven en el asedio (`support.SIEGE_ONLY`), ni las fábricas de un tramo que esta colonia
// todavía no ha desenterrado. El menú contesta «¿qué puedo levantar ahora?» y nada más.
const BLUEPRINTS = [
  { key: 'solar', name: 'Placa solar', kind: 'producer', produces: 'energy', description: 'Convierte el sol en electricidad. No consume nada, así que siempre se puede empezar por aquí.', build_cost: { money: '120' }, upkeep_lvl1: {}, capacity_lvl1: '0', rate_lvl1: '0.0167', max_level: 10, build_seconds: 15 },
  { key: 'piezas', name: 'Fábrica de piezas', kind: 'producer', produces: 'parts', description: 'Chapa, tornillería y engranajes. Es lo que mantiene en pie un Trípode.', build_cost: { money: '200' }, upkeep_lvl1: { energy: '0.0083' }, capacity_lvl1: '0', rate_lvl1: '0.0111', max_level: 10, build_seconds: 45 },
  { key: 'banco', name: 'Banco', kind: 'producer', produces: 'money', description: 'La única fuente de monedas de la colonia, y lo único que se acumula.', build_cost: { money: '700' }, upkeep_lvl1: { energy: '0.0111' }, capacity_lvl1: '600', rate_lvl1: '0.2', max_level: 10, build_seconds: 150 },
  // Los ocho que no producen. Las mismas cifras que la migración 0024, para que la captura del
  // menú no mienta: es la pantalla donde se compara tiempo contra caudal contra precio.
  { key: 'almacen', name: 'Almacén', kind: 'support', produces: null, description: 'Dobla el silo de los bancos que tenga pegados.', build_cost: { money: '600' }, upkeep_lvl1: { energy: '0.0056' }, capacity_lvl1: '0', rate_lvl1: '0', max_level: 1, build_seconds: 90 },
  { key: 'depuradora', name: 'Depuradora', kind: 'support', produces: null, description: 'Baja un 20 % el consumo de los edificios que tenga pegados.', build_cost: { money: '1400' }, upkeep_lvl1: { energy: '0.0167' }, capacity_lvl1: '0', rate_lvl1: '0', max_level: 1, build_seconds: 150 },
  { key: 'bateria', name: 'Batería de sitio', kind: 'support', produces: null, description: 'Bombardea una celda enemiga y la ablanda un anillo entero.', build_cost: { money: '4000' }, upkeep_lvl1: { energy: '0.0333' }, capacity_lvl1: '0', rate_lvl1: '0', max_level: 1, build_seconds: 240 },
  { key: 'cochera', name: 'Cochera', kind: 'support', produces: null, description: 'Pegada a un taller, cada nivel le da una plaza más.', build_cost: { money: '2200' }, upkeep_lvl1: { energy: '0.0139', parts: '0.0014' }, capacity_lvl1: '0', rate_lvl1: '0', max_level: 5, build_seconds: 180 },
]

/* ── ?arena : el tablero de asedio, con la Serpiente o con la Bóveda ──── */

const SERPIENTE = [
  '#############', 'E...........#', '###########.#', '##..........#',
  '###########.#', '#...........#', '#.###########', '#..........##',
  '#..........##', '#.###########', '#.....O######', '#############',
]

// La arena de las celdas guardadas. Copia de `boards.BOVEDA`: si se mueve allí, se mueve aquí.
const BOVEDA = [
  '#######E#######', '#....##.##....#', '#....##.##....#', '#.....#.#.....#',
  '###.###.###.###', '#######.#######', 'E......O......E', '###############',
  '###.#######.###', '#....#####....#', '#....#####....#', '#....#####....#',
  '###############',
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
  // Con `?boveda`, el informe de una celda guardada: la arena del jefe y el aviso. Es la pantalla
  // que decide si el jugador entiende a qué va antes de entrar.
  const board = parseTemplate(guarded ? BOVEDA : SERPIENTE)
  board.paths = routeOf(board)
  board.route = [...new Set(board.paths.flat().map((c) => c.join(',')))]
    .map((k) => k.split(',').map(Number))
  return {
    x: 2, y: 3, ring: 3, defence: '2.4', max_defence: '9.1', loot: '364',
    total_waves: 3, hold_at: '50', adjacent: true, siege_elsewhere: null, soldiers: 2, power: '10',
    // Con castas, que es lo que la tarjeta de la guarnición enseña oleada a oleada.
    force: [
      { attackers: 3, health: '25.4', bounty: '20',
        castes: [{ caste: 'velado', count: 2 }, { caste: 'milicia', count: 1 }] },
      { attackers: 4, health: '40.6', bounty: '32',
        castes: [{ caste: 'velado', count: 3 }, { caste: 'milicia', count: 1 }] },
      { attackers: 6, health: '61.0', bounty: '54',
        castes: [{ caste: 'velado', count: 3 }, { caste: 'soldado', count: 2 },
          { caste: 'corredor', count: 1 }] },
    ],
    // La guarnición con rasgo, que es el caso que hay que mirar: el aviso sale en rojo porque
    // puede hacer que la respuesta correcta sea «no con estas máquinas». Ver `Garrison`.
    roster: guarded
      ? { key: 'guardia', name: 'La Guardia', note: 'Escolta, presión, y una reina que trae la '
        + 'mitad de la oleada en un cuerpo.', traits: [] }
      : { key: 'velo', name: 'El Velo', note: 'Velados: no se les puede apuntar de lejos. Pide un '
        + 'Zumbador que los señale, o algo que no apunte — un Mortero o un Rodillo.',
      traits: ['velo'] },
    // Lo que cuesta como obra, que es lo que enseña el panel del modo `operations`.
    work: {
      // Con la prisa de la apertura puesta, que es lo que enseña el informe: una celda cercana en
      // una colonia recién aterrizada. Ver `GAME_OPERATION_HASTE`.
      total: '108',
      needs: params.has('lejos')
        ? { prospeccion: ['scout'], enfriado: ['freezer'], brecha: ['mortar'],
          limpieza: ['shooter'] }
        : { limpieza: ['shooter'] },
      // Una celda del anillo 3: **una sola fase**, la del Trípode. Con `?lejos` sale una del anillo
      // 12, con cuatro, que es la otra pantalla que hay que poder mirar.
      phases: params.has('lejos') ? [
        { key: 'prospeccion', name: 'Prospección', role: 'scout', share: '0.15',
          note: 'Leer el terreno: qué hay debajo y por dónde se entra.' },
        { key: 'enfriado', name: 'Enfriado', role: 'freezer', share: '0.15',
          note: 'Los túneles hondos echan gas caliente. Sin enfriarlos no se puede bajar.' },
        { key: 'brecha', name: 'Brecha', role: 'mortar', share: '0.30',
          note: 'Abrir el suelo y derribar la quitina que tapa la boca del nido.' },
        { key: 'limpieza', name: 'Limpieza', role: 'shooter', share: '0.40',
          note: 'Vaciar el nido. Es la fase en la que se pelea.' },
      ] : [
        { key: 'limpieza', name: 'Limpieza', role: 'shooter', share: '1',
          note: 'Vaciar el nido. Es la fase en la que se pelea, y la única que tiene toda celda.' },
      ],
      setbacks: params.has('lejos') ? [
        { phase: 'prospeccion', key: 'polvareda', name: 'Polvareda', needs: 'scout',
          note: 'El polvo lo tapa todo. Sin ojos, la brigada trabaja a ciegas.' },
        { phase: 'brecha', key: 'basalto', name: 'Roca madre', needs: 'mortar',
          note: 'Basalto macizo. Sin nada que lo rompa, se pica a mano.' },
        { phase: 'limpieza', key: 'eclosion', name: 'Eclosión', needs: 'shooter',
          note: 'Ha eclosionado una puesta dentro de la obra. Sin escolta, se rehace el tramo.' },
      ] : [
        { phase: 'limpieza', key: 'eclosion', name: 'Eclosión', needs: 'shooter',
          note: 'Ha eclosionado una puesta dentro de la obra. Sin escolta, se rehace el tramo.' },
      ],
    },
    guarded,
    board,
  }
})()

function ArenaHarness() {
  const board = React.useMemo(() => {
    const b = parseTemplate(guarded ? BOVEDA : SERPIENTE)
    b.paths = routeOf(b)
    b.route = [...new Set(b.paths.flat().map((c) => c.join(',')))].map((k) => k.split(',').map(Number))
    b.track = b.paths.map((path) => path.map(([x, y]) => [x + 0.5, y + 0.5]))
    b.archetype = guarded ? 'boveda' : 'serpiente'
    b.archetype_name = guarded ? 'La Bóveda' : 'La Serpiente'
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

  // Los bichos van **sobre el camino del tablero que toque**. Estaban clavados en las coordenadas
  // de La Serpiente, así que con la Bóveda salían de pie encima de la roca — que en una sonda de
  // arte es peor que no dibujarlos: parece un bug del motor y no lo es.
  const WALK = guarded
    ? [[7, 2], [7, 4], [11, 6], [3, 6]]
    : [[5, 1], [3, 1], [10, 5], [2, 5]]
  const step = guarded ? [0, 1] : [1, 0]
  const frames = playing ? [0, 1].map((tick) => ({
    t: 12 + tick,
    enemies: WALK.map(([wx, wy], i) => ({
      i: 10 + i,
      x: wx + step[0] * tick * (i % 2 ? -1 : 1),
      y: wy + step[1] * tick * (i % 2 ? -1 : 1),
      h: ['24', '9', '22', '14'][i],
    })),
    shots: tick ? [[1, 10], [2, 12]] : [],
    killed: [],
    control: tick ? '86' : '90',
  })) : []

  // El padrón de la oleada, **con casta**: es de donde el tablero saca la silueta de cada bicho.
  // Con `?boveda` sale una reina, que es la única forma de mirar si se distingue del tanque.
  //
  // Y en la arena normal salen las tres con rasgo junto a un tanque: es la comprobación que de
  // verdad importa de las castas nuevas — a tamaño de casilla, en movimiento y con el suelo de la
  // arena detrás, ¿se distingue un acechador de un acorazado? En la hoja de contactos siempre sí.
  const CASTES = guarded
    ? ['reina', 'milicia', 'milicia', 'soldado']
    : ['bruto', 'velado', 'acorazado', 'nodriza']
  const wave = playing ? {
    frames,
    enemies: [10, 11, 12, 13].map((id, i) => ({
      id, health: id === 10 && guarded ? '120' : '24', caste: CASTES[i],
    })),
    loot: '0',
  } : null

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

/**
 * La colonia mínima de un tramo del tour: parcelas y jugador.
 *
 * A mano y no derivada de `CITY`, porque lo que hay que poder montar es un estado **concreto** — la
 * cadena a medias, el banco sin cobrar, el taller sin subir — y eso son cuatro parcelas contadas.
 */
function colonyFor(tour) {
  const chain = ['solar', 'banco', 'piezas']
  const built = tour === 'build' ? [] : tour === 'take' ? ['solar'] : chain
  const cells = new Map()
  const put = (x, y, extra) => cells.set(`${x},${y}`, {
    x, y, owner: ME, level: 1, blueprint: null, blueprint_kind: 'producer',
    pending: '0', capacity: '0', rate: '0', upkeep: {}, running: true,
    _syncedAt: now, ...extra,
  })
  // El taller de aterrizaje, con su autómata y su precio de subida.
  put(0, 1, {
    blueprint: 'raso', blueprint_name: 'Taller del Trípode', blueprint_kind: 'soldier',
    level: tour === 'last' ? 2 : 1,
    soldier: {
      id: 1, x: 0, y: 1, level: 1, power: '2', role: 'shooter', reach: 2, slots: 2, out: 0,
    },
    next_upgrade_cost: { money: '567' },
  })
  built.forEach((keyOf, index) => {
    put(index - 1, 2, {
      blueprint: keyOf, blueprint_name: NAMES[keyOf] ?? keyOf,
      resource: keyOf === 'banco' ? 'money' : null,
      pending: keyOf === 'banco' ? '600' : '0',
      capacity: keyOf === 'banco' ? '600' : '0',
      rate: keyOf === 'banco' ? '0.2' : '0.0139',
    })
  })
  // Y una celda vacía, solo cuando el caso pide construir.
  if (tour === 'build') put(1, 1, { level: 0, blueprint: null })
  return {
    parcels: cells,
    player: {
      operations: [],
      parcels_owned: cells.size,
      // `pobre` es la cadena montada y la cartera vacía: el caso en el que el paso del ascenso
      // no puede señalar el botón, porque el botón está apagado.
      money: tour === 'upgrade' || tour === 'last' ? '4000' : '12',
      soldiers: [{
        id: 1, x: 0, y: 1, level: tour === 'last' ? 2 : 1, role: 'shooter',
        type: { key: 'raso', name: 'Trípode', icon: '' },
        power: '2', reach: 2, slots: 2, out: 0, deployed: false,
      }],
    },
  }
}

function Harness() {
  // Donde el mapa apunta la celda señalada, para el foco del tutorial. Ver `Coach`.
  const hintBox = React.useRef(null)
  const [selected, setSelected] = React.useState(() => {
    const raw = params.get('sel')
    if (!raw) return { x: 1, y: 1 }
    const [x, y] = raw.split(',').map(Number)
    return { x, y }
  })
  const [spot, setSpot] = React.useState(params.get('foco') ?? null)
  /*
   * `?propuesta` monta un barrido **propuesto**: el área con su diálogo, sin nada abierto. Es la
   * vista donde se juzga lo único que este paso tiene que cumplir — que se vea la forma y las cifras
   * a la vez, sin que la tarjeta tape el área.
   */
  /*
   * **Y llega tarde a propósito.** La propuesta se monta a los 300 ms de arrancar, no en el primer
   * render, porque así es como llega en el juego: la pide el servidor y contesta después. Con el
   * arnés dándola desde el primer fotograma, un mapa que leyera la prop del cierre en vez del `ref`
   * de la escena parecía funcionar — y era justo el fallo que tenía («me abre el diálogo pero NO me
   * marca el área»). Un arnés que no reproduce el momento no reproduce el fallo.
   */
  const [late, setLate] = React.useState(false)
  React.useEffect(() => {
    if (!params.has('propuesta')) return undefined
    const timer = setTimeout(() => setLate(true), 300)
    return () => clearTimeout(timer)
  }, [])
  const proposal = params.has('propuesta') && late ? (() => {
    const area = [[2, 0], [2, 1], [3, 0], [3, 1], [4, 0], [2, -1], [3, -1]]
    return {
      from: { x: 2, y: 0 },
      cells: area.map(([x, y]) => ({ x, y })),
      plan: {
        work: '4200',
        eta: 640,
        machines: 9,
        cells: area.map(([x, y], i) => ({
          x, y, work: '600', needs: i % 3 === 0 ? ['shooter', 'mortar'] : ['shooter'],
          crew: i < 5 ? 2 : 1, eta: i === 6 ? null : 300 + i * 40,
        })),
      },
    }
  })() : null
  const [marked, setMarked] = React.useState(() => (params.get('marcas') ?? '')
    .split(';').filter(Boolean).map((raw) => {
      const [x, y] = raw.split(',').map(Number)
      return { x, y }
    }))
  /*
   * `?tab=` en castellano, que es como se escribe una query a mano: las secciones se llaman por
   * dentro `resources`/`parts`/`other` —el mismo identificador que el grupo del catálogo— y aquí se
   * traducen. Sin esto `?tab=piezas` dejaba la consola **en blanco**, que es lo que pasa cuando una
   * sección que no existe no coincide con ninguna.
   */
  const TABS_ES = {
    recursos: SECTIONS.RESOURCES, piezas: SECTIONS.PARTS, otros: SECTIONS.OTHER,
    parque: SECTIONS.ARMY, ayuda: SECTIONS.HELP,
  }
  const asked = params.get('tab')
  const [section, setSection] = React.useState(
    TABS_ES[asked] ?? asked ?? SECTIONS.RESOURCES)
  // `?mano=<clave>` deja una ficha cogida, que es la única forma de fotografiar el modo de plantar
  // a clics: la marca en la ficha del catálogo y el cuadrado verde bajo el cursor. Ver `BuildingCard`.
  const [armed, setArmed] = React.useState(params.get('mano') ?? null)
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

  /*
   * `?tutorial=N` monta el estado mínimo del paso N y deja que lo elija la función de verdad.
   *
   * No se falsifica el paso: se falsifica **la partida** —una colonia de una celda, con obra o sin
   * ella— y `tutorialStep` decide. Así el arnés comprueba la lógica del tutorial y no solo su
   * tarjeta, que es la mitad que puede estar mal.
   */
  /*
   * `?tour=<caso>` monta la partida mínima de un tramo del tour y deja que el paso lo elija la
   * función de verdad. Los casos son los que no se pueden ver con `?tutorial=N`, porque no dependen
   * de la obra sino de **lo construido**: construir, volver a conquistar, cobrar, subir y salir.
   *
   *   ?tour=build    una celda vacía y nada en pie   → «levanta una placa solar»
   *   ?tour=take     la placa en pie y sin sitio     → «conquista otra celda»
   *   ?tour=collect  la cadena entera y sin monedas  → «cobra el banco»
   *   ?tour=upgrade  la cadena y dinero              → «sube el taller»
   *   ?tour=pobre    la cadena y sin dinero           → «falta caja», el suelo del paso
   *   ?tour=last     el taller subido                → «explora»
   */
  const tour = params.get('tour')
  const tourWorld = React.useMemo(() => (tour ? colonyFor(tour) : null), [])

  const wanted = params.has('tutorial') ? Number(params.get('tutorial') || 0) : null
  // El jugador que ve **todo el arnés** en modo tutorial, no solo el tutorial: el panel tiene que
  // enseñar la obra que el paso está señalando, o el foco apuntaría a un botón que no existe. Es la
  // diferencia entre probar la tarjeta y probar el tutorial.
  /*
   * Los cinco pasos del primer objetivo, cada uno con el estado que lo produce:
   *
   *   ?tutorial=0  sin celda seleccionada          → «pulsa la celda»
   *   ?tutorial=1  celda libre seleccionada        → el plan de las cuatro fases
   *   ?tutorial=2  lo mismo, con el plan ya leído  → «abre la obra»
   *   ?tutorial=3  obra abierta y sin máquinas     → «manda la brigada»
   *   ?tutorial=4  obra con máquinas               → «ya está trabajando»
   */
  const shown = tourWorld ? { ...PLAYER, ...tourWorld.player }
    : wanted == null ? PLAYER : {
      ...PLAYER,
      parcels_owned: 1,
      operations: wanted <= 2 ? []
        : wanted === 3 ? [{ ...PLAYER.operations[0], machines: [] }]
          : PLAYER.operations,
    }
  const world = tourWorld ? tourWorld.parcels : parcels
  const lesson = (wanted == null && !tour) ? null : tutorialStep({
    player: shown,
    config: CONFIG,
    parcels: world,
    section,
    selected: wanted === 0 ? null : selected,
    parcel: world.get(key),
    // El catálogo, que es de donde el paso de construir saca **en qué sección** vive la ficha.
    blueprints: BLUEPRINTS,
    briefing: BRIEFING,
    hint: suggestedCell(world, shown, CONFIG,
      (x, y) => cellLocked(x, y, CONFIG, shown.map_seed, new Set(['shooter']))),
    // `?leido=N` salta los pasos que se cierran leyendo, para poder mirar los del final.
    seen: params.has('leido') ? Number(params.get('leido')) : (wanted === 2 ? 1 : 0),
  })
  const hint = lesson?.at ?? (lesson?.target === 'map'
    ? suggestedCell(world, shown, CONFIG,
      (x, y) => cellLocked(x, y, CONFIG, shown.map_seed, new Set(['shooter']))) : null)

  return (
    <div className="game-shell" style={{ '--dock-w': dockOpen ? '348px' : '48px' }}>
      <MapCanvas
        parcels={world}
        username={ME}
        player={shown}
        config={CONFIG}
        selected={selected}
        onSelect={(x, y) => {
          setSelected({ x, y })
          spawn(x, y)
          const action = cellAction(parcels.get(`${x},${y}`), {
            username: ME, origin: CONFIG.origin, x, y,
          })
          if (opensCatalogue(action)) {
            setSection(isBuildSection(section) ? section : SECTIONS.RESOURCES)
            setDockOpen(true)
          }
        }}
        armed={armed}
        onDropBuild={() => {}}
        onRelocate={(from, to) => {
          /*
           * La mudanza del **bloque**, como la hace el servidor: el edificio y sus cocheras, con el
           * mismo desplazamiento. Dos pasadas —vaciar y escribir— porque origen y destino se solapan
           * en cuanto el conjunto se corre una casilla.
           */
          // La sonda de `probe-lift.html`: apunta la última mudanza pedida, con el bloque que
          // viajaba. Es lo único que permite comprobar el gesto de verdad — pulsación larga,
          // arrastre y suelta — en vez de suponer que llega entero.
          window.__relocate = { from, to, annexes: parcels.get(`${from.x},${from.y}`)?.annexes ?? [] }
          const src = parcels.get(`${from.x},${from.y}`)
          const dx = to.x - from.x
          const dy = to.y - from.y
          const block = [{ x: from.x, y: from.y }, ...(src.annexes ?? [])]
          const carried = block.map((cell) => parcels.get(`${cell.x},${cell.y}`))
          block.forEach((cell) => {
            const was = parcels.get(`${cell.x},${cell.y}`)
            parcels.set(`${cell.x},${cell.y}`, {
              ...was, x: cell.x, y: cell.y, blueprint: null, blueprint_name: null,
              blueprint_kind: null, level: 0, soldier: null, annexes: undefined,
              attached_to: undefined,
            })
          })
          carried.forEach((cell) => {
            const landed = { ...cell, x: cell.x + dx, y: cell.y + dy }
            if (landed.annexes) {
              landed.annexes = landed.annexes.map((a) => ({ x: a.x + dx, y: a.y + dy }))
            }
            if (landed.attached_to) landed.attached_to = { ...landed.attached_to, x: to.x, y: to.y }
            parcels.set(`${landed.x},${landed.y}`, landed)
          })
          setSelected({ ...to })
        }}
        floatingTexts={texts}
        origin={CONFIG.origin}
        heat={params.has('calor')}
        spotlight={spot}
        // `?marcas=2,1;3,1` deja celdas marcadas con Ctrl: es como se fotografía la cola.
        proposal={proposal?.cells ?? null}
        onSweep={(x, y) => { window.__sweep = { from: [x, y] } }}
        onCrewSweep={(x, y) => { window.__sweep = { crew: [x, y] } }}
        marks={marked}
        onMark={(x, y) => setMarked((prev) => (prev.some((c) => c.x === x && c.y === y)
          ? prev.filter((c) => c.x !== x || c.y !== y)
          : [...prev, { x, y }]))}
        hint={hint}
        onHintRect={(box) => { hintBox.current = box }}
      />
      <SweepDialog
        proposal={proposal}
        busy={false}
        onConfirm={() => { window.__sweep = { go: true } }}
        onCancel={() => { window.__sweep = { cancel: true } }}
      />

      <MarkQueue
        marks={marked}
        plan={planFronts(marked, shown, CONFIG, shown.map_seed)}
        busy={false}
        onStart={() => { window.__marks = { start: marked } }}
        onClear={() => setMarked([])}
      />

      <div className="hud-layer">
        {/* `?foco=parts` deja un recurso encendido: es como se fotografían los aros del mapa. */}
        <ResourceBar
          player={shown}
          config={CONFIG}
          spotlight={spot}
          onSpotlight={setSpot}
        />

        <div className="hud-debug-tray">
          <DebugClock config={CONFIG} onSkip={() => {}} />
          <DebugSkip config={CONFIG} onSkip={() => {}} />
          <DebugReset config={CONFIG} onReset={() => {}} />
          <DebugToggle config={CONFIG} />
        </div>
        {/* La celda elegida, en su popup, igual que en el juego: es donde se mira que la ventana
            se aparte de la consola y que dentro esté todo lo que había en la pestaña. */}
        {selected && opensDetail(cellAction(world.get(key), {
          username: ME, origin: CONFIG.origin, x: selected.x, y: selected.y,
        })) && (
          <ParcelPopup
            onClose={() => setSelected(null)}
            selected={selected}
            parcel={world.get(key)}
            player={shown}
            config={CONFIG}
            ladders={LADDERS}
            colony={world}
            busy={false}
            briefing={free ? BRIEFING : null}
            onSiege={() => {}}
            // La sonda de `probe.html`: apunta lo último que el panel ha pedido asignar, para poder
            // comprobar de verdad —con un clic— que las opciones llegan enteras hasta aquí.
            onAssign={(cell, soldier, options) => {
              window.__assign = { cell, soldier, options }
            }}
            onCrew={(cell) => { window.__assign = { crew: cell } }}
            robot={shown.robot}
            onPart={(part) => { window.__forge = { part } }}
            onRename={(name) => { window.__forge = { name } }}
            onEnterArena={(x, y) => { window.__forge = { arena: [x, y] } }}
            // Cambiar de taller una cochera, como `views.attach_garage`: mueve la pertenencia y con
            // ella la plaza, para poder ver en una captura que el botón dice la verdad.
            onAttach={(garage, host) => {
              const cell = parcels.get(`${garage.x},${garage.y}`)
              const before = cell.attached_to
              cell.attached_to = {
                x: host.x, y: host.y,
                name: NAMES[parcels.get(`${host.x},${host.y}`)?.blueprint],
              }
              const fix = (shop, delta) => {
                const at = shop && parcels.get(`${shop.x},${shop.y}`)
                if (!at?.soldier) return
                at.annexes = (at.annexes ?? []).filter((a) => a.x !== garage.x || a.y !== garage.y)
                if (delta > 0) at.annexes = [...at.annexes, { x: garage.x, y: garage.y }]
                at.soldier = {
                  ...at.soldier,
                  garage: (at.soldier.garage ?? 0) + delta,
                  slots: (at.soldier.slots ?? 1) + delta,
                }
              }
              fix(before, -1)
              fix(host, 1)
              setSelected({ x: garage.x, y: garage.y })
            }}
            onUpgrade={() => {}}
            onCollect={() => {}}
            onClaim={() => {}}
            onShowBuildings={() => { setSection(SECTIONS.RESOURCES); setDockOpen(true) }}
          />
        )}
        <SidePanel
          section={section}
          onSection={setSection}
          error={null}
          player={shown}
          config={CONFIG}
          blueprints={BLUEPRINTS}
          armed={armed}
          onArm={setArmed}
          // Los chasis, para que el manifiesto del convoy tenga nombres que enseñar.
          soldierTypes={Object.entries(ROLES).map(([key, role]) => ({
            key, role, name: NAMES[key]?.replace('Taller de la ', '').replace('Taller del ', ''),
          }))}
          colony={world}
          busy={false}
          buildTarget={parcel?.owner === ME && parcel.level < 1 ? selected : null}
          onShowSoldier={(x, y) => setSelected({ x, y })}
          onBuild={() => {}}
          onLogout={() => {}}
          collapsed={!dockOpen}
          onToggle={() => setDockOpen((open) => !open)}
        />
      </div>
      <Coach step={lesson} mapRect={hintBox} onAck={() => {}} onDismiss={() => {}} />
    </div>
  )
}

/**
 * **La pelea del autómata**, para poder mirarla sin jugarla: `?pelea`.
 *
 * Monta el guion que manda `views.open_arena` —oleadas, castas, cifras— y el autómata con las piezas
 * que se le pidan por la query: `?pelea&piezas=7` lo viste entero, `?pelea&piezas=1` lo saca del
 * cajón. Es la vista donde se juzga si la arena se lee: quién es quién, si la vida se ve, y si el
 * muñeco se distingue de los bichos con seis encima.
 */
function FightHarness() {
  const level = Math.max(1, Math.min(10, Number(params.get('piezas') ?? 4)))
  const tier = Math.max(1, Number(params.get('tramo') ?? 2))
  // Memoizados: si el arnés recreara estos objetos en cada render, la pelea se rearmaría sesenta
  // veces por segundo. `ArenaScreen` ya se defiende con refs, y esto es cómo hay que llamarlo.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const parts = React.useMemo(
    () => ({ head: level, armour: level, hands: level, legs: level }), [level])
  const stats = React.useMemo(() => ({
    health: 60 + 22 * level,
    damage: 6 + 3 * level,
    armour: Math.min(0.42, 0.035 * level),
    speed: 2.6 + 0.22 * level,
    sprint: level >= 3 ? 1.55 : 1,
    reach: 0.95,
    swing: 0.8,
  }), [level])
  const ladder = ['milicia', 'corredor', 'soldado', 'zapador', 'bruto'].slice(0, 1 + tier)
  const arena = React.useMemo(() => ({
    x: 4,
    y: 3,
    tier,
    width: 26,
    height: 15,
    find: params.has('hallazgo') ? 'cryo' : null,
    waves: Array.from({ length: 2 + Math.floor(tier / 2) }, (unused, i) => ({
      number: i + 1,
      castes: Array.from({ length: 3 + tier + i }, (item, k) => ladder[(k + i) % ladder.length]),
      health: 12 * 1.35 ** (tier - 1),
      damage: 4 * 1.22 ** (tier - 1),
      speed: 1.5 + 0.07 * tier,
    })),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [tier])
  const robot = React.useMemo(
    () => ({ name: params.get('nombre') ?? 'Capataz', level: 3, parts, stats }), [parts, stats])
  return (
    <ArenaScreen
      arena={arena}
      robot={robot}
      busy={false}
      // `?t=4` adelanta la pelea cuatro segundos antes de pintar: sin esto una captura sale siempre
      // en el instante cero, porque Chrome sin cabeza no adelanta `requestAnimationFrame`.
      warm={Number(params.get('t') ?? 0)}
      onSettle={(won) => { window.__arena = { won } }}
      onLeave={() => { window.__arena = { left: true } }}
    />
  )
}

ReactDOM.createRoot(document.getElementById('root')).render(
  params.has('pelea') ? <FightHarness />
    : params.has('arena') ? <ArenaHarness /> : <Harness />,
)
