import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
// Volvió con el color del marco de objetivo: se fue el día que se quitaron los postes de
// dificultad, y hace falta otra vez porque el color se mide contra el parque de ahora mismo.
import {
  cellKey, ownedCells, seenCells, touchesColony, watchtowerVision,
} from '../game/city'
import { livePending, liveStipend, siloFull } from '../game/economy'
// `liveLeft` existe en los dos relojes: en `clock` es lo que le queda a la obra de un edificio y en
// `operations` lo que le queda a una obra de conquista.
import { liveLeft as operationLeft, livePhase, liveShare } from '../game/operations'
import { bossTier, holdingIntegrity } from '../game/holdings'
import { bugsResponded, cellLocked, lockMarks } from '../game/locks'
import {
  cacheKey, cellDefence, hasChest, inWorld, isBossCell, liveDefence, yacimiento,
} from '../game/terrain'
import {
  WORKSHOP_ROLE, buildingPainter, drawBuilding, drawTags, drawWorks,
} from '../render/buildings'

import { drawFog, drawScouting, drawUnknown, drawVignette } from '../render/fog'
import { paintBeyond } from '../render/sector'
import { canScout, inFog, knownCells, scoutAt } from '../game/scouting'
import { colonyMask, drawHolding, drawLock, wallSide } from '../render/holdings'
import {
  GLOW, aimLine, aimRange, areaOutline, cellGlow, dropIndicator, floatingText, queueMark,
  selectionRing, spotlightRing, targetFrame,
} from '../render/overlay'
import { P } from '../render/palette'
import { count, drawPerfOverlay, frame, span, togglePerf } from '../render/perf'
import { chassisPainter, drawCache, drawRoleBadge } from '../render/automata'
import {
  drawClimbers, drawInfestation, drawKills, drawRaiders, drawRemains, planHunt,
} from '../render/swarm'
import {
  BASE, CHUNK, paintAprons, paintChunk, paintColonyGround, paintPaths,
} from '../render/terrain'
import { drawChest } from '../render/chest'
import { drawYacimiento } from '../render/yacimiento'
import { drawSweepFence, drawWorkSite, sweepGround } from '../render/worksite'
import { liveLeft, liveProgress } from '../game/clock'
import { resourceMeta } from '../game/resources'
import { useApaisado, useNarrow } from '../hooks/useNarrow'
import { BANDS, LOCKED_COLOUR, cellHeat, colonyPace, heatBand } from '../game/heat'
import { drawWallCell } from '../render/wall'
import Glyph from './Glyph'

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
 * Si la celda del Núcleo ha quedado fuera de lo que se ve: fuera del lienzo, o lo que asoma, entero
 * bajo un panel. Un panel que tape el centro del lienzo no cuenta: ahí deja el Núcleo «centrar», y
 * el botón no se iría nunca.
 */
function originHidden(canvas, camera, origin) {
  const box = canvas.getBoundingClientRect()
  const tile = BASE_TILE * camera.zoom
  const midX = box.left + box.width / 2
  const midY = box.top + box.height / 2
  const x = midX + (origin.x - camera.x) * tile
  const y = midY + (origin.y - camera.y) * tile
  const left = Math.max(x, box.left)
  const right = Math.min(x + tile, box.right)
  const top = Math.max(y, box.top)
  const bottom = Math.min(y + tile, box.bottom)
  if (left >= right || top >= bottom) return true
  const panels = document.querySelectorAll('.situation, .parcel-pop, .dock:not(.is-collapsed)')
  return [...panels].some((panel) => {
    const r = panel.getBoundingClientRect()
    const coversMiddle = r.left <= midX && r.right >= midX && r.top <= midY && r.bottom >= midY
    return !coversMiddle
      && r.left <= left && r.right >= right && r.top <= top && r.bottom >= bottom
  })
}

export default function MapCanvas({
  parcels, username, player, config, selected, onSelect, onDropBuild, onRelocate,
  aiming, onAim,
  floatingTexts, origin, armed = null, focus = null, hint = null, onHintRect,
  // El mapa de calor. Lo enciende la ventana del sector («Tiempos») y lo apaga su propia leyenda.
  heat = false, onHeatOff,
  // En estrecho, si la hoja del catálogo está abierta tapando la parte de abajo.
  sheet = false,
  // ▦ y ☰. En estrecho se quitan cuando otra cosa ocupa el sitio de la hoja. Ver `GamePage`.
  mandos = true,
  consoleOpen = false,
  onConsole,
  // El recurso que el HUD tiene encendido, si hay alguno: sus productores se señalan en el mapa.
  spotlight = null,
  // Las celdas marcadas con Ctrl y el gesto que las marca. Ver `pages/GamePage` y `planFronts`.
  marks = [], onMark,
  // Cuántas casillas de lado ocupa cada plano, por clave: `{ clave: 2 }`. Del catálogo, para que
  // arrastrar un edificio grande marque su cuadrado. Ver `dropCells`.
  footprints = null,
  // Abrir el sector entero en pequeño. Ver `WorldMap`.
  onWorld,
  // El barrido de Mayús+clic —el área propuesta— y el reparto de Alt+clic. Ver
  // `views.sweep_operations` y `views.crew_sweep`.
  onSweep, onCrewSweep,
  // El área que el diálogo está proponiendo, para dibujarla antes de abrirla.
  proposal = null,
}) {
  const containerRef = useRef(null)
  const canvasRef = useRef(null)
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
   * **El recinto**: tus celdas más el Núcleo si lo rodeas. De aquí sale la muralla y las sendas.
   *
   * Uno, en singular. Antes era una lista — un recinto por colonia, agrupando las celdas por dueño
   * y decidiendo por votación de vecinos a quién le tocaba el Núcleo — porque el mapa podía tener
   * más de una ciudad. Con el multijugador fuera hay una, y la tuya, así que el agrupamiento, el
   * desempate del Núcleo y el color por facción se han ido con él.
   */
  const mine = useMemo(() => {
    const keys = new Set(owned)
    // El Núcleo va dentro si lo tocas. No tiene dueño y aun así está dentro de la ciudad: es el
    // módulo de aterrizaje, y una muralla que pasara entre la ciudad y su propio módulo se leería
    // como una ciudad dándole la espalda.
    const touching = touchesColony(owned, origin.x, origin.y)
    if (touching) keys.add(cellKey(origin.x, origin.y))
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
   * Núcleo no tiene dueño y sin embargo está dentro del recinto. Con la máscara construida sobre la
   * propiedad, un bicho de la casilla de encima del Núcleo lo veía como suelo libre y se colaba
   * dentro de la ciudad por ahí.
   */
  const enclosed = useMemo(() => new Set(mine?.keys ?? []), [mine])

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
   * Solo los talleres. La vigía ve y no dispara, la batería machaca celdas lejanas y un banco no
   * tiene con qué: quien mata a un bicho en el muro tiene que ser algo que el jugador reconozca
   * como un arma, porque el trazador sale de su celda.
   */
  /**
   * Los oficios que la colonia sabe hacer, para saber qué celdas están cerradas.
   *
   * De los talleres y no de las máquinas libres: lo que el mapa marca es «esto está cerrado hasta
   * que encuentres la máquina», no «hasta que la traigas del otro frente». Lo segundo lo dice el
   * panel de la obra, que es donde se decide.
   */
  const trades = useMemo(
    () => new Set((player?.soldiers ?? []).map((soldier) => soldier.role)),
    [player],
  )

  // Las chapas de candado. Se eligen sobre toda la frontera y no sobre lo que enfoca la cámara, para
  // que no salten al mover el mapa. Lo que tapa la niebla no cuenta: ahí la chapa no se vería.
  const locks = useMemo(() => lockMarks(
    ramparts.filter(({ x, y }) => isVisible(x, y)), config, origin,
    (x, y) => cellLocked(x, y, config, player?.map_seed, trades,
      bugsResponded(player, config, x, y)),
  ), [ramparts, isVisible, config, origin, player, trades])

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
  const narrow = useNarrow()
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
  const apaisado = useApaisado()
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

  scene.current = {
    parcels, username, player, config, selected, floatingTexts, origin,
    owned, enclosed, known, seen, seenWide, isVisible, isOrigin, mine, dropTile, hover, armed, size,
    heat,
    spotlight,
    marks,
    proposal,
    footprintOf,
    aiming,
    relocating,
    // Las dos preguntas del bloque, en el mismo sitio que las contesta el gesto: qué casillas ocupa
    // y si caben. Duplicarlas en el pintor era la forma de que el fantasma y el servidor discreparan.
    blockAt,
    canDrop,
    // Y las dos del arrastre, que el pintor usa para marcar la casilla señalada con una ficha en la
    // mano: es el mismo verde y el mismo rojo que un `dragover`, con el ratón como único aviso.
    canBuildOn,
    dropCells,
    ramparts, guards, hint, locks,
  }

  const worldAt = useCallback((sx, sy) => {
    const { zoom, x, y } = cam.current
    const tile = BASE_TILE * zoom
    return {
      x: x + (sx - size.w / 2) / tile,
      y: y + (sy - size.h / 2) / tile,
    }
  }, [size.w, size.h])

  const tileAt = useCallback((event) => {
    const rect = canvasRef.current.getBoundingClientRect()
    const world = worldAt(event.clientX - rect.left, event.clientY - rect.top)
    return { x: Math.floor(world.x), y: Math.floor(world.y) }
  }, [worldAt])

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
        const shift = 1 / (BASE_TILE * before) - 1 / (BASE_TILE * c.zoom)
        c.x += (c.anchor.sx - scene.current.size.w / 2) * shift
        c.y += (c.anchor.sy - scene.current.size.h / 2) * shift
      }

      // Viaje a una celda concreta: lo pide el botón «Ver» del panel del parque. Se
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

      const started = performance.now()
      draw(ctx, now / 1000)
      // El fotograma medido es lo que ajusta el presupuesto de bichos: si la máquina no llega,
      // hay menos bichos y el mapa sigue fluido. Ver render/perf.js.
      frame(performance.now() - started, dt)
      // Medir paneles cuesta: unas pocas veces por segundo basta.
      if (now - looked > 150) {
        looked = now
        setLost(originHidden(canvas, c, scene.current.origin))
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

  // `p` enciende y apaga el contador de rendimiento. Se ignora si el foco está en un campo de
  // texto, que es lo que separa un atajo de un teclado que se come las letras.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'p' || e.metaKey || e.ctrlKey || e.altKey) return
      const tag = e.target?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target?.isContentEditable) return
      togglePerf()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  /* ─────────────────────────── el dibujo ─────────────────────────── */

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
    // Dentro del muro hay aire y agua, así que dentro del muro **todo es prado**. Se pinta de una
    // vez y no celda a celda: la etapa de cada casilla sigue contando - va en la densidad de las
    // matas - pero el suelo es continuo, porque un mosaico de parcelas verdes era exactamente la
    // cuadrícula que la ley II le prohíbe al paisaje de fuera. Ver `paintColonyGround`.
    const stages = new Map()
    // La etapa la calcula el servidor; aquí solo se pinta.
    const served = s.player?.etapas ?? {}
    for (let x = startX; x <= endX; x++) {
      for (let y = startY; y <= endY; y++) {
        const key = cellKey(x, y)
        if (s.isOrigin(x, y)) {
          if (s.mine?.keys.has(key) && served[key]) stages.set(key, served[key])
          continue
        }
        const parcel = s.parcels.get(key)
        if (!parcel?.owner || !s.isVisible(x, y)) continue
        const stage = served[key] ?? 0
        if (stage > 0) stages.set(key, stage)
      }
    }
    const stopTurf = span('prado')
    paintColonyGround(ctx, stages, tile)
    stopTurf()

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
    // el nido marca las **celdas de jefe**, que son raras y están repartidas; el resto del suelo
    // libre lleva bichos rondando, que es lo que dice «esto está infestado» sin construir nada.
    const free = []
    // Las celdas con obra abierta, para saltárselas al repartir bichos.
    const working = new Set(
      (s.player?.operations ?? []).map((operation) => cellKey(operation.x, operation.y)),
    )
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
        // mete al Núcleo dentro.
        // Una celda con obra abierta **no lleva bichos sueltos**: la brigada está trabajando ahí, y
        // el suelo se ve despejado con su corro de máquinas en medio. Lo que llega a una obra en
        // limpieza son asaltantes, que los trae la cacería — ver `planHunt` más abajo.
        if (working.has(key)) continue
        const mask = colonyMask(s.enclosed, x, y, cellKey)
        free.push({ x, y, mask, toward: wallSide(mask, x, y) })
      }
    }

    // ── las máquinas perdidas ───────────────────────────────────────
    //
    // Una por chasis, medio enterrada en el suelo libre, y en un sitio distinto para cada colonia:
    // son piezas de tu propio convoy. Va **antes** de la infestación a propósito — los bichos le
    // pasan por encima, así que se lee como algo que lleva años ahí y no como un objeto colocado
    // sobre ellos.
    //
    // Y **fuera del filtro de visibilidad**. Hay una en todo el mapa, así que encontrarla es el
    // juego, y un juego de buscar necesita que haya algo que se pueda llegar a ver: dibujada
    // también bajo la niebla, la bruma la deja en una silueta con un destello dentro. Eso no
    // cuenta nada que la niebla deba esconder — de quién es una celda y qué hay construido siguen
    // siendo secreto — porque esto sale de las coordenadas, como el resto del paisaje.
    /*
     * Y solo lo que todavía no es tuyo. Dos reglas distintas, porque hay dos premios distintos:
     *
     * - Un **chasis** se aprende, y hay uno de cada, así que en cuanto está en el parque su máquina
     *   ya no indica nada y se deja de dibujar.
     * - Un **edificio** —grúa, vigía, recolector— no se aprende: se gana el que está plantado ahí.
     *   Hay tres grúas repartidas, y tener una no dice nada de las otras dos, así que se dibujan
     *   hasta que la celda es tuya. De eso ya se encarga el filtro de propiedad de arriba.
     */
    const known = new Set(s.player?.unlocked ?? [])
    const seed = s.player?.map_seed
    for (let x = startX; x <= endX; x++) {
      for (let y = startY; y <= endY; y++) {
        if (s.isOrigin(x, y) || s.parcels.get(cellKey(x, y))?.owner) continue
        if (inFog(s.known, x, y)) continue
        const cache = cacheKey(x, y, s.config, seed)
        if (!cache) continue
        const role = WORKSHOP_ROLE[cache]
        if (role && known.has(cache)) continue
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
    // celdas con edificio se pintan después de los edificios, para que no queden tapados.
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
    // solo se le dice qué celdas hay libres y dónde está la cámara, que es lo que necesita para
    // decidir a quién le toca el detalle bueno.
    //
    // Los trepadores vuelven sin pintar: van *encima* de la muralla, así que hay que dibujar la
    // piedra primero. Es el único momento en el que un bicho queda por delante de ella.
    const stopBugs = span('bichos')
    const swarm = drawInfestation(ctx, {
      cells: free, tile, clock, lod, dpr, camera: { x: c.x, y: c.y },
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
    /*
     * Las obras abiertas, con su fase de ahora mismo.
     *
     * La fase se extrapola en el cliente igual que la barra del panel —el servidor manda el trabajo
     * hecho y el ritmo— así que el corro empieza a disparar en el mismo instante en que el panel
     * dice «limpieza», sin esperar la siguiente sincronización.
     */
    const sites = (s.player?.operations ?? []).map((operation) => {
      const phase = livePhase(operation)
      return {
        x: operation.x,
        y: operation.y,
        machines: operation.machines ?? [],
        share: liveShare(operation),
        // El mismo reloj que la ficha. `null` si con esta brigada no avanza.
        seconds: operationLeft(operation),
        phase: phase?.key ?? null,
        // **Un sí o un no, no la lista.** `blocked` viaja como lista de roles que faltan, y una
        // lista vacía es `true` en JavaScript: la obra se dibujaba parada siempre —arco rojo, sin
        // polvo— y la cacería de la limpieza no llegaba a empezar nunca.
        blocked: (operation.blocked ?? []).length > 0,
        // El barrido del que forma parte, si es una obra masiva: es lo que agrupa las celdas en una
        // sola escena. Ver `render/worksite.drawSweepFence`.
        batch: operation.batch ?? null,
        waiting: !!operation.waiting,
      }
    })

    /*
     * Aquí la cacería de la muralla se mudaba también a las obras en limpieza: las máquinas hacían
     * de guardias y las celdas libres de alrededor de puestos, así que los bichos morían **en las
     * celdas de al lado** de la que se estaba limpiando.
     *
     * Se ha ido, y con ella `SITE_PACE`: la pelea de una obra pasa ahora **dentro de su celda**,
     * que es donde el diseño dice que está el nido. La celda se cierra con un cerco, los bichos que
     * quedan dentro son el trabajo que falta, y las máquinas los van matando de cara al centro.
     * Todo eso vive en `render/worksite.js` y sale del progreso, no del reloj.
     */

    const hunt = lod === 'orbita'
      ? { raiders: [], remains: [], shots: [] }
      : planHunt({
        guards: s.guards,
        posts: s.ramparts,
        // Libre es «no es ciudad y existe». Se pregunta por el **recinto** y no por la propiedad,
        // que es lo que mete al Núcleo dentro: sin eso un asaltante vendría marchando por encima
        // del módulo de aterrizaje.
        isFree: (fx, fy) => !s.enclosed.has(cellKey(fx, fy))
          && !s.isOrigin(fx, fy)
          && inWorld(fx, fy, s.config, s.origin),
        tile,
        clock,
      })
    drawRemains(ctx, hunt.remains, tile)
    drawRaiders(ctx, hunt.raiders, tile, swarm.detail, dpr)

    // ── las obras de conquista ──────────────────────────────────────
    //
    // El corro de máquinas trabajando en la celda, con su polvo y su anillo de progreso. Va aquí,
    // con la capa de fuera del muro, porque una obra está **fuera**: es la celda que todavía no es
    // tuya. Ver `render/worksite.js`.
    /*
     * **Las obras sueltas, una a una; los barridos, como un área.**
     *
     * Un barrido es una obra masiva: doce celdas que se abrieron juntas y que el jugador espera como
     * una (ver `views.sweep_operations`). Así que se dibuja como una: **una explanada** que fusiona
     * las celdas, **un cerco** por el perímetro del área —de ahí que un barrido no crezca en
     * diagonal, porque un perímetro con esquinas tocándose no se puede cercar— y dentro, la vida de
     * cada celda con su nido y su gente.
     *
     * El orden es el que hace que el cerco cerque: explanada, cerco de detrás, la vida, cerco de
     * delante. Con el cerco entero pintado al final, taparía la escena que rodea.
     */
    const loose = sites.filter((site) => !site.batch)
    const sweeps = new Map()
    sites.forEach((site) => {
      if (!site.batch) return
      if (!sweeps.has(site.batch)) sweeps.set(site.batch, [])
      sweeps.get(site.batch).push(site)
    })

    sweeps.forEach((group) => {
      const cells = group.map((site) => ({ x: site.x, y: site.y }))
      if (!cells.some((cell) => s.isVisible(cell.x, cell.y))) return
      sweepGround(ctx, cells, tile)
      drawSweepFence(ctx, { cells, tile, clock, half: 'back' })
      group.forEach((site) => {
        if (!s.isVisible(site.x, site.y)) return
        drawWorkSite(ctx, {
          x: site.x, y: site.y, tile, clock, mass: true,
          machines: site.machines, share: site.share, phase: site.phase, blocked: site.blocked,
        })
      })
      drawSweepFence(ctx, { cells, tile, clock, half: 'front' })
    })

    loose.forEach((site) => {
      if (!s.isVisible(site.x, site.y)) return
      drawWorkSite(ctx, {
        x: site.x, y: site.y, tile, clock,
        machines: site.machines, share: site.share, phase: site.phase, blocked: site.blocked,
      })
    })
    stopBugs()

    // ── la muralla ──────────────────────────────────────────────────
    // Va después de todo el suelo y antes de los edificios: está *sobre* el borde entre dos
    // celdas, así que el suelo de la vecina pintado después le borraría la mitad.
    if (s.mine) {
      s.mine.cells.forEach(({ x, y }) => {
        if (x < startX - 1 || x > endX + 1 || y < startY - 1 || y > endY + 1) return
        if (!s.isVisible(x, y)) return
        drawWallCell(ctx, x, y, tile, s.mine.inside, P.mine, clock)
      })
    }

    // Los trepadores, encima del muro que están intentando pasar.
    drawClimbers(ctx, swarm.climbers, swarm.detail, dpr)

    // **La celda cerrada**, con la chapa de la máquina que le falta: una sola por máquina en todo el
    // mapa (ver `lockMarks`). Encima de los bichos y de la muralla, que si no le tapan el candado.
    // Desde 'orbita' no: a cincuenta píxeles la chapa es un borrón.
    if (lod !== 'orbita') {
      s.locks.forEach((role, key) => {
        const [x, y] = key.split(',').map(Number)
        drawLock(ctx, x, y, tile, role, drawRoleBadge)
      })
    }

    // ── los edificios, ordenados por Y ──────────────────────────────
    // De aquí sale toda la profundidad: los sprites rebasan su celda hacia arriba y el que
    // está más al sur tapa al de detrás.
    {
      const standing = []
      // Cuántos silos llenos hay en **toda** la colonia, Núcleo incluido y se vean o no: con
      // muchos, ninguno lleva moneda (ver `drawTags`), y eso no puede cambiar al mover la cámara.
      const stipend = liveStipend(s.player, s.config?.market)
      const coreFull = stipend >= Number(s.config?.market?.stipend_cap ?? 0) * 0.999
      let fullSilos = coreFull && stipend >= 1 ? 1 : 0
      s.parcels.forEach((p) => {
        if (p.blueprint && !p.covered && !p.building && p.level >= 1
          && p.owner === s.username && siloFull(p)) fullSilos += 1
      })
      for (let x = startX; x <= endX; x++) {
        for (let y = startY; y <= endY; y++) {
          if (!s.isVisible(x, y)) continue
          if (s.isOrigin(x, y)) {
            // El Núcleo lleva su moneda como un banco, porque hace lo mismo: acumula la
            // subvención y se cobra pulsándolo. `full` cuando llega al tope, que significa «estás
            // desperdiciando» y es cuando sale la moneda.
            standing.push({
              x, y, kind: 'core', level: 5, coins: stipend,
              // No sale del catálogo: lo que da son monedas.
              familia: 'dinero',
              full: coreFull,
              // El Núcleo se enciende con las monedas: la subvención también es dinero, y se cobra
              // pulsándolo igual que un banco. Dejarlo apagado con los bancos encendidos diría que
              // ahí no hay nada que cobrar.
              lit: s.spotlight === 'money',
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

          // Solo un banco tiene silo: es lo único que se acumula. El resto produce un caudal que
          // se consume en el momento, así que no tiene nada dentro que enseñar ni que cobrar.
          const own = parcel.owner === s.username
          let coins = null
          let full = false
          if (own && Number(parcel.capacity) > 0 && !parcel.cobra_solo) {
            coins = livePending(parcel)
            full = siloFull(parcel)
          }
          standing.push({
            x, y, kind: parcel.blueprint, level: parcel.level, coins, full,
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
      covered.forEach((d) => drawYacimiento(ctx, d.x, d.y, tile, d.kind))
      /*
       * Y **las chapas al final**: monedas y barras de obra.
       *
       * Los edificios se ordenan por Y para que el de delante tape al de detrás, y eso es lo que da
       * profundidad al mapa. Pero con las chapas dentro de cada edificio, la misma regla se aplicaba
       * a las cifras: el contador de un banco tapaba la barra de la obra de la celda de detrás, y una
       * cifra medio tapada no es un dato. Las siluetas se tapan; los datos, no.
       */
      standing.forEach((b) => drawTags(ctx, { ...b, tile, clock, fullSilos }))
      /*
       * Y las de las obras de conquista, que no están en esta lista: viven fuera del muro.
       *
       * **Un barrido lleva una sola barra**, la del área: doce barras encima de doce celdas contiguas
       * son doce cifras que nadie suma. Va sobre la celda de arriba a la izquierda —la esquina del
       * área— y cuenta el trabajo de todas juntas.
       */
      const tagged = new Set()
      sites.forEach((site) => {
        if (!s.isVisible(site.x, site.y)) return
        if (site.batch) {
          if (tagged.has(site.batch)) return
          tagged.add(site.batch)
          const group = sites.filter((other) => other.batch === site.batch)
          const corner = group.reduce(
            (best, other) => (other.y < best.y || (other.y === best.y && other.x < best.x)
              ? other : best), group[0])
          const share = group.reduce((sum, other) => sum + other.share, 0) / group.length
          // El reloj del área es el de la celda que más le queda: el barrido acaba cuando acaba
          // la última. Las ya hechas, que esperan a la ciudad, no cuentan.
          const pending = group.filter((other) => !other.waiting).map((other) => other.seconds)
          const left = pending.length && pending.every((seconds) => seconds != null)
            ? Math.max(...pending) : null
          drawTags(ctx, {
            x: corner.x, y: corner.y, tile, works: true, done: share, seconds: left,
            blocked: group.every((other) => other.blocked || other.machines.length === 0),
          })
          return
        }
        drawTags(ctx, {
          x: site.x, y: site.y, tile, works: true, done: site.share,
          seconds: site.waiting ? null : site.seconds,
          blocked: site.blocked || site.machines.length === 0,
        })
      })
    }

    /*
     * ── el mapa de calor ────────────────────────────────────────────
     *
     * Una mancha por celda libre con lo que costaría tomarla **con la brigada de ahora**: verde un
     * minuto, ámbar un cuarto de hora, y apagada la que pide un chasis que no tienes. Ver
     * `game/heat.js`, que es donde está la aritmética y el porqué.
     *
     * Va encima del suelo y debajo de todo lo que es un objeto —bichos, edificios, muralla— porque
     * es una lectura **del terreno**: si tapara a los bichos, la capa dejaría de ser una capa y
     * pasaría a ser una pantalla aparte, que es justo lo que este juego no hace.
     */
    if (s.heat && lod !== 'orbita') {
      const pace = colonyPace(s.player, s.config)
      const seed = s.player?.map_seed
      for (let x = startX; x <= endX; x++) {
        for (let y = startY; y <= endY; y++) {
          if (!s.isVisible(x, y) || s.isOrigin(x, y)) continue
          if (s.parcels.get(cellKey(x, y))?.owner) continue
          if (!inWorld(x, y, s.config, s.origin)) continue
          const read = cellHeat(x, y, {
            config: s.config, player: s.player, seed, pace, origin: s.origin,
          })
          const colour = read.seconds == null ? LOCKED_COLOUR : heatBand(read.seconds).color
          ctx.fillStyle = colour
          ctx.globalAlpha = read.seconds == null ? 0.3 : 0.2
          ctx.fillRect(x * tile, y * tile, tile, tile)
          // Y el borde de la celda por dentro: **sin él, dos celdas del mismo tramo son una losa**
          // y la capa parece un fallo de iluminación en vez de una medida por casilla.
          ctx.globalAlpha = 0.4
          ctx.strokeStyle = colour
          ctx.lineWidth = Math.max(1, tile * 0.016)
          ctx.strokeRect(
            x * tile + tile * 0.02, y * tile + tile * 0.02, tile * 0.96, tile * 0.96)
          ctx.globalAlpha = 1
        }
      }
    }

    // El disparo y la muerte, encima de todo lo del mundo: el trazador sale de dentro de la
    // muralla y acaba fuera, así que nada de lo que se dibuja después puede cortarlo.
    drawKills(ctx, hunt.shots, tile)

    /*
     * Aquí estaban los **postes de dificultad**: una placa de madera con la cifra exacta de defensa
     * colgada de cada celda de la frontera, en verde si el ejército de ahora mismo llegaba.
     *
     * Se han ido, y no por despejar: la ley V de este mapa es que **la dificultad se lee en el
     * terreno**. Un nido crece con lo que defiende, el suelo se ve más devorado cuanto más lejos
     * del Núcleo, y todo eso estaba compitiendo con catorce cifras de un decimal que decían lo
     * mismo con menos gracia. Un número al lado de un dibujo que ya informa hace que el dibujo
     * sobre, y el dibujo es el juego.
     *
     * La cifra no desaparece del juego: sale entera al pulsar la celda, en el informe, que es el
     * momento en que se decide de verdad. Ver `OperationPanel`.
     *
     * Con los postes se fue el verde de «esto lo aguantas». Era información buena y ahora hay que
     * pulsar para tenerla — a cambio, mirar el mapa vuelve a ser mirar un sitio.
     */

    // Las baterías y lo que están machacando. Se dibuja siempre, no solo al seleccionarlas: es la
    // única forma de ver de un vistazo qué está ablandando la colonia, y una batería disparando a
    // una celda que ya no interesa es un gasto de munición que hay que poder notar.
    if (lod !== 'orbita') {
      s.parcels.forEach((parcel) => {
        const target = parcel.battery?.target
        if (!target || parcel.owner !== s.username) return
        const share = Number(parcel.battery.suppression ?? 0)
          / Math.max(0.0001, Number(parcel.battery.ceiling ?? 0.2))
        aimLine(ctx, parcel, target, tile, clock, Math.min(1, share))
        targetFrame(ctx, target.x, target.y, tile, '#D8A84A')
      })
    }
    if (s.aiming) {
      aimRange(ctx, s.aiming.x, s.aiming.y, Number(s.aiming.range ?? 2), tile, clock)
    }

    /*
     * **La marca del tutorial**: «mira aquí».
     *
     * Va en el mapa y no en una flecha sobre la interfaz porque lo que el tutorial enseña es a leer
     * el mapa. Es el marco de objetivo de las baterías, en ámbar y latiendo: se vuelve a ver al
     * apuntar un cañón, así que aprender aquí que significa «esta celda» sirve
     * para después.
     *
     * Y no se dibuja si es la celda que ya está seleccionada: ahí ya hay un anillo de selección, y
     * dos marcos concéntricos en la misma casilla se leen como un error de dibujo.
     */
    if (s.hint) {
      const shown = s.isVisible(s.hint.x, s.hint.y)
        && !(s.selected && s.selected.x === s.hint.x && s.selected.y === s.hint.y)
      if (shown) {
        const beat = 0.55 + 0.45 * Math.sin(clock * 3)
        ctx.save()
        ctx.globalAlpha = beat
        targetFrame(ctx, s.hint.x, s.hint.y, tile, P.amber)
        ctx.restore()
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

    // Los exploradores que están fuera, y dónde se puede mandar otro.
    ;(s.player?.niebla?.exploradores ?? []).forEach((trip) => {
      const { left, total } = scoutAt(s.player, trip.x, trip.y)
      drawScouting(ctx, trip.x, trip.y, tile, clock)
      drawTags(ctx, {
        x: trip.x, y: trip.y, tile, works: true, seconds: left,
        done: total > 0 ? 1 - left / total : 0,
      })
    })
    /*
     * La celda elegida, **iluminada entera**. Y si lo que hay en ella ocupa más de una casilla
     * —un edificio grande— se ilumina su cuadrado: ver `footprintOf`, que es lo que arregla que un
     * edificio de 2×2 se marcara con una elipse descolgada en su esquina. Va encima de la niebla,
     * que si no le taparía el marco.
     */
    if (s.selected && (s.isVisible(s.selected.x, s.selected.y)
      || inFog(s.known, s.selected.x, s.selected.y))) {
      selectionRing(ctx, s.footprintOf(s.selected.x, s.selected.y), tile, clock)
    }
    if (s.hover && !s.relocating && canScout(s.known, s.hover.x, s.hover.y)
      && !scoutAt(s.player, s.hover.x, s.hover.y)) {
      targetFrame(ctx, s.hover.x, s.hover.y, tile, '#7FD8F7')
    }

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
      dropIndicator(
        ctx, s.dropCells(s.hover, s.armed), tile, s.canBuildOn(s.hover, s.armed),
      )
    }

    if (s.dropTile) {
      dropIndicator(ctx, s.dropTile.cells ?? [s.dropTile], tile, s.dropTile.valid)
    }

    /*
     * ── el área propuesta ───────────────────────────────────────────
     *
     * Lo que Mayús+clic ha pedido y el diálogo está preguntando. Se dibuja **antes de existir**: la
     * iluminación de cada celda y el perímetro del área en cian, que es lo que dice
     * «esto es lo que vas a barrer» sin abrir ni una obra.
     *
     * **Se lee de `s` y no de la variable del cierre**, y aquí estuvo el fallo: el bucle de dibujo se
     * monta una vez y lee la escena de un `ref` (ver `scene.current`) justo porque las props que
     * llegan después no están en su cierre. Con `proposal` a pelo, el mapa dibujaba el valor que
     * había al montarse —`null`— así que el diálogo salía y el área no. En el arnés no se veía porque
     * allí la propuesta existe desde el primer fotograma; en el juego llega cuando contesta el
     * servidor, que es siempre después.
     */
    if (s.proposal && s.proposal.length > 0) {
      cellGlow(ctx, s.proposal, tile, GLOW.pick, { fill: 0.14 })
      areaOutline(ctx, s.proposal, tile, '#7FD8F7')
    }

    /*
     * ── las celdas marcadas ─────────────────────────────────────────
     *
     * Un marco cian con su número: el número **es el orden**, porque cuando la brigada no llega para
     * todas se abren las primeras. Sin él, «abre 4 de 7» no dice cuáles cuatro.
     */
    if (s.marks.length > 0) {
      s.marks.forEach((mark, index) => {
        if (mark.x < startX - 1 || mark.x > endX + 1) return
        if (mark.y < startY - 1 || mark.y > endY + 1) return
        queueMark(ctx, mark.x, mark.y, tile, index + 1, mark.ready)
      })
    }

    // El edificio levantado: se marca de dónde sale y se enseña un fantasma en el destino.
    if (s.relocating) {
      // El bloque de origen entero, no solo la casilla del edificio: lo que se levanta es el taller
      // **con sus cocheras**, y verlo marcado es lo que explica por qué el destino pide tanto sitio.
      s.blockAt(s.relocating.x, s.relocating.y).forEach((cell) => {
        targetFrame(ctx, cell.x, cell.y, tile, '#7FD8F7')
      })
      if (s.hover) {
        const valid = s.canDrop(s.hover.x, s.hover.y)
        const landing = s.blockAt(s.hover.x, s.hover.y)
        // El destino, iluminado entero y en el color de la respuesta: verde si el bloque cabe, rojo
        // si no. Es el mismo dibujo que el de arrastrar una ficha, porque es la misma pregunta.
        cellGlow(ctx, landing, tile, valid ? GLOW.ok : GLOW.no, { fill: 0.2 })
        if (valid) {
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
        ctx.beginPath()
        ctx.arc(cx, cy, tile * 0.34, -Math.PI / 2, -Math.PI / 2 + t * Math.PI * 2)
        ctx.stroke()
      }
    }

    /*
     * El marco de la celda apuntada, **del color de lo que costaría**.
     *
     * Es lo que devuelve al mapa la lectura que se fue con los postes de dificultad, sin devolver
     * las cifras: en vez de catorce placas permanentes con un número, una celda a la vez. Pasar el
     * ratón por la frontera la pinta, así que se puede **barrer** — que es la pregunta de verdad
     * del mapa grande, «¿hacia dónde tiro?» — sin abrir el informe celda por celda. Y el mapa de
     * calor es la misma lectura de golpe, para cuando la pregunta es «¿por dónde hay hueco?».
     */
    if (s.hover && !s.dropTile && !s.relocating && s.isVisible(s.hover.x, s.hover.y)
      && !s.isOrigin(s.hover.x, s.hover.y)
      && !s.parcels.get(cellKey(s.hover.x, s.hover.y))?.owner
      && touchesColony(s.owned, s.hover.x, s.hover.y)) {
      /*
       * El color sale del **calor** y no de `difficultyBand`.
       *
       * `difficultyBand` medía terreno aguantaba tu
       * ejército en un tablero. Con la conquista convertida en obras eso no dice nada —
       * una celda no se gana peleando, se termina trabajando— así que el marco pintaba de verde
       * celdas que la brigada no puede ni empezar, y de rojo celdas de un minuto.
       */
      const read = cellHeat(s.hover.x, s.hover.y, {
        config: s.config, player: s.player, seed: s.player?.map_seed, origin: s.origin,
      })
      targetFrame(
        ctx, s.hover.x, s.hover.y, tile,
        read.seconds == null
          ? '#B9A8C4'
          : heatBand(read.seconds).color,
      )
    }

    const now = Date.now()
    s.floatingTexts.forEach((ft) => {
      const age = (now - ft.createdAt) / 1000
      if (age > 1.3) return
      floatingText(
        ctx, ft.text,
        ft.x * tile + tile / 2, ft.y * tile + tile * 0.4,
        ft.color || P.amber, age, 1.3,
      )
    })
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
    const tile = BASE_TILE * c.zoom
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
    const nextX = d.camX - dx / tile
    const nextY = d.camY - dy / tile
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
    // Un arrastre o un pellizco no es un toque, tampoco para apuntar una batería.
    if (drag.current.touch && drag.current.moved) return
    const cell = tileAt(e)
    /*
     * **Ctrl+clic marca la celda en vez de seleccionarla.**
     *
     * Es el gesto de «déjame apuntar varias y ábrelas todas»: el jugador marca cuatro celdas antes
     * de irse y la colonia conquista mientras no está. Va con Ctrl (o Cmd) porque es el modificador
     * que en cualquier programa significa «añade esto a lo que ya tenía seleccionado», y **no abre
     * el panel**: marcar es apuntar, no mirar.
     */
    if ((e.ctrlKey || e.metaKey) && onMark) {
      onMark(cell.x, cell.y)
      return
    }
    /*
     * **Mayús+clic propone un barrido. Alt+clic reparte la brigada por el área.**
     *
     * Tres modificadores y tres intenciones, y ninguna se pisa:
     *
     * * **Ctrl** marca celdas una a una: «éstas cuatro» (ver `planFronts`).
     * * **Mayús** no marca ni abre nada: pide el área que saldría de esa celda y la enseña con su
     *   diálogo — qué se va a barrer y cuánto va a durar. Abrirla es el botón del diálogo.
     * * **Alt** sobre un área ya en obras: manda **todas** las plazas libres allí, repartidas de
     *   dentro hacia fuera. Es «ir con todo» aplicado a un barrido.
     */
    if (e.shiftKey && onSweep) {
      onSweep(cell.x, cell.y)
      return
    }
    if (e.altKey && onCrewSweep) {
      onCrewSweep(cell.x, cell.y)
      return
    }
    if (relocating) {
      resolveRelocation(cell)
      return
    }
    // Con una batería eligiendo objetivo, el clic apunta. El servidor rechaza lo que no valga —
    // fuera de alcance, celda propia, fuera del sector — y su mensaje es mejor que una regla
    // repetida aquí que pueda discrepar de la suya.
    if (aiming) {
      onAim?.(aiming, cell)
      return
    }
    if (drag.current.moved) return
    // De la niebla solo se pulsa lo que se puede reconocer o a donde ya va un explorador.
    if (!isVisible(cell.x, cell.y) && !canScout(known, cell.x, cell.y)
      && !scoutAt(player, cell.x, cell.y)) return
    // Fuera del sector no hay celda que seleccionar. El servidor también lo rechaza, pero abrir
    // un panel para que conteste «ahí no hay nada» sería enseñar un error que se podía evitar.
    if (!inWorld(cell.x, cell.y, config, origin)) return
    onSelect(cell.x, cell.y)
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
      <canvas
        ref={canvasRef}
        className={`map-canvas${relocating ? ' is-lifting' : ''}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onPointerLeave={handlePointerLeave}
        // La pulsación larga del dedo es para mudar, no para el menú del navegador.
        onContextMenu={(e) => { if (drag.current.touch) e.preventDefault() }}
        onClick={handleClick}
        onDragOver={handleDragOver}
        onDragLeave={() => setDropTile(null)}
        onDrop={handleDrop}
      />
      <div className="map-controls">
        {/*
          La leyenda del calor, en la misma placa que usa la mudanza, y es el botón que lo apaga. Una escala de color sin leyenda
          es un acertijo, y ésta además dice **en qué unidad** está midiendo — que es la mitad de la
          información: no es «difícil», es «un cuarto de hora con lo que tienes ahora».

          Sale solo con la capa encendida, así que no le quita sitio al mapa el resto del tiempo.
        */}
        {heat && !relocating && (
          <button
            type="button"
            className="map-hint map-legend"
            onClick={onHeatOff}
            title="Quitar los tiempos"
            aria-label="Quitar los tiempos"
          >
            <Glyph name="close" size={9} />
            {BANDS.map((band) => (
              <span key={band.key}>
                <i style={{ background: band.color }} />
                {band.label}
              </span>
            ))}
            <span>
              <i style={{ background: LOCKED_COLOUR }} />
              te falta una máquina
            </span>
          </button>
        )}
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
            {/* La única entrada a la consola, en la esquina. */}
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
