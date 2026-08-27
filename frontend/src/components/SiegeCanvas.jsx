import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { snap, spotTrouble } from '../game/spot'
import {
  paintArenaGround, paintBeachhead, paintBounty, paintCoverage, paintPerimeter,
  paintFootprint, paintFootprints, paintObstacles, paintPlaceable, paintReach, paintTrack,
  paintWire,
  paintTrackFromCells,
} from '../render/arena'
import { drawAutomaton } from '../render/automata'
import {
  drawAttacker, drawBlast, drawFallen, drawImpact, drawTracer,
} from '../render/fighters'

/**
 * El tablero de batalla.
 *
 * Nada se decide aquí: una oleada llega del servidor como una lista de ticks y esto la
 * reproduce. Entre oleadas es una superficie de colocación.
 *
 * **La reproducción vive aquí, en un bucle propio.** Antes la llevaba `BattleScreen` con
 * `setTick`/`setProgress` en cada fotograma, así que React repintaba la pantalla entera
 * sesenta veces por segundo y el avance de las tropas iba a tirones. Ahora el cabezal de
 * lectura es un ref, el lienzo se dibuja en `requestAnimationFrame` y el padre solo se entera
 * de lo que necesita para sus botones: si está corriendo, cuánto control queda, y que la
 * grabación terminó.
 *
 * **Todo lo que pinta está en `render/arena.js` y `render/fighters.js`**, en funciones puras
 * que reciben el tamaño de celda y escalan solas. Para aplicar un arte mejor se sustituyen
 * esos dos ficheros sin tocar nada de aquí, y para probar celdas más pequeñas basta con mover
 * `TILE_RANGE`.
 */

// El tamaño de celda se calcula para llenar el hueco y se acota aquí. El techo existe porque
// un tablero pequeño en una pantalla grande no debe convertirse en un puñado de cuadrados
// enormes, y el suelo porque por debajo de eso los chasis dejan de leerse.
const TILE_RANGE = { min: 26, max: 72 }

// Milisegundos que dura un tick de la grabación.
const TICK_MS = 110

/** Aceleración y frenada dentro del paso: es lo que hace que un paso lea como un paso. */
/*
 * Aquí estaba `easeInOutCubic`, que suavizaba el salto de casilla de un atacante. Se ha ido con el
 * salto: el motor mueve a los bichos en continuo, así que entre dos ticks la posición ya avanza a
 * velocidad constante y añadirle aceleración sería devolver el tirón.
 */

/** Cuántos ticks se queda en el aire la cifra de una baja antes de apagarse. */
const BOUNTY_TICKS = 9

/** Si este **punto** acepta una unidad. Espejo de `siege.spot_trouble`; ver `game/spot.js`. */
function trouble(s, x, y) {
  return spotTrouble(s.board, x, y, s.picked?.role, s.units, s.limits)
}

export default function SiegeCanvas({
  board, units, frames, wave, holding, enemyMax, casteOf, onPlace, onRecall, canPlace, picked,
  charging, onCharge, wiring, wires, onWire, limits = {}, committed = false,
  affordable = true, recording, tickMs = TICK_MS, seed = 0,
  // Cuánto avanza la reproducción por segundo real. Cero es pausa, uno es a tiempo y dos, al
  // doble. Es un multiplicador y no un `tickMs` distinto porque cambiarlo a mitad de una oleada no
  // puede mover el cabezal: con el tiempo de inicio fijo, doblar la velocidad recalculaba el tick
  // desde el principio y la reproducción daba un salto hacia delante.
  speed = 1,
  // Sube de valor para saltar al final de la grabación. Un contador y no un booleano: así dos
  // pulsaciones seguidas son dos saltos y no una sola que se queda pegada.
  skip = 0,
  onPlayingChange, onControlChange, onPlayed,
}) {
  const canvasRef = useRef(null)
  const wrapRef = useRef(null)
  const [size, setSize] = useState({ w: 640, h: 480 })
  const [hover, setHover] = useState(null)
  // El cursor, en un ref: el fantasma de la unidad elegida lo sigue en cada fotograma, y meter
  // la posición del ratón en estado de React repintaría la pantalla entera sesenta veces por
  // segundo - que es justo el problema del que se sacó la reproducción de aquí.
  //
  // Guardado en **celdas fraccionarias**, no en píxeles. En píxeles habría que restar el
  // desplazamiento del tablero al guardarlo, y ese desplazamiento cambia cuando la ventana
  // cambia de tamaño: el marcador de la casilla —que es un índice— seguiría bien y el fantasma
  // se quedaría desplazado hasta el siguiente movimiento del ratón. En celdas, los dos salen
  // del mismo número y no pueden discrepar.
  const pointer = useRef(null)

  const width = board?.width ?? 9
  const height = board?.height ?? 7

  // El cabezal de lectura. En un ref, no en estado: el bucle lo mueve cada fotograma.
  // El cabezal de lectura. `clock` son ticks transcurridos, en fracciones, y se **acumula**: era
  // un instante de inicio contra el que se medía, y eso hacía imposible pausar o cambiar de
  // velocidad sin rebobinar.
  const head = useRef({ index: 0, progress: 0, playing: false, clock: 0, at: 0, reported: -1 })
  const scene = useRef({})

  const structures = useMemo(
    () => new Set((board?.rubble ?? []).map(([x, y]) => `${x},${y}`)),
    [board],
  )
  const route = useMemo(() => board?.route ?? [], [board])
  // El camino no se puede ocupar: se cubre desde fuera. Misma regla que aplica el servidor
  // en `siege.placeable`, aquí solo para que el cursor lo diga antes de intentarlo.
  const routeKeys = useMemo(
    () => new Set(route.map(([x, y]) => `${x},${y}`)), [route],
  )

  /**
   * Las casillas donde se puede plantar **lo que se lleva en la mano**.
   *
   * Depende del rol, y eso es nuevo: el rodillo es el único que se planta *en* el camino, porque
   * su alcance es 1 y ahí fuera no llega a nada. Ver `siege.ON_ROUTE_ROLES`. Se calcula aquí
   * para poder *enseñarlo* - que las casillas del camino se enciendan al coger un rodillo es la
   * única forma de que alguien descubra la excepción - pero la autoridad sigue siendo el
   * servidor.
   */
  const onRoute = (picked?.role ?? '') === 'roller'
  const placeable = useMemo(() => {
    if (!board) return new Set()
    const centre = `${board.centre[0]},${board.centre[1]}`
    const cells = new Set()
    for (let x = 0; x < board.width; x++) {
      for (let y = 0; y < board.height; y++) {
        const key = `${x},${y}`
        if (key === centre || structures.has(key)) continue
        if (!onRoute && routeKeys.has(key)) continue
        cells.add(key)
      }
    }
    return cells
  }, [board, structures, routeKeys, onRoute])
  // Los recorridos ordenados que manda el servidor. Un asedio empezado antes de que
  // existieran tiene el tablero congelado en la base de datos y solo trae el conjunto.
  const paths = useMemo(() => board?.paths ?? null, [board])

  /*
   * Aquí se calculaba **la franja de peligro**: la ruta y todo lo que la toca, con este comentario
   * encima — «un autómata justo fuera de la franja no recibe un golpe, uno dentro se lleva la
   * paliza».
   *
   * Era mentira, y llevaba tiempo siéndolo. **Un atacante no golpea a un autómata**: no tiene vida
   * que quitarle. Lo único que un bicho hace es drenar terreno cuando llega a la cabeza de puente
   * —ver `simulate_wave`— así que estar pegado al camino no cuesta nada. La franja venía de un
   * diseño anterior en el que los soldados tenían puntos de vida, y sobrevivió al diseño.
   *
   * Se ha ido con su dibujo (`paintDangerZone`). Lo único que sí es una regla —que no se puede
   * plantar **encima** del camino, salvo el rodillo— ya se ve: el camino se dibuja como camino.
   */

  useEffect(() => {
    const element = wrapRef.current
    if (!element) return undefined
    const update = () => setSize({ w: element.clientWidth, h: element.clientHeight })
    update()
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const tile = Math.min(
    TILE_RANGE.max,
    Math.max(TILE_RANGE.min, Math.floor(Math.min(size.w / width, size.h / height))),
  )
  const boardW = tile * width
  const boardH = tile * height
  const offsetX = Math.floor((size.w - boardW) / 2)
  const offsetY = Math.floor((size.h - boardH) / 2)

  // El suelo es estático: se pinta una vez por tablero y tamaño, y se reutiliza. Repintar
  // cientos de manchas en cada fotograma de una oleada es lo que hundiría la reproducción.
  const ground = useMemo(
    () => (board ? paintArenaGround(board, tile, seed) : null),
    [board, tile, seed],
  )

  scene.current = {
    board, units, frames: frames ?? [], holding, enemyMax, casteOf, hover, canPlace, picked,
    affordable,
    tickMs, speed, structures, wiring, wires,
    route, routeKeys, placeable, paths, board, limits, committed, tile, offsetX, offsetY, boardW, boardH, size, ground, width, height, seed,
    onRoute,
    onControlChange, onPlayed, onPlayingChange,
  }

  /**
   * Una grabación nueva se reproduce una vez, desde el principio.
   *
   * La dependencia es `recording` - asedio y número de oleada - y **no** `frames`. Un refuerzo
   * en caliente rehace la oleada y devuelve una lista de ticks nueva para la *misma* oleada; con
   * `frames` en la dependencia, eso rebobinaba la reproducción al tick 0 cada vez que el jugador
   * plantaba algo. Los ticks anteriores al refuerzo son idénticos por construcción - el
   * simulador no tiene dados - así que sustituir la lista sin mover el cabezal es exacto.
   */
  useEffect(() => {
    if (!frames?.length) {
      head.current.playing = false
      return
    }
    head.current = {
      index: 0, progress: 0, playing: true, clock: 0, at: performance.now(), reported: -1,
    }
    onPlayingChange?.(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recording])

  /**
   * Saltar al final de la grabación.
   *
   * No es «acelerar mucho»: se pone el cabezal en el último tick y se cierra la reproducción, lo
   * que dispara el mismo aviso que si se hubiera visto entera. El desenlace ya está decidido en el
   * servidor desde que la oleada se resolvió, así que saltarse el vídeo no cambia nada de lo que
   * pasa — solo de lo que se ve.
   */
  useEffect(() => {
    if (!skip || !frames?.length) return
    const h = head.current
    if (!h.playing) return
    h.index = frames.length - 1
    h.progress = 1
    h.clock = frames.length
    h.playing = false
    onPlayingChange?.(false)
    onPlayed?.()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [skip])

  const setCanvasSize = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    canvas.width = Math.round(size.w * dpr)
    canvas.height = Math.round(size.h * dpr)
    canvas.style.width = `${size.w}px`
    canvas.style.height = `${size.h}px`
  }, [size.w, size.h])

  useEffect(setCanvasSize, [setCanvasSize])

  /* ─────────────────────────── el bucle ─────────────────────────── */

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return undefined
    const ctx = canvas.getContext('2d')
    let raf = 0
    let alive = true

    const step = (now) => {
      if (!alive) return
      const s = scene.current
      const h = head.current

      if (h.playing && s.frames.length) {
        // El reloj se acumula con la velocidad de este instante, así que pausar y volver, o pasar
        // a doble, no mueve nada de lo ya visto.
        h.clock += ((now - h.at) / s.tickMs) * Math.max(0, s.speed)
        h.at = now
        const index = Math.floor(h.clock)
        if (index >= s.frames.length - 1) {
          h.index = s.frames.length - 1
          h.progress = 1
          h.playing = false
          s.onPlayingChange?.(false)
          s.onPlayed?.()
        } else {
          h.index = index
          h.progress = h.clock - index
        }
        // El control se avisa una vez por tick, no por fotograma: es un número en el HUD y
        // sesenta actualizaciones por segundo de React es justo lo que causaba los tirones.
        if (h.index !== h.reported) {
          h.reported = h.index
          const control = s.frames[h.index]?.control
          if (control != null) s.onControlChange?.(Number(control))
        }
      }

      draw(ctx, now / 1000)
      raf = requestAnimationFrame(step)
    }

    raf = requestAnimationFrame(step)
    return () => { alive = false; cancelAnimationFrame(raf) }
    // Se monta una vez: todo lo que cambia se lee de `scene` y de `head`, que son refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /* ─────────────────────────── el dibujo ─────────────────────────── */

  function draw(ctx, clock) {
    const s = scene.current
    const h = head.current
    if (!s.board || !s.ground || !s.size.w) return

    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const { tile: t, offsetX: ox, offsetY: oy, board: b } = s
    const playing = h.playing
    const frame = s.frames[h.index] ?? null
    const previous = s.frames[Math.max(0, h.index - 1)] ?? null
    const progress = s.frames.length ? h.progress : 1

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, s.size.w, s.size.h)

    const centre = b.centre ?? [0, 0]
    ctx.save()
    ctx.translate(ox, oy)

    // ── el suelo del campamento ───────────────────────────────
    ctx.drawImage(s.ground.canvas, 0, 0, s.boardW, s.boardH)
    if (s.paths) paintTrack(ctx, s.paths, t, s.seed)
    else paintTrackFromCells(ctx, s.route, t)
    // Aquí se dibujaban las costuras de casilla mientras se colocaba. Se han ido con la
    // colocación libre: decían «la unidad es la casilla», y ya no lo es.

    // ── la cobertura de lo que ya está puesto ─────────────────
    if (!playing) paintCoverage(ctx, s.units, t, b)

    // ── el recinto y sus estructuras ──────────────────────────
    paintPerimeter(ctx, b, t)

    // Sin el anillo exterior: de esas casillas ya se encarga la empalizada. El resto va de una
    // pieza — `paintObstacles` agrupa lo que está pegado y lo dibuja como una formación, no como
    // una casilla detrás de otra.
    const props = [...s.structures]
      .map((key) => key.split(',').map(Number))
      .filter(([x, y]) => x > 0 && y > 0 && x < s.width - 1 && y < s.height - 1)
    paintObstacles(ctx, props, t, s.seed)

    // Las alambradas, sobre el camino y debajo de todo lo vivo.
    ;(s.wires ?? []).forEach(([wx, wy]) => paintWire(ctx, wx, wy, t, s.seed))

    // Cableando, se marca el camino: es el único sitio donde vale ponerlas.
    if (s.wiring && !playing) {
      paintPlaceable(ctx, s.route.map(([rx, ry]) => `${rx},${ry}`), t)
    }

    paintBeachhead(ctx, centre[0], centre[1], t, s.holding, clock)

    // ── el cursor y su huella ─────────────────────────────────
    //
    // Se dibuja **también con la oleada corriendo**, porque se puede plantar en caliente: mientras
    // haya alguien elegido hay que ver dónde cabe, y en cuanto no lo hay el tablero queda limpio.
    //
    // Aquí se encendían además las casillas legales. Se han ido con la colocación libre: ya no hay
    // casillas legales, hay **puntos**, y lo legal es todo lo que no sea roca ni camino — que ya se
    // ve, porque la roca se dibuja como roca y el camino como camino. Lo que sí hay que enseñar es
    // el límite nuevo: la huella de cada máquina, que es lo que impide apilarlas.
    if (s.canPlace && !playing) {
      paintFootprints(ctx, s.units, t, Number(s.limits.footprint ?? 0.7))
    }
    if (s.hover && s.canPlace) {
      const why = trouble(s, s.hover.x, s.hover.y)
      const ok = !why && s.affordable
      // La sombra del alcance primero: es la que responde a «¿desde aquí llego al camino?», y
      // tiene que quedar debajo de la huella y de todo lo vivo.
      paintReach(ctx, s.hover.x, s.hover.y, Number(s.picked?.reach ?? 3), t, ok)
      paintFootprint(ctx, s.hover.x, s.hover.y, t,
                     Number(s.limits.footprint ?? 0.7), ok ? 'valid' : 'invalid')
    }

    // ── los combatientes ──────────────────────────────────────
    const enemies = frame?.enemies ?? []
    const before = new Map((previous?.enemies ?? []).map((e) => [e.i, e]))
    const shots = frame?.shots ?? []
    const firing = new Set(shots.map(([unitId]) => unitId))
    const chilled = new Set(frame?.chilled ?? [])
    const blasts = frame?.blasts ?? []
    const mends = new Set(frame?.mends ?? [])
    // Una nevera y una oruga no aparecen en `shots` - una rocía y la otra bombardea - así que su
    // animación de trabajo sale de que este tick haya producido frío o pepinazos. La remachadora
    // sí viene identificada, en `mends`, porque lo que hace no se ve en ningún otro sitio del
    // tablero: solo empuja el marcador.
    const chilling = chilled.size > 0
    const shelling = blasts.length > 0

    // Posición interpolada de cada atacante.
    //
    // **Lineal, y eso es un cambio.** Aquí había aceleración y frenada dentro de cada tick, y
    // estaba bien puesto: la grabación decía en qué *casilla* estaba un bicho en cada tick y uno
    // lento tardaba dos ticks en cruzar una, así que interpolar linealmente daba «desliza, para,
    // desliza, para». Con el motor continuo el dato ya no salta: un bicho avanza media casilla por
    // tick a velocidad constante, y suavizar cada tick por separado **volvería a meter** el tirón
    // que la curva venía a quitar.
    //
    // El bote de la zancada se queda, pero atado a la distancia recorrida y no al tick: así el paso
    // es continuo en vez de reiniciarse en cada fotograma de la grabación.
    const enemyAt = new Map()
    enemies.forEach((enemy) => {
      const from = before.get(enemy.i) ?? enemy
      const ex = from.x + (enemy.x - from.x) * progress
      const ey = from.y + (enemy.y - from.y) * progress
      const moving = from.x !== enemy.x || from.y !== enemy.y
      const bob = moving ? -Math.abs(Math.sin((ex + ey) * Math.PI)) * t * 0.05 : 0
      enemyAt.set(enemy.i, [ex * t, ey * t + bob, ex, ey])
    })

    // Los caídos primero, debajo de todo lo vivo.
    ;(frame?.killed ?? []).forEach((id) => {
      const spot = enemyAt.get(id) ?? null
      if (spot) drawFallen(ctx, spot[0], spot[1], t, id)
    })

    // Un refuerzo entrado en caliente en el tick 40 no puede aparecer disparando desde el 0, así
    // que cada unidad lleva desde cuándo está en el tablero. Fuera de la reproducción `since` no
    // pinta nada: entre oleadas están todas.
    const standing = s.frames.length && playing
      ? s.units.filter((unit) => (unit.since ?? 0) <= h.index)
      : s.units

    standing.forEach((unit) => {
      // Mira hacia lo que dispara: la grabación ya dice a quién, así que orientarlo es gratis.
      const target = shots.find(([unitId]) => unitId === unit.id)
      const aim = target ? enemyAt.get(target[1]) : null
      const facing = aim ? Math.sign(aim[0] - unit.x * t) || 1 : 1
      const role = unit.role ?? 'shooter'
      drawAutomaton(ctx, unit.x, unit.y, t, {
        facing,
        role,
        firing: role === 'freezer' ? chilling
          : role === 'mortar' ? shelling
            : role === 'mender' ? mends.has(unit.id)
              // El explorador no trabaja por tandas: presta alcance todo el rato, así que su
              // haz está siempre encendido y no hay nada que animar.
              : role === 'scout' ? false
                : firing.has(unit.id),
        level: unit.level ?? 1,
      })
    })

    enemies.forEach((enemy) => {
      const spot = enemyAt.get(enemy.i)
      if (!spot) return
      const start = s.enemyMax?.get(enemy.i) || Number(enemy.h) || 1
      const previousHealth = Number(before.get(enemy.i)?.h ?? enemy.h)
      drawAttacker(ctx, spot[0], spot[1], t, {
        ratio: Number(enemy.h) / start,
        // Las patas tijeretean con el reloj de la grabación, desfasadas por bicho para que
        // veinte no caminen al unísono como un desfile.
        phase: ((h.index + progress) * 0.5 + enemy.i * 0.37) % 1,
        // La casta, del padrón de la oleada. Aquí decía «llegará cuando exista la plantilla de
        // mobs» y llevaba cinco castas existiendo: el motor mandaba saltadores y tanques y esto
        // los pintaba todos como milicia. `enemy.k` se mira primero por si algún día viaja en el
        // tick, que es donde tendría que estar si una casta pudiera cambiar a mitad de camino.
        kind: enemy.k ?? s.casteOf?.get(enemy.i) ?? 'milicia',
        chilled: chilled.has(enemy.i),
        facing: spot[2] > centre[0] ? -1 : 1,
        hit: Number(enemy.h) < previousHealth,
      })
    })

    // Los pepinazos, encima de los bichos: el polvo tiene que taparlos.
    blasts.forEach(([bx, by]) => {
      drawBlast(ctx, bx * t, by * t, t, Math.min(1, progress * 1.3))
    })

    // Trazadores e impactos, encima de todo.
    const unitAt = new Map(standing.map((u) => [u.id, [u.x * t, u.y * t]]))
    const roleOf = new Map(standing.map((u) => [u.id, u.role ?? 'shooter']))
    shots.forEach(([unitId, enemyId]) => {
      const from = unitAt.get(unitId)
      const to = enemyAt.get(enemyId)
      if (!from || !to) return
      // El rodillo va en `shots` como todo lo que hace daño, pero **no dispara**: aplasta lo que
      // tiene pegado. Un trazador saliéndole del chasis a media casilla de distancia se leería
      // como un tiro, que es justo lo que no es, así que solo se le pinta el impacto.
      if (roleOf.get(unitId) !== 'roller') drawTracer(ctx, from, [to[0], to[1]], t, progress)
      if (progress > 0.55) drawImpact(ctx, to[0], to[1], t, (progress - 0.55) / 0.45)
    })

    // ── las monedas de las bajas ──────────────────────────────
    //
    // Se leen de una ventana de ticks hacia atrás y no de un estado que haya que ir limpiando:
    // la grabación ya dice cuánto pagó cada tick, así que «lo que se cobró hace poco» es una
    // consulta, no una lista de partículas que mantener viva.
    if (playing) {
      for (let back = 0; back < BOUNTY_TICKS; back++) {
        const index = h.index - back
        const past = s.frames[index]
        if (!past || Number(past.bounty) <= 0) continue
        const age = (back + progress) / BOUNTY_TICKS
        // Donde cayeron: la posición viene del frame anterior, que es el último en el que
        // estaban vivos y por tanto tenían sitio.
        const where = new Map(
          (s.frames[index - 1]?.enemies ?? []).map((e) => [e.i, e]),
        )
        past.killed.forEach((id) => {
          const spot = where.get(id)
          if (!spot) return
          paintBounty(ctx, spot.x * t, spot.y * t - t * 0.1, t,
                      Math.round(Number(past.bounty) / past.killed.length), age)
        })
      }
    }

    // ── la unidad que llevas en el cursor ─────────────────────
    //
    // El icono va **en el cursor** y no en la casilla: es lo que hace que se sienta que llevas
    // algo en la mano. Semitransparente, para que no se confunda con una unidad ya plantada.
    if (s.canPlace && s.picked && pointer.current) {
      const [cx, cy] = pointer.current
      ctx.globalAlpha = 0.85
      // Sin restar nada: `drawAutomaton` recibe el punto, y el punto es donde está el cursor.
      drawAutomaton(ctx, cx, cy, t, {
        role: s.picked.role ?? 'shooter',
        level: s.picked.level ?? 1,
        facing: 1,
        // Sin trinchera: todavía no está en ningún sitio.
        dug: false,
      })
      ctx.globalAlpha = 1
    }

    ctx.restore()
  }

  /* ─────────────────────────── entrada ─────────────────────────── */

  /** Dónde cae un evento en el tablero, en celdas fraccionarias. */
  const spotAt = (event) => {
    const rect = canvasRef.current.getBoundingClientRect()
    return [
      (event.clientX - rect.left - offsetX) / tile,
      (event.clientY - rect.top - offsetY) / tile,
    ]
  }

  /**
   * El punto donde está el cursor, enganchado a la rejilla fina.
   *
   * Aquí se redondeaba a la casilla entera, y de ahí venía la sensación de que cada autómata tenía
   * su parcela. Ahora se engancha a octavos de casilla: se siente libre —se pueden poner casi
   * pegados— y sigue siendo una cifra corta de mandar y de guardar. Lo que impide apilarlos no es
   * esta rejilla, es la separación mínima; ver `game/spot.js`.
   */
  const pointAt = (event) => {
    const [cx, cy] = spotAt(event)
    if (cx < 0 || cy < 0 || cx > width || cy > height) return null
    const step = Number(limits.snap ?? 0.125)
    return { x: snap(cx, step), y: snap(cy, step) }
  }

  const track = (event) => {
    pointer.current = spotAt(event)
    const cell = pointAt(event)
    setHover((current) => (
      current?.x === cell?.x && current?.y === cell?.y ? current : cell
    ))
  }

  /**
   * Un clic deposita lo que llevas, o retira a quien haya ahí.
   *
   * Con alguien elegido, plantar gana siempre: si no, pulsar sobre una unidad ya puesta para
   * colocar al lado la retiraría por error. Retirar solo pasa con la mano vacía, y solo entre
   * oleadas - lo que ya está en combate, está.
   */
  const handleClick = (event) => {
    const cell = pointAt(event)
    if (!cell) return
    const hot = head.current.playing
    // Con la carga armada, el clic la suelta. Manda sobre todo lo demás: es un gesto que el
    // jugador acaba de armar a propósito y solo puede hacer una vez por asedio.
    if (charging) {
      onCharge?.(cell)
      return
    }
    // Cableando, el clic pone o quita alambrada. Sigue armado después: se ponen varias seguidas,
    // que es de lo que va — es lo que se compra con el dinero que sobra.
    if (wiring) {
      onWire?.(cell)
      return
    }
    if (picked) {
      onPlace(cell, hot)
      return
    }
    if (hot) return
    // Con el asalto empezado, lo plantado no se toca. Se comprueba aquí además de en el servidor
    // para que el jugador no reciba un error por un gesto que la pantalla parecía ofrecerle.
    if (committed) return
    // Por proximidad, no por igualdad: las posiciones son continuas y el jugador pulsa sobre la
    // máquina, no sobre su punto exacto.
    const unit = units.find(
      (u) => Math.hypot(u.x - cell.x, u.y - cell.y) <= 0.4,
    )
    if (unit) onRecall(unit)
  }

  return (
    <div ref={wrapRef} className="arena-shell">
      <canvas
        ref={canvasRef}
        className={`arena-canvas${picked || charging || wiring ? ' is-carrying' : ''}`}
        onClick={handleClick}
        onMouseMove={track}
        onMouseLeave={() => { pointer.current = null; setHover(null) }}
      />
    </div>
  )
}
