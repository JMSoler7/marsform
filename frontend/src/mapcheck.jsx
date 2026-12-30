/**
 * Arnés desechable para mirar el mapa sin pasar por el login.
 *
 * El mapa es un canvas, así que un cambio visual solo se puede comprobar mirándolo. Esto
 * monta MapCanvas con props a mano y el servidor de Vite lo sirve sin tocar configuración.
 * Borrar cuando el mapa esté cerrado - no forma parte de `vite build`.
 *
 *   ?tab=…    la sección de la consola, en castellano: construir | ayuda
 *   ?niebla   la niebla del servidor: lo que está a un paso de la colonia y, en la niebla, pistas
 *             (brillo, veta y las dos). Con `?sel=` se mira la ventana de cada una. Con `&fresh`, la
 *             Nevera queda en la niebla y se ve su silueta (con `&tienes=cryo`, no)
 *   ?sel=x,y  la celda elegida, que es lo que abre su popup (ver `ParcelPopup`); `?sel=no`, ninguna
 *   ?mano=k   una ficha cogida: el modo de plantar a clics, con su marca en el catálogo
 *   ?avanzada el catálogo entero, con las fábricas y lo que piden los hitos
 *   ?fresh    una colonia recién aterrizada, con una sola parcela
 *   ?big      una colonia grande: el caso malo de rendimiento, con cientos de celdas libres
 *             a la vista alrededor de un recinto ancho
 *   ?perf     el contador de fotograma (también con la tecla `p`)
 *   ?parque   un taller de cada chasis, para comprobar las seis chapas de función
 *   ?obras    uno de cada edificio de apoyo, para comprobar sus siluetas
 *   ?ahora    lo que está en marcha y qué hacer (columna; en estrecho, la hoja); `?ahora=nada`, sin nada que hacer y esperando a una obra;
 *             `?ahora=libre`, con cosas que hacer y nada en marcha;
 *             `?ahora=inicio`, una partida recién empezada con una obra en marcha
 *   ?marte=quieto  Marte sin mover: ningún parámetro sube ni ha avanzado (lo mismo que `?ahora=inicio`)
 *   ?marte=sube    Marte en sus valores de partida, con solo la temperatura subiendo
 *   ?agua     el panel del planeta con el agua líquida ya conseguida: el próximo hito es el siguiente
 *   ?terraformado  todos los hitos conseguidos
 *   ?muralla  dos celdas libres con el muro a medias, (0,-1) casi cerrado y (-3,1) apenas
 *             empezado, junto a (1,-1), intacta
 *   ?parte    la ventana de vuelta; con `&novedades`, con las novedades del juego plegadas
 *   ?situacion  «Ahora» desplegada en el móvil, que sin esto sale plegada (con `?dock=closed&sel=no`)
 *   ?tormenta  una tormenta de polvo en la barra de temperatura
 *   ?umbral    el aviso de un umbral recién cruzado (con `?agua`, el agua líquida)
 *   ?parado   el planeta sin terraformadores: cada parámetro dice qué edificio lo sube
 *   ?sinreservas  las tres reservas a cero y sin entrada: la fila no sale
 *   ?pasivo=900  la barra de bancos y perforadoras, con tope 1756; con 1756, «Lleno · Saqueo»
 *   ?falta=saqueo|acopio  las subidas y la Depuradora piden una reserva que no hay, o más de
 *             la que cabe: el botón bajo el precio (con `?sel=x,y`, o en el detalle de la ficha)
 *   ?plantas  conseguidos los hitos hasta las primeras plantas: ya puede haber celdas verdes (tope 4)
 *   ?solo=k   un único edificio en el mapa, para mirar su silueta sin vecinos
 *   ?fuera    la celda elegida queda fuera de la muralla
 *   ?etapa=N  lo que ha madurado el suelo de la ciudad, de 0 (desierto) a 4 (verde)
 *   ?despejado  el sector entero sin niebla, que es el caso malo del mapa en 3D (con `&big&out=3`)
 *   ?abre     con `&niebla`, a los dos segundos se despeja un trozo: la niebla se abre
 *   ?niebla&sectores  la niebla entera partida en sectores, y a tiro los que colindan
 *   ?niebla&nido  un nido a tiro en (0,-2), sobre la niebla (con `&sel=0,-2`, su ficha)
 *             Con `&tour=last`, la tarjeta «Niebla» lo señala
 *   ?jugando / ?averiados   una plaza de cada taller jugando, o averiada (contando atrás);
 *             `?averiados` deja a todos fuera (con `&plazas`, alguno libre); `?vuelve=N`, los segundos
 *
 * **Lo que este arnés no tiene: Escape.** La pila de Escape vive en `GamePage` (ver `useEscape`) y
 * aquí no se copia a propósito: una segunda escalera de «qué deshace Escape» se desincronizaría con
 * la de verdad y las capturas dirían que funciona algo que en el juego no. Se comprueba contra el
 * juego real con `probe-lift.html?esc=x,y&go=/`, que pulsa la celda, pulsa la tecla y cuenta qué
 * queda en pantalla.
 */

import React, { useEffect, useState } from 'react'
import ReactDOM from 'react-dom/client'
import api from './api/client'
import MapCanvas from './components/MapCanvas'
import WorldMap from './components/WorldMap'
import DebugToggle from './components/DebugToggle'
import DebugReset from './components/DebugReset'
import DebugSkip from './components/DebugSkip'
import DebugClock from './components/DebugClock'
import { setDebugShown, setInstant, useDebugShown } from './game/debug'
import { NewsContext, NewsNotice } from './components/News'
import { loadNews } from './game/news'
import ResourceBar from './components/ResourceBar'
import SituationColumn from './components/SituationColumn'
import MarteCompacto from './components/MarteCompacto'
import Reserves from './components/Reserves'
import BarraAcciones from './components/BarraAcciones'
import MenuAyuda from './components/MenuAyuda'
import { automatasLibres } from './game/muralla/libres'
import { BuildingsTray } from './components/BuildingsPanel'
import ColonyReport from './components/ColonyReport'
import ThresholdNotice from './components/ThresholdNotice'
import MachineNotice from './components/MachineNotice'
import CrewNotice from './components/CrewNotice'
import { newMachines } from './game/arrivals'
import { useApaisado, useNarrow } from './hooks/useNarrow'
import { useAhora } from './hooks/useAhora'
import Pista from './components/Pista'
import { usePointedCard } from './hooks/usePointedCard'
import SidePanel, { SECTIONS, isBuildSection } from './components/SidePanel'
import ParcelPopup from './components/ParcelPopup'
import { cellAction, opensCatalogue, opensDetail } from './game/selection'
import Coach from './components/Coach'
import { suggestedCell, tutorialStep } from './game/tutorial'
import { spritesReady } from './game/sprites'
import { walletOf } from './game/resources'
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
// `?boveda`: el informe de una celda dura, con un chasis enterrado.
const guarded = params.has('boveda')
// ?still apaga las animaciones. Es para las capturas: el navegador headless congela el reloj de
// CSS, así que la animación de entrada se queda en su primer fotograma y sale la
// pantalla a medias — una captura que no dice nada de lo que se quería mirar.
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

// ?debug enciende los botones de depuración, que en el juego salen apagados.
// ?instant arranca además con la obra instantánea encendida, para poder mirarla puesta.
if (params.has('debug') || params.has('instant')) setDebugShown(true)
if (params.has('instant')) setInstant(true)

const CONFIG = {
  // La curva de la defensa, con las cifras del sector recalibrado (radio 20, ×1,45).
  defence: { base: '5', growth: '1.45', spread: '0.3' },
  origin: { x: 0, y: 0, name: 'Núcleo de la Colonia' },
  boss: { block: '5', min_ring: '2', defence: '1', loot: '1' },
  // Las mismas bandas que `GAME_CACHE_BANDS`, con los edificios enterrados incluidos: es lo que
  // deja mirar la grúa y la vigía medio hundidos en la arena sin jugar hasta el
  // anillo cinco. Si se mueven ahí, hay que moverlas aquí.
  caches: {
    bands: [
      { from: 3, to: 5, key: 'cryo', count: 1 },
      { from: 4, to: 6, key: 'grua', count: 1 },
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
  market: { stipend_rate: '0.1' },
  // Como `catalogo/yacimientos.json`.
  yacimientos: {
    anillo_cercano: 3,
    clases: [
      { key: 'hielo', name: 'Hielo', por_mil: 70 },
      { key: 'metales', name: 'Metales', por_mil: 60 },
      { key: 'minerales', name: 'Minerales', por_mil: 50 },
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
  [-1, 4, 'calefactor', 1, false], [0, 4, 'extractor', 1, false],
  [1, 4, 'perforadora', 1, false], [-1, 5, 'acopio', 1, false], [0, 5, 'condensador', 1, false],
  [1, 5, 'invernadero', 1, false], [-1, 6, 'vivienda', 1, false],
  [0, 6, 'huerto_exterior', 1, false], [1, 6, 'puerto', 1, false],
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

/** Las cocheras de un taller, cada una con su mejora, en el orden en que salen en la ciudad. */
const MEJORAS = [['blindaje', 'Blindaje'], ['recarga', 'Recarga'], ['carga', 'Carga pesada']]
const garagesOf = (x, y) => CITY.filter(([gx, gy, key, lvl]) => {
  if (key !== 'cochera' || lvl < 1) return false
  const host = hostOf(gx, gy)
  return host !== null && host[0] === x && host[1] === y
})

/** Lo que el servidor manda de un autómata en `mejoras` y `mejoras_posibles`. */
function mejorasDe(x, y) {
  const posibles = MEJORAS.map(([key, nombre]) => ({
    key, nombre, efectos: [1, 2, 3, 4, 5].map((n) => `+${n * 10} %`),
  }))
  return {
    mejoras_posibles: posibles,
    mejoras: posibles.slice(0, garagesOf(x, y).length)
      .map(({ key, nombre }) => ({ key, nombre, nivel: 1, efecto: '+10 %' })),
  }
}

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

// `?escuadra`: solo el taller del Trípode y el de la Nevera.
const CITY = solo ? SOLO : params.has('escuadra') ? PARQUE.slice(0, 2) : fresh
  ? [[0, 1, 'raso', 1, false]]
  : params.has('tramos') ? TIERS_ROW
    : bloque ? BLOCK : obras ? OBRAS : parque ? PARQUE : big ? BIG_CITY : [
    [-1, 0, 'solar', 3, false],
    [1, 0, 'piezas', 2, false],
    [0, 1, 'raso', 2, false],
    [1, 1, 'refrigerante', 4, false],
    [-1, 1, 'hidraulica', 1, true],
    [0, 2, 'banco', 2, false],
    // El recolector, al lado del banco.
    [-2, 2, 'recolector', 1, false],
    // Dos cocheras pegadas al taller del Trípode de (0,1): es donde se mira la **rampa** que las
    // une a él, que es la única forma de ver a qué taller le da plaza cada cochera. Ver
    // `paintAprons`.
    [1, 2, 'cochera', 1, false],
    [-1, 2, 'cochera', 1, false],
    [0, 3, 'raso', 3, false],
    [1, 3, null, 0, false],
    // Con los de arriba, al menos una instalación de cada familia.
    [-1, 3, 'depuradora', 1, false],
    [-2, 0, 'perforadora', 1, false],
    [-2, 1, 'vivienda', 1, false],
    [-2, 3, 'calefactor', 1, false],
  ]

const ROLES = {
  raso: 'shooter', cryo: 'freezer', mortero: 'mortar',
  zumbador: 'scout', rodillo: 'roller', remachadora: 'mender',
}
const WORKSHOP_KEYS = new Set(Object.keys(ROLES))

/** Las plazas del Trípode, como en `catalogo/chasis.json`. */
const CHASSIS_LADDERS = {
  raso: [[1, 2], [3, 3], [12, 4]].map(([level, slots]) => ({ level, gains: { slots } })),
}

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
  grua: 'Grúa', almacen: 'Silo de banco', depuradora: 'Depuradora', arsenal: 'Arsenal',
  bunker: 'Búnker', vigia: 'Torre de vigía', cargas: 'Silo de cargas',
  bateria: 'Batería de sitio', cochera: 'Cochera', recolector: 'Recolector',
  calefactor: 'Calefactor', extractor: 'Extractor de gas',
  perforadora: 'Perforadora', acopio: 'Nave de acopio', condensador: 'Condensador',
  invernadero: 'Invernadero de algas', vivienda: 'Módulo de vivienda',
  huerto_exterior: 'Huerto al aire libre', puerto: 'Puerto',
  raso: 'Taller del Trípode', cryo: 'Taller de la Nevera', mortero: 'Taller de la Oruga',
  zumbador: 'Taller del Zumbador', rodillo: 'Taller del Rodillo',
  remachadora: 'Taller de la Remachadora',
}

/** A qué familia va cada plano, como en `catalogo/edificios.json`. */
const FAMILY_OF = Object.fromEntries(Object.entries({
  energia: ['solar'],
  terraformacion: ['calefactor', 'extractor', 'condensador', 'invernadero'],
  extraccion: ['perforadora', 'acopio'],
  poblacion: ['vivienda', 'huerto_exterior'],
  obra: ['grua', 'depuradora', 'bunker', 'arsenal', 'vigia', 'cargas', 'bateria', 'puerto'],
  dinero: ['banco', 'recolector', 'almacen'],
  maquinas: ['piezas', 'refrigerante', 'explosivos', 'opticas', 'hidraulica', 'remaches', 'cochera',
    'raso', 'cryo', 'mortero', 'zumbador', 'rodillo', 'remachadora'],
}).flatMap(([familia, keys]) => keys.map((key) => [key, familia])))

/*
 * Lo que valdría el nivel siguiente, como lo manda el servidor.
 *
 * La sonda no lo traía, así que el botón de subir de nivel y las cifras atenuadas del «→ después»
 * no se podían mirar nunca aquí. Hacen falta desde que los productores tienen escalera: es la
 * pantalla donde se juzga si el trato —más producción por más consumo, a un precio que crece más
 * deprisa que las dos— se lee de un vistazo. Los números son una muestra fija, escrita a mano.
 */
/**
 * **Las escaleras de niveles**, como las manda `views.list_ladders`: la tabla que el panel de la
 * parcela dibuja abajo.
 *
 * Aquí las filas se **generan** con las curvas del plano en vez de copiarse del servidor, y esto es
 * lo que esa decisión significa: esta pantalla comprueba **el dibujo** —las filas dentro de 348
 * px, la fila de ahora marcada, los millares alineados, la columna de daño en un taller— y no la
 * aritmética. De que el precio de la fila sea el que se cobra responde `tests.LevelTableTests`, que
 * lo pide por la API. Un arnés que además garantizara las cifras estaría comprobando su propia
 * multiplicación, que es lo que pasó con el patio de un edificio grande: montaba el dato mejor que el
 * servidor y tapó el fallo durante toda una tarde.
 *
 * Salen todas las edificaciones con techo, talleres incluidos: el catálogo de construir los esconde
 * —no se compran— y son justo los que llegan al nivel 20.
 */
const LADDERS = {}
// El daño en la muralla de los chasis que hacen alguno.
const DANO = { raso: 42, remachadora: 12, rodillo: 30 }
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
  // La cochera: cinco niveles a ×3, y su tercera columna son plazas y no caudal.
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
    upkeep: {},
    ...(power === null ? {} : {
      power: (power * output ** i).toFixed(2),
      vida: Math.round(100 * 1.1 ** i),
      dano: Number(((DANO[key] ?? 0) * 1.2 ** i).toFixed(1)),
    }),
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
function nextLevelOf(key, level, upkeep) {
  // Índice 0 = nivel 1, así que la fila `level` es la del nivel siguiente.
  const row = LADDERS[key]?.[level]
  if (!row || level < 1) return { next: null, cost: null }
  const factor = OUTPUT_GROWTH[key] ?? 1
  return {
    next: {
      level: row.level,
      rate: row.rate,
      upkeep: Object.fromEntries(
        Object.entries(upkeep ?? {}).map(([k, v]) => [k, String(Number(v) * factor)])),
    },
    cost: row.cost,
  }
}

/** El caudal que le toca a este nivel, de la misma tabla. */
function rateOf(key, level, fallback) {
  return LADDERS[key]?.[level - 1]?.rate ?? fallback
}

const parcels = new Map()

CITY.forEach(([x, y, key, level, stopped]) => {
  parcels.set(`${x},${y}`, {
    x, y, owner: ME, blueprint: key, blueprint_name: NAMES[key] ?? key, blueprint_icon: '',
    blueprint_kind: WORKSHOP_KEYS.has(key) ? 'soldier' : 'producer',
    footprint: 1,
    familia: FAMILY_OF[key],
    resource: FACTORY_OF[key] ?? (key === 'solar' ? 'energy'
      : key === 'banco' ? 'money' : null),
    level,
    // Del nivel que tiene, no del 1: con la tabla debajo, un banco de nivel 2 que dijera el caudal
    // del 1 se contradice consigo mismo dentro de la misma tarjeta.
    rate: rateOf(key, level, key === 'banco' ? '0.2' : '0.0139'),
    upkeep: FACTORY_OF[key] ? { energy: '0.0083' }
      : key === 'banco' ? { energy: '0.0111' }
        : WORKSHOP_KEYS.has(key) ? { energy: '0.0081', parts: '0.0036' } : {},
    running: !stopped,
    soldier: WORKSHOP_KEYS.has(key)
      ? {
        // El daño, de la misma tabla que la escalera del panel: ver `LADDERS`.
        id: x * 10 + y, x, y, level, power: LADDERS[key]?.[level - 1]?.power ?? String(2 * level),
        role: ROLES[key],
        // La escalera del chasis, para la ficha: en serie 2 la siguiente da plaza y en la 1 no.
        type: { key, name: NAMES[key], icon: '', ladder: CHASSIS_LADDERS[key] ?? [] },
        reach: 2, supplied: !stopped, out: 0,
        slots: level >= 5 ? 2 : 1,
        ...mejorasDe(x, y),
      }
      : null,
    _syncedAt: now,
  })
  // Y el trato del nivel siguiente, para que el panel pueda enseñarlo.
  const parcel = parcels.get(`${x},${y}`)
  const step = nextLevelOf(key, level, parcel.upkeep)
  parcel.next_level = step.next
  parcel.next_upgrade_cost = step.cost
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
      const n = garagesOf(host[0], host[1]).findIndex(([gx, gy]) => gx === x && gy === y)
      parcel.mejora = MEJORAS[n]?.[0] ?? ''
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

// Dos obras: una a medias y otra recién empezada, para ver el andamio a dos alturas.
if (obras) {
  parcels.set('2,1', {
    x: 2, y: 1, owner: ME, blueprint: 'banco', blueprint_name: 'Banco', familia: 'dinero',
    blueprint_kind: 'producer', resource: 'money', level: 0,
    rate: '0.2', building: { to: 1, left: 1800, total: 3600 }, _syncedAt: now,
  })
  parcels.set('2,2', {
    x: 2, y: 2, owner: ME, blueprint: 'vigia', blueprint_name: 'Torre de vigía', familia: 'obra',
    blueprint_kind: 'support', resource: null, level: 0,
    rate: '0', building: { to: 1, left: 13000, total: 14400 }, _syncedAt: now,
  })
}

// Una celda libre castigada por un intento anterior: se ve con brechas y humo, y se cura sola.
parcels.set('2,3', { x: 2, y: 3, owner: null, defence: '2.4', ring: 3, _syncedAt: now })

// Aquí había otra colonia al lado, para comprobar que su muralla salía de otro color. Se ha ido con
// el multijugador: el mapa solo devuelve lo tuyo y lo libre, así que una colonia ajena en el arnés
// sería una comprobación de algo que ya no puede pasar.

// `?muralla`: dos conquistas perdidas. (1,-1) queda sin tocar, para comparar.
if (params.has('muralla')) {
  [[0, -1, [1, 1, 1, 0.6, 1, 0.3, 0.42]], [-3, 1, [0.6, 0.3, 0, 0, 0, 0.22, 0.42]]]
    .forEach(([x, y, muralla]) => parcels.set(`${x},${y}`, {
      x, y, owner: null, defence: '2.4', max_defence: '2.4', ring: Math.max(Math.abs(x), Math.abs(y)),
      muralla, _syncedAt: now,
    }))
}

/** `?despejado`: el sector entero, conocido. */
const CLEAR = {
  conocidas: Array.from({ length: 41 * 41 }, (_, i) => [(i % 41) - 20, Math.floor(i / 41) - 20]), pistas: [], nidos: [],
}

/** `?niebla`: se conoce todo lo que está a un paso de la colonia, y alrededor hay tres pistas. */
const FOG = (() => {
  const known = new Set()
  ;[...parcels.values(), { x: 0, y: 0, owner: ME }].forEach((p) => {
    if (p.owner !== ME) return
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) known.add(`${p.x + dx},${p.y + dy}`)
    }
  })
  // La primera celda en la niebla de tres columnas, por arriba.
  const above = (x) => {
    let y = 0
    while (known.has(`${x},${y}`)) y -= 1
    return { x, y }
  }
  const nido = above(0)
  if (params.has('sectores')) {
    // Bloques mellados de unas doce celdas; el servidor los saca de la semilla.
    const zones = new Map()
    for (let x = -20; x <= 20; x++) {
      for (let y = -20; y <= 20; y++) {
        if (known.has(`${x},${y}`)) continue
        const k = `${Math.floor((x + (y & 1)) / 4)},${Math.floor((y + ((x >> 1) & 1)) / 3)}`
        zones.set(k, [...(zones.get(k) ?? []), [x, y]])
      }
    }
    const near = ([x, y]) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => known.has(`${x + a},${y + b}`))
    const [close, far] = [[], []]
    zones.forEach((cells) => (cells.some(near) ? close : far).push(cells))
    return {
      conocidas: [...known].map((k) => k.split(',').map(Number)),
      nidos: close.map((celdas, i) => {
        const [x, y] = celdas[(i * 5) % celdas.length]
        return { x, y, nivel: 1 + (i % 4), despeja: celdas.length, pista: 'deposito', sellados: [], tuneles: 3, celdas, detalle: null }
      }),
      lejos: far,
      pistas: close.flat().filter(near).filter((_, i) => i % 4 === 0)
        .map(([x, y], i) => ({ x, y, brillo: i % 3 !== 1, veta: i % 3 !== 0 })),
    }
  }
  return {
    conocidas: [...known].map((k) => k.split(',').map(Number)),
    nidos: params.has('nido') ? [{
      ...nido, nivel: 2, despeja: 6, pista: 'deposito', sellados: [], tuneles: 3,
      celdas: [[nido.x, nido.y], [nido.x, nido.y - 1]], detalle: null,
    }] : [],
    pistas: [
      { ...above(-1), brillo: true, veta: false },
      { ...above(0), brillo: false, veta: true },
      { ...above(1), brillo: true, veta: true },
    ],
  }
})()

// `?ahora`: lo que manda `serialize_now`.
const INICIO = params.get('ahora') === 'inicio'
const NOW = params.get('ahora') === 'nada'
  ? { opciones: [], proximo: { segundos: 4500, tipo: 'obra', x: 1, y: 1 } }
  : INICIO ? {
    opciones: [
      { tipo: 'conquistar', x: 2, y: 1, cuantas: 24, dificultad: { nivel: 'facil', ritmo: 0.7, horda: 154, gigantes: 0 } },
      { tipo: 'construir', x: 1, y: 1, plano: 'solar', nombre: 'Placa solar', cuantas: 10, reservas: [] },
    ],
    proximo: { segundos: 1740, tipo: 'obra', x: 1, y: 1 },
  } : {
    opciones: [
      { tipo: 'conquistar', x: 2, y: 1, cuantas: 4, dificultad: { nivel: 'normal', ritmo: 1.3, horda: 352, gigantes: 1 } },
      { tipo: 'construir', x: 1, y: 1, plano: 'solar', nombre: 'Placa solar', cuantas: 3, reservas: [] },
      { tipo: 'almacen', x: null, y: null, plano: 'acopio', cuantas: 1, reservas: ['Hielo'] },
    ],
    proximo: { segundos: 240, tipo: 'obra', x: 1, y: 1 },
  }
if (params.get('ahora') === 'libre') NOW.proximo = null
// `?ahora=ocupadas`: sin máquina libre, el servidor no manda «Conquistar».
if (params.get('ahora') === 'ocupadas') {
  NOW.opciones = NOW.opciones.filter((option) => option.tipo !== 'conquistar')
}
// El sector (▦) sin servidor: la colonia del arnés, como la manda `views.get_overview`.
api.interceptors.request.use((request) => {
  if (request.url !== '/marsform/overview/') return request
  const cells = [[0, 0], ...CITY].map(([x, y]) => [x, y, 1])
  const data = {
    cells, owned: cells.length,
    radius: CONFIG.world.radius, total: CONFIG.world.cells,
  }
  return { ...request, adapter: async () => ({ data, status: 200, headers: {}, config: request }) }
})

const PLAYER = {
  username: ME,
  ahora: params.has('ahora') ? NOW : null,
  // `?expedicion`: una nave camino de Ceniza, encima de lo que esté en marcha.
  expedicion: params.has('expedicion') ? { segundos: 26000, nombre: 'Ceniza' } : null,
  niebla: params.has('niebla') ? FOG : params.has('despejado') ? CLEAR : null,
  // La semilla decide dónde cayó cada máquina perdida. Con la 1, el servidor las pone en
  // (-3,3) cryo · (6,8) mortero · (-12,-6) zumbador: es la comprobación de que las dos mitades
  // del cálculo caen en la misma celda, que es el único fallo aquí que rompería el juego en
  // silencio - el jugador conquistaría lo que ve y no recibiría nada.
  map_seed: 1,
  // `?tienes=cryo,mortero`: chasis que ya son tuyos.
  unlocked: (params.get('tienes') ?? '').split(',').filter(Boolean),
  level: 7,
  xp: 2100,
  xp_into: 190,
  xp_next: 840,
  money: '1840',
  // `?pasivo=900`: lo que llevan bancos y perforadoras de un tope de 1756; con 1756, llenos.
  pasivo: params.has('pasivo') ? {
    monedas: { lleva: params.get('pasivo'), tope: '1756' },
    material: { lleva: params.get('pasivo'), tope: '1756' },
  } : null,
  // El planeta, como lo manda `serialize_planet`.
  planeta: (() => {
    // `?marte=quieto|sube`: los valores de partida, sin hitos. Una partida recién empezada, quieta.
    const marte = params.get('marte') ?? (INICIO ? 'quieto' : null)
    // Cuántos hitos van conseguidos, en el orden del catálogo.
    const done = marte ? 0 : params.has('terraformado') ? 5
      : params.has('plantas') ? 4 : params.has('agua') ? 1 : 0
    const water = done > 0
    const source = (key, pide) => ({ key, name: NAMES[key], ...(pide && { pide }) })
    // Los valores de partida de Marte, como en `catalogo/planeta.json`.
    const start = { temperatura: '-60', presion: '0.6', oxigeno: '0', agua: '0' }
    const still = (key) => (marte === 'sube' && key === 'temperatura' ? '0.1000' : '0.0000')
    const param = (key, name, unidad, valor, rate, la_suben) => ({
      key, name, unidad, inicial: start[key], valor: marte ? start[key] : valor,
      por_hora: marte ? still(key) : rate, la_suben,
      obra: { name: OBRAS[key], precio: '5000', sube: '0.15' },
    })
    // Las obras de planeta, como en `catalogo/obras_de_planeta.json`.
    const OBRAS = {
      temperatura: 'Espejo orbital', presion: 'Voladura polar',
      oxigeno: 'Siembra de algas', agua: 'Cometa de hielo',
    }
    // `?parado`: una colonia sin terraformadores.
    const rising = (rate) => (params.has('parado') ? '0.0000' : rate)
    return {
      parametros: [
        param('temperatura', 'Temperatura', '°C', '-57.6000', rising('0.1000'),
          [source('calefactor')]),
        { ...param('presion', 'Presión', 'kPa', water ? '6.0500' : '1.8000', rising('0.0500'),
          [source('extractor')]), resta: { name: 'Fuga', por_hora: '0.0200' } },
        param('oxigeno', 'Oxígeno', 'kPa', '0.0000', '0.0000',
          [source('invernadero', !water && 'Agua líquida')]),
        param('agua', 'Agua', 'km³', '0.0000', '0.0000', [source('condensador')]),
      ],
      tope_de_etapa: done >= 4 ? 4 : water ? 2 : 1,
      metas: [
        ['agua_liquida', 'Agua líquida', { presion: '6' }, 2, [NAMES.invernadero], {}],
        ['primera_escarcha', 'Primera escarcha', { presion: '9' }, 1, [], { duracion_averias: '0.9' }],
        ['aire_denso', 'Aire denso', { presion: '18' }, 1, [], { duracion_averias: '0.8' }],
        ['primeras_plantas', 'Primeras plantas', { temperatura: '-46', agua: '14' }, 4, ['Puerto'], {}],
        ['aire_respirable', 'Aire respirable', { oxigeno: '40', presion: '90' }, 1, [], {}],
      ].map(([key, name, minimos, tope_de_etapa, desbloquea, efecto], i) => ({
        key, name, minimos, tope_de_etapa, desbloquea, efecto, colonos: 6, conseguido: i < done,
        ...(key === 'aire_respirable' && { sale_de_la_muralla: true }),
      })),
      tormenta: params.has('tormenta') ? { segundos: 10500 } : null,
      historia: water ? [{
        key: 'agua_liquida', titulo: 'El surco',
        texto: 'El primer agua que no hierve ni se hiela ha corrido por un surco que ya estaba hecho.',
      }] : [],
    }
  })(),
  // Las etapas, como las manda `serialize_stages`: aquí, toda la ciudad en el tope del planeta.
  etapas: Object.fromEntries(
    [...parcels.values(), { x: 0, y: 0, owner: ME }]
      .filter((p) => p.owner === ME)
      .map((p) => [`${p.x},${p.y}`, Number(params.get('etapa') ?? (params.has('agua') ? 2 : 1))])),
  // La población, como la manda `serialize_population`.
  poblacion: {
    // `?sincolonos`: nadie ha llegado todavía.
    personas: params.has('sincolonos') ? 11 : 17, tripulacion: 11,
    colonos: params.has('sincolonos') ? 0 : 6,
    plazas: params.has('sinplazas') ? 0 : 6, plazas_por_modulo: 6,
    precio_modulo: { money: params.has('sinplazas') ? '1200' : '1800' },
    mecanicos: 0,
  },
  // Las reservas, como las manda `serialize_reserves`: una llena, para ver el aviso.
  reservas: [
    ['hielo', 'Hielo', '2400', '300', true],
    ['metales', 'Metales', '340', '300', false],
    ['minerales', 'Minerales', '0', '0', false],
  ].map(([key, name, cantidad, rate, llena]) => ({
    key, name, unidad: 't', techo: '2400',
    // `?sinreservas`: una colonia sin perforadora, con las tres a cero.
    ...(params.has('sinreservas')
      ? { cantidad: '0', por_hora: '0', llena: false } : { cantidad, por_hora: rate, llena }),
  })),
  // Producción y consumo por hora, como los manda el servidor.
  // Tres pozos de caudal y no siete: la barra solo enseña los componentes que la colonia toca, y
  // esta ciudad de prueba tiene fábrica de piezas y de refrigerante. Ver `ResourceBar`.
  production: { energy: '180.0', parts: '80.0', ...(!INICIO && { coolant: '40.0' }) },
  consumption: { energy: '96.0', parts: '35.0', ...(!INICIO && { coolant: '10.0' }) },
  // `?luz=5` deja ese margen de luz: es como se mira una ficha a la que le falta caudal.
  headroom: { energy: params.get('luz') ?? '84.0', parts: '45.0', coolant: '30.0' },
  buildings: CITY.length,
  // Las partidas abiertas.
  conquistas: [],
  soldiers: CITY.filter(([, , k]) => WORKSHOP_KEYS.has(k)).map(([x, y, k, level]) => ({
    id: x * 10 + y, x, y, level, role: ROLES[k], _syncedAt: now,
    // Con `?plazas` los talleres traen tres plazas; `?jugando` y `?averiados` ocupan una.
    slots: params.has('plazas') ? 3 : (level >= 5 ? 2 : 1),
    // `?ocupada` deja todas las plazas fuera: la ficha de una celda libre no tiene con qué entrar.
    out: params.has('ocupada') ? (level >= 5 ? 2 : 1)
      : (params.has('jugando') ? 1 : 0) + (params.has('averiados') ? 1 : 0),
    jugando: params.has('jugando') ? 1 : 0,
    averiados: params.has('averiados') ? 1 : 0,
    vuelve: params.has('averiados') ? { segundos: Number(params.get('vuelve') ?? 150) } : null,
    ...mejorasDe(x, y),
    type: { key: k, name: NAMES[k].replace(/^Taller (del |de la ) ?/, ''), icon: '' },
    power: String(2 * level), reach: 2,
    deployed: false, supplied: true,
  })),
  _syncedAt: now,
}

// `?averiados` sin nadie libre: el servidor tampoco manda «Conquistar».
if (params.has('averiados') && automatasLibres(PLAYER) === 0) {
  NOW.opciones = NOW.opciones.filter((option) => option.tipo !== 'conquistar')
}

// El catálogo tal y como lo manda el servidor, y eso es más corto de lo que parece: no salen los
// talleres (se encuentran), ni los edificios enterrados —grúa, vigía—, ni los que
// están retirados (`support.RETIRED`), ni las fábricas de un tramo que esta colonia
// todavía no ha desenterrado. El menú contesta «¿qué puedo levantar ahora?» y nada más.
const BLUEPRINTS = [
  { key: 'solar', name: 'Placa solar', familia: 'energia', kind: 'producer', produces: 'energy', description: 'Da luz sin consumir nada', build_cost: { money: '120' }, upkeep_lvl1: {}, rate_lvl1: '0.0167', max_level: 10, build_seconds: 15 },
  { key: 'piezas', name: 'Fábrica de piezas', familia: 'maquinas', kind: 'producer', produces: 'parts', description: 'Piezas para máquinas y talleres', build_cost: { money: '200' }, upkeep_lvl1: { energy: '0.0083' }, rate_lvl1: '0.0111', max_level: 10, build_seconds: 45 },
  { key: 'banco', name: 'Banco', familia: 'dinero', kind: 'producer', produces: 'money', description: 'Da monedas', build_cost: { money: '700' }, upkeep_lvl1: { energy: '0.0111' }, rate_lvl1: '0.2', max_level: 10, build_seconds: 150 },
  // Los que no producen. Cifras copiadas a mano del catálogo, para que la captura del
  // menú se parezca al de verdad: es la pantalla donde se compara tiempo contra caudal contra precio.
  { key: 'depuradora', name: 'Depuradora', familia: 'obra', kind: 'support', produces: null, description: 'Vecinos gastan 20 % menos', build_cost: { money: '1400' }, upkeep_lvl1: { energy: '0.0167' }, rate_lvl1: '0', max_level: 1, build_seconds: 150 },
  { key: 'cochera', name: 'Cochera', familia: 'maquinas', kind: 'support', produces: null, description: 'Mejora los autómatas del taller', build_cost: { money: '2200' }, upkeep_lvl1: { energy: '0.0139', parts: '0.0014' }, rate_lvl1: '0', max_level: 5, build_seconds: 180 },
  { key: 'calefactor', name: 'Calefactor', familia: 'terraformacion', kind: 'support', produces: null, description: 'Sube la temperatura', build_cost: { money: '900' }, upkeep_lvl1: { energy: '0.0139' }, rate_lvl1: '0', max_level: 1, build_seconds: 180 },
  { key: 'extractor', name: 'Extractor de gas', familia: 'terraformacion', kind: 'support', produces: null, description: 'Sube la presión', build_cost: { money: '1200' }, upkeep_lvl1: { energy: '0.0111' }, rate_lvl1: '0', max_level: 1, build_seconds: 180 },
  { key: 'perforadora', name: 'Perforadora', familia: 'extraccion', kind: 'support', produces: null, description: 'Extrae de un yacimiento', build_cost: { money: '800' }, upkeep_lvl1: { energy: '0.0111' }, rate_lvl1: '0', max_level: 1, build_seconds: 180 },
  { key: 'acopio', name: 'Nave de acopio', familia: 'extraccion', kind: 'support', produces: null, description: '2.100 t más por reserva', build_cost: { money: '1000' }, upkeep_lvl1: {}, rate_lvl1: '0', max_level: 1, build_seconds: 180 },
  { key: 'condensador', name: 'Condensador', familia: 'terraformacion', kind: 'support', produces: null, description: 'Sube el agua', build_cost: { money: '1000' }, upkeep_lvl1: { energy: '0.0139' }, rate_lvl1: '0', max_level: 1, build_seconds: 180 },
  { key: 'vivienda', name: 'Módulo de vivienda', familia: 'poblacion', kind: 'support', produces: null, description: 'Para 6 colonos', build_cost: { money: '1200' }, upkeep_lvl1: { energy: '0.0139' }, rate_lvl1: '0', max_level: 1, build_seconds: 180 },
  { key: 'invernadero', name: 'Invernadero de algas', familia: 'terraformacion', kind: 'support', produces: null, pide_umbral: 'agua_liquida', description: 'Sube el oxígeno', build_cost: { money: '1100' }, upkeep_lvl1: { energy: '0.0139' }, rate_lvl1: '0', max_level: 1, build_seconds: 180 },
]

// `?avanzada`: todo lo que el servidor puede llegar a ofrecer, el caso más largo del catálogo.
if (params.has('avanzada')) BLUEPRINTS.push(
  { key: 'refrigerante', name: 'Planta de refrigerante', familia: 'maquinas', produces: 'coolant', description: 'Frío para la Nevera', build_cost: { money: '350' }, kind: 'producer', upkeep_lvl1: { energy: '0.0083' }, rate_lvl1: '0.0111', max_level: 10, build_seconds: 60 },
  { key: 'explosivos', name: 'Fábrica de explosivos', familia: 'maquinas', produces: 'blast', description: 'Cargas para la Oruga', build_cost: { money: '500' }, kind: 'producer', upkeep_lvl1: { energy: '0.0083' }, rate_lvl1: '0.0111', max_level: 10, build_seconds: 75 },
  { key: 'opticas', name: 'Taller óptico', familia: 'maquinas', produces: 'optics', description: 'Lentes para el Zumbador', build_cost: { money: '650' }, kind: 'producer', upkeep_lvl1: { energy: '0.0083' }, rate_lvl1: '0.0111', max_level: 10, build_seconds: 90 },
  { key: 'hidraulica', name: 'Planta hidráulica', familia: 'maquinas', produces: 'fluid', description: 'Aceite para el Rodillo', build_cost: { money: '800' }, kind: 'producer', upkeep_lvl1: { energy: '0.0083' }, rate_lvl1: '0.0111', max_level: 10, build_seconds: 105 },
  { key: 'remaches', name: 'Forja de remaches', familia: 'maquinas', produces: 'rivets', description: 'Remaches para la Remachadora', build_cost: { money: '950' }, kind: 'producer', upkeep_lvl1: { energy: '0.0083' }, rate_lvl1: '0.0111', max_level: 10, build_seconds: 120 },
  { key: 'puerto', name: 'Puerto', familia: 'obra', kind: 'support', produces: null, rate_lvl1: '0', max_level: 1, upkeep_lvl1: {}, pide_umbral: 'primeras_plantas', description: 'Expediciones a Ceniza', build_cost: { money: '6000', hielo: '600', metales: '500', minerales: '400' }, build_seconds: 21600 },
)

// `?falta`: un precio que no se puede pagar. Ver `reserveFix`. De minerales no hay ninguno, y
// 2.600 t de metales no caben bajo el techo de 2.400.
const SHORT = { saqueo: { minerales: '40' }, acopio: { metales: '2600' } }[params.get('falta')]
if (SHORT) {
  parcels.forEach((p) => {
    if (p.next_upgrade_cost) p.next_upgrade_cost = { ...p.next_upgrade_cost, ...SHORT }
  })
  const depot = BLUEPRINTS.find((blueprint) => blueprint.key === 'depuradora')
  depot.build_cost = { ...depot.build_cost, ...SHORT }
}

/* El informe de una celda atacable, para su ficha. Con `?boveda`, el de una guardada. */
const BRIEFING = (() => {
  return {
    x: 2, y: 3, ring: 3, defence: '2.4', max_defence: '9.1', loot: '492',
    guarnicion: { key: 'horda', name: 'Horda' },
    // `?fuera` la pone fuera de la muralla.
    adjacent: !params.has('fuera'),
    // La partida que se jugaría, para la ficha de la celda (`CeldaMuralla`).
    // `?gigante` la hace dura y con gigante; `?gigante=2`, con dos.
    partida: {
      nivel: 'normal',
      ritmo: params.has('gigante') ? 1 : 0.7,
      vida_bichos: params.has('gigante') ? 1.2 : 1,
      tope: 23,
      horda: params.has('gigante') ? 264 : 154,
      gigantes: params.has('gigante') ? Number(params.get('gigante') || 1) : 0,
      alturas: [0.42, 0.22, 0, 0, 0, 0.22, 0.42],
    },
    // Con `?escuadra` (y `?plazas`) hay más libres de los que entran: salen los contadores.
    ...(params.has('escuadra') && {
      escuadra: { chasis: ['raso', 'raso', 'raso', 'cryo'], max: 4 },
    }),
    // `?cofre` entierra un cofre en la celda.
    chest: params.has('cofre') ? '320' : '0',
    guarded,
    enterrado: guarded ? { key: 'cryo', name: 'Nevera', role: 'freezer' } : null,
  }
})()

/** Los chasis, como los manda `/marsform/soldiers/`. */
const SOLDIER_TYPES = Object.entries(ROLES).map(([key, role]) => ({
  key, role, name: NAMES[key]?.replace('Taller de la ', '').replace('Taller del ', ''),
}))

/**
 * La colonia mínima de un tramo del tour: parcelas y jugador.
 *
 * A mano y no derivada de `CITY`, porque lo que hay que poder montar es un estado **concreto** — la
 * cadena a medias, el taller sin subir — y eso son cuatro parcelas contadas.
 */
function colonyFor(tour) {
  const chain = ['solar', 'banco', 'piezas']
  const built = tour === 'build' ? [] : tour === 'take' ? ['solar'] : chain
  const cells = new Map()
  const put = (x, y, extra) => cells.set(`${x},${y}`, {
    x, y, owner: ME, level: 1, blueprint: null, blueprint_kind: 'producer',
    rate: '0', upkeep: {}, running: true,
    _syncedAt: now, ...extra, familia: FAMILY_OF[extra.blueprint],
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
      rate: keyOf === 'banco' ? '0.2' : '0.0139',
    })
  })
  // Y una celda vacía, solo cuando el caso pide construir.
  if (tour === 'build') put(1, 1, { level: 0, blueprint: null })
  return {
    parcels: cells,
    player: {
      conquistas: [],
      parcels_owned: cells.size,
      // `pobre` es la cadena montada y la cartera vacía: el caso en el que el paso del ascenso
      // no puede señalar el botón, porque el botón está apagado.
      // Construyendo, con lo justo para la placa: en la bandeja, sin dinero saldría plegada.
      money: tour === 'upgrade' || tour === 'last' ? '4000' : tour === 'build' ? '400' : '12',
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
    if (raw === 'no') return null
    const [x, y] = raw.split(',').map(Number)
    return { x, y }
  })
  const [spot, setSpot] = React.useState(params.get('foco') ?? null)
  // `?tab=` en castellano, que es como se escribe una query a mano.
  const TABS_ES = { construir: SECTIONS.BUILD, ayuda: SECTIONS.HELP }
  const asked = params.get('tab')
  const [section, setSection] = React.useState(
    TABS_ES[asked] ?? SECTIONS.BUILD)
  const [pointed, point] = usePointedCard()
  // `?mano=<clave>` deja una ficha cogida, que es la única forma de fotografiar el modo de plantar
  // a clics: la marca en la ficha del catálogo y el cuadrado verde bajo el cursor. Ver `BuildingCard`.
  const [armed, setArmed] = React.useState(params.get('mano') ?? null)
  const [dockOpen, setDockOpen] = React.useState(params.get('dock') !== 'closed')
  const narrow = useNarrow()
  const apaisado = useApaisado()
  const debugShown = useDebugShown()
  const [situationOpen, setSituationOpen, chooseSituation] = useAhora(params.has('situacion'))
  // La ventana del sector (▦, o `?sector`). Pide `/marsform/overview/`, que aquí se contesta con la
  // colonia del arnés.
  const [sectorOpen, setSectorOpen] = React.useState(params.has('sector'))

  // ?out=N aleja el mapa N pasos, para poder mirar los niveles de detalle en una captura. El
  // zoom vive en un ref dentro de MapCanvas, así que la vía más corta es girarle la rueda.
  React.useEffect(() => {
    const steps = Number(params.get('out') ?? 0)
    if (!steps) return
    const canvas = document.querySelector('.map-canvas')
    if (!canvas) return
    const box = canvas.getBoundingClientRect()
    // Cada paso divide el zoom por 1,25.
    canvas.dispatchEvent(new WheelEvent('wheel', {
      deltaY: steps * Math.log(1.25) / 0.0015,
      clientX: box.left + box.width / 2,
      clientY: box.top + box.height / 2,
      cancelable: true,
    }))
  }, [])
  // La marca de «ya he pintado», que es lo que esperan las capturas (`scripts/capturas.mjs`): los
  // sprites y las letras cargados y dos fotogramas de margen.
  React.useEffect(() => {
    Promise.all([spritesReady, document.fonts.ready]).then(() => {
      // Con el mapa en 3D, además, que la escena haya pintado.
      const ya = () => {
        const mapa = document.querySelector('.map-3d')
        if (mapa && !mapa.dataset.listo) requestAnimationFrame(ya)
        else requestAnimationFrame(() => { document.documentElement.dataset.listo = '1' })
      }
      requestAnimationFrame(ya)
    })
  }, [])

  const key = selected ? `${selected.x},${selected.y}` : null
  const parcel = key ? parcels.get(key) : null
  const free = !parcel?.owner && !(selected?.x === 0 && selected?.y === 0)

  /*
   * `?tour=<caso>` monta la partida mínima de un tramo del tour y deja que el paso lo elija la
   * función de verdad.
   *
   *   ?tour=build    una celda vacía y nada en pie   → «levanta una placa solar»
   *   ?tour=take     la placa en pie y sin sitio     → «conquista otra celda»
   *   ?tour=upgrade  la cadena y dinero              → «sube el taller»
   *   ?tour=pobre    la cadena y sin dinero           → «falta caja», el suelo del paso
   *   ?tour=last     el taller subido                → «niebla»; con `&leido=2.4`, «saqueo», con
   *                                                    el foco en la barra, y con `&leido=2.7`,
   *                                                    «explora»
   */
  const tour = params.get('tour')
  const tourWorld = React.useMemo(() => (tour ? colonyFor(tour) : null), [])

  // `?tutorial=0`, sin celda elegida («pulsa la celda»); `?tutorial=1`, con una libre elegida
  // («Conquistar»).
  const wanted = params.has('tutorial') ? Number(params.get('tutorial') || 0) : null
  /*
   * Los pasos de la primera conquista, cada uno con el estado que lo produce:
   *
   *   ?tutorial=0  sin celda seleccionada          → «pulsa la celda»
   *   ?tutorial=1  celda libre seleccionada        → «pulsa Conquistar»
   *   ?tutorial=2  sin autómatas libres            → tarjeta sin foco
   */
  const shown = tourWorld ? { ...PLAYER, ...tourWorld.player }
    : wanted == null ? PLAYER : {
      ...PLAYER,
      parcels_owned: 1,
      soldiers: PLAYER.soldiers.map((one) => ({ ...one, out: wanted === 2 ? one.slots : 0 })),
    }
  // `?abre`: lo que queda al este se despeja, como al destruir un nido en (6, 1).
  const [opened, setOpened] = React.useState(null)
  React.useEffect(() => {
    if (!params.has('abre')) return undefined
    const timer = setTimeout(() => setOpened({
      ...shown,
      niebla: { ...FOG, conocidas: [...FOG.conocidas, ...Array.from({ length: 25 }, (_, i) => [4 + (i % 5), Math.floor(i / 5) - 1])] },
    }), 2000)
    return () => clearTimeout(timer)
  }, [])
  const world = tourWorld ? tourWorld.parcels : parcels
  const lesson = (wanted == null && !tour) ? null : tutorialStep({
    player: shown,
    config: CONFIG,
    parcels: world,
    section,
    narrow: narrow || apaisado,
    dockOpen,
    selected: wanted === 0 ? null : selected,
    parcel: world.get(key),
    // El catálogo, que es de donde el paso de construir saca **en qué sección** vive la ficha.
    blueprints: BLUEPRINTS,
    briefing: BRIEFING,
    hint: suggestedCell(world, shown, CONFIG),
    // `?leido=N` salta los pasos que se cierran leyendo, para poder mirar los del final.
    seen: params.has('leido') ? Number(params.get('leido')) : 0,
  })
  const hint = lesson?.at ?? (lesson?.target === 'map'
    ? suggestedCell(world, shown, CONFIG) : null)

  const popup = !!selected && opensDetail(cellAction(world.get(key), {
    username: ME, origin: CONFIG.origin, x: selected.x, y: selected.y,
  }))

  const sheet = narrow && isBuildSection(section)

  // Como en `GamePage`: en estrecho la hoja, y ▦ y ☰ con ella, se quitan cuando algo ocupa su sitio.
  const showColumn = apaisado ? !popup && !dockOpen
    : narrow && !lesson && !popup && !dockOpen

  const tray = !narrow && !apaisado && dockOpen && isBuildSection(section)
  const panelOpen = dockOpen && !tray

  const showSources = (key) => {
    point(key)
    setSection(SECTIONS.BUILD)
    setDockOpen(true)
    if (narrow) setSituationOpen(false)
    if ((narrow || apaisado) && popup) setSelected(null)
  }

  const goNow = (option) => {
    if (option.x != null) setSelected({ x: option.x, y: option.y })
    if (option.tipo === 'construir') setDockOpen(true)
  }

  return (
    <div className="game-shell">
      <MapCanvas
        parcels={world}
        username={ME}
        player={opened ?? shown}
        openFrom={opened ? { x: 6, y: 1 } : null}
        config={CONFIG}
        selected={selected}
        onSelect={(x, y) => {
          setSelected({ x, y })
          const action = cellAction(parcels.get(`${x},${y}`), {
            username: ME, origin: CONFIG.origin, x, y,
          })
          if (opensCatalogue(action)) {
            setSection(SECTIONS.BUILD)
            setDockOpen(true)
          }
        }}
        armed={armed}
        onDisarm={() => setArmed(null)}
        sheet={sheet && dockOpen}
        building={tray}
        mandos={apaisado || (narrow && showColumn)}
        consoleOpen={dockOpen}
        onConsole={() => setDockOpen((open) => !open)}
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
        origin={CONFIG.origin}
        onWorld={() => setSectorOpen(true)}
        spotlight={spot}
        hint={hint}
        onHintRect={(box) => { hintBox.current = box }}
      />
      <WorldMap
        config={CONFIG}
        player={shown}
        soldierTypes={SOLDIER_TYPES}
        open={sectorOpen}
        onClose={() => setSectorOpen(false)}
      />
      <div className="hud-layer">
        {/* `?foco=parts` deja un recurso encendido: es como se fotografían los aros del mapa. */}
        <div className="hud-left">
          {/* `?version`: hay una versión nueva desplegada. */}
          <NewsContext.Provider value={{ stale: params.has('version') }}>
            <ResourceBar
              player={shown}
              spotlight={spot}
              onSpotlight={setSpot}
            >
              {!narrow && !apaisado && <Reserves reserves={shown.reservas ?? []} bar />}
            </ResourceBar>
          </NewsContext.Provider>
          {showColumn && (
            <SituationColumn
              player={shown}
              narrow={narrow}
              apaisado={apaisado}
              open={situationOpen}
              onToggle={chooseSituation}
              onShowSources={showSources}
              onGo={goNow}
            />
          )}
        </div>
        {!narrow && !apaisado && (
          <MarteCompacto player={shown} onShowSources={showSources} onPlanetWork={() => {}} />
        )}

        {debugShown && (
          <div className="hud-debug-tray">
            <DebugClock config={CONFIG} onSkip={() => {}} />
            <DebugSkip config={CONFIG} onSkip={() => {}} />
            <DebugReset config={CONFIG} onReset={() => {}} />
            <DebugToggle config={CONFIG} />
          </div>
        )}
        {/* La celda elegida, en su popup, igual que en el juego: es donde se mira que la ventana
            se aparte de la consola y que dentro esté todo lo que había en la pestaña. */}
        {popup && (
          <ParcelPopup
            onClose={() => setSelected(null)}
            onShowSources={showSources}
            onLoot={() => {}}
            blueprints={BLUEPRINTS}
            selected={selected}
            parcel={world.get(key)}
            player={shown}
            config={CONFIG}
            ladders={LADDERS}
            colony={world}
            busy={false}
            briefing={free ? BRIEFING : null}
            onConquer={() => {}}
            // Cambiar de taller una cochera, como `views.attach_garage`: mueve la pertenencia, para
            // poder ver en una captura que el botón dice la verdad.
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
              }
              fix(before, -1)
              fix(host, 1)
              setSelected({ x: garage.x, y: garage.y })
            }}
            onUpgrade={() => {}}
            onShowBuildings={() => { setSection(SECTIONS.BUILD); setDockOpen(true) }}
          />
        )}
        {(narrow || apaisado) && <SidePanel
          section={section}
          onSection={(next) => { point(); setSection(next) }}
          pointed={pointed}
          coached={lesson?.key?.match(/^build:([^:]+):/)?.[1]}
          error={null}
          player={shown}
          config={CONFIG}
          blueprints={BLUEPRINTS}
          armed={armed}
          onArm={setArmed}
          busy={false}
          buildTarget={parcel?.owner === ME && parcel.level < 1 ? selected : null}
          onShowSources={showSources}
          onLoot={() => {}}
          onBuild={() => {}}
          onLogout={() => {}}
          onReset={() => {}}
          onNews={() => {}}
          onTutorial={() => {}}
          collapsed={!panelOpen}
          onToggle={() => setDockOpen((open) => !open)}
        />}
        {!narrow && !apaisado && (
          <BarraAcciones
            player={shown}
            onGo={goNow}
            building={tray}
            helpOpen={panelOpen}
            onBuild={() => {
              if (!dockOpen || !isBuildSection(section)) setSection(SECTIONS.BUILD)
              setDockOpen(!(dockOpen && isBuildSection(section)))
            }}
            onWorld={() => setSectorOpen(true)}
            onHelp={() => {
              setSection(SECTIONS.HELP)
              setDockOpen(!(dockOpen && section === SECTIONS.HELP))
            }}
            menu={panelOpen && (
              <MenuAyuda
                onClose={() => setDockOpen(false)}
                config={CONFIG}
                player={shown}
                busy={false}
                onLogout={() => {}}
                onReset={() => {}}
                onNews={() => {}}
                onTutorial={() => {}}
                onOnFoot={() => {}}
              />
            )}
            bandeja={tray && (
              <BuildingsTray
                blueprints={BLUEPRINTS}
                wallet={walletOf(shown)}
                reservas={shown.reservas}
                headroom={shown.headroom}
                goals={shown.planeta?.metas}
                loaded
                target={parcel?.owner === ME && parcel.level < 1 ? selected : null}
                busy={false}
                armed={armed}
                pointed={pointed}
                coached={lesson?.key?.match(/^build:([^:]+):/)?.[1]}
                onShowSources={showSources}
                onLoot={() => {}}
                onBuild={() => {}}
                onArm={setArmed}
              />
            )}
          />
        )}
      </div>
      <Pista />
      <Coach
        step={params.has('parte') ? null : lesson}
        mapRect={hintBox}
        onAck={() => {}}
        onDismiss={() => {}}
      />
      {/* `?umbral`: el aviso de un umbral recién cruzado, */}
      {params.has('umbral') && (
        <div className="avisos">
          <ThresholdNotice goals={shown.planeta.metas.slice(0, 1)} />
        </div>
      )}
      {/* `?cuadrilla`: el aviso de una nave que trae una cuadrilla nueva. */}
      {params.has('cuadrilla') && (
        <div className="avisos">
          <CrewNotice people={6} mechanics={1} />
        </div>
      )}
      {/* `?llegada`: el aviso de una cochera recién terminada, con la función de verdad. */}
      {params.has('llegada') && (
        <div className="avisos">
          <MachineNotice machines={newMachines(
            { key: 'a', soldiers: shown.soldiers.map((one) => ({ ...one, slots: one.slots - 1 })) },
            { key: 'a', soldiers: shown.soldiers },
          )} />
        </div>
      )}
      <ColonyReport
        report={params.has('parte') ? REPORT : null}
        news={params.has('novedades') ? NEWS : []}
        onClose={() => {}}
      />
      {params.has('releer') && <Reread />}
    </div>
  )
}

// `?releer`: la ventana de Ayuda → Novedades, con el registro publicado de verdad.
function Reread() {
  const [entries, setEntries] = useState(null)
  useEffect(() => { loadNews().then(setEntries) }, [])
  return entries && <NewsNotice entries={entries} onClose={() => {}} />
}

// `?novedades` añade novedades sin ver, plegadas, a la ventana de vuelta: con `?parte`, porque solas
// no la abren.
const NEWS = [
  { fecha: '2026-12-26', titulo: 'a', texto: 'Todo lo que se construye está ahora en una sola pestaña, ordenado por familias.' },
  { fecha: '2026-12-25', titulo: 'b', texto: 'Desde el Puerto ya puedes mandar la primera expedición a Ceniza.' },
]

// `?parte` enseña el parte de la colonia, como lo manda `views.get_report`.
const REPORT = {
  segundos: 9 * 3600 + 20 * 60,
  obras: [
    ...Array.from({ length: 14 }, (_, i) => (
      { x: (i % 7) - 3, y: -2 + Math.floor(i / 7), plano: 'solar', nombre: 'Placa solar', nivel: 1 }
    )),
    { x: 1, y: 1, plano: 'banco', nombre: 'Banco', nivel: 2 },
  ],
  celdas: Array.from({ length: 12 }, (_, i) => ({ x: (i % 6) - 3, y: 2 + Math.floor(i / 6) })),
  reservas: [{ key: 'hielo', name: 'Hielo', unidad: 't', subida: '225' }],
  planeta: [{ key: 'presion', name: 'Presión', unidad: 'kPa', subida: '0.45' }],
  historia: [{
    key: 'agua_liquida', name: 'Agua líquida', titulo: 'El surco',
    texto: 'El primer agua que no hierve ni se hiela ha corrido por un surco que ya estaba hecho.',
  }],
  llenos: ['Hielo'],
}

ReactDOM.createRoot(document.getElementById('root')).render(<Harness />)
