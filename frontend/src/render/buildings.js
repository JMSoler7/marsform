/**
 * Los edificios de la colonia.
 *
 * Los 33 del catálogo son «Blindados»: naves de acero con el borde del tejado del color de su
 * familia. Se modelan en 3D (`game/muralla/edificios.js`), el horno saca de ellos imágenes con
 * contorno de tinta (`piezas3d.js`), como las de la muralla, y aquí solo se colocan. Lo que se dibuja
 * a mano en 2D es el Núcleo y lo que dice el estado de cada celda: aro de familia, zócalo y galones
 * del nivel, chatarra, obra y parado.
 */

import { familyRim, familyTag } from './families'
import { P } from './palette'
import { pintaPieza, piezaEncajada } from './piezas3d'
import {
  contactShadow, ink, plate, poly, tierMarks, tierPad, workBar,
} from './shapes'
import { h01 } from './terrain'

/**
 * Cuánto de su celda ocupa un edificio.
 *
 * Se subió a 1,2 en su día y se pasó de largo: un huerto de nivel 4 medía 1,28 celdas de ancho y se
 * comía a sus vecinos. Bajó a 0,78, y **también era de más**: con la ciudad llena —que es como se
 * ve de verdad, y no en una celda suelta— los edificios se tocaban entre ellos y el verde del
 * recinto desaparecía. Una ciudad se lee por sus calles tanto como por sus casas.
 *
 * Con 0,64 cada edificio se queda dentro de su celda con aire alrededor, y lo único que rebasa es
 * la altura: ése es el rebase que da profundidad y el que hay que conservar.
 */
const FILL = 0.64

/** Cuánto crece con el nivel. Suave: el nivel ya se lee en los galones y en los añadidos. */
const LEVEL_GROWTH = 0.04

/*
 * Aquí estaba `buildingSpot`, que desplazaba cada edificio un poco del centro de su celda —por hash,
 * hasta un 20 % en X y un 10 % en Y, más un 5 % de escala— para que una ciudad no se leyera como una
 * retícula de objetos igualmente espaciados.
 *
 * Se ha ido: **los edificios vuelven a estar centrados en su celda.** La retícula que rompía era
 * real, pero la ciudad se veía peor descuadrada que alineada, y la celda es la unidad de conquista —
 * lo que hay dentro de ella tiene que parecer suyo. Lo cuadriculado del mapa se ataca donde de verdad
 * estaba: el suelo continuo, los bichos sueltos y las formaciones de roca del tablero.
 */

/** Dónde se planta un edificio de la celda (x, y): en su centro, y con su tamaño. */
export function buildingSpot(x, y, tile, span = 1) {
  // `span` es la huella: un edificio de 2×2 se planta en **el centro de su cuadrado** y crece con
  // él. El pie baja al borde de abajo del bloque, que es lo que hace que se apoye en el suelo de la
  // fila de delante y no flote sobre la de detrás. Ver `BuildingBlueprint.footprint`.
  return {
    cx: x * tile + tile * span * 0.5,
    base: y * tile + tile * (span - 0.2),
    scale: span,
  }
}

/* ─────────────────────────────── ayudantes locales ─────────────────────────────── */

/** Bidones y cajas al pie: lo que convierte un edificio en un edificio *usado*. */
function clutter(ctx, cx, base, u, seed) {
  const box = (bx, by, s, colour, light) => {
    plate(ctx, bx - s / 2, by - s, s, s, s * 0.12, colour, light, Math.max(1.2, 1.9 * u))
  }
  if (seed % 3 === 0) {
    box(cx - 26 * u, base + 1 * u, 11 * u, P.wood, P.woodHi)
  }
  box(cx + 24 * u, base + 1 * u, 12 * u, '#6B5A48', '#96826A')
  if (seed % 2 === 0) {
    // Bidón: un cilindro con dos aros.
    plate(ctx, cx + 32 * u, base - 13 * u, 9 * u, 14 * u, 3 * u, '#7A6A52', '#A5926F',
      Math.max(1.2, 1.8 * u))
    ctx.strokeStyle = 'rgba(28,20,16,.4)'
    ctx.lineWidth = Math.max(0.9, 1.2 * u)
    ctx.beginPath()
    ctx.moveTo(cx + 32 * u, base - 9 * u)
    ctx.lineTo(cx + 41 * u, base - 9 * u)
    ctx.moveTo(cx + 32 * u, base - 5 * u)
    ctx.lineTo(cx + 41 * u, base - 5 * u)
    ctx.stroke()
  }
}

/* ─────────────────────────────── el Núcleo ─────────────────────────────── */

/** El módulo de aterrizaje: la única silueta única del mapa. */
function core(ctx, cx, base, u) {
  const w = 46 * u
  const h = 54 * u
  contactShadow(ctx, cx, base + 4 * u, w * 1.3, w * 0.34)

  // Patas con zapatas.
  ;[-1, 1].forEach((side) => {
    ctx.strokeStyle = P.ink
    ctx.lineWidth = 6 * u
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(cx + side * w * 0.78, base)
    ctx.lineTo(cx + side * w * 0.34, base - h * 0.42)
    ctx.stroke()
    plate(ctx, cx + side * w * 0.78 - 8 * u, base - 4 * u, 16 * u, 6 * u, 2 * u,
      P.metal, P.metalHi, Math.max(1.4, 2 * u))
  })

  // Etapa de descenso: tronco troncocónico con franjas de peligro.
  poly(ctx, [
    [cx - w * 0.72, base - h * 0.34],
    [cx - w * 0.5, base - h * 0.72],
    [cx + w * 0.5, base - h * 0.72],
    [cx + w * 0.72, base - h * 0.34],
  ])
  ctx.fillStyle = '#6E6A66'
  ctx.fill()
  ink(ctx, Math.max(2, 3.2 * u))
  ctx.save()
  poly(ctx, [
    [cx - w * 0.72, base - h * 0.34],
    [cx - w * 0.5, base - h * 0.72],
    [cx + w * 0.5, base - h * 0.72],
    [cx + w * 0.72, base - h * 0.34],
  ])
  ctx.clip()
  ctx.fillStyle = P.amber
  for (let i = -2; i < 5; i++) {
    poly(ctx, [
      [cx + i * 14 * u, base - h * 0.34],
      [cx + i * 14 * u + 7 * u, base - h * 0.34],
      [cx + i * 14 * u + 14 * u, base - h * 0.72],
      [cx + i * 14 * u + 7 * u, base - h * 0.72],
    ])
    ctx.globalAlpha = 0.5
    ctx.fill()
  }
  ctx.restore()

  // Módulo tripulado.
  poly(ctx, [
    [cx - w * 0.5, base - h * 0.7],
    [cx - w * 0.34, base - h * 1.06],
    [cx + w * 0.34, base - h * 1.06],
    [cx + w * 0.5, base - h * 0.7],
  ])
  ctx.fillStyle = P.metal
  ctx.fill()
  ink(ctx, Math.max(2, 3.2 * u))
  poly(ctx, [
    [cx - w * 0.5, base - h * 0.7],
    [cx - w * 0.34, base - h * 1.06],
    [cx - w * 0.06, base - h * 1.06],
    [cx - w * 0.2, base - h * 0.7],
  ])
  ctx.fillStyle = P.metalHi
  ctx.fill()

  // Banda de ventanas.
  plate(ctx, cx - w * 0.4, base - h * 0.94, w * 0.8, 14 * u, 3 * u, '#3D4A5C', '#5E6E82',
    Math.max(1.4, 2 * u))
  ctx.fillStyle = '#8FD4E0'
  for (let i = 0; i < 3; i++) {
    ctx.beginPath()
    ctx.arc(cx - w * 0.26 + i * w * 0.26, base - h * 0.905, 4 * u, 0, Math.PI * 2)
    ctx.fill()
  }

  // Escalerilla.
  ctx.strokeStyle = P.ink
  ctx.lineWidth = Math.max(1.2, 1.8 * u)
  ctx.beginPath()
  ctx.moveTo(cx + w * 0.44, base - h * 0.68)
  ctx.lineTo(cx + w * 0.56, base - 4 * u)
  ctx.moveTo(cx + w * 0.56, base - h * 0.68)
  ctx.lineTo(cx + w * 0.68, base - 4 * u)
  ctx.stroke()
  for (let i = 1; i <= 3; i++) {
    const t = i / 4
    ctx.beginPath()
    ctx.moveTo(cx + w * (0.44 + t * 0.12), base - h * 0.68 * (1 - t) - 4 * u * t)
    ctx.lineTo(cx + w * (0.56 + t * 0.12), base - h * 0.68 * (1 - t) - 4 * u * t)
    ctx.stroke()
  }

  // Antena parabólica.
  ctx.save()
  ctx.translate(cx - w * 0.44, base - h * 1.02)
  ctx.rotate(-0.5)
  ctx.beginPath()
  ctx.ellipse(0, 0, 11 * u, 5 * u, 0, 0, Math.PI * 2)
  ctx.fillStyle = P.metalHi
  ctx.fill()
  ink(ctx, Math.max(1.3, 1.9 * u))
  ctx.restore()

  // Mástil y faro.
  ctx.strokeStyle = P.ink
  ctx.lineWidth = 5 * u
  ctx.beginPath()
  ctx.moveTo(cx, base - h * 1.06)
  ctx.lineTo(cx, base - h * 1.4)
  ctx.stroke()
  ctx.globalAlpha = 0.3
  ctx.fillStyle = '#FFD94A'
  ctx.beginPath()
  ctx.arc(cx, base - h * 1.44, 22 * u, 0, Math.PI * 2)
  ctx.fill()
  ctx.globalAlpha = 1
  ctx.fillStyle = '#FFD94A'
  ctx.beginPath()
  ctx.arc(cx, base - h * 1.44, 7 * u, 0, Math.PI * 2)
  ctx.fill()
  ink(ctx, Math.max(1.5, 2.2 * u))
}

/**
 * Qué chasis vive en cada taller.
 *
 * **Un solo sitio lo dice**: lo usan el mapa, el sector y el tramo del nivel.
 *
 * Las claves `raso`, `cryo` y `mortero` se quedan como están - viven en el bootstrap y en el
 * catálogo - aunque lo que el jugador lea sea Trípode, Nevera y Oruga.
 */
export const WORKSHOP_ROLE = {
  raso: 'shooter',
  cryo: 'freezer',
  mortero: 'mortar',
  zumbador: 'scout',
  rodillo: 'roller',
  remachadora: 'mender',
}

/**
 * **Cuántos niveles hace un tramo**, por familia.
 *
 * Un taller llega a la serie 20 y una fábrica al nivel 10, así que un tramo fijo dejaría a las
 * fábricas sin los tramos de arriba para siempre — y el mapa tiene que contestar «¿cuánto le queda a
 * ésta?», no «¿cuántos niveles lleva?». Con el paso por familia, el nivel máximo de cualquier
 * edificio es el tramo 5: los cinco escalones son «esto está al tope», mire lo que mire.
 *
 * Los de apoyo no suben de nivel (`max_level` 1), así que se quedan en el tramo 1 y sin zócalo.
 */
const TOP_LEVEL = 10
const TOP_LEVEL_WORKSHOP = 20

/**
 * El tramo de un edificio: de 1 a 5, **relativo a su propio techo**. Ver `shapes.tierPad`.
 *
 * El nivel 1 es el tramo 1 y el nivel máximo es el 5, y en medio se reparte a partes iguales. La
 * primera versión repartía de cuatro en cuatro y era peor de lo que parece: un taller de la serie 2,
 * 3 o 4 —o sea el juego entero de la primera hora— salía igual que uno recién puesto, justo cuando
 * el jugador está mirando si sus mejoras han hecho algo. Con el reparto relativo, **la primera
 * mejora ya se ve**, que es lo que se pedía.
 */
export function tierOf(kind, level) {
  const top = WORKSHOP_ROLE[kind] ? TOP_LEVEL_WORKSHOP : TOP_LEVEL
  if (level <= 1) return 1
  return Math.max(1, Math.min(5, 1 + Math.ceil(((level - 1) * 4) / Math.max(1, top - 1))))
}

/**
 * Lo que mide en el lienzo una unidad del 3D, en unidades `u` de dibujo: una nave de 3,1 ocupa algo
 * menos de dos tercios de su celda.
 */
const UNIDAD = 30
/** Cuántas unidades del 3D queda el centro de la planta por encima del pie: así cae dentro del aro. */
const APOYO = 0.5

/** Las claves del catálogo, todas con imagen. */
const EDIFICIOS = [
  'solar', 'piezas', 'refrigerante', 'explosivos', 'opticas', 'hidraulica', 'remaches',
  ...Object.keys(WORKSHOP_ROLE),
  'banco', 'recolector', 'almacen', 'grua', 'depuradora', 'cochera', 'bunker', 'arsenal', 'vigia',
  'cargas', 'bateria', 'calefactor', 'extractor', 'perforadora', 'acopio', 'condensador',
  'invernadero', 'vivienda', 'huerto_exterior', 'puerto',
]

/** El pincel de un edificio del catálogo: su sombra y su imagen. */
const blindado = (kind) => (ctx, cx, base, u, g) => {
  const unidad = u * UNIDAD * g
  const y = base - APOYO * unidad
  pintaPieza(ctx, `edificio-${kind}-sombra`, cx, y, unidad)
  pintaPieza(ctx, `edificio-${kind}`, cx, y, unidad)
}

const PAINTERS = {
  core,
  ...Object.fromEntries(EDIFICIOS.map((kind) => [kind, blindado(kind)])),
}

/** El retrato de un edificio del catálogo, llenando un cuadrado de `lado`: para las fichas. */
export function drawRetrato(ctx, kind, lado) {
  if (EDIFICIOS.includes(kind)) piezaEncajada(ctx, `edificio-${kind}`, lado / 2, lado / 2, lado * 0.96)
}

/**
 * Una **obra**: el solar barrido, el edificio a medio levantar, la grúa y el anillo de progreso.
 *
 * El edificio se dibuja *construyéndose*: se recorta el sprite por una línea horizontal que sube
 * con el avance, así que a la mitad de la obra se ve la mitad de abajo. Ésa es la parte buena y se
 * queda.
 *
 * Lo que había delante era un **andamio** dibujado a mano —cuatro pies de madera y tres tablones— y
 * era feo y redundante: este juego ya tiene una grúa dibujada, con celosía, contrapeso y un palé
 * colgando, y una grúa **es** el dibujo universal de «esto se está construyendo». Así que la obra
 * usa la grúa que ya existe, a media escala, detrás y a un lado — el lado lo decide el hash de la
 * celda, porque dos obras seguidas con la grúa en el mismo sitio se leen como un patrón.
 *
 * Y el progreso se ve **en el mapa**, no solo en el panel: el mismo anillo ámbar que lleva una obra
 * de conquista. No es una barra flotante —eso sería un widget dentro del mundo— es una marca de
 * agrimensor en el suelo, y en el color con el que este juego habla del reloj.
 *
 * Se ve igual una construcción que una subida de nivel, y eso está bien: en las dos, lo que la celda
 * tiene que decir es «aquí están trabajando».
 */
export function drawWorks(ctx, options) {
  const { kind, x, y, tile, level = 1, done = 0, clock = 0, span = 1, familia } = options
  const painter = PAINTERS[kind]

  // La obra de un edificio grande ocupa su cuadrado desde el primer segundo: el solar, la grúa y el
  // edificio a medias van centrados en el bloque. Ver `buildingSpot`.
  const spot = buildingSpot(x, y, tile, span)
  const u = (tile / 96) * FILL * spot.scale
  const { cx, base } = spot
  const top = y * tile - tile * 0.15
  const height = base - top
  const share = Math.max(0, Math.min(1, done))

  contactShadow(ctx, cx, base + 3 * u, tile * 0.36, tile * 0.11)

  // ── el solar ──
  // Tierra removida y arena barrida: una obra se reconoce por el suelo antes que por lo que hay
  // encima.
  ctx.fillStyle = 'rgba(206, 170, 126, .75)'
  ctx.beginPath()
  ctx.ellipse(cx, base + tile * 0.02, tile * 0.4, tile * 0.19, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = 'rgba(120, 78, 44, .35)'
  ctx.beginPath()
  ctx.ellipse(cx, base + tile * 0.03, tile * 0.3, tile * 0.13, 0, 0, Math.PI * 2)
  ctx.fill()
  familyRim(ctx, cx, base, tile * span, familia)

  // ── la grúa ──
  //
  // La obra usa la grúa del catálogo, a media escala y a un lado: es el dibujo universal de «esto
  // se está construyendo».
  //
  // El lado sale del hash de la celda: dos obras seguidas con la grúa en el mismo sitio se leen como
  // un patrón, y este mapa se pelea con los patrones en todas partes.
  const crane = PAINTERS.grua
  if (crane) {
    const side = h01(x, y, 733) > 0.5 ? 1 : -1
    ctx.save()
    // **Detrás** del edificio, y a un lado: así el mástil queda medio tapado por lo que ya está
    // levantado y el brazo asoma por arriba. Eso ata las dos siluetas en una escena, en vez de
    // dejarlas como dos objetos que comparten celda — que es lo que pasaba dibujándola delante.
    crane(ctx, cx + side * tile * 0.26, base - tile * 0.02, u * 0.62, 1)
    ctx.restore()
  }

  // ── el edificio, recortado por abajo ──
  // Solo se ve lo que ya está hecho, y crece de verdad: es la mejor parte de esta pieza y se queda.
  if (painter && share > 0.02) {
    ctx.save()
    ctx.beginPath()
    ctx.rect(x * tile - tile, base - height * share, tile * 3, height * share + tile * 0.3)
    ctx.clip()
    painter(ctx, cx, base, u, 1 + Math.min(level, 4) * LEVEL_GROWTH, level)
    ctx.restore()
  }

}

/**
 * Un edificio en su celda, con todo lo que la celda tiene que decir.
 *
 * El nivel sale como galones y el silo como depósito: en el mapa no queda ni una etiqueta de
 * texto, que era el resto de interfaz que se colaba dentro del mundo.
 */
/**
 * **Las chapas de una celda**: la moneda de un silo lleno y la barra de la obra.
 *
 * Van en una pasada aparte, **después de todos los edificios**, y eso es un arreglo de un fallo que
 * se vio en una captura: la chapa de un banco tapaba la barra de la obra de la celda de detrás, así
 * que la obra decía «m» en vez de decir cuánto le quedaba. Los edificios se ordenan por Y para que el
 * de delante tape al de detrás —de ahí sale toda la profundidad— y con las chapas dibujadas dentro de
 * cada edificio, esa misma regla se aplicaba a **la información**, que es justo donde no vale: una
 * cifra medio tapada no es un dato, es un adorno.
 *
 * Con la pasada aparte, las siluetas se siguen tapando entre ellas —el mundo tiene profundidad— y
 * ninguna cifra se tapa nunca.
 */
export function drawTags(ctx, options) {
  const {
    x, y, tile,
    works = false, done = 0, seconds = null,
    kind, familia, span = 1, tagged = false,
  } = options
  const cx = (x + 0.5) * tile
  if (works) {
    workBar(ctx, cx, y * tile + tile * 0.12, tile,
            { share: Math.max(0, Math.min(1, done)), seconds })
    return
  }
  // El icono de la familia, abajo a la izquierda, solo cuando se pide (`tagged`): en reposo basta
  // el filo. No se apila en un taller, que ya se reconoce por su oficio, ni en el Núcleo.
  if (tagged && kind !== 'core' && !WORKSHOP_ROLE[kind]) {
    familyTag(ctx, x * tile + tile * 0.16, y * tile + tile * (span - 0.17), tile, familia)
  }
}

/**
 * El pincel de un edificio, para dibujarlo **fuera de su celda**.
 *
 * Existe para lo enterrado: una grúa medio hundida en la arena del suelo libre se dibuja con el
 * mismo tratamiento que una máquina perdida —duna, recorte, polvo y óptica— y ese tratamiento vive
 * en `render/automata.js`, que no puede importar de aquí sin cerrar un ciclo. Así que se le pasa el
 * pincel. Ver `drawCache`.
 *
 * `size` es la altura de referencia que usa el dibujo de enterrado. Sale en gris y sin sombra: la
 * del suelo la pone `drawCache`.
 */
export function buildingPainter(kind) {
  if (!EDIFICIOS.includes(kind)) return null
  return (ctx, cx, base, size) => {
    const unidad = (size / 28.8) * FILL * UNIDAD * (1 + LEVEL_GROWTH)
    pintaPieza(ctx, `edificio-${kind}`, cx, base - APOYO * unidad, unidad, true)
  }
}

export function drawBuilding(ctx, options) {
  const {
    kind, x, y, tile, level = 1, stopped = false, span = 1,
    clock = 0, familia,
  } = options
  const painter = PAINTERS[kind]
  if (!painter) return

  // El Núcleo no se desplaza: es el punto de referencia del mapa entero y todo el mundo lo usa
  // para orientarse, así que tiene que estar donde se espera.
  const spot = kind === 'core'
    ? { cx: x * tile + tile / 2, base: y * tile + tile * 0.80, scale: 1 }
    : buildingSpot(x, y, tile, span)
  const u = (tile / 96) * FILL * spot.scale
  const { cx, base } = spot
  const growth = 1 + Math.min(level, 4) * LEVEL_GROWTH

  // El zócalo del tramo, **debajo del edificio**: es firme, no un adorno flotante. Ver la norma en
  // `shapes.tierPad`.
  //
  // Y solo con la celda grande, igual que los galones: por debajo de 52 píxeles el zócalo es una
  // mancha gris debajo de la silueta, y a tamaño de ficha —`BuildingArt` dibuja a 46— sería un
  // trozo de suelo dentro de un retrato. La tarjeta enseña el edificio; el tramo lo dice el mapa,
  // y en la tarjeta ya está el nivel escrito.
  const tier = kind === 'core' ? 0 : tierOf(kind, level)
  familyRim(ctx, cx, base, tile * span, familia, tier)
  if (tier > 1 && tile >= 52) tierPad(ctx, cx, base, tile * span, tier)

  ctx.save()
  if (stopped) ctx.globalAlpha = 0.9
  painter(ctx, cx, base, u, growth, level)
  ctx.restore()

  // Chatarra al pie: solo a partir del nivel 2 y con la celda grande, para que una colonia
  // recién puesta se vea nueva y una veterana se vea usada.
  if (level >= 2 && tile >= 64 && kind !== 'core') {
    clutter(ctx, cx, base, u, x * 3 + y)
  }

  // Los galones del tramo, en el escalón de abajo. Solo a partir del tramo 2: el tramo 1 es «recién
  // puesto», y una marca que llevan todos no marca nada.
  if (tier > 1 && tile >= 52) {
    tierMarks(ctx, cx, y * tile + tile * (span - 0.115), tier, tile)
  }

  // Aquí iba la chapa de función, flotando encima del taller. Se ha ido: con un solo taller de
  // cada chasis en toda la colonia, un icono permanente que recuerda cuál es cada uno no informa
  // de nada — no hay dos que confundir — y en cambio metía en el mundo un elemento de interfaz
  // que flotaba sobre el suelo. La chapa sigue viva donde sí decide algo: en las fichas
  // y en la leyenda de la ayuda. Ver `components/RoleBadge.jsx`.

  // La barra de obra **no se pinta aquí**: va en una pasada aparte, después de todos los
  // edificios. Ver `drawTags`.

  if (stopped) {
    // Polvo encima y una lámpara ámbar: un edificio parado se apaga y avisa, no se cubre de un
    // velo negro con un emoji dentro.
    ctx.globalAlpha = 0.28
    ctx.fillStyle = P.oxideLo
    ctx.beginPath()
    ctx.ellipse(cx, base - tile * 0.22, tile * 0.4, tile * 0.26, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.globalAlpha = 1

    const lx = cx + tile * 0.34
    const ly = base - tile * 0.62
    ctx.globalAlpha = 0.32
    ctx.fillStyle = P.amber
    ctx.beginPath()
    ctx.arc(lx, ly, tile * 0.15, 0, Math.PI * 2)
    ctx.fill()
    ctx.globalAlpha = 1
    ctx.fillStyle = P.amber
    ctx.beginPath()
    ctx.arc(lx, ly, tile * 0.055, 0, Math.PI * 2)
    ctx.fill()
    ink(ctx, Math.max(1.4, tile * 0.022))
  }
}

/*
 * Aquí había `drawScaffold`, un andamio genérico que no importaba nadie: quedó suelto cuando la
 * obra pasó a dibujarse de verdad, recortando el edificio a medio construir dentro de su propio
 * andamio. Ver `drawWorks`. Dos funciones que dibujan andamios y una sin usar es una trampa para
 * el siguiente que venga.
 */
