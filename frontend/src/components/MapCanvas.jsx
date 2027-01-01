import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  atacables, cellKey, cercaDeLaMuralla, nucleoEncerrado, ownedCells, seenCells, touchesColony,
  watchtowerVision,
} from '../game/city'
import { talleresPerdidos } from '../game/convoy'
import { colorDeMarco } from '../game/dificultad'
import { bossTier, holdingIntegrity } from '../game/holdings'
import {
  cacheKey, cellDefence, hasChest, inWorld, isBossCell, liveDefence, yacimiento,
} from '../game/terrain'
import {
  WORKSHOP_ROLE, buildingPainter, drawBuilding, drawTags, drawWorks,
} from '../render/buildings'

import {
  OPENING_SECONDS, drawFog, drawHint, drawOpening, drawUnknown, drawVignette,
} from '../render/fog'
import { paintBeyond } from '../render/sector'
import { enZona, hintAt, inFog, knownCells, nestAt, sectorAt } from '../game/niebla'
import { drawNests, drawSector } from '../render/nidos'
import { colonyMask, drawHolding, mascaraFuera, wallSide } from '../render/holdings'
import {
  GLOW, cellGlow, dropIndicator, selectionRing, spotlightRing, targetCorners, targetFrame,
} from '../render/overlay'
import { P } from '../render/palette'
import { count, drawPerfOverlay, frame, span, togglePerf } from '../render/perf'
import { useDebugShown } from '../game/debug'
import { chassisPainter, drawCache, drawFarCache } from '../render/automata'
import {
  drawClimbers, drawInfestation, drawKills, drawRaiders, drawRemains, planHunt,
} from '../render/swarm'
import {
  BASE, CHUNK, paintAprons, paintChunk, paintPaths,
} from '../render/terrain'
import { drawChest } from '../render/chest'
import { drawYacimiento } from '../render/yacimiento'
import { liveLeft, liveProgress } from '../game/clock'
import { resourceMeta } from '../game/resources'
import { useApaisado, useNarrow } from '../hooks/useNarrow'
import { drawHalfWall, drawWalls } from '../render/wall'
import { deFrente, enPantalla, rotulaSector, tumbado } from '../game/mapa3d/marcas'
import { useMapa3d } from '../game/mapa3d/preferencia'
import { casillasVistas, vista } from '../game/mapa3d/vista'
import { baseDe } from '../game/construir'
import Glyph from './Glyph'

/** El marco ámbar del tutorial. En la celda ya elegida no: ahí está el anillo de selección. */
function drawHintMark(ctx, { hint, selected }, tile, clock) {
  if (selected && selected.x === hint.x && selected.y === hint.y) return
  ctx.save()
  ctx.globalAlpha = 0.55 + 0.45 * Math.sin(clock * 3)
  targetFrame(ctx, hint.x, hint.y, tile, P.amber)
  ctx.restore()
}

// La celda sube de 44 a 96 px. Un edificio ilustrado no se lee a 44 - queda un sello dentro
// de un cuadro - y la consecuencia buscada es que caben menos celdas en pantalla, así que
// cada conquista pesa más.
const BASE_TILE = 96
const MIN_ZOOM = 0.5
const MAX_ZOOM = 2

// Cuánto se frena la cámara al soltar, y cuánto tarda el zoom en llegar a su destino.
const PAN_DAMPING = 4.5
const ZOOM_EASE = 14

// Techo de chunks de terreno en memoria. Cada uno es CHUNK² celdas a resolución base.
/**
 * La clave de la cochera.
 *
 * Aquí y no en un módulo de datos porque lo único que el mapa hace con ella es **dibujar la rampa**
 * que la une a su taller; lo que hace la cochera lo decide el servidor (`support.garage_bonus`).
 */
const GARAGE = 'cochera'
/** La perforadora, que solo cabe sobre un yacimiento. Quien lo decide es el servidor. */
const DRILL = 'perforadora'

const CHUNK_BUDGET = 60

const LANDING_SIGHT = 3
const SIGHT = 2

// Cuánto hay que mantener pulsado un edificio para levantarlo y mudarlo. Lo bastante para
// que no se dispare al hacer clic o al arrastrar el mapa, y lo bastante poco para que se
// descubra sin querer - que es la única forma de que alguien encuentre un pulsado largo.
const PRESS_MS = 480

// Cuántos píxeles tiene que irse la mano para que sea un arrastre y no una pulsación. El dedo
// tiembla bastante más que el ratón.
const DRAG_SLOP_MOUSE = 3
const DRAG_SLOP_TOUCH = 8

const clampZoom = (z) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z))

/**
 * El zoom de partida. Con ratón, 1. Con el dedo, según el lado corto de la pantalla: a 96 px de
 * celda, en un móvil caben cuatro filas y todo se ve gigante.
 */
const baseZoom = () => (window.matchMedia('(pointer: coarse)').matches
  ? Math.min(1, Math.max(0.7, Math.min(window.innerWidth, window.innerHeight) / 560))
  : 1)

/**
 * El nivel de detalle. Nombrado, en vez de cuatro umbrales sueltos por el código.
 *
 * Los cortes están dentro del rango de zoom que existe de verdad (48 a 192 px de celda): con
 * el umbral de órbita a 34 px la rama no se alcanzaba nunca, porque MIN_ZOOM da 48. Y el
 * zoom por defecto - 1, que son 96 px - tiene que caer en 'ciudad': si cae en 'region' el
 * jugador abre el juego y no ve ni un número de dificultad.
 *
 * Los edificios se dibujan en los tres niveles a propósito. Son la lectura de «esta es mi
 * ciudad», y esconderlos al alejar - que es lo que pedía la definición original de Órbita -
 * deja al jugador mirando un mapa de biomas en el que su colonia ha desaparecido.
 */
function levelOfDetail(tile) {
  if (tile < 58) return 'orbita'
  if (tile < 90) return 'region'
  return 'ciudad'
}

/**
 * **Dónde cabe lo elegido en «Construir»**: sus celdas, encendidas. Sin ninguna, el taller en ámbar
 * y a trazos los huecos que faltan por conquistar (para un extractor, la frontera).
 */
function drawPlaces(ctx, { colocando, hover, targets }, tile, clock, on) {
  const { celdas, talleres } = colocando
  celdas.forEach((cell) => {
    const here = hover?.x === cell.x && hover?.y === cell.y
    on([cell], () => {
      cellGlow(ctx, [cell], tile, GLOW.ok, { fill: here ? 0.5 : 0.3, phase: clock })
      targetFrame(ctx, cell.x, cell.y, tile, GLOW.ok)
    })
  })
  if (celdas.length > 0) return
  talleres.forEach((cell) => {
    on([cell], () => cellGlow(ctx, [cell], tile, P.amber, { fill: 0.25, phase: clock }))
  })
  const huecos = colocando.tipo === 'extractor' ? [...targets.values()] : colocando.huecos
  huecos.forEach((cell) => {
    on([cell], () => {
      ctx.save()
      ctx.strokeStyle = P.amber
      ctx.lineWidth = Math.max(2, tile * 0.04)
      ctx.setLineDash([tile * 0.14, tile * 0.1])
      ctx.strokeRect((cell.x + 0.08) * tile, (cell.y + 0.08) * tile, tile * 0.84, tile * 0.84)
      ctx.restore()
    })
  })
}

/** El recuadro de la pantalla que ocupa la casilla en el mapa en 3D. */
function cellBox(lente, camera, { x, y }) {
  const corners = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([i, j]) => enPantalla(lente, camera, x + i, y + j))
  const left = Math.min(...corners.map((p) => p.x))
  const top = Math.min(...corners.map((p) => p.y))
  return {
    x: left,
    y: top,
    w: Math.max(...corners.map((p) => p.x)) - left,
    h: Math.max(...corners.map((p) => p.y)) - top,
  }
}

/** Las teclas que mueven el mapa, y hacia dónde. */
const PAN_KEYS = {
  ArrowLeft: [-1, 0], a: [-1, 0], ArrowRight: [1, 0], d: [1, 0],
  ArrowUp: [0, -1], w: [0, -1], ArrowDown: [0, 1], s: [0, 1],
}

/**
 * A qué alturas del 3D se puede pulsar un edificio, en casillas, y a cuánto de su centro. La última,
 * solo el Núcleo, que es el alto.
 */
const TALL = [[0.32, 0.34, false], [0.62, 0.2, true]]

/**
 * Si la celda del Núcleo ha quedado fuera de lo que se ve: fuera del lienzo, o lo que asoma, entero
 * bajo un panel. Un panel que tape el centro del lienzo no cuenta: ahí deja el Núcleo «centrar», y
 * el botón no se iría nunca.
 */
function originHidden(canvas, camera, origin, lente) {
  const box = canvas.getBoundingClientRect()
  const tile = BASE_TILE * camera.zoom
  const midX = box.left + box.width / 2
  const midY = box.top + box.height / 2
  const place = lente ? cellBox(lente, camera, origin) : {
    x: box.width / 2 + (origin.x - camera.x) * tile,
    y: box.height / 2 + (origin.y - camera.y) * tile,
    w: tile,
    h: tile,
  }
  const x = box.left + place.x
  const y = box.top + place.y
  const left = Math.max(x, box.left)
  const right = Math.min(x + place.w, box.right)
  const top = Math.max(y, box.top)
  const bottom = Math.min(y + place.h, box.bottom)
  if (left >= right || top >= bottom) return true
  const panels = document.querySelectorAll('.situation, .marte, .parcel-pop, .dock:not(.is-collapsed)')
  return [...panels].some((panel) => {
    const r = panel.getBoundingClientRect()
    const coversMiddle = r.left <= midX && r.right >= midX && r.top <= midY && r.bottom >= midY
    return !coversMiddle
      && r.left <= left && r.right >= right && r.top <= top && r.bottom >= bottom
  })
}

/** Lo que dura el destello de algo recién construido. */
const BUILT_SECONDS = 1.1

// Lo que tarda la apertura en pasar de un anillo al siguiente, en partes de `OPENING_SECONDS`.
const WAVE_DELAY = 0.22

export default function MapCanvas({
  parcels, username, player, config, selected, onSelect, onDropBuild, onRelocate,
  origin, armed = null, onDisarm, focus = null, hint = null, onHintRect,
  // En estrecho, si la hoja del catálogo está abierta tapando la parte de abajo.
  sheet = false,
  // Con «Construir» abierto salen las chapas de familia de todos los edificios. Ver `drawTags`.
  building = false,
  // ▦ y ☰, solo en el móvil (en escritorio, ☰ va en `BarraAcciones`). En estrecho se quitan cuando
  // otra cosa ocupa el sitio de la hoja. Ver `GamePage`.
  mandos = true,
  consoleOpen = false,
  onConsole,
  // El recurso que el HUD tiene encendido, si hay alguno: sus productores se señalan en el mapa.
  spotlight = null,
  // Cuántas casillas de lado ocupa cada plano, por clave: `{ clave: 2 }`. Del catálogo, para que
  // arrastrar un edificio grande marque su cuadrado. Ver `dropCells`.
  footprints = null,
  // Abrir el sector entero en pequeño. Ver `WorldMap`.
  onWorld,
  // Con otra pantalla encima (la conquista jugada), no se pinta.
  paused = false,
  // El nido que se acaba de destruir, `{x, y}`: su zona se abre desde él.
  openFrom = null,
  // Algo elegido en «Construir», `{ tipo, celdas, talleres, huecos }`: el clic lo coloca (`onPlace`).
  colocando = null,
  onPlace,
}) {
  const pausedRef = useRef(paused)
  pausedRef.current = paused
  const openFromRef = useRef(openFrom)
  openFromRef.current = openFrom
  const containerRef = useRef(null)
  const canvasRef = useRef(null)
  // El mapa en 3D (`game/mapa3d`), solo en escritorio: se pinta en su lienzo, debajo, y este queda
  // transparente para las marcas y la entrada. Si la tarjeta gráfica falla, se vuelve al 2D.
  const canvas3dRef = useRef(null)
  const [broken, setBroken] = useState(false)
  const wants3d = useMapa3d()
  const narrow = useNarrow()
  const apaisado = useApaisado()
  const in3d = wants3d && !broken && !narrow && !apaisado
  const in3dRef = useRef(in3d)
  in3dRef.current = in3d
  const map3d = useRef(null)
  const keysDown = useRef(new Set())
  const [size, setSize] = useState({ w: 800, h: 600 })
  const [dropTile, setDropTile] = useState(null)
  const [hover, setHover] = useState(null)
  // El edificio levantado esperando destino. Estado y no ref porque cambia el cursor y la
  // capa de interacción, que son cosas de React.
  const [relocating, setRelocating] = useState(null)
  // Con el Núcleo fuera de la vista sale el botón de centrar. Lo mira el bucle de dibujo.
  const [lost, setLost] = useState(false)

  // La cámara vive en un ref, no en estado de React. Escribir estado en cada mousemove era
  // exactamente lo que hacía que el paneo se sintiera como una tabla y no como un mapa.
  const cam = useRef({
    x: origin.x + 0.5, y: origin.y + 0.5, vx: 0, vy: 0, zoom: baseZoom(), zoomTarget: baseZoom(),
    anchor: null,
    // Destino al que la cámara viaja sola. Null cuando manda el jugador.
    goX: null, goY: null,
  })
  const drag = useRef({ active: false, sx: 0, sy: 0, camX: 0, camY: 0, moved: false, lastT: 0 })
  // Los dedos puestos sobre el mapa (`pointerId` → dónde está). El ratón no entra aquí.
  const fingers = useRef(new Map())
  // El pellizco en curso: separación y punto medio de los dos dedos en el último movimiento.
  const pinch = useRef(null)
  const chunks = useRef(new Map())
  // El pulsado en curso. En un ref porque el bucle de dibujo lo lee cada fotograma para
  // pintar el arco de progreso, y meterlo en estado repintaría React sesenta veces.
  const press = useRef({ timer: 0, cell: null, startedAt: 0 })

  // Lo último que se ha pintado sin niebla y, si se acaba de despejar algo, qué se está abriendo.
  const revealed = useRef({ known: null, seed: null, opening: null })
  const built = useRef({ parcels: null, world: null, levels: null, flashes: [] })

  // Lo que el bucle de dibujo necesita leer sin volver a suscribirse en cada cambio.
  const scene = useRef({})

  const owned = useMemo(() => ownedCells(parcels, username), [parcels, username])
  // Lo que ven las torres de vigía. Se estampa dentro de las dos capas de niebla y no en una
  // memo aparte: una torre no insinúa, ve, así que su radio entra igual en la capa cercana y en
  // la lejana y no hay nada que compartir entre las dos.
  const watchSight = Number(config?.support?.watchtower_sight ?? 0)
  // Con la niebla del servidor se ve lo reconocido y nada más: ni vigías ni bruma que insinúe.
  const known = useMemo(() => knownCells(player), [player?.niebla])
  const seen = useMemo(() => (
    known ?? (owned.size > 0
      ? watchtowerVision(parcels, username, watchSight, seenCells(owned, SIGHT))
      : seenCells(new Set([cellKey(origin.x, origin.y)]), LANDING_SIGHT))
  ), [known, owned, origin.x, origin.y, parcels, username, watchSight])
  // Un solo anillo más, no dos: con un margen ancho la bruma cercana cubría toda la
  // pantalla a media opacidad y lavaba el mapa entero en vez de leerse como tormenta. La
  // caída tiene que ser corta - visible, insinuado, opaco - en tres celdas.
  const seenWide = useMemo(() => (
    known ?? (owned.size > 0
      ? watchtowerVision(parcels, username, watchSight + 1, seenCells(owned, SIGHT + 1))
      : seenCells(new Set([cellKey(origin.x, origin.y)]), LANDING_SIGHT + 1))
  ), [known, owned, origin.x, origin.y, parcels, username, watchSight])

  const isOrigin = useCallback(
    (x, y) => x === origin.x && y === origin.y, [origin.x, origin.y],
  )
  const isVisible = useCallback(
    (x, y) => seen.has(cellKey(x, y)) || isOrigin(x, y), [seen, isOrigin],
  )

  /**
   * **El recinto**: tus celdas más el Núcleo cuando lo rodeas. De aquí sale la muralla y las sendas.
   *
   * Uno, en singular. Antes era una lista — un recinto por colonia, agrupando las celdas por dueño
   * y decidiendo por votación de vecinos a quién le tocaba el Núcleo — porque el mapa podía tener
   * más de una ciudad. Con el multijugador fuera hay una, y la tuya, así que el agrupamiento, el
   * desempate del Núcleo y el color por facción se han ido con él.
   */
  const mine = useMemo(() => {
    const keys = new Set(owned)
    // El Núcleo va dentro solo cuando ninguna celda de su alrededor tiene candado. Ver
    // `nucleoEncerrado`.
    if (nucleoEncerrado(owned, origin)) keys.add(cellKey(origin.x, origin.y))
    if (keys.size === 0) return null
    const cells = [...keys].map((k) => {
      const [x, y] = k.split(',').map(Number)
      return { x, y }
    })
    return { keys, cells, inside: (x, y) => keys.has(cellKey(x, y)) }
  }, [owned, origin.x, origin.y])

  /**
   * Todo lo que queda **dentro de la muralla**.
   *
   * No es lo mismo que «lo que es tuyo», y la diferencia importa exactamente en una celda: el
   * Núcleo no tiene dueño y sin embargo, cuando lo rodeas, está dentro del recinto. Con la máscara
   * construida sobre la propiedad, un bicho de la casilla de encima del Núcleo lo veía como suelo
   * libre y se colaba dentro de la ciudad por ahí.
   */
  const enclosed = useMemo(() => new Set(mine?.keys ?? []), [mine])

  /** Las celdas que se pueden atacar, para marcarlas con el ratón cerca de la muralla. */
  const targets = useMemo(() => new Map(atacables(owned, origin, seen)
    .filter(({ x, y }) => !parcels.get(cellKey(x, y))?.owner && inWorld(x, y, config, origin))
    .map((cell) => [cellKey(cell.x, cell.y), cell])), [owned, origin, seen, parcels, config])

  /**
   * **Las casillas de la muralla**: suelo libre pegado a la colonia, con el lado por el que le
   * queda la piedra. Es por donde entra un asaltante y donde muere.
   *
   * Se calcula una vez por colonia y **no por fotograma**, y eso no es solo ahorro: si la lista
   * saliera de las celdas visibles, girar la cámara cambiaría el objetivo de una cacería a mitad
   * de la marcha y el bicho daría un salto. Ver `planHunt`.
   */
  const ramparts = useMemo(() => {
    if (!mine) return []
    const posts = new Map()
    // Solo los cuatro lados ortogonales: dos celdas que se tocan por la esquina no comparten
    // borde, así que ahí no hay piedra contra la que morir. La misma regla que `wallSide`.
    const sides = [[1, 0], [-1, 0], [0, 1], [0, -1]]
    mine.cells.forEach(({ x, y }) => {
      sides.forEach(([dx, dy]) => {
        const fx = x + dx
        const fy = y + dy
        const key = cellKey(fx, fy)
        if (posts.has(key)) return
        if (enclosed.has(key) || isOrigin(fx, fy)) return
        if (!inWorld(fx, fy, config, origin)) return
        posts.set(key, { x: fx, y: fy, toward: { x: -dx, y: -dy } })
      })
    })
    return [...posts.values()]
  }, [mine, enclosed, isOrigin, config, origin])

  /**
   * Las máquinas que montan guardia: un taller terminado es un autómata en pie.
   *
   * Solo los talleres. La vigía ve y no dispara y una placa no
   * tiene con qué: quien mata a un bicho en el muro tiene que ser algo que el jugador reconozca
   * como un arma, porque el trazador sale de su celda.
   */
  const guards = useMemo(() => {
    const list = []
    parcels.forEach((parcel) => {
      if (parcel.owner !== username || parcel.level < 1) return
      if (!WORKSHOP_ROLE[parcel.blueprint]) return
      list.push({ x: parcel.x, y: parcel.y })
    })
    return list
  }, [parcels, username])

  useEffect(() => {
    const el = containerRef.current
    if (!el) return undefined
    const update = () => setSize({ w: el.clientWidth, h: el.clientHeight })
    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // Una petición de foco nueva pone rumbo a esa celda.
  useEffect(() => {
    if (!focus) return
    cam.current.goX = focus.x + 0.5
    cam.current.goY = focus.y + 0.5
    cam.current.vx = 0
    cam.current.vy = 0
  }, [focus])

  /*
   * En estrecho la ficha de la celda y el catálogo (`sheet`) son hojas inferiores. Si la celda
   * elegida queda debajo (o detrás de los recursos), el mapa sube o baja lo justo para dejarla en medio del hueco.
   *
   * Se vigila el tamaño de la hoja porque crece cuando llega el informe de la celda. En cuanto el
   * jugador arrastra el mapa, manda él: la hoja ya no lo mueve.
   */
  const panned = useRef(false)
  useEffect(() => {
    panned.current = false
    const cover = document.querySelector('.parcel-pop')
      ?? document.querySelector('.dock.is-sheet:not(.is-collapsed)')
    if (!narrow || !selected || !cover) return undefined
    const reveal = () => {
      if (panned.current) return
      const c = cam.current
      const tile = BASE_TILE * c.zoomTarget
      const cells = scene.current.footprintOf(selected.x, selected.y)
      const first = Math.min(...cells.map((cell) => cell.y))
      const height = (Math.max(...cells.map((cell) => cell.y)) + 1 - first) * tile
      // El contenedor y no el lienzo: en el primer montaje el lienzo aún no tiene su tamaño.
      const box = containerRef.current.getBoundingClientRect()
      // El hueco: por debajo de los recursos, por encima de la hoja.
      const above = document.querySelector('.hud-bar')
      const top = (above ? above.getBoundingClientRect().bottom - box.top : 0) + 6
      const bottom = cover.getBoundingClientRect().top - box.top - 6
      // Se mide contra el destino de la cámara, por si ya va de camino.
      const at = box.height / 2 + (first - (c.goY ?? c.y)) * tile
      if (at >= top && at + height <= bottom) return
      c.goX = c.goX ?? c.x
      c.goY = first + (box.height / 2 - (top + bottom - height) / 2) / tile
      c.vx = 0
      c.vy = 0
    }
    const observer = new ResizeObserver(reveal)
    observer.observe(cover)
    return () => observer.disconnect()
  }, [narrow, selected?.x, selected?.y, focus, size.w, size.h, sheet])

  // En horizontal la ficha y la consola van encima del mapa, a la derecha: si tapan la celda
  // elegida, el mapa la trae al hueco.
  useEffect(() => {
    const cover = document.querySelector('.parcel-pop, .dock:not(.is-collapsed)')
    if (!apaisado || !selected || !cover) return
    const c = cam.current
    const tile = BASE_TILE * c.zoomTarget
    const box = containerRef.current.getBoundingClientRect()
    // Su ancho y no su posición: la consola aún puede estar entrando.
    const free = box.width - cover.offsetWidth
    const at = box.width / 2 + (selected.x - (c.goX ?? c.x)) * tile
    if (at >= 6 && at + tile <= free - 6) return
    c.goX = selected.x + 0.5 + (box.width - free) / 2 / tile
    c.goY = c.goY ?? c.y
    c.vx = 0
    c.vy = 0
  }, [apaisado, selected?.x, selected?.y, focus, consoleOpen, size.w, size.h])

  // Recentrar cuando cambia el origen que manda la configuración.
  useEffect(() => {
    cam.current.x = origin.x + 0.5
    cam.current.y = origin.y + 0.5
  }, [origin.x, origin.y])

  /**
   * Las casillas que ocuparía el bloque si aterrizara aquí. La primera es el edificio.
   *
   * Un taller rodeado de cocheras es una pieza de 3×3, así que «dónde cabe» dejó de ser una
   * pregunta sobre una casilla. Se calcula con los desplazamientos que se guardaron al levantarlo.
   */
  const blockAt = useCallback((x, y) => {
    const offsets = relocating?.offsets ?? []
    return [{ x, y, kind: relocating?.kind, level: relocating?.level ?? 1 },
      ...offsets.map((o) => ({ x: x + o.dx, y: y + o.dy, kind: GARAGE, level: 1 }))]
  }, [relocating])

  /**
   * Dónde puede aterrizar un edificio levantado. **Con todo su bloque**, o no aterriza.
   *
   * Las casillas que el propio bloque deja atrás cuentan como libres: sin eso, correr un taller con
   * cocheras una casilla a la derecha era imposible, porque su propia cochera ocupaba el destino.
   */
  const canDrop = useCallback((x, y) => {
    // Una cochera no se separa de su taller: el bloque es un edificio y media mudanza lo partiría.
    const host = relocating?.host
    if (host && Math.max(Math.abs(host.x - x), Math.abs(host.y - y)) !== 1) return false
    if (relocating?.kind === DRILL && !yacimiento(x, y, config, player?.map_seed)) return false
    const leaving = new Set(
      relocating
        ? blockAt(relocating.x, relocating.y).map((cell) => cellKey(cell.x, cell.y))
        : [],
    )
    return blockAt(x, y).every((cell) => {
      if (isOrigin(cell.x, cell.y)) return false
      const key = cellKey(cell.x, cell.y)
      if (!owned.has(key)) return false
      const parcel = parcels.get(key)
      if (parcel?.building) return false
      return (parcel?.level ?? 0) < 1 || leaving.has(key)
    })
  }, [owned, parcels, isOrigin, relocating, blockAt, config, player?.map_seed])

  /**
   * **Las casillas que ocupa lo que hay en esta celda**: una, o el cuadrado de un edificio grande.
   *
   * Pulsar el patio de un edificio grande es pulsar el edificio (ver `models.Parcel.covered`), así que lo
   * iluminado tiene que ser el cuadrado entero desde cualquiera de sus cuatro casillas. Sin esto, la
   * marca de lo elegido salía en la esquina de arriba a la izquierda y **al lado** del edificio, que
   * es exactamente lo que se veía raro.
   */
  const footprintOf = useCallback((x, y) => {
    const parcel = parcels.get(cellKey(x, y))
    const host = parcel?.covered && parcel.attached_to
      ? parcels.get(cellKey(parcel.attached_to.x, parcel.attached_to.y))
      : parcel
    const side = Number(host?.footprint ?? 1)
    if (!host || side <= 1) return [{ x, y }]
    const cells = []
    for (let dx = 0; dx < side; dx++) {
      for (let dy = 0; dy < side; dy++) cells.push({ x: host.x + dx, y: host.y + dy })
    }
    return cells
  }, [parcels])

  /*
   * Estas dos viven **antes** del `scene.current` que las lleva, y no donde se usan (el `drop`, mil
   * líneas más abajo): el objeto de escena se rellena durante el render, así que una función
   * declarada después no existe todavía cuando se le asigna — `Cannot access before initialization`,
   * el mismo tropiezo que tuvieron `blockAt` y `footprintOf`.
   */
  /**
   * Si ahí cabe lo que se está soltando.
   *
   * `blueprint` es opcional porque no siempre se sabe: durante el arrastre solo se conoce la clave
   * si la tarjeta la puso en el nombre del tipo (ver `BuildingCard`). Cuando se sabe y es una
   * **cochera**, hace falta además un taller al lado — es parte de él, no un edificio suelto.
   */
  const canBuildOn = ({ x, y }, blueprint) => {
    // **El cuadrado entero**, si lo que se arrastra ocupa más de una casilla. Con una sola casilla
    // comprobada, un edificio de 2×2 se soltaba a ciegas y el servidor contestaba que no cabe — la
    // respuesta llegaba después del gesto, que es justo cuando ya no sirve.
    return dropCells({ x, y }, blueprint).every((cell) => {
      if (isOrigin(cell.x, cell.y)) return false
      const parcel = parcels.get(cellKey(cell.x, cell.y))
      if (!parcel || parcel.owner !== username || parcel.level >= 1) return false
      if (parcel.covered || parcel.building) return false
      if (blueprint === GARAGE && !workshopTouching(cell.x, cell.y)) return false
      if (blueprint === DRILL && !yacimiento(cell.x, cell.y, config, player?.map_seed)) return false
      return true
    })
  }

  /**
   * Las casillas que ocuparía lo que se arrastra, soltado en ésta.
   *
   * La huella la trae el catálogo (`serialize_blueprint`), y crece a la derecha y hacia abajo desde
   * la casilla que se señala: la misma convención que usa el servidor al construir, para que lo que
   * se ve marcado sea lo que se levanta.
   */
  const dropCells = ({ x, y }, blueprint) => {
    const side = Math.max(1, Number(footprints?.[blueprint] ?? 1))
    if (side <= 1) return [{ x, y }]
    const cells = []
    for (let dx = 0; dx < side; dx++) {
      for (let dy = 0; dy < side; dy++) cells.push({ x: x + dx, y: y + dy })
    }
    return cells
  }

  const nestPicked = selected && nestAt(player, selected.x, selected.y)
  const sector = (hover && !relocating && !armed && !dropTile && sectorAt(player, hover.x, hover.y))
    || (nestPicked && sectorAt(player, nestPicked.x, nestPicked.y)) || null

  scene.current = {
    parcels, username, player, config, selected, origin,
    owned, enclosed, known, seen, seenWide, isVisible, isOrigin, mine, dropTile, hover, armed, size,
    // El sector de la niebla que se señala; si no, el del nido elegido.
    sector,
    // El nido elegido: enciende los resplandores de su zona, señale el ratón lo que señale.
    nido: nestPicked || null,
    spotlight,
    building,
    footprintOf,
    relocating,
    // Las dos preguntas del bloque, en el mismo sitio que las contesta el gesto: qué casillas ocupa
    // y si caben. Duplicarlas en el pintor era la forma de que el fantasma y el servidor discreparan.
    blockAt,
    canDrop,
    // Y las dos del arrastre, que el pintor usa para marcar la casilla señalada con una ficha en la
    // mano: es el mismo verde y el mismo rojo que un `dragover`, con el ratón como único aviso.
    canBuildOn,
    dropCells,
    ramparts, guards, hint, targets, colocando,
  }

  /** Las cuentas de la cámara del 3D para un zoom, o `null` en el mapa plano. */
  const lensAt = (zoom) => {
    const { w, h } = scene.current.size
    return in3dRef.current ? vista(w, h, BASE_TILE * zoom) : null
  }

  /** Lo que hay bajo el píxel (sx, sy), en casillas contadas desde el centro de la cámara. */
  const offsetAt = (sx, sy, zoom) => {
    const { w, h } = scene.current.size
    const lens = lensAt(zoom)
    if (lens) return lens.aSuelo(sx, sy)
    const tile = BASE_TILE * zoom
    return { x: (sx - w / 2) / tile, y: (sy - h / 2) / tile }
  }

  const tileAt = (event) => {
    const rect = canvasRef.current.getBoundingClientRect()
    const { x, y, zoom } = cam.current
    const sx = event.clientX - rect.left
    const sy = event.clientY - rect.top
    const at = offsetAt(sx, sy, zoom)
    const cell = { x: Math.floor(x + at.x), y: Math.floor(y + at.y) }
    const lens = lensAt(zoom)
    if (!lens || armed || relocating || colocando || press.current.cell) return cell
    // En el 3D lo alto de un edificio cae sobre la casilla de detrás: pulsarlo es pulsar el edificio.
    for (const [tall, reach, only] of TALL) {
      const top = lens.aSuelo(sx, sy, tall)
      const front = { x: Math.floor(x + top.x), y: Math.floor(y + top.y) }
      const inner = Math.abs(x + top.x - front.x - 0.5) < reach && Math.abs(y + top.y - front.y - 0.5) < reach
      if (!inner) continue
      if (isOrigin(front.x, front.y)) return front
      if (!only && (parcels.get(cellKey(front.x, front.y))?.level ?? 0) >= 1) return front
    }
    return cell
  }

  /** El terreno del chunk, pintado una vez y guardado. El planeta no cambia nunca. */
  const chunkFor = useCallback((cx, cy) => {
    const key = `${cx},${cy}`
    const cache = chunks.current
    const hit = cache.get(key)
    if (hit) return hit
    const canvas = paintChunk(cx, cy, origin)
    cache.set(key, canvas)
    if (cache.size > CHUNK_BUDGET) {
      // El más antiguo primero: al panear, los que quedan detrás son los que sobran.
      cache.delete(cache.keys().next().value)
    }
    return canvas
  }, [origin])

  // Un planeta nuevo (otro origen) invalida todo el terreno cacheado.
  useEffect(() => { chunks.current.clear() }, [origin.x, origin.y])

  /* ─────────────────────────── el bucle ─────────────────────────── */

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return undefined
    const ctx = canvas.getContext('2d')
    let raf = 0
    let last = 0
    let alive = true
    let looked = 0

    const step = (now) => {
      if (!alive) return
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016
      last = now

      const c = cam.current
      // Zoom interpolado, anclado al punto que el jugador señaló: se corrige cada
      // fotograma, así que el punto bajo el cursor no se mueve durante toda la transición.
      const before = c.zoom
      if (Math.abs(c.zoomTarget - c.zoom) > 0.0005) {
        c.zoom += (c.zoomTarget - c.zoom) * (1 - Math.exp(-dt * ZOOM_EASE))
      } else {
        c.zoom = c.zoomTarget
      }
      if (c.zoom !== before && c.anchor) {
        const was = offsetAt(c.anchor.sx, c.anchor.sy, before)
        const is = offsetAt(c.anchor.sx, c.anchor.sy, c.zoom)
        c.x += was.x - is.x
        c.y += was.y - is.y
      }

      // Viaje a una celda concreta: lo piden las fichas y el sector. Se
      // interpola en vez de saltar, porque un salto de cámara desorienta - el jugador pierde
      // de vista dónde estaba y no entiende dónde ha acabado.
      if (c.goX != null && !drag.current.active) {
        const k = 1 - Math.exp(-dt * 7)
        c.x += (c.goX - c.x) * k
        c.y += (c.goY - c.y) * k
        if (Math.abs(c.goX - c.x) < 0.02 && Math.abs(c.goY - c.y) < 0.02) {
          c.x = c.goX
          c.y = c.goY
          c.goX = null
          c.goY = null
        }
      }

      // Inercia del paneo: al soltar, la cámara sigue y frena.
      if (!drag.current.active) {
        c.x += c.vx * dt
        c.y += c.vy * dt
        const decay = Math.exp(-dt * PAN_DAMPING)
        c.vx *= decay
        c.vy *= decay
        if (Math.abs(c.vx) < 0.01) c.vx = 0
        if (Math.abs(c.vy) < 0.01) c.vy = 0
      }

      if (pausedRef.current) {
        keysDown.current.clear()
        raf = requestAnimationFrame(step)
        return
      }
      // Con el teclado, la cámara lleva una velocidad fija en pantalla.
      if (keysDown.current.size > 0) {
        const pace = (900 / (BASE_TILE * c.zoom)) * dt
        keysDown.current.forEach((key) => {
          c.x += PAN_KEYS[key][0] * pace
          c.y += PAN_KEYS[key][1] * pace
        })
        c.goX = null
        c.goY = null
      }
      const started = performance.now()
      if (in3dRef.current) draw3d(ctx, now / 1000)
      else draw(ctx, now / 1000)
      // El fotograma medido es lo que ajusta el presupuesto de bichos: si la máquina no llega,
      // hay menos bichos y el mapa sigue fluido. Ver render/perf.js.
      frame(performance.now() - started, dt)
      // Medir paneles cuesta: unas pocas veces por segundo basta.
      if (now - looked > 150) {
        looked = now
        setLost(originHidden(canvas, c, scene.current.origin, lensAt(c.zoom)))
      }
      raf = requestAnimationFrame(step)
    }

    raf = requestAnimationFrame(step)
    return () => { alive = false; cancelAnimationFrame(raf) }
    // El bucle se monta una vez: todo lo que cambia se lee de `scene` y de `cam`, que son
    // refs. Volver a montarlo en cada render reiniciaría el reloj varias veces por segundo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // El lienzo se redimensiona con el contenedor y con la densidad de pantalla. Sin lo
  // segundo el mapa sale borroso pegado a texto DOM nítido, que es la firma visual de
  // «página web con un canvas dentro».
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    canvas.width = Math.round(size.w * dpr)
    canvas.height = Math.round(size.h * dpr)
    canvas.style.width = `${size.w}px`
    canvas.style.height = `${size.h}px`
  }, [size.w, size.h])

  // La escena en 3D. Se carga aparte, porque trae three.js, y se monta de nuevo si se vuelve a encender.
  useEffect(() => {
    if (!in3d) return undefined
    const canvas = canvas3dRef.current
    let alive = true
    const fail = (error) => {
      if (!alive) return
      console.error('El mapa en 3D no ha podido arrancar; se vuelve al 2D.', error)
      setBroken(true)
    }
    import('../game/mapa3d/escena').then(({ crearMapa3d }) => {
      if (!alive) return
      map3d.current = crearMapa3d(canvas, { alPerder: () => fail('contexto perdido') })
      window.__mapa3d = map3d.current
    }).catch(fail)
    return () => {
      alive = false
      map3d.current?.cierra()
      map3d.current = null
    }
  }, [in3d])

  // Las flechas y WASD mueven el mapa. Ni escribiendo ni con una ventana delante.
  useEffect(() => {
    if (!in3d) return undefined
    const down = (e) => {
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key
      if (!PAN_KEYS[key] || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return
      if (pausedRef.current || e.target?.closest?.('input, textarea, select, [contenteditable], [role="dialog"]')) return
      if (document.querySelector('[role="dialog"], .coach-mask')) return
      // Las flechas, además, desplazarían el panel que tuviera el foco.
      e.preventDefault()
      keysDown.current.add(key)
    }
    const up = (e) => keysDown.current.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key)
    const none = () => keysDown.current.clear()
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', none)
    return () => {
      none()
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', none)
    }
  }, [in3d])

  // `p` enciende y apaga el contador de rendimiento, solo con las herramientas de depuración a la
  // vista. Se ignora si el foco está en un campo de texto, que es lo que separa un atajo de un teclado
  // que se come las letras.
  const debugShown = useDebugShown()
  useEffect(() => {
    if (!debugShown) return undefined
    const onKey = (e) => {
      if (e.key !== 'p' || e.metaKey || e.ctrlKey || e.altKey) return
      const tag = e.target?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target?.isContentEditable) return
      togglePerf()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [debugShown])

  /* ─────────────────────────── el dibujo ─────────────────────────── */

  /**
   * **La niebla que se abre.** Se compara con lo último que se pintó: con una partida delante no se
   * pinta (`paused`), así que lo ganado se ve abrirse justo al volver al mapa.
   */
  function openingNow(s, clock) {
    const memory = revealed.current
    const seed = s.player?.map_seed
    if (memory.known !== s.known || memory.seed !== seed) {
      const before = memory.known
      // Otra partida u otro planeta no es despejar: ahí cambia la semilla o desaparece algo.
      if (before && memory.seed === seed && [...before].every((key) => s.known.has(key))) {
        const cells = [...s.known].filter((key) => !before.has(key))
          .map((key) => key.split(',').map(Number))
        const source = openFromRef.current
        const from = source && cells.some(([x, y]) => `${x},${y}` === `${source.x},${source.y}`)
          ? source : null
        if (cells.length > 0) memory.opening = { cells, from, at: clock }
      } else {
        memory.opening = null
      }
      memory.known = s.known
      memory.seed = seed
    }
    return memory.opening
  }

  function drawReveal(ctx, s, tile, clock) {
    const opening = openingNow(s, clock)
    if (!opening) return
    // Desde un nido, por anillos: primero él y luego cada vez más lejos.
    const waves = new Map()
    for (const [x, y] of opening.cells) {
      // Sin nido, el polvo se aparta de la celda propia más cercana, que es la recién ganada.
      const from = opening.from ?? (s.mine?.cells ?? [s.origin]).slice().sort(
        (a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0]
      const length = Math.hypot(x - from.x, y - from.y) || 1
      const wave = opening.from && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ? Math.round(Math.hypot(x - from.x, y - from.y)) : 0
      if (!waves.has(wave)) waves.set(wave, [])
      waves.get(wave).push({ x, y, dx: (x - from.x) / length, dy: (y - from.y) / length })
    }
    const t = (clock - opening.at) / OPENING_SECONDS
    let left = false
    for (const [wave, cells] of waves) {
      const own = t - wave * WAVE_DELAY
      if (own >= 1) continue
      left = true
      drawOpening(ctx, cells, tile, Math.max(0, own))
    }
    if (!left) revealed.current.opening = null
  }

  /**
   * **Lo recién construido.** Se construye al momento, así que hace falta que se note: un destello
   * corto en lo que acaba de levantarse o de subir de nivel. Como la niebla, se compara con lo
   * último que se pintó.
   */
  function drawBuilt(ctx, s, tile, clock, on = (cells, paint) => paint()) {
    const memory = built.current
    const world = `${s.player?.map_seed}:${s.player?.planeta?.cuerpo}`
    if (memory.parcels !== s.parcels || memory.world !== world) {
      const before = memory.world === world ? memory.levels : null
      const levels = new Map()
      s.parcels.forEach((parcel, key) => {
        if (parcel.owner !== s.username) return
        levels.set(key, {
          kind: parcel.blueprint, level: Number(parcel.level ?? 0),
          x: parcel.x, y: parcel.y, side: parcel.footprint ?? 1,
        })
      })
      if (before) {
        // Lo que ha desaparecido de un sitio: si sale en otro es una mudanza, no una obra.
        const moved = [...before].filter(([key, was]) => was.level > 0
          && (levels.get(key)?.level ?? 0) === 0).map(([, was]) => `${was.kind}:${was.level}`)
        levels.forEach((now, key) => {
          const was = before.get(key)
          if (!was || now.level <= was.level) return
          const move = was.level === 0 ? moved.indexOf(`${now.kind}:${now.level}`) : -1
          if (move >= 0) moved.splice(move, 1)
          else memory.flashes.push({ ...now, at: clock })
        })
      } else {
        memory.flashes = []
      }
      memory.levels = levels
      memory.parcels = s.parcels
      memory.world = world
    }
    memory.flashes = memory.flashes.filter((flash) => clock - flash.at < BUILT_SECONDS)
    const still = memory.flashes.length > 0
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    memory.flashes.forEach(({ x, y, side, at }) => on([{ x, y }, { x: x + side - 1, y: y + side - 1 }], () => {
      const t = (clock - at) / BUILT_SECONDS
      // Sin movimiento, el marco se queda quieto y solo se apaga.
      const grow = still ? 0 : 1 - (1 - t) ** 3
      const size = tile * side
      const cx = (x + side / 2) * tile
      const cy = (y + side / 2) * tile
      const half = size * (0.5 + 0.25 * grow)
      ctx.save()
      // Un fogonazo sobre la casilla, que se apaga antes que el marco.
      ctx.globalAlpha = 0.55 * Math.max(0, 1 - t * 2)
      ctx.fillStyle = '#FFF1C2'
      ctx.fillRect(cx - size / 2, cy - size / 2, size, size)
      ctx.globalAlpha = 1 - t * t
      // El filo oscuro, para que el marco se lea también sobre la arena.
      for (const [colour, width] of [['#2A1A10', 0.14], ['#FFD774', 0.08]]) {
        ctx.strokeStyle = colour
        ctx.lineWidth = Math.max(2, tile * width)
        ctx.strokeRect(cx - half, cy - half, half * 2, half * 2)
      }
      // Chispas que salen del centro hacia fuera.
      if (!still) {
        ctx.fillStyle = '#FFF1C2'
        const dot = Math.max(3, tile * 0.11)
        for (let i = 0; i < 8; i++) {
          const angle = (i / 8) * Math.PI * 2 + 0.4
          const reach = size * (0.15 + 0.7 * grow)
          ctx.fillRect(cx + Math.cos(angle) * reach - dot / 2,
            cy + Math.sin(angle) * reach - dot / 2, dot, dot)
        }
      }
      ctx.restore()
    }))
  }

  function draw(ctx, clock) {
    const canvas = canvasRef.current
    const s = scene.current
    const { w, h } = s.size
    if (!w || !h) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const c = cam.current
    const tile = BASE_TILE * c.zoom
    const lod = levelOfDetail(tile)

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.fillStyle = '#150F0E'
    ctx.fillRect(0, 0, w, h)

    const offsetX = w / 2 - c.x * tile
    const offsetY = h / 2 - c.y * tile
    const startX = Math.floor(-offsetX / tile) - 1
    const endX = Math.ceil((w - offsetX) / tile) + 1
    const startY = Math.floor(-offsetY / tile) - 1
    const endY = Math.ceil((h - offsetY) / tile) + 1

    ctx.save()
    ctx.translate(offsetX, offsetY)

    // ── capa 1: el planeta ──────────────────────────────────────────
    // Chunks cacheados a resolución base y escalados. Pintar cuatrocientas manchas
    // orgánicas por fotograma es lo que impide que un mapa así llegue a 60 fps.
    const scale = tile / BASE
    const firstChunkX = Math.floor(startX / CHUNK)
    const lastChunkX = Math.floor(endX / CHUNK)
    const firstChunkY = Math.floor(startY / CHUNK)
    const lastChunkY = Math.floor(endY / CHUNK)
    ctx.imageSmoothingQuality = 'low'
    for (let cx = firstChunkX; cx <= lastChunkX; cx++) {
      for (let cy = firstChunkY; cy <= lastChunkY; cy++) {
        const image = chunkFor(cx, cy)
        const dx = cx * CHUNK * tile
        const dy = cy * CHUNK * tile
        const dSize = CHUNK * tile
        // +1 para que no se vea la costura entre chunks al escalar.
        ctx.drawImage(image, dx, dy, dSize + 1, dSize + 1)
      }
    }

    // ── capa 2: la colonia ──────────────────────────────────────────
    // Dentro del muro, el mismo desierto que fuera.

    // Sendas desde el Núcleo, que ahora es el centro de la ciudad y no un vecino.
    if (s.mine && lod !== 'orbita') {
      const built = s.mine.cells.filter(({ x, y }) => {
        if (s.isOrigin(x, y)) return false
        return (s.parcels.get(cellKey(x, y))?.level ?? 0) >= 1
      })
      const hub = s.mine.keys.has(cellKey(s.origin.x, s.origin.y))
        ? s.origin
        : built[0] ?? null
      paintPaths(ctx, hub, built, tile)

      /*
       * Y encima, **las rampas de las cocheras**: una por cochera, hasta *su* taller.
       *
       * Una cochera es parte de un taller y solo de uno, y sin dibujar la unión eso es invisible —
       * dos edificios que comparten frontera no se ven conectados. Aquí se dibujaba una rampa a cada
       * taller que la tocara, que era el mismo error que la cuenta de plazas tenía en el servidor: el
       * mapa enseñaba una cochera sirviendo a dos. Ahora la pertenencia es un dato (`attached_to`) y
       * la rampa sale de él, así que el dibujo no puede discrepar de las plazas.
       */
      const aprons = []
      s.mine.cells.forEach(({ x, y }) => {
        const parcel = s.parcels.get(cellKey(x, y))
        if (parcel?.blueprint !== GARAGE) return
        const host = parcel.attached_to
        if (!host) return
        aprons.push(x, y, host.x, host.y)
      })
      paintAprons(ctx, aprons, tile)
    }

    // Aquí iban las explanadas: un recuadro de estacas y cuerda en cada parcela propia sin
    // construir. Se han ido, y no se echan de menos. Eran el objeto más cuadriculado del mapa -
    // un rectángulo punteado alineado con la celda, uno por casilla vacía - y la información que
    // daban ya la da el indicador de arrastre, que aparece **solo sobre la casilla que señalas**.
    // Un aviso permanente de algo que solo importa en un momento concreto es ruido.

    // Nidos de jefe y la infestación del suelo libre visible.
    //
    // El nido dejó de estar en cada celda. Uno por celda empapelaba el mapa - veinte montículos
    // repartidos por el desierto se leen como retícula, que es justo lo que la ley II quita - y
    // además gastaba en decorado el único sitio donde el mapa podía decir «aquí hay algo». Ahora
    // el nido marca las **celdas de jefe**, que son raras y están repartidas. Bichos solo lleva el
    // suelo libre que toca la colonia; que el resto está infestado lo dice el propio terreno.
    const free = []
    // Fuera del recinto, el Núcleo no es muralla que asaltar, pero tampoco se pisa.
    const originKey = cellKey(s.origin.x, s.origin.y)
    const nucleoSuelto = new Set(s.enclosed.has(originKey) ? [] : [originKey])
    for (let x = startX; x <= endX; x++) {
      for (let y = startY; y <= endY; y++) {
        if (!s.isVisible(x, y) || s.isOrigin(x, y)) continue
        const key = cellKey(x, y)
        const parcel = s.parcels.get(key)
        if (parcel?.owner) continue

        // El nido de jefe se dibuja a **cualquier** zoom. Cuando había uno en cada celda era lo
        // primero que caía al alejar, porque eran muchos y pequeños; ahora hay uno cada
        // veinticinco celdas y es un hito: algo que sirve para orientarse no puede desaparecer
        // justo cuando te alejas para orientarte.
        if (isBossCell(x, y, s.config, s.origin)) {
          const full = cellDefence(x, y, s.config, s.origin)
          const live = liveDefence(parcel, x, y, s.config, s.origin)
          drawHolding(ctx, x, y, tile, bossTier(full), holdingIntegrity(parcel, full, live))
        }

        // Qué vecinos de esta celda están dentro de una muralla, una vez por celda y por
        // fotograma. Es lo que deja que los bichos vaguen libres sin poder entrar: ellos se
        // mueven en píxeles y esta máscara es la que dice contra qué se recortan. Ver
        // `drawProwlers`. Se pregunta por el **recinto** y no por la propiedad, que es lo que
        // cuenta al Núcleo cuando está dentro.
        const mask = colonyMask(s.enclosed, x, y, cellKey)
        const fuera = mask
          ? mascaraFuera(s.enclosed, x, y, cellKey) | colonyMask(nucleoSuelto, x, y, cellKey)
          : 0
        free.push({ x, y, mask, fuera, toward: wallSide(mask, x, y) })
      }
    }

    // ── las máquinas perdidas ───────────────────────────────────────
    //
    // Una por chasis, medio enterrada en el suelo libre, y en un sitio distinto para cada colonia:
    // son piezas de tu propio convoy. Va **antes** de la infestación a propósito — los bichos le
    // pasan por encima, así que se lee como algo que lleva años ahí y no como un objeto colocado
    // sobre ellos.
    //
    // Y **solo en celdas conocidas**: lo que hay en la niebla no se sabe. La excepción es la
    // segunda máquina (#683), que se pinta aparte, encima de la niebla.
    /*
     * Y solo lo que todavía no es tuyo. Dos reglas distintas, porque hay dos premios distintos:
     *
     * - Un **chasis** se aprende, y hay uno de cada, así que en cuanto está en el parque su máquina
     *   ya no indica nada y se deja de dibujar.
     * - Un **edificio** —grúa, vigía— no se aprende: se gana el que está plantado ahí.
     *   Hay cuatro grúas repartidas, y tener una no dice nada de las otras tres, así que se dibujan
     *   hasta que la celda es tuya. De eso ya se encarga el filtro de propiedad de arriba.
     */
    const seed = s.player?.map_seed
    for (let x = startX; x <= endX; x++) {
      for (let y = startY; y <= endY; y++) {
        if (s.isOrigin(x, y) || s.parcels.get(cellKey(x, y))?.owner) continue
        if (inFog(s.known, x, y)) continue
        const cache = cacheKey(x, y, s.config, seed)
        if (!cache) continue
        const role = WORKSHOP_ROLE[cache]
        const painter = role ? chassisPainter(role) : buildingPainter(cache)
        if (!painter) continue
        /*
         * **El nido, detrás.** Una celda que esconde algo la defiende un jefe —ver
         * `terrain.is_guarded`— y eso tiene que verse *antes* de pulsarla, porque cambia la
         * decisión: la misma cifra de dificultad se paga muy distinto en La Bóveda contra una
         * reina.
         *
         * Y no hace falta arte nuevo. El nido ya crece con lo que defiende y la máquina ya asoma
         * de su duna; dibujando el nido un poco por detrás y por encima, la máquina queda **a sus
         * pies**. Eso es lo que dice «guardada» sin un icono, sin un marco y sin una palabra: dos
         * cosas que el jugador ya sabe leer, puestas en el mismo sitio.
         */
        ctx.save()
        // Desplazado arriba y a la derecha, no centrado. Centrados, el nido y la máquina se pisan
        // y las dos siluetas se estropean; con el nido detrás y a un lado, la máquina queda **a sus
        // pies** y las dos se leen enteras. La dirección del desplazamiento la manda el sol: hacia
        // el 315° las sombras del nido caen sobre la máquina y no al revés.
        ctx.translate(tile * 0.2, -tile * 0.12)
        drawHolding(ctx, x, y, tile, bossTier(cellDefence(x, y, s.config, s.origin)), 1)
        ctx.restore()
        drawCache(ctx, x, y, tile, painter, clock)
      }
    }

    /*
     * **Los cofres**: la otra clase de premio enterrado.
     *
     * Un hallazgo se dibuja con la máquina que esconde; un cofre no tiene nada que enseñar, así que
     * lleva su propia caja medio enterrada (`render/chest.js`). Las dos marcas dicen lo mismo —«aquí
     * hay premio»— y las dos salen del hash, así que el mapa las pone exactamente donde
     * el servidor las va a dar. Ver `terrain.hasChest`.
     */
    if (lod !== 'orbita') {
      for (let x = startX; x <= endX; x++) {
        for (let y = startY; y <= endY; y++) {
          if (s.isOrigin(x, y) || s.parcels.get(cellKey(x, y))?.owner) continue
          if (!s.isVisible(x, y)) continue
          if (!hasChest(x, y, s.config, seed)) continue
          drawChest(ctx, x, y, tile, clock)
        }
      }
    }

    // **Los yacimientos**, en el suelo: los bichos y las obras les pasan por encima. Los de las
    // celdas con edificio u obra solo salen cuando importan (ver abajo), y se pintan después de los
    // edificios para que no queden tapados.
    const covered = []
    if (lod !== 'orbita') {
      for (let x = startX; x <= endX; x++) {
        for (let y = startY; y <= endY; y++) {
          if (s.isOrigin(x, y) || !s.isVisible(x, y)) continue
          const kind = yacimiento(x, y, s.config, seed)
          if (!kind) continue
          const parcel = s.parcels.get(cellKey(x, y))
          if (parcel?.blueprint || parcel?.covered) covered.push({ x, y, kind })
          else drawYacimiento(ctx, x, y, tile, kind)
        }
      }
    }

    // La infestación entera - bichos sueltos, parches de enjambre y la oleada que cruza el
    // campo - la reparte `render/swarm.js` desde un presupuesto de sprites por fotograma. Aquí
    // solo se le dice qué celdas hay libres; él se queda con las que tocan la colonia.
    //
    // Los trepadores vuelven sin pintar: van *encima* de la muralla, así que hay que dibujar la
    // piedra primero. Es el único momento en el que un bicho queda por delante de ella.
    const stopBugs = span('bichos')
    const swarm = drawInfestation(ctx, {
      cells: free, tile, clock, lod, dpr,
    })

    // ── la cacería ──────────────────────────────────────────────────
    //
    // Lo que sustituyó a las oleadas: un asaltante llega al muro y la máquina del taller más
    // cercano lo mata. Se planea una vez y se dibuja en tres capas distintas —restos y bicho
    // debajo de la piedra, trazador y sangre encima de todo— porque el disparo cruza el muro y
    // cualquier capa posterior lo cortaría justo en el borde. Ver `planHunt`.
    //
    // Desde 'orbita' no: a cincuenta píxeles de celda, un trazador y una salpicadura son dos
    // píxeles de ruido sobre un mapa que se está mirando para orientarse.
    const hunt = lod === 'orbita'
      ? { raiders: [], remains: [], shots: [] }
      : planHunt({
        guards: s.guards,
        posts: s.ramparts,
        // Libre es «no es ciudad y existe». Se pregunta por el **recinto** y no por la propiedad;
        // y el Núcleo aparte, que puede estar fuera: un asaltante no marcha por encima del módulo
        // de aterrizaje.
        isFree: (fx, fy) => !s.enclosed.has(cellKey(fx, fy))
          && !s.isOrigin(fx, fy)
          && inWorld(fx, fy, s.config, s.origin),
        tile,
        clock,
      })
    drawRemains(ctx, hunt.remains, tile)
    drawRaiders(ctx, hunt.raiders, tile, swarm.detail, dpr)

    stopBugs()

    // ── los muros a medias ──────────────────────────────────────────
    s.parcels.forEach((parcel) => {
      const { x, y, muralla, owner } = parcel
      if (!muralla || owner) return
      if (x < startX || x > endX || y < startY || y > endY || !s.isVisible(x, y)) return
      drawHalfWall(ctx, x, y, tile, muralla, (i, j) => s.mine?.inside(i, j))
    })

    // ── la muralla ──────────────────────────────────────────────────
    // Va después de todo el suelo y antes de los edificios: está *sobre* el borde entre dos
    // celdas, así que el suelo de la vecina pintado después le borraría la mitad.
    if (s.mine) {
      const walled = s.mine.cells.filter(({ x, y }) => x >= startX - 1 && x <= endX + 1
        && y >= startY - 1 && y <= endY + 1 && s.isVisible(x, y))
      const stopWall = span('muralla')
      drawWalls(ctx, walled, tile, s.mine.inside)
      stopWall()
    }

    // Los trepadores, encima del muro que están intentando pasar.
    drawClimbers(ctx, swarm.climbers, swarm.detail, dpr)

    // ── los edificios, ordenados por Y ──────────────────────────────
    // De aquí sale toda la profundidad: los sprites rebasan su celda hacia arriba y el que
    // está más al sur tapa al de detrás.
    {
      const standing = []
      for (let x = startX; x <= endX; x++) {
        for (let y = startY; y <= endY; y++) {
          if (!s.isVisible(x, y)) continue
          if (s.isOrigin(x, y)) {
            standing.push({
              x, y, kind: 'core', level: 5,
              // No sale del catálogo: lo que da es luz.
              familia: 'energia',
              lit: s.spotlight === 'energy',
            })
            continue
          }
          const parcel = s.parcels.get(cellKey(x, y))
          // El patio de un edificio grande no dibuja nada: lo que hay ahí es la huella de su
          // vecino, y su vecino ya se dibuja entero. Ver `models.Parcel.covered`.
          if (parcel?.covered) continue
          if (!parcel?.blueprint) continue
          // Una obra se dibuja como obra, y va en la misma lista para que se ordene por Y con
          // todo lo demás: un andamio también tapa al edificio de detrás.
          if (parcel.building) {
            standing.push({
              x, y, kind: parcel.blueprint, level: parcel.building.to,
              familia: parcel.familia,
              span: parcel.footprint ?? 1,
              // El avance y lo que queda, extrapolados en el cliente. Ver `game/clock`.
              works: true, done: liveProgress(parcel), seconds: liveLeft(parcel),
            })
            continue
          }
          if (parcel.level < 1) continue

          const own = parcel.owner === s.username
          standing.push({
            x, y, kind: parcel.blueprint, level: parcel.level,
            familia: parcel.familia,
            // La huella, para que un edificio de 2×2 se dibuje **una vez y centrado en su
            // cuadrado**. Ver `buildingSpot`.
            span: parcel.footprint ?? 1,
            // Si el HUD tiene un recurso encendido, este edificio se señala cuando **lo produce**.
            // Sale de `parcel.resource`, que es lo que el servidor manda para el color del panel:
            // la misma respuesta en los dos sitios, sin una tabla que mantener aquí.
            lit: own && s.spotlight != null && parcel.resource === s.spotlight,
          })
        }
      }
      // Los aros del foco, **debajo de todos los edificios**: es una marca en el suelo, y si se
      // pintara con cada edificio el de delante le taparía medio aro al de detrás.
      if (s.spotlight != null) {
        const colour = resourceMeta(s.spotlight).color
        standing.forEach((b) => {
          if (b.lit) spotlightRing(ctx, b.x, b.y, tile, colour, clock)
        })
      }
      standing.sort((a, b) => a.y - b.y)
      standing.forEach((b) => (b.works
        ? drawWorks(ctx, { ...b, tile, clock })
        : drawBuilding(ctx, { ...b, tile, clock })))
      /*
       * Y **las chapas al final**: barras de obra e iconos de familia.
       *
       * Los edificios se ordenan por Y para que el de delante tape al de detrás, y eso es lo que da
       * profundidad al mapa. Pero con las chapas dentro de cada edificio, la misma regla se aplicaba
       * a las cifras: el contador de un edificio tapaba la barra de la obra de la celda de detrás, y una
       * cifra medio tapada no es un dato. Las siluetas se tapan; los datos, no.
       */
      // Las casillas del edificio apuntado o elegido, se señale la que se señale.
      const pointed = new Set([s.hover, s.selected]
        .filter(Boolean)
        .flatMap((c) => s.footprintOf(c.x, c.y))
        .map((c) => cellKey(c.x, c.y)))
      // El yacimiento bajo un edificio u obra: todos con la Perforadora en la mano o en mudanza, que
      // es cuando hay que saber dónde están; si no, solo el de lo apuntado o elegido.
      const drilling = s.armed === DRILL || s.relocating?.kind === DRILL
      covered.forEach((d) => {
        if (drilling || pointed.has(cellKey(d.x, d.y))) drawYacimiento(ctx, d.x, d.y, tile, d.kind)
      })
      // La chapa de familia: en todos con «Construir» abierto; si no, solo en lo apuntado o elegido.
      standing.forEach((b) => drawTags(ctx, {
        ...b, tile, clock, tagged: s.building || pointed.has(cellKey(b.x, b.y)),
      }))
      drawBuilt(ctx, s, tile, clock)
    }

    // El disparo y la muerte, encima de todo lo del mundo: el trazador sale de dentro de la
    // muralla y acaba fuera, así que nada de lo que se dibuja después puede cortarlo.
    drawKills(ctx, hunt.shots, tile)

    /*
     * **La marca del tutorial**: «mira aquí».
     *
     * Va en el mapa y no en una flecha sobre la interfaz porque lo que el tutorial enseña es a leer
     * el mapa. Es un marco de objetivo en ámbar, latiendo.
     *
     * Y no se dibuja si es la celda que ya está seleccionada: ahí ya hay un anillo de selección, y
     * dos marcos concéntricos en la misma casilla se leen como un error de dibujo.
     */
    if (s.hint) {
      // Un nido se marca más abajo, encima de la niebla.
      if (s.isVisible(s.hint.x, s.hint.y) && !nestAt(s.player, s.hint.x, s.hint.y)) {
        drawHintMark(ctx, s, tile, clock)
      }
      /*
       * **Dónde cae esa celda en la pantalla**, para quien esté señalándola desde fuera del lienzo.
       *
       * El tutorial abre un agujero en su máscara justo encima de ella, y ese agujero tiene que
       * seguir a la celda cuando el mapa se arrastra o se hace zoom. La cámara solo la conoce este
       * bucle, así que la posición la manda él — en píxeles de la ventana, que es lo que entiende
       * una capa de interfaz. Se escribe en una referencia y no en estado de React: pasa sesenta
       * veces por segundo, y repintar React sesenta veces por segundo para mover un recorte es
       * exactamente lo que este bucle existe para no hacer.
       */
      if (onHintRect) {
        const canvasBox = canvas.getBoundingClientRect()
        onHintRect({
          x: canvasBox.left + offsetX + s.hint.x * tile,
          y: canvasBox.top + offsetY + s.hint.y * tile,
          w: tile,
          h: tile,
        })
      }
    }

    ctx.restore()

    // ── la niebla, encima del mundo ─────────────────────────────────
    const view = {
      w, h, offsetX, offsetY, tile, startX, endX, startY, endY,
      sightDistance: (x, y) => {
        if (s.seen.has(cellKey(x, y)) || s.isOrigin(x, y)) return 0
        if (s.seenWide.has(cellKey(x, y))) return SIGHT + 0.5
        return 99
      },
    }
    const stopFog = span('niebla')
    if (s.known) {
      ctx.save()
      ctx.translate(offsetX, offsetY)
      drawUnknown(ctx, { tile, startX, endX, startY, endY },
        (x, y) => inFog(s.known, x, y) && !s.isOrigin(x, y),
        (x, y) => s.enclosed.has(cellKey(x, y)), clock)
      ;(s.player?.niebla?.pistas ?? []).forEach((hint) => drawHint(ctx, hint, tile, clock))
      drawReveal(ctx, s, tile, clock)
      if (s.sector) drawSector(ctx, s.sector, tile)
      drawNests(ctx, s.player?.niebla?.nidos ?? [], tile, clock)
      // Las siluetas de los talleres por encontrar, **encima de la niebla** (#831). Las de la zona
      // del nido elegido, encendidas y latiendo.
      const late = window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 0.5 : 0.5 + 0.5 * Math.sin(clock * 4)
      talleresPerdidos(s.config, s.player).forEach((goal) => {
        if (inFog(s.known ?? s.seen, goal.x, goal.y)) {
          drawFarCache(ctx, goal.x, goal.y, tile, enZona(s.nido, goal.x, goal.y) ? late : null)
        }
      })
      ctx.restore()
    } else {
      drawFog(ctx, view, SIGHT)
    }
    stopFog()

    // El borde del sector, **encima de la niebla**: que el mundo se acabe es un hecho del mapa y
    // no información que la niebla deba esconder. Tapa de una vez terreno, ciudad y bichos, así
    // que ninguna de las capas de debajo necesita saber dónde está el borde.
    ctx.save()
    ctx.translate(offsetX, offsetY)
    paintBeyond(ctx, Number(s.config?.world?.radius ?? 0), tile,
                { startX, endX, startY, endY })
    ctx.restore()

    drawVignette(ctx, w, h)

    // ── capa 3: la superposición de interacción ─────────────────────
    // En reposo no se dibuja nada de esto. El mapa es paisaje.
    ctx.save()
    ctx.translate(offsetX, offsetY)

    drawInteraction(ctx, s, tile, clock)

    ctx.restore()

    // Lo que ha costado este fotograma, para quien lo quiera ver. `?perf` en la URL o la tecla
    // `p`. No es una herramienta de jugador: es la única forma honesta de decir «esto va a 60»
    // en vez de «esto parece que va bien en mi máquina».
    count({
      sprites: swarm.drawn, parches: swarm.patched, libres: free.length,
      celda: Math.round(tile),
    })
    drawPerfOverlay(ctx, w, h)
  }

  /**
   * La interacción: lo elegido, lo señalado y dónde caería lo que se lleva en la mano. `on` coloca
   * cada marca en sus casillas: en el mapa plano no hace nada; en el 3D, tumba el lienzo.
   */
  function drawInteraction(ctx, s, tile, clock, on = (cells, paint) => paint(), inView = () => true) {
    // Con el ratón cerca de la muralla, todo lo que se puede atacar. Va lo primero: el marco de la
    // señalada y la iluminación de la elegida quedan encima.
    if (!s.dropTile && !s.relocating && cercaDeLaMuralla(s.hover, s.targets, s.enclosed)) {
      s.targets.forEach(({ x, y }) => {
        if (inView(x, y)) on([{ x, y }], () => targetCorners(ctx, x, y, tile))
      })
    }

    /*
     * La celda elegida, **iluminada entera**. Y si lo que hay en ella ocupa más de una casilla
     * —un edificio grande— se ilumina su cuadrado: ver `footprintOf`, que es lo que arregla que un
     * edificio de 2×2 se marcara con una elipse descolgada en su esquina. Va encima de la niebla,
     * que si no le taparía el marco.
     */
    if (s.selected && (s.isVisible(s.selected.x, s.selected.y)
      || inFog(s.known, s.selected.x, s.selected.y))) {
      const cells = s.footprintOf(s.selected.x, s.selected.y)
      // Con el taller o uno de sus módulos elegido, la base entera: su 3×3 (§24).
      const base = baseDe(s.player, s.parcels.get(cellKey(s.selected.x, s.selected.y)), s.selected)
        ?.filter(({ x, y }) => !s.isOrigin(x, y) && inWorld(x, y, s.config, s.origin))
      if (base) on(base, () => cellGlow(ctx, base, tile, GLOW.pick, { fill: 0.08 }))
      on(cells, () => selectionRing(ctx, cells, tile, clock))
    }
    if (s.hover && !s.relocating && !s.sector && (hintAt(s.player, s.hover.x, s.hover.y)
      || nestAt(s.player, s.hover.x, s.hover.y))) {
      on([s.hover], () => targetFrame(ctx, s.hover.x, s.hover.y, tile, '#7FD8F7'))
    }
    // La marca del tutorial sobre un nido, que está en la niebla.
    if (s.hint && nestAt(s.player, s.hint.x, s.hint.y)) on([s.hint], () => drawHintMark(ctx, s, tile, clock))

    /*
     * Aquí se marcaban **todas** las casillas propias vacías con una elipse de tiza mientras el
     * catálogo estuviera abierto. Se ha ido: con una ciudad de doscientas celdas, media pantalla se
     * llenaba de elipses para decir lo que ya se sabe —que tu suelo vacío es tu suelo vacío— y encima
     * competía con el único dibujo que sí hace falta, el de la casilla que estás señalando.
     *
     * Lo que queda es ése: **verde si cabe, rojo si no**, y el cuadrado entero de lo que se arrastra.
     */
    /*
     * **Con una ficha en la mano, la casilla señalada se marca igual que arrastrando.**
     *
     * Es el mismo dibujo y la misma pregunta —¿cabe aquí?— con la diferencia de que aquí no hay
     * `dragover` que lo provoque: lo provoca el ratón moviéndose. Sin esto, plantar a clics sería
     * plantar a ciegas, que es justo lo que el verde y el rojo vinieron a arreglar.
     */
    if (!s.dropTile && s.armed && s.hover && !s.relocating) {
      const cells = s.dropCells(s.hover, s.armed)
      on(cells, () => dropIndicator(ctx, cells, tile, s.canBuildOn(s.hover, s.armed)))
    }

    if (s.dropTile) {
      const cells = s.dropTile.cells ?? [s.dropTile]
      on(cells, () => dropIndicator(ctx, cells, tile, s.dropTile.valid))
    }

    // El edificio levantado: se marca de dónde sale y se enseña un fantasma en el destino.
    if (s.relocating) {
      // El bloque de origen entero, no solo la casilla del edificio: lo que se levanta es el taller
      // **con sus cocheras**, y verlo marcado es lo que explica por qué el destino pide tanto sitio.
      s.blockAt(s.relocating.x, s.relocating.y).forEach((cell) => {
        on([cell], () => targetFrame(ctx, cell.x, cell.y, tile, '#7FD8F7'))
      })
      if (s.hover) {
        const valid = s.canDrop(s.hover.x, s.hover.y)
        const landing = s.blockAt(s.hover.x, s.hover.y)
        // El destino, iluminado entero y en el color de la respuesta: verde si el bloque cabe, rojo
        // si no. Es el mismo dibujo que el de arrastrar una ficha, porque es la misma pregunta.
        on(landing, () => cellGlow(ctx, landing, tile, valid ? GLOW.ok : GLOW.no, { fill: 0.2 }))
        // En el 3D, el fantasma lo pinta la escena.
        if (valid && !in3dRef.current) {
          ctx.globalAlpha = 0.62
          landing.forEach((cell) => {
            drawBuilding(ctx, {
              kind: cell.kind, x: cell.x, y: cell.y, tile, level: cell.level, ratio: null,
            })
          })
          ctx.globalAlpha = 1
        }
      }
    }

    // Progreso del pulsado, para que el gesto se pueda descubrir.
    if (press.current.cell && !s.relocating) {
      const t = Math.min(1, (performance.now() - press.current.startedAt) / PRESS_MS)
      if (t > 0.12) {
        const cx = press.current.cell.x * tile + tile / 2
        const cy = press.current.cell.y * tile + tile * 0.82
        ctx.strokeStyle = '#7FD8F7'
        ctx.lineWidth = Math.max(2.5, tile * 0.04)
        ctx.lineCap = 'round'
        on([press.current.cell], () => {
          ctx.beginPath()
          ctx.arc(cx, cy, tile * 0.34, -Math.PI / 2, -Math.PI / 2 + t * Math.PI * 2)
          ctx.stroke()
        })
      }
    }

    if (s.colocando) drawPlaces(ctx, s, tile, clock, on)

    // El marco de la celda apuntada: suelo libre pegado a la colonia, el que se puede conquistar.
    // El color dice lo difícil que es su partida.
    if (s.hover && !s.colocando && !s.dropTile && !s.relocating && s.isVisible(s.hover.x, s.hover.y)
      && !s.isOrigin(s.hover.x, s.hover.y)
      && !s.parcels.get(cellKey(s.hover.x, s.hover.y))?.owner
      && touchesColony(s.owned, s.hover.x, s.hover.y)) {
      const { x, y } = s.hover
      const color = colorDeMarco(
        s.player?.celdas_libres?.find((one) => one.x === x && one.y === y)?.nivel)
      on([s.hover], () => targetFrame(ctx, x, y, tile, { verde: GLOW.ok, ambar: P.amber, rojo: GLOW.no }[color]))
    }
  }

  /**
   * El mapa en 3D: el mundo lo pinta la escena en su lienzo, y aquí encima van las marcas y las cifras.
   */
  function draw3d(ctx, clock) {
    const s = scene.current
    const { w, h } = s.size
    if (!w || !h) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const c = cam.current
    const tile = BASE_TILE * c.zoom
    const lens = vista(w, h, tile)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, w, h)
    // Mientras carga, el fondo de siempre: el del contenedor.
    if (!map3d.current) return

    const opening = openingNow(s, clock)
    const landing = s.relocating && s.hover && s.canDrop(s.hover.x, s.hover.y)
      ? s.blockAt(s.hover.x, s.hover.y) : []
    const stop = span('3d')
    map3d.current.pinta(s, c, lens, clock, { apertura: opening, mudanza: landing })
    stop()
    // Cinco segundos dan de sobra para el nido más grande.
    if (opening && clock - opening.at > OPENING_SECONDS + 5) revealed.current.opening = null
    canvas3dRef.current.dataset.listo = '1'

    const on = (cells, paint) => tumbado(ctx, lens, c, cells, tile, paint)
    const { startX, endX, startY, endY } = casillasVistas(lens, w, h, c.x, c.y)
    const inView = (x, y) => x >= startX && x <= endX && y >= startY && y <= endY
    const pointed = new Set([s.hover, s.selected].filter(Boolean)
      .flatMap((one) => s.footprintOf(one.x, one.y)).map((one) => cellKey(one.x, one.y)))
    const drilling = s.armed === DRILL || s.relocating?.kind === DRILL

    // Lo que produce el recurso encendido en la barra; con las monedas, también el Núcleo.
    if (s.spotlight != null) {
      const colour = resourceMeta(s.spotlight).color
      const lit = [...s.parcels.values()].filter((one) => one.owner === s.username && one.level >= 1
        && !one.building && one.resource === s.spotlight && inView(one.x, one.y))
      if (s.spotlight === 'energy') lit.push(s.origin)
      lit.forEach(({ x, y }) => {
        const cells = s.footprintOf(x, y)
        on(cells, () => cellGlow(ctx, cells, tile, colour, { fill: 0.3, phase: clock }))
      })
    }
    s.parcels.forEach((parcel) => {
      const { x, y } = parcel
      if (!inView(x, y) || !s.isVisible(x, y) || s.isOrigin(x, y)) return
      const here = pointed.has(cellKey(x, y))
      // El yacimiento que tapa un edificio, cuando hay que saber dónde está.
      if ((parcel.blueprint || parcel.covered) && (drilling || here)) {
        const kind = yacimiento(x, y, s.config, s.player?.map_seed)
        if (kind) deFrente(ctx, lens, c, x + 0.2, y + 0.8, 0, tile, () => drawYacimiento(ctx, x, y, tile, kind))
      }
      if (!parcel.blueprint || parcel.covered) return
      const side = parcel.footprint ?? 1
      const tag = { x, y, tile, clock, kind: parcel.blueprint, familia: parcel.familia, span: side }
      if (parcel.building) {
        deFrente(ctx, lens, c, x + side / 2, y + side / 2, 0.75, tile, () => drawTags(ctx, {
          ...tag, x: x + side / 2 - 0.5, y: y + side / 2 - 0.12, works: true, done: liveProgress(parcel), seconds: liveLeft(parcel),
        }))
      } else if (parcel.level >= 1 && (s.building || here)) {
        deFrente(ctx, lens, c, x + 0.16, y + side - 0.17, 0, tile, () => drawTags(ctx, { ...tag, tagged: true }))
      }
    })
    drawBuilt(ctx, s, tile, clock, on)

    if (s.hint) {
      if (s.isVisible(s.hint.x, s.hint.y) && !nestAt(s.player, s.hint.x, s.hint.y)) {
        on([s.hint], () => drawHintMark(ctx, s, tile, clock))
      }
      if (onHintRect) {
        const box = canvasRef.current.getBoundingClientRect()
        const place = cellBox(lens, c, s.hint)
        onHintRect({ ...place, x: box.left + place.x, y: box.top + place.y })
      }
    }
    drawInteraction(ctx, s, tile, clock, on, inView)
    if (s.sector && s.hover && inFog(s.known, s.hover.x, s.hover.y)) rotulaSector(ctx, lens, c, s.sector, s.hover)
    count({ ...map3d.current.info(), celda: Math.round(tile) })
    drawPerfOverlay(ctx, w, h)
  }

  /* ─────────────────────────── entrada ─────────────────────────── */

  const zoomBy = useCallback((factor, sx, sy) => {
    const c = cam.current
    c.anchor = { sx: sx ?? size.w / 2, sy: sy ?? size.h / 2 }
    c.zoomTarget = clampZoom(c.zoomTarget * factor)
  }, [size.w, size.h])

  // A mano porque el onWheel de React es pasivo y no puede llamar a preventDefault.
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return undefined
    const onWheel = (e) => {
      e.preventDefault()
      const rect = canvas.getBoundingClientRect()
      zoomBy(Math.exp(-e.deltaY * 0.0015), e.clientX - rect.left, e.clientY - rect.top)
    }
    canvas.addEventListener('wheel', onWheel, { passive: false })
    return () => canvas.removeEventListener('wheel', onWheel)
  }, [zoomBy])

  /** Un edificio propio, terminado, cuyo autómata no esté en el frente. */
  const canLift = useCallback((x, y) => {
    if (isOrigin(x, y)) return false
    const parcel = parcels.get(cellKey(x, y))
    if (!parcel || parcel.owner !== username || parcel.level < 1) return false
    return true
  }, [parcels, username, isOrigin])

  /*
   * Aquí había un `return !parcel.soldier?.deployed`, y era el fallo de «no puedo mover el taller
   * del Zumbador».
   *
   * `deployed` no significa «está peleando»: significa **«no le quedan plazas libres»**. Así que un
   * taller de una sola plaza con su máquina en una obra daba `deployed` y la pulsación larga no
   * levantaba nada — sin aro, sin mensaje, sin nada. Un gesto que no hace nada y no dice nada es lo
   * que se lee como un juego roto.
   *
   * Y encima la regla que intentaba copiar tampoco valía aquí: mudar un taller con su máquina en
   * una obra **está permitido** desde el servidor (`views.relocate_building`), porque una obra no
   * depende de dónde esté el taller.
   */

  const cancelPress = () => {
    if (press.current.timer) clearTimeout(press.current.timer)
    press.current = { timer: 0, cell: null, startedAt: 0 }
  }

  const startDrag = (x, y, touch, moved = false) => {
    const c = cam.current
    drag.current = {
      active: true, sx: x, sy: y, camX: c.x, camY: c.y,
      moved, panned: moved, touch, lastT: performance.now(),
    }
    c.vx = 0
    c.vy = 0
    c.goX = null
    c.goY = null
  }

  /** Los dos primeros dedos: cuánto se separan y dónde queda su punto medio. */
  const pinchNow = () => {
    const [a, b] = [...fingers.current.values()]
    return { dist: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
  }

  const handlePointerDown = (e) => {
    const touch = e.pointerType !== 'mouse'
    if (touch) {
      // El primer dedo de un gesto: lo que quedara apuntado de antes ya no está en la pantalla.
      if (e.isPrimary) {
        fingers.current.clear()
        pinch.current = null
      }
      fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
      // Para que el dedo que se sale del lienzo lo siga moviendo y avise al levantarse.
      e.currentTarget.setPointerCapture?.(e.pointerId)
      setHover(null)
      if (fingers.current.size > 1) {
        // Dos dedos son zoom: ni pulsación larga, ni arrastre, ni toque.
        cancelPress()
        const c = cam.current
        c.vx = 0
        c.vy = 0
        drag.current.active = false
        drag.current.moved = true
        drag.current.panned = true
        panned.current = true
        pinch.current = pinchNow()
        return
      }
    }
    // El botón derecho con una ficha en la mano solo la suelta (ver `handleContextMenu`): ni
    // arrastra el mapa ni, sostenido sobre un edificio, lo levanta.
    if (!touch && e.button === 2 && armed) {
      drag.current.touch = false
      return
    }
    startDrag(e.clientX, e.clientY, touch)

    if (!onRelocate || relocating) return
    const cell = tileAt(e)
    if (!canLift(cell.x, cell.y)) return
    const parcel = parcels.get(cellKey(cell.x, cell.y))
    press.current = {
      cell,
      startedAt: performance.now(),
      timer: setTimeout(() => {
        /*
         * Se levanta **el bloque**, no la casilla: un taller con cocheras es un edificio de hasta
         * 3×3 y se muda con su forma (ver `views.relocate_building`). Los anexos viajan como
         * desplazamientos relativos, que es lo único que sobrevive a mover el conjunto.
         *
         * Y `host` es lo contrario: si lo que se levanta es una cochera, el taller del que es parte
         * se queda donde está, así que solo puede aterrizar pegada a él.
         */
        setRelocating({
          x: cell.x,
          y: cell.y,
          kind: parcel.blueprint,
          level: parcel.level,
          offsets: (parcel.annexes ?? []).map((annexe) => ({
            dx: annexe.x - cell.x, dy: annexe.y - cell.y,
          })),
          host: parcel.blueprint === GARAGE ? (parcel.attached_to ?? null) : null,
        })
        // El pulsado largo se come el arrastre: si no, levantar un edificio movería el mapa.
        drag.current.active = false
        drag.current.moved = true
        cancelPress()
      }, PRESS_MS),
    }
  }

  const handlePinch = () => {
    const before = pinch.current
    const now = pinchNow()
    const c = cam.current
    const rect = canvasRef.current.getBoundingClientRect()
    // El mapa sigue al punto medio y el zoom se ancla en él: lo que hay entre los dedos se queda
    // entre los dedos.
    const tile = BASE_TILE * c.zoom
    c.x -= (now.x - before.x) / tile
    c.y -= (now.y - before.y) / tile
    if (before.dist > 0 && now.dist > 0) {
      zoomBy(now.dist / before.dist, now.x - rect.left, now.y - rect.top)
    }
    pinch.current = now
  }

  const handlePointerMove = (e) => {
    const touch = e.pointerType !== 'mouse'
    if (touch) {
      if (!fingers.current.has(e.pointerId)) return
      fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (pinch.current) {
        handlePinch()
        return
      }
    }
    const rect = canvasRef.current.getBoundingClientRect()
    const d = drag.current
    if (!d.active) {
      // El resaltado es cosa del ratón. Con el dedo solo sirve para enseñar dónde caería el
      // edificio que se está mudando.
      if (touch && !relocating) return
      const t = tileAt(e)
      setHover((prev) => (prev && prev.x === t.x && prev.y === t.y ? prev : t))
      return
    }
    const c = cam.current
    const dx = e.clientX - d.sx
    const dy = e.clientY - d.sy
    const slop = touch ? DRAG_SLOP_TOUCH : DRAG_SLOP_MOUSE
    if (Math.abs(dx) > slop || Math.abs(dy) > slop) {
      d.moved = true
      d.panned = true
      panned.current = true
      // Mover es panear, no levantar: el pulsado se cancela en cuanto la mano se va.
      cancelPress()
    }
    // El temblor de un toque no mueve el mapa ni lo deja rodando.
    if (touch && !d.moved) return
    // Lo que se agarró se queda bajo la mano.
    const from = offsetAt(d.sx - rect.left, d.sy - rect.top, c.zoom)
    const to = offsetAt(e.clientX - rect.left, e.clientY - rect.top, c.zoom)
    const nextX = d.camX + from.x - to.x
    const nextY = d.camY + from.y - to.y
    // Velocidad instantánea, para que soltar deje la cámara rodando.
    const now = performance.now()
    const elapsed = Math.max(8, now - d.lastT) / 1000
    c.vx = (nextX - c.x) / elapsed
    c.vy = (nextY - c.y) / elapsed
    d.lastT = now
    c.x = nextX
    c.y = nextY
    // Con el ratón fuera del canvas no hay celda bajo el cursor que resaltar.
    if (e.clientX < rect.left || e.clientX > rect.right) setHover(null)
  }

  const endDrag = () => {
    drag.current.active = false
    cancelPress()
  }

  /**
   * Quita un dedo. Devuelve `true` si era parte de un pellizco: entonces no hay nada que soltar.
   *
   * El que se queda sigue arrastrando **desde donde está ahora**, que es lo que evita el salto.
   */
  const liftFinger = (e) => {
    fingers.current.delete(e.pointerId)
    if (!pinch.current) return false
    if (fingers.current.size > 1) {
      pinch.current = pinchNow()
      return true
    }
    pinch.current = null
    // El zoom se queda donde está: si siguiera llegando a su destino, pelearía con el arrastre.
    const c = cam.current
    c.zoomTarget = c.zoom
    const [rest] = [...fingers.current.values()]
    if (rest) startDrag(rest.x, rest.y, true, true)
    return true
  }

  /**
   * Cierra una mudanza.
   *
   * Soltar sobre la casilla de origen no cancela: deja el edificio levantado, así que el
   * gesto vale de las dos formas - mantener y arrastrar de un tirón, o mantener, soltar y
   * después pulsar el destino. Obligar a una sola de las dos es lo que hace que un gesto
   * oculto se sienta roto.
   */
  const resolveRelocation = (cell) => {
    if (!relocating) return false
    if (cell.x === relocating.x && cell.y === relocating.y) return true
    const from = { x: relocating.x, y: relocating.y }
    setRelocating(null)
    if (canDrop(cell.x, cell.y)) onRelocate?.(from, cell)
    return true
  }

  const handlePointerUp = (e) => {
    const touch = e.pointerType !== 'mouse'
    if (touch && liftFinger(e)) return
    const wasRelocating = !!relocating
    endDrag()
    if (touch) setHover(null)
    if (!wasRelocating) return
    // Con el dedo, mover el mapa para buscar destino no es soltar el edificio.
    if (touch && drag.current.panned) return
    if (resolveRelocation(tileAt(e))) drag.current.moved = true
  }

  // El navegador se ha quedado con el gesto: se suelta todo sin hacer nada.
  const handlePointerCancel = (e) => {
    if (e.pointerType !== 'mouse' && liftFinger(e)) return
    endDrag()
    setHover(null)
  }

  // Con el dedo, `pointerleave` llega también después de cada toque: ahí no hay nada que hacer.
  const handlePointerLeave = (e) => {
    if (e.pointerType !== 'mouse') return
    endDrag()
    setHover(null)
  }

  const handleClick = (e) => {
    // Un arrastre o un pellizco no es un toque.
    if (drag.current.touch && drag.current.moved) return
    const cell = tileAt(e)
    if (relocating) {
      resolveRelocation(cell)
      return
    }
    if (drag.current.moved) return
    if (colocando) {
      onPlace?.(cell.x, cell.y)
      return
    }
    // En la niebla se pulsa el sector entero, que abre la ficha de su nido. A los que aún no
    // colindan con nada descubierto no se puede entrar.
    const fogged = sectorAt(player, cell.x, cell.y)
    if (fogged) {
      if (fogged.nido) onSelect(fogged.nido.x, fogged.nido.y, false)
      return
    }
    // Sin sectores, solo aquello de lo que se intuye algo.
    if (!isVisible(cell.x, cell.y) && !hintAt(player, cell.x, cell.y)
      && !nestAt(player, cell.x, cell.y)) return
    // Fuera del sector no hay celda que seleccionar. El servidor también lo rechaza, pero abrir
    // un panel para que conteste «ahí no hay nada» sería enseñar un error que se podía evitar.
    if (!inWorld(cell.x, cell.y, config, origin)) return
    onSelect(cell.x, cell.y, e.ctrlKey || e.metaKey)
  }

  const handleContextMenu = (e) => {
    // La pulsación larga del dedo es para mudar, no para el menú del navegador.
    if (drag.current.touch) {
      e.preventDefault()
      return
    }
    // Con una ficha en la mano, el clic derecho la suelta y no toca nada más.
    if (armed) {
      e.preventDefault()
      onDisarm?.()
    }
  }

  // Escape suelta el edificio donde estaba. Un gesto que no se puede abortar da miedo usarlo.
  useEffect(() => {
    if (!relocating) return undefined
    const onKey = (e) => { if (e.key === 'Escape') setRelocating(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [relocating])

  /** Solo se construye en suelo propio, vacío, y nunca en el Núcleo. */
  /** Un taller terminado pegado a esta casilla. Lo que una cochera necesita para existir. */
  const workshopTouching = useCallback((x, y) => {
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        if (!dx && !dy) continue
        const other = parcels.get(cellKey(x + dx, y + dy))
        if (other && (other.level ?? 0) >= 1 && WORKSHOP_ROLE[other.blueprint]) return true
      }
    }
    return false
  }, [parcels])

  /** La clave que se está arrastrando, si la tarjeta la dejó en la lista de tipos. */
  const draggedKey = (transfer) => {
    const tag = [...(transfer?.types ?? [])].find((t) => t.startsWith('application/x-marsform+'))
    return tag ? tag.slice('application/x-marsform+'.length) : null
  }

  const handleDragOver = (e) => {
    e.preventDefault()
    const t = tileAt(e)
    const key = draggedKey(e.dataTransfer)
    const valid = canBuildOn(t, key)
    e.dataTransfer.dropEffect = valid ? 'copy' : 'none'
    setDropTile((prev) => (
      prev && prev.x === t.x && prev.y === t.y && prev.valid === valid
        ? prev
        : { ...t, valid, cells: dropCells(t, key) }
    ))
  }

  const handleDrop = (e) => {
    e.preventDefault()
    const t = tileAt(e)
    setDropTile(null)
    const blueprint = e.dataTransfer.getData('text/plain')
    /*
     * Aquí **no** se comprueba la regla de la cochera, a propósito, aunque al soltar ya se sabe qué
     * es. El indicador la enseña durante el arrastre —rojo si la casilla no toca ningún taller— y
     * soltar de todas formas manda la petición: el servidor contesta con su frase, que explica la
     * regla. Descartar el gesto en silencio sería lo único peor que un aviso: nada.
     */
    // Y con Ctrl puesto al soltar, la ficha se queda en la mano: `sticky`. Es la misma tecla que en
    // la ficha del catálogo, y aquí es donde se pulsa de verdad — al final del arrastre.
    if (blueprint && canBuildOn(t)) onDropBuild(t.x, t.y, blueprint, e.ctrlKey || e.metaKey)
  }

  const recentre = () => {
    const c = cam.current
    c.goX = origin.x + 0.5
    c.goY = origin.y + 0.5
    c.vx = 0
    c.vy = 0
    // Y el zoom, a su sitio. Sin ancla: la del último pellizco o rueda descentraría la llegada.
    c.anchor = null
    c.zoomTarget = baseZoom()
  }

  return (
    <div ref={containerRef} className="map-shell">
      {relocating && (
        <p className="map-hint">
          {window.matchMedia('(pointer: coarse)').matches
            ? 'Mudando el edificio. Toca una parcela tuya vacía; en otro sitio, se queda donde está'
            : 'Mudando el edificio. Suelta o pulsa en una parcela tuya vacía · Esc para dejarlo'}
        </p>
      )}
      {in3d && <canvas ref={canvas3dRef} className="map-3d" aria-hidden="true" />}
      <canvas
        ref={canvasRef}
        className={`map-canvas${relocating ? ' is-lifting' : ''}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onPointerLeave={handlePointerLeave}
        onContextMenu={handleContextMenu}
        onClick={handleClick}
        onDragOver={handleDragOver}
        onDragLeave={() => setDropTile(null)}
        onDrop={handleDrop}
      />
      <div className="map-controls">
        {lost && (
          <button
            type="button"
            className="map-btn"
            onClick={recentre}
            title={`Centrar en ${origin.name ?? 'el centro'} (${origin.x}, ${origin.y})`}
            aria-label={`Centrar en ${origin.name ?? 'el centro'}`}
          >
            ⌖
          </button>
        )}
        {mandos && (
          <>
            {/* El sector entero. Es un mapa: la pregunta que contesta —«¿cómo voy?»— es del mismo
                orden que «¿dónde estoy?». */}
            <button
              type="button"
              className="map-btn"
              onClick={() => onWorld?.()}
              title="El sector entero, en pequeño"
            >
              ▦
            </button>
            {/* La entrada a la consola en el móvil, en la esquina. */}
            <button
              type="button"
              className="map-btn"
              onClick={onConsole}
              aria-label="Consola"
              aria-expanded={consoleOpen}
            >
              <Glyph name="menu" size={20} />
            </button>
          </>
        )}
      </div>
    </div>
  )
}
