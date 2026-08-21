import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  cellKey, ownedCells, seenCells, touchesColony, watchtowerVision,
} from '../game/city'
import { livePending } from '../game/economy'
import { bossTier, holdingIntegrity } from '../game/holdings'
import { ORIGIN_STAGE, terraformStage } from '../game/terraform'
import {
  cacheKey, cellDefence, inWorld, isBossCell, liveDefence,
} from '../game/terrain'
import { WORKSHOP_ROLE, drawBuilding, drawWorks } from '../render/buildings'
import { drawFog, drawVignette } from '../render/fog'
import { paintBeyond } from '../render/sector'
import { colonyMask, drawHolding, wallSide } from '../render/holdings'
import {
  aimLine, aimRange, dropIndicator, floatingText, selectionRing, surveyorGrid, targetFrame,
} from '../render/overlay'
import { P } from '../render/palette'
import { count, drawPerfOverlay, frame, span, togglePerf } from '../render/perf'
import { drawCache } from '../render/automata'
import { drawClimbers, drawInfestation } from '../render/swarm'
import { BASE, CHUNK, paintChunk, paintColonyGround, paintPaths } from '../render/terrain'
import { liveProgress } from '../game/clock'
import { drawWallCell } from '../render/wall'

// La celda sube de 44 a 96 px. Un edificio ilustrado no se lee a 44 - queda un sello dentro
// de un cuadro - y la consecuencia buscada es que caben menos celdas en pantalla, así que
// cada conquista pesa más.
const BASE_TILE = 96
const MIN_ZOOM = 0.5
const MAX_ZOOM = 2
const ZOOM_STEP = 1.25

// Cuánto se frena la cámara al soltar, y cuánto tarda el zoom en llegar a su destino.
const PAN_DAMPING = 4.5
const ZOOM_EASE = 14

// Techo de chunks de terreno en memoria. Cada uno es CHUNK² celdas a resolución base.
const CHUNK_BUDGET = 60

const LANDING_SIGHT = 3
const SIGHT = 2

// Cuánto hay que mantener pulsado un edificio para levantarlo y mudarlo. Lo bastante para
// que no se dispare al hacer clic o al arrastrar el mapa, y lo bastante poco para que se
// descubra sin querer - que es la única forma de que alguien encuentre un pulsado largo.
const PRESS_MS = 480

const clampZoom = (z) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z))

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

export default function MapCanvas({
  parcels, username, player, config, selected, onSelect, onDropBuild, onRelocate,
  aiming, onAim,
  floatingTexts, origin, placing = false, focus = null,
}) {
  const containerRef = useRef(null)
  const canvasRef = useRef(null)
  const [size, setSize] = useState({ w: 800, h: 600 })
  const [zoomLabel, setZoomLabel] = useState(1)
  const [dropTile, setDropTile] = useState(null)
  const [hover, setHover] = useState(null)
  // El edificio levantado esperando destino. Estado y no ref porque cambia el cursor y la
  // capa de interacción, que son cosas de React.
  const [relocating, setRelocating] = useState(null)

  // La cámara vive en un ref, no en estado de React. Escribir estado en cada mousemove era
  // exactamente lo que hacía que el paneo se sintiera como una tabla y no como un mapa.
  const cam = useRef({
    x: origin.x + 0.5, y: origin.y + 0.5, vx: 0, vy: 0, zoom: 1, zoomTarget: 1,
    anchor: null,
    // Destino al que la cámara viaja sola. Null cuando manda el jugador.
    goX: null, goY: null,
  })
  const drag = useRef({ active: false, sx: 0, sy: 0, camX: 0, camY: 0, moved: false, lastT: 0 })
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
  const seen = useMemo(() => (
    owned.size > 0
      ? watchtowerVision(parcels, username, watchSight, seenCells(owned, SIGHT))
      : seenCells(new Set([cellKey(origin.x, origin.y)]), LANDING_SIGHT)
  ), [owned, origin.x, origin.y, parcels, username, watchSight])
  // Un solo anillo más, no dos: con un margen ancho la bruma cercana cubría toda la
  // pantalla a media opacidad y lavaba el mapa entero en vez de leerse como tormenta. La
  // caída tiene que ser corta - visible, insinuado, opaco - en tres celdas.
  const seenWide = useMemo(() => (
    owned.size > 0
      ? watchtowerVision(parcels, username, watchSight + 1, seenCells(owned, SIGHT + 1))
      : seenCells(new Set([cellKey(origin.x, origin.y)]), LANDING_SIGHT + 1)
  ), [owned, origin.x, origin.y, parcels, username, watchSight])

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

  // Recentrar cuando cambia el origen que manda la configuración.
  useEffect(() => {
    cam.current.x = origin.x + 0.5
    cam.current.y = origin.y + 0.5
  }, [origin.x, origin.y])

  scene.current = {
    parcels, username, player, config, selected, floatingTexts, origin,
    owned, enclosed, seen, seenWide, isVisible, isOrigin, mine, dropTile, hover, placing, size,
    aiming,
    relocating,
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
    for (let x = startX; x <= endX; x++) {
      for (let y = startY; y <= endY; y++) {
        const key = cellKey(x, y)
        if (s.isOrigin(x, y)) {
          if (s.mine?.keys.has(key)) stages.set(key, ORIGIN_STAGE)
          continue
        }
        const parcel = s.parcels.get(key)
        if (!parcel?.owner || !s.isVisible(x, y)) continue
        const stage = terraformStage(parcel, s.owned, x, y)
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
    }

    // Aquí iban las explanadas: un recuadro de estacas y cuerda en cada parcela propia sin
    // construir. Se han ido, y no se echan de menos. Eran el objeto más cuadriculado del mapa -
    // un rectángulo punteado alineado con la celda, uno por casilla vacía - y la información que
    // daban ya la da la rejilla de agrimensor, que aparece **solo cuando estás construyendo**.
    // Un aviso permanente de algo que solo importa en un momento concreto es ruido.

    // Nidos de jefe y la infestación del suelo libre visible.
    //
    // El nido dejó de estar en cada celda. Uno por celda empapelaba el mapa - veinte montículos
    // repartidos por el desierto se leen como retícula, que es justo lo que la ley II quita - y
    // además gastaba en decorado el único sitio donde el mapa podía decir «aquí hay algo». Ahora
    // el nido marca las **celdas de jefe**, que son raras y están repartidas; el resto del suelo
    // libre lleva bichos rondando, que es lo que dice «esto está infestado» sin construir nada.
    const free = []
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
    // Y **solo la de lo que todavía no sabes montar**: una vez aprendido el chasis, su máquina ya
    // no indica nada.
    const known = new Set(s.player?.unlocked ?? [])
    const seed = s.player?.map_seed
    for (let x = startX; x <= endX; x++) {
      for (let y = startY; y <= endY; y++) {
        if (s.isOrigin(x, y) || s.parcels.get(cellKey(x, y))?.owner) continue
        const cache = cacheKey(x, y, s.config, seed)
        if (cache && !known.has(cache)) {
          drawCache(ctx, x, y, tile, WORKSHOP_ROLE[cache], clock)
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

    // ── los edificios, ordenados por Y ──────────────────────────────
    // De aquí sale toda la profundidad: los sprites rebasan su celda hacia arriba y el que
    // está más al sur tapa al de detrás.
    {
      const standing = []
      for (let x = startX; x <= endX; x++) {
        for (let y = startY; y <= endY; y++) {
          if (!s.isVisible(x, y)) continue
          if (s.isOrigin(x, y)) { standing.push({ x, y, kind: 'core', level: 5 }); continue }
          const parcel = s.parcels.get(cellKey(x, y))
          if (!parcel?.blueprint) continue
          // Una obra se dibuja como obra, y va en la misma lista para que se ordene por Y con
          // todo lo demás: un andamio también tapa al edificio de detrás.
          if (parcel.building) {
            standing.push({
              x, y, kind: parcel.blueprint, level: parcel.building.to,
              works: true, done: liveProgress(parcel),
            })
            continue
          }
          if (parcel.level < 1) continue

          // Solo un banco tiene silo: es lo único que se acumula. El resto produce un caudal que
          // se consume en el momento, así que no tiene nada dentro que enseñar ni que cobrar.
          const own = parcel.owner === s.username
          let coins = null
          let full = false
          if (own && Number(parcel.capacity) > 0) {
            coins = livePending(parcel)
            full = coins >= Number(parcel.capacity) * 0.999
          }
          standing.push({ x, y, kind: parcel.blueprint, level: parcel.level, coins, full })
        }
      }
      standing.sort((a, b) => a.y - b.y)
      standing.forEach((b) => (b.works
        ? drawWorks(ctx, { ...b, tile })
        : drawBuilding(ctx, { ...b, tile })))
    }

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
     * momento en que se decide de verdad. Ver `BattlePanel`.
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

    if (s.selected && s.isVisible(s.selected.x, s.selected.y)) {
      selectionRing(ctx, s.selected.x, s.selected.y, tile, clock)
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
    drawFog(ctx, view, SIGHT)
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

    if (s.placing || s.dropTile || s.relocating) {
      s.owned.forEach((key) => {
        const [x, y] = key.split(',').map(Number)
        if (x < startX || x > endX || y < startY || y > endY) return
        if (s.isOrigin(x, y)) return
        if ((s.parcels.get(key)?.level ?? 0) >= 1) return
        const isDrop = s.dropTile && s.dropTile.x === x && s.dropTile.y === y
        if (!isDrop) surveyorGrid(ctx, x, y, tile, 'idle')
      })
    }
    if (s.dropTile) {
      dropIndicator(ctx, s.dropTile.x, s.dropTile.y, tile, s.dropTile.valid)
    }

    // El edificio levantado: se marca de dónde sale y se enseña un fantasma en el destino.
    if (s.relocating) {
      targetFrame(ctx, s.relocating.x, s.relocating.y, tile, '#7FD8F7')
      if (s.hover) {
        const key = cellKey(s.hover.x, s.hover.y)
        const valid = s.owned.has(key)
          && !s.isOrigin(s.hover.x, s.hover.y)
          && (s.parcels.get(key)?.level ?? 0) < 1
        surveyorGrid(ctx, s.hover.x, s.hover.y, tile, valid ? 'valid' : 'invalid')
        if (valid) {
          ctx.globalAlpha = 0.62
          drawBuilding(ctx, {
            kind: s.relocating.kind, x: s.hover.x, y: s.hover.y, tile,
            level: s.relocating.level, ratio: null,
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

    if (s.hover && !s.dropTile && !s.relocating && s.isVisible(s.hover.x, s.hover.y)
      && !s.isOrigin(s.hover.x, s.hover.y)
      && !s.parcels.get(cellKey(s.hover.x, s.hover.y))?.owner
      && touchesColony(s.owned, s.hover.x, s.hover.y)) {
      targetFrame(ctx, s.hover.x, s.hover.y, tile)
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
    setZoomLabel(c.zoomTarget)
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
    return !parcel.soldier?.deployed
  }, [parcels, username, isOrigin])

  const cancelPress = () => {
    if (press.current.timer) clearTimeout(press.current.timer)
    press.current = { timer: 0, cell: null, startedAt: 0 }
  }

  const handleMouseDown = (e) => {
    const c = cam.current
    drag.current = {
      active: true, sx: e.clientX, sy: e.clientY, camX: c.x, camY: c.y,
      moved: false, lastT: performance.now(),
    }
    c.vx = 0
    c.vy = 0
    c.goX = null
    c.goY = null

    if (!onRelocate || relocating) return
    const cell = tileAt(e)
    if (!canLift(cell.x, cell.y)) return
    const parcel = parcels.get(cellKey(cell.x, cell.y))
    press.current = {
      cell,
      startedAt: performance.now(),
      timer: setTimeout(() => {
        setRelocating({ x: cell.x, y: cell.y, kind: parcel.blueprint, level: parcel.level })
        // El pulsado largo se come el arrastre: si no, levantar un edificio movería el mapa.
        drag.current.active = false
        drag.current.moved = true
        cancelPress()
      }, PRESS_MS),
    }
  }

  const handleMouseMove = (e) => {
    const rect = canvasRef.current.getBoundingClientRect()
    const d = drag.current
    if (!d.active) {
      const t = tileAt(e)
      setHover((prev) => (prev && prev.x === t.x && prev.y === t.y ? prev : t))
      return
    }
    const c = cam.current
    const tile = BASE_TILE * c.zoom
    const dx = e.clientX - d.sx
    const dy = e.clientY - d.sy
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
      d.moved = true
      // Mover es panear, no levantar: el pulsado se cancela en cuanto la mano se va.
      cancelPress()
    }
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

  /** Dónde puede aterrizar un edificio levantado. */
  const canDrop = useCallback((x, y) => {
    if (isOrigin(x, y)) return false
    if (!owned.has(cellKey(x, y))) return false
    return (parcels.get(cellKey(x, y))?.level ?? 0) < 1
  }, [owned, parcels, isOrigin])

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

  const handleMouseUp = (e) => {
    const wasRelocating = !!relocating
    endDrag()
    if (!wasRelocating) return
    if (resolveRelocation(tileAt(e))) drag.current.moved = true
  }

  const handleClick = (e) => {
    const cell = tileAt(e)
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
    if (!isVisible(cell.x, cell.y)) return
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
  const canBuildOn = ({ x, y }) => {
    if (isOrigin(x, y)) return false
    const parcel = parcels.get(cellKey(x, y))
    return !!parcel && parcel.owner === username && parcel.level < 1
  }

  const handleDragOver = (e) => {
    e.preventDefault()
    const t = tileAt(e)
    const valid = canBuildOn(t)
    e.dataTransfer.dropEffect = valid ? 'copy' : 'none'
    setDropTile((prev) => (
      prev && prev.x === t.x && prev.y === t.y && prev.valid === valid ? prev : { ...t, valid }
    ))
  }

  const handleDrop = (e) => {
    e.preventDefault()
    const t = tileAt(e)
    setDropTile(null)
    const blueprint = e.dataTransfer.getData('text/plain')
    if (blueprint && canBuildOn(t)) onDropBuild(t.x, t.y, blueprint)
  }

  const recentre = () => {
    const c = cam.current
    c.goX = origin.x + 0.5
    c.goY = origin.y + 0.5
    c.vx = 0
    c.vy = 0
  }

  return (
    <div ref={containerRef} className="map-shell">
      {relocating && (
        <p className="map-hint">
          Mudando el edificio. Suelta o pulsa en una parcela tuya vacía · Esc para dejarlo
        </p>
      )}
      <canvas
        ref={canvasRef}
        className={`map-canvas${relocating ? ' is-lifting' : ''}`}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={() => { endDrag(); setHover(null) }}
        onClick={handleClick}
        onDragOver={handleDragOver}
        onDragLeave={() => setDropTile(null)}
        onDrop={handleDrop}
      />
      <div className="map-controls">
        <button
          type="button"
          className="map-btn"
          onClick={recentre}
          title={`Centrar en ${origin.name ?? 'el centro'} (${origin.x}, ${origin.y})`}
        >
          ⌖
        </button>
        <button
          type="button"
          className="map-btn"
          onClick={() => zoomBy(ZOOM_STEP)}
          disabled={zoomLabel >= MAX_ZOOM}
          title="Acercar (rueda del ratón)"
        >
          +
        </button>
        <button
          type="button"
          className="map-btn"
          onClick={() => zoomBy(1 / ZOOM_STEP)}
          disabled={zoomLabel <= MIN_ZOOM}
          title="Alejar (rueda del ratón)"
        >
          −
        </button>
        <button
          type="button"
          className="map-btn map-btn-wide"
          onClick={() => { cam.current.zoomTarget = 1; setZoomLabel(1) }}
          title="Restablecer el zoom al 100%"
        >
          {Math.round(zoomLabel * 100)}%
        </button>
      </div>
    </div>
  )
}
