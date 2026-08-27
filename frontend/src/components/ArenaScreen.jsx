import { useCallback, useEffect, useRef, useState } from 'react'

import { drawBug } from '../render/atlas'
import { drawRobot } from '../render/robot'
import { blobPath, contactShadow, roundRect } from '../render/shapes'
import { useEscape } from '../hooks/useEscape'

/**
 * **La arena**: la única parte de MarsForm que se juega con las manos.
 *
 * ### Qué es
 *
 * Las celdas que esconden algo —un hallazgo del convoy o un cofre— no se trabajan con una brigada:
 * se pelean. Aquí baja el autómata humanoide, solo, contra las oleadas que la celda tenga dentro
 * (el guion lo manda el servidor, ver `arena.py`), y lo que el jugador hace es **moverse**: WASD para
 * andar, Mayús para correr si sus piernas dan para eso. Golpear es automático.
 *
 * ### Por qué golpear es automático
 *
 * Porque con un botón de golpear la respuesta óptima es machacarlo siempre, y entonces el juego deja
 * de estar en las manos del jugador y pasa a estar en su dedo. Lo que esta pantalla pregunta es
 * **dónde te pones**: si dejas que te rodeen, si te desengachas para que se agrupen, si aguantas un
 * mordisco para llegar al que está a punto de caer. Todo eso es movimiento, y de eso van las cuatro
 * piezas: correr (piernas), aguantar (cabeza y coraza) y despachar rápido (manos).
 *
 * ### Cómo corre el bucle
 *
 * Paso fijo de 1/60 con acumulador, y el dibujo va aparte. Es lo que hace que la pelea se sienta
 * igual a 144 Hz que a 30, y lo que impide que una pestaña en segundo plano teletransporte a nadie:
 * el salto de tiempo se recorta a 100 ms por fotograma.
 *
 * El estado vivo vive en un `ref` y no en estado de React, por la misma razón que la cámara del mapa:
 * sesenta renders por segundo de un componente con HUD es la forma más rápida de que un juego de
 * acción vaya a tirones. React solo se enrenta cuando cambia algo que se lee —la vida, la oleada, el
 * desenlace— y eso pasa unas cuantas veces por pelea.
 */

const STEP = 1 / 60
const TILE = 44
// Lo que mide un bicho en la arena, en casillas. Medio: el autómata mide una y media, así que la
// diferencia de tamaño hace la mitad del trabajo de leer quién es quién.
const BUG = 0.78
const CONTACT = 0.62
const BITE_SECONDS = 1.1
// Cuántos bichos coge un mandoble. Es un barrido, no un pinchazo: sin esto, un corro de seis es
// matemáticamente imposible y la única jugada es huir en círculos.
const SWEEP = 3
const BREATHER = 2.2
// Las teclas cuyo comportamiento por defecto hay que tragarse: las flechas y el espacio desplazan la
// página, y una arena que se mueve sola mientras esquivas no es una arena.
const EATEN = new Set([
  'w', 'a', 's', 'd', ' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright',
])

export default function ArenaScreen({ arena, robot, busy, onSettle, onLeave, warm = 0 }) {
  /*
   * Escape es **retirarse**, lo mismo que su botón, y se puede: de una arena se sale sin pagar nada
   * —lo que se pierde es el botín, no el autómata— así que la tecla no destruye nada que no se
   * pueda volver a intentar. Ver `views.settle_arena`.
   */
  useEscape(onLeave)
  const canvasRef = useRef(null)
  const world = useRef(null)
  const keys = useRef(new Set())
  const [shown, setShown] = useState({ hp: 1, wave: 0, left: 0, done: null })

  const stats = robot?.stats ?? {}
  const waves = arena?.waves ?? []
  /*
   * El guion y las cifras, en refs.
   *
   * El bucle **no puede depender de objetos**: `arena` y `robot` llegan por props y cualquier padre
   * que los recree en un render reiniciaría la pelea a sesenta reinicios por segundo. Pasó en el
   * arnés y es un fallo de verdad —el HUD decía «oleada 1/3» y en la arena no había ni un bicho—
   * porque el efecto se rearmaba antes de que nadie llegara a andar. Con refs, el bucle se monta una
   * vez por celda y lee siempre lo último.
   */
  const live = useRef({ stats, waves, parts: robot?.parts ?? {} })
  live.current = { stats, waves, parts: robot?.parts ?? {} }
  // La identidad de la pelea: la celda. Es lo que decide cuándo hay que empezar de nuevo.
  const key = `${arena?.x},${arena?.y}`

  /** El estado de la pelea, montado desde cero. Se llama al entrar y al reintentar. */
  const reset = useCallback(() => {
    const health = Number(live.current.stats.health ?? 100)
    world.current = {
      robot: {
        x: (arena.width ?? 26) / 2,
        y: (arena.height ?? 15) / 2,
        hp: health,
        max: health,
        facing: 1,
        phase: 0,
        swing: 0,
        cool: 0,
        hurt: 0,
        moving: false,
      },
      bugs: [],
      wave: 0,
      breather: 1.2,
      clock: 0,
      done: null,
      dust: [],
    }
    setShown({ hp: 1, wave: 0, left: 0, done: null })
  // Se rearma con la celda y no con los objetos: ver el bloque de `live`.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  useEffect(() => { reset() }, [reset])

  // ── las teclas ─────────────────────────────────────────────────────────────
  //
  // En `window` y no en el lienzo: un juego de acción que exige pulsar antes de responder a las
  // teclas se siente roto, y el lienzo no tiene foco al entrar. Se traga el desplazamiento de las
  // flechas y el espacio, que es lo único que estas teclas hacen por defecto.
  useEffect(() => {
    const down = (event) => {
      const key = event.key.toLowerCase()
      keys.current.add(key)
      if (EATEN.has(key)) event.preventDefault()
    }
    const up = (event) => keys.current.delete(event.key.toLowerCase())
    const blur = () => keys.current.clear()
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', blur)
    }
  }, [])

  // ── el bucle ───────────────────────────────────────────────────────────────
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return undefined
    const ctx = canvas.getContext('2d')
    const width = arena.width ?? 26
    const height = arena.height ?? 15
    let raf = 0
    let last = performance.now()
    let pool = 0

    const spawn = (index) => {
      const spec = live.current.waves[index]
      if (!spec) return
      const state = world.current
      spec.castes.forEach((caste, slot) => {
        // Reparto por el perímetro, y separados: si entran todos por el mismo sitio, la pelea es
        // una fila india y el movimiento no decide nada.
        const t = (slot + 0.5) / spec.castes.length
        const edge = Math.floor(t * 4)
        const along = (t * 4) % 1
        const spot = [
          [along * width, 0.6],
          [width - 0.6, along * height],
          [width - along * width, height - 0.6],
          [0.6, height - along * height],
        ][edge]
        state.bugs.push({
          x: spot[0],
          y: spot[1],
          hp: Number(spec.health),
          max: Number(spec.health),
          damage: Number(spec.damage),
          speed: Number(spec.speed) * (caste === 'corredor' ? 1.35 : caste === 'bruto' ? 0.7 : 1),
          size: BUG * (caste === 'bruto' ? 1.5 : caste === 'corredor' ? 0.82 : 1),
          caste,
          bite: Math.random() * 0.4,
          hit: 0,
          phase: Math.random() * 6.28,
        })
      })
    }

    const advance = (dt) => {
      const state = world.current
      if (!state || state.done) return
      state.clock += dt

      // ── el autómata ──
      const hero = state.robot
      const pressed = keys.current
      let dx = 0
      let dy = 0
      if (pressed.has('a') || pressed.has('arrowleft')) dx -= 1
      if (pressed.has('d') || pressed.has('arrowright')) dx += 1
      if (pressed.has('w') || pressed.has('arrowup')) dy -= 1
      if (pressed.has('s') || pressed.has('arrowdown')) dy += 1
      const { stats: now } = live.current
      const running = (pressed.has('shift') || pressed.has('capslock'))
        && Number(now.sprint ?? 1) > 1
      const length = Math.hypot(dx, dy) || 1
      const speed = Number(now.speed ?? 3) * (running ? Number(now.sprint) : 1)
      hero.moving = dx !== 0 || dy !== 0
      if (hero.moving) {
        hero.x = Math.min(width - 0.6, Math.max(0.6, hero.x + (dx / length) * speed * dt))
        hero.y = Math.min(height - 0.6, Math.max(0.9, hero.y + (dy / length) * speed * dt))
        if (dx !== 0) hero.facing = dx > 0 ? 1 : -1
        hero.phase += dt * (running ? 14 : 9)
        if (state.clock % 0.12 < dt) {
          state.dust.push({ x: hero.x, y: hero.y, t: 0 })
        }
      }
      hero.hurt = Math.max(0, hero.hurt - dt * 3)
      hero.swing = Math.max(0, hero.swing - dt * 3.2)
      hero.cool = Math.max(0, hero.cool - dt)

      // ── el mandoble ──
      // Automático, contra lo que tenga a tiro, y **de barrido**: coge hasta `SWEEP` bichos.
      if (hero.cool <= 0) {
        const reach = Number(now.reach ?? 1) + 0.35
        const targets = state.bugs
          .filter((bug) => Math.hypot(bug.x - hero.x, bug.y - hero.y) <= reach + bug.size * 0.5)
          .slice(0, SWEEP)
        if (targets.length > 0) {
          hero.cool = Number(now.swing ?? 0.8)
          hero.swing = 1
          hero.facing = targets[0].x >= hero.x ? 1 : -1
          targets.forEach((bug) => {
            bug.hp -= Number(now.damage ?? 8)
            bug.hit = 1
          })
        }
      }

      // ── los bichos ──
      const armour = Number(live.current.stats.armour ?? 0)
      state.bugs.forEach((bug) => {
        const toX = hero.x - bug.x
        const toY = hero.y - bug.y
        const gap = Math.hypot(toX, toY) || 1
        bug.phase += dt * 8
        bug.hit = Math.max(0, bug.hit - dt * 4)
        if (gap > CONTACT + bug.size * 0.5) {
          bug.x += (toX / gap) * bug.speed * dt
          bug.y += (toY / gap) * bug.speed * dt
        } else {
          bug.bite -= dt
          if (bug.bite <= 0) {
            bug.bite = BITE_SECONDS
            hero.hp -= bug.damage * (1 - armour)
            hero.hurt = 1
          }
        }
      })
      state.bugs = state.bugs.filter((bug) => bug.hp > 0)
      state.dust = state.dust.filter((puff) => (puff.t += dt) < 0.5)

      // ── las oleadas ──
      if (state.bugs.length === 0) {
        state.breather -= dt
        if (state.breather <= 0) {
          if (state.wave >= live.current.waves.length) {
            state.done = 'win'
          } else {
            spawn(state.wave)
            state.wave += 1
            state.breather = BREATHER
          }
        }
      }
      if (hero.hp <= 0) {
        hero.hp = 0
        state.done = 'lose'
      }
    }

    const paint = () => {
      const state = world.current
      if (!state) return
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const w = width * TILE
      const h = height * TILE
      if (canvas.width !== Math.round(w * dpr)) {
        canvas.width = Math.round(w * dpr)
        canvas.height = Math.round(h * dpr)
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

      // ── el suelo ──
      // El mismo regolito del mapa, con sus manchas: esto pasa **en la celda**, no en un tablero
      // abstracto. Y con el cerco de estacas de una obra alrededor, que es lo que dice que este
      // trozo de planeta es el que estás tomando.
      ctx.fillStyle = '#C9A578'
      ctx.fillRect(0, 0, w, h)
      ctx.fillStyle = 'rgba(150,104,62,.18)'
      for (let i = 0; i < 14; i++) {
        const bx = ((i * 97) % 100) / 100 * w
        const by = ((i * 61) % 100) / 100 * h
        blobPath(ctx, bx, by, TILE * (0.7 + (i % 3) * 0.4), i * 0.7, 0.35, 18)
        ctx.fill()
      }
      // El nido, en el centro: es lo que se está vaciando.
      ctx.fillStyle = 'rgba(90,58,34,.35)'
      blobPath(ctx, w / 2, h / 2, TILE * 1.6, 3.1, 0.3, 22)
      ctx.fill()

      // La valla: estacas y alambre, como en `render/worksite.js`.
      ctx.strokeStyle = 'rgba(20,14,11,.55)'
      ctx.lineWidth = 3
      ctx.strokeRect(TILE * 0.35, TILE * 0.35, w - TILE * 0.7, h - TILE * 0.7)
      ctx.strokeStyle = 'rgba(94,66,40,.9)'
      ctx.lineWidth = 5
      for (let i = 0; i <= width; i += 2) {
        const px = TILE * 0.35 + (i / width) * (w - TILE * 0.7)
        ctx.beginPath()
        ctx.moveTo(px, TILE * 0.1)
        ctx.lineTo(px, TILE * 0.6)
        ctx.stroke()
        ctx.beginPath()
        ctx.moveTo(px, h - TILE * 0.6)
        ctx.lineTo(px, h - TILE * 0.1)
        ctx.stroke()
      }

      // El polvo de los pasos, debajo de todo el mundo.
      state.dust.forEach((puff) => {
        ctx.globalAlpha = (1 - puff.t / 0.5) * 0.3
        ctx.fillStyle = '#C79A6E'
        ctx.beginPath()
        ctx.ellipse(puff.x * TILE, puff.y * TILE + 4, TILE * 0.22 * (1 + puff.t),
                    TILE * 0.1 * (1 + puff.t), 0, 0, Math.PI * 2)
        ctx.fill()
      })
      ctx.globalAlpha = 1

      // ── la gente, ordenada por Y ──
      const cast = [
        ...state.bugs.map((bug) => ({ kind: 'bug', ...bug })),
        { kind: 'hero', ...state.robot },
      ].sort((a, b) => a.y - b.y)

      cast.forEach((actor) => {
        if (actor.kind === 'bug') {
          const px = actor.x * TILE
          const py = actor.y * TILE
          contactShadow(ctx, px, py + 2, actor.size * TILE * 0.5, actor.size * TILE * 0.2)
          drawBug(ctx, px, py, actor.size * TILE, {
            kind: actor.caste,
            phase: actor.phase,
            angle: Math.atan2(state.robot.y - actor.y, state.robot.x - actor.x) + Math.PI / 2,
            dpr,
          })
          if (actor.hit > 0.02) {
            ctx.globalAlpha = actor.hit * 0.5
            ctx.fillStyle = '#FFE7A8'
            ctx.beginPath()
            ctx.arc(px, py, actor.size * TILE * 0.5, 0, Math.PI * 2)
            ctx.fill()
            ctx.globalAlpha = 1
          }
          // La vida de un bicho, y solo si le falta: una barra encima de cada uno desde el
          // principio convierte la arena en una hoja de cálculo.
          if (actor.hp < actor.max) {
            const bw = TILE * 0.5
            ctx.fillStyle = 'rgba(20,14,11,.6)'
            roundRect(ctx, px - bw / 2, py - actor.size * TILE * 0.75, bw, 4, 2)
            ctx.fill()
            ctx.fillStyle = '#E0684C'
            roundRect(ctx, px - bw / 2, py - actor.size * TILE * 0.75,
                      bw * (actor.hp / actor.max), 4, 2)
            ctx.fill()
          }
          return
        }
        drawRobot(ctx, {
          x: actor.x * TILE,
          y: actor.y * TILE,
          u: TILE / 30,
          parts: live.current.parts,
          facing: actor.facing,
          phase: actor.phase,
          swing: actor.swing,
          hurt: actor.hurt,
          moving: actor.moving,
        })
      })

      // El aro del alcance, muy tenue y solo mientras el mandoble está enfriando: es la única
      // información de sistema que la arena dibuja, y dice por qué acabas de pegar.
      if (state.robot.swing > 0.05) {
        ctx.strokeStyle = 'rgba(127,216,247,.35)'
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.arc(state.robot.x * TILE, state.robot.y * TILE,
                (Number(live.current.stats.reach ?? 1) + 0.35) * TILE, 0, Math.PI * 2)
        ctx.stroke()
      }
    }

    const frame = (now) => {
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      pool += dt
      while (pool >= STEP) {
        advance(STEP)
        pool -= STEP
      }
      paint()
      const state = world.current
      setShown((prev) => {
        const hp = state.robot.max > 0 ? state.robot.hp / state.robot.max : 0
        const next = {
          hp,
          wave: state.wave,
          left: state.bugs.length,
          done: state.done,
          clock: Math.round(state.clock * 10) / 10,
        }
        const same = Math.abs(prev.hp - hp) < 0.004 && prev.wave === next.wave
          && prev.left === next.left && prev.done === next.done && prev.clock === next.clock
        return same ? prev : next
      })
      raf = requestAnimationFrame(frame)
    }
    /*
     * `warm` adelanta la pelea unos segundos **antes del primer fotograma**, y existe por una razón
     * de verificación: Chrome sin cabeza no adelanta `requestAnimationFrame`, así que una captura de
     * la arena sale siempre en el instante cero — el autómata solo, sin un bicho. Con esto el arnés
     * (`?pelea&t=4`) puede fotografiar la pelea a los cuatro segundos, que es cuando hay algo que
     * mirar. En el juego vale cero y no se usa nunca.
     */
    if (warm > 0) {
      for (let i = 0; i < Math.min(3600, Math.round(warm / STEP)); i++) advance(STEP)
    }

    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  // Una vez por celda. Ver el bloque de `live`: lo que cambia dentro se lee de las refs.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, reset])

  // El desenlace se manda **una vez**: la pelea ya ha terminado, y lo que el servidor hace con esto
  // es dar la celda o no darla.
  const settled = useRef(false)
  useEffect(() => {
    if (!shown.done || settled.current) return
    settled.current = true
    onSettle?.(shown.done === 'win')
  }, [shown.done, onSettle])

  const find = arena?.find
  /*
   * `data-fight` solo existe en el arnés (`warm > 0`), y es lo que permite **medir la curva sin
   * jugar**: una captura sin cabeza adelanta la pelea con `warm` y lee de ahí el desenlace. Así se
   * midió la tabla de `docs/el-automata.md` — piezas contra tramo, sin tocar una tecla.
   */
  return (
    <div className="fight-shell" data-fight={warm > 0 ? JSON.stringify(shown) : undefined}>
      <header className="fight-head plate riveted">
        <div className="fight-who">
          <span className="fight-name">{robot?.name ?? 'Autómata'}</span>
          <span className="fight-level">nivel {robot?.level ?? 1}</span>
        </div>
        <div className="fight-life">
          <div className="fight-life-track">
            <div
              className={`fight-life-fill${shown.hp < 0.3 ? ' is-low' : ''}`}
              style={{ width: `${Math.max(0, shown.hp) * 100}%` }}
            />
          </div>
          <span className="fight-life-num">
            {Math.max(0, Math.round(shown.hp * Number(stats.health ?? 0)))}
            {' / '}
            {Math.round(Number(stats.health ?? 0))}
          </span>
        </div>
        <div className="fight-wave">
          <span className="stencil">Oleada</span>
          <strong>{Math.max(1, shown.wave)} / {waves.length}</strong>
          {shown.left > 0 && <span className="fight-left">{shown.left} vivos</span>}
        </div>
        <button type="button" className="btn btn-sm fight-out" onClick={onLeave}>
          Retirarse
        </button>
      </header>

      <div className="fight-board">
        <canvas ref={canvasRef} className="fight-canvas" />
        {!shown.done && (
          <p className="fight-hint">
            <strong>WASD</strong> para moverte
            {Number(stats.sprint ?? 1) > 1
              ? <> · <strong>Mayús</strong> para correr</>
              : <> · las piernas del nivel 3 te dejarán correr</>}
            {' '}· golpeas solo a lo que tengas al lado
          </p>
        )}
        {shown.done && (
          <div className="fight-outcome">
            <div className="plate riveted fight-outcome-card">
              <p className="fight-outcome-title" style={{
                color: shown.done === 'win' ? '#6FBF7F' : '#E0684C',
              }}>
                {shown.done === 'win' ? 'Celda despejada' : 'Retirada'}
              </p>
              <p className="note">
                {shown.done === 'win'
                  ? (find
                    ? 'La celda es tuya, y con ella lo que había enterrado dentro.'
                    : 'La celda es tuya, y el cofre estaba donde decía el mapa.')
                  : 'El autómata se ha replegado. La celda sigue ahí: sube una pieza y vuelve.'}
              </p>
              <div className="fight-outcome-row">
                <button type="button" className="btn btn-go" disabled={busy} onClick={onLeave}>
                  Volver a la colonia
                </button>
                {shown.done === 'lose' && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => { settled.current = false; reset() }}
                  >
                    Otra vez
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
