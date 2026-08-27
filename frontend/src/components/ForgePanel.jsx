import { useEffect, useRef, useState } from 'react'

import { formatAmount } from '../game/resources'
import { drawRobotPortrait } from '../render/robot'
import Glyph from './Glyph'

/**
 * **Dentro de La Fragua**: el retrato del autómata y sus cuatro piezas.
 *
 * Es la otra mitad de la arena. Ahí se pelea y aquí se decide con qué, y las dos pantallas tienen que
 * hablar del mismo autómata: las cifras salen enteras del servidor (`arena.stats`) para que lo que
 * dice esta tarjeta sea exactamente lo que se siente con las teclas.
 *
 * ### Las tres decisiones de esta pantalla
 *
 * 1. **El retrato manda.** Ocupa la mitad de arriba y **cambia** cuando compras: una hombrera nueva,
 *    un puño más grande, una antena. Es lo que convierte una fila de cifras en un personaje — y lo
 *    que hace que subir la coraza se sienta distinto de subir un banco.
 * 2. **Una pieza, una frase, una cifra.** Cada fila dice qué compra esa pieza *en palabras* («salud»)
 *    y enseña el número de ahora con el de después. Sin la flecha, un ascenso es una compra a ciegas.
 * 3. **El nombre se cambia aquí y no en un menú.** Ponerle nombre es lo que lo hace tuyo, así que
 *    está en la primera línea de su casa, no escondido detrás de un ajuste.
 */

const WHAT = {
  head: { figure: 'health', label: 'Salud', unit: '', glyph: 'heart' },
  armour: { figure: 'armour', label: 'Defensa', unit: '%', glyph: 'shield' },
  hands: { figure: 'damage', label: 'Daño', unit: '', glyph: 'sword' },
  // La velocidad se escribe **con un decimal**: sube 0,22 por nivel, así que redondeada a entero
  // decía «3 → 3» y una previsión que no cambia es peor que no tener previsión.
  legs: { figure: 'speed', label: 'Velocidad', unit: 'dec', glyph: 'reach' },
}
const ORDER = ['head', 'armour', 'hands', 'legs']

export default function ForgePanel({ robot, wallet, busy, onPart, onRename }) {
  if (!robot) {
    return (
      <p className="note">
        La Fragua está en obras. Cuando termine, saldrá de ella tu autómata.
      </p>
    )
  }

  const parts = robot.parts ?? {}
  const stats = robot.stats ?? {}
  const costs = robot.costs ?? {}
  const money = Number(wallet ?? 0)

  return (
    <>
      <RobotCard robot={robot} onRename={onRename} busy={busy} />

      <div className="card forge-parts">
        <p className="section-title">
          <Glyph name="gear" size={13} /> Las piezas
        </p>
        {ORDER.map((part) => {
          const what = WHAT[part]
          const level = Number(parts[part] ?? 1)
          const cost = costs[part]
          const top = cost == null
          const now = stats[what.figure]
          // Lo que valdría la pieza siguiente. Se calcula aquí a partir de la diferencia por nivel
          // que ya viaja hecha, así que no hay una segunda fórmula que mantener: es la cifra de
          // ahora más un peldaño, y el peldaño lo dice el servidor en `stats`.
          const after = nextFigure(part, stats, what.figure)
          const afford = !top && money >= Number(cost)
          return (
            <div className={`forge-part${top ? ' is-top' : ''}`} key={part}>
              <span className="forge-part-glyph"><Glyph name={what.glyph} size={16} /></span>
              <span className="forge-part-body">
                <span className="forge-part-head">
                  <strong>{robot.part_names?.[part] ?? part}</strong>
                  <span className="forge-part-level">
                    {level} / {robot.part_max}
                  </span>
                </span>
                <span className="forge-part-figure">
                  {what.label}{' '}
                  <b>{show(now, what.unit)}</b>
                  {!top && <span className="stat-next">→ {show(after, what.unit)}</span>}
                </span>
                <span className="forge-part-track">
                  <span
                    className="forge-part-fill"
                    style={{ width: `${(level / (robot.part_max || 10)) * 100}%` }}
                  />
                </span>
              </span>
              {top ? (
                <span className="forge-part-top">al tope</span>
              ) : (
                <button
                  type="button"
                  className={`btn btn-sm${afford ? ' btn-go' : ''}`}
                  disabled={busy || !afford}
                  onClick={() => onPart?.(part)}
                  title={afford ? undefined : 'No te llega'}
                >
                  <Glyph name="coin" size={11} /> {formatAmount(Number(cost))}
                </button>
              )}
            </div>
          )
        })}
      </div>

      <p className="note">
        Las piezas se pagan solo con monedas y se montan al momento: lo que cuesta llegar a la
        siguiente pelea es el dinero, no el reloj. Correr se desbloquea con las{' '}
        <strong>piernas al nivel 3</strong>.
      </p>
    </>
  )
}

/** El retrato, el nombre y el nivel: la ficha de quién es. */
function RobotCard({ robot, onRename, busy }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(robot.name ?? '')

  useEffect(() => { setDraft(robot.name ?? '') }, [robot.name])

  const share = robot.xp_next > 0 ? (robot.xp_into / robot.xp_next) : 0
  return (
    <div className="card forge-card">
      <div className="forge-portrait">
        <Portrait parts={robot.parts} />
      </div>
      <div className="forge-id">
        {editing ? (
          <form
            className="forge-rename"
            onSubmit={(event) => {
              event.preventDefault()
              const name = draft.trim()
              if (name) onRename?.(name)
              setEditing(false)
            }}
          >
            <input
              className="forge-input"
              value={draft}
              maxLength={24}
              autoFocus
              onChange={(event) => setDraft(event.target.value)}
            />
            <button type="submit" className="btn btn-sm btn-go" disabled={busy}>Vale</button>
          </form>
        ) : (
          <p className="forge-name">
            {robot.name}
            <button
              type="button"
              className="btn btn-sm forge-pen"
              onClick={() => setEditing(true)}
              title="Cambiarle el nombre"
            >
              ✎
            </button>
          </p>
        )}
        <p className="card-sub">Nivel {robot.level}</p>
        <span className="hud-xp-track forge-xp">
          <span className="hud-xp-fill" style={{ width: `${share * 100}%` }} />
        </span>
        <p className="note">
          Sube de nivel <strong>peleando</strong>: {robot.xp_into} / {robot.xp_next} para el
          siguiente. El nivel empuja un poco todo; las piezas son lo que decide.
        </p>
      </div>
    </div>
  )
}

/** El mismo dibujo que la arena, quieto y de frente. Ver `render/robot.js`. */
function Portrait({ parts }) {
  const ref = useRef(null)
  const size = 132
  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    canvas.width = Math.round(size * dpr)
    canvas.height = Math.round(size * dpr)
    const ctx = canvas.getContext('2d')
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, size, size)
    drawRobotPortrait(ctx, { size, parts })
  }, [parts, size])
  return <canvas ref={ref} style={{ display: 'block', width: size, height: size }} />
}

/** Cómo se escribe una de las cuatro cifras. La defensa es un porcentaje; las otras, cifras. */
function show(value, unit) {
  if (value == null) return '—'
  if (unit === '%') return `${Math.round(Number(value) * 100)} %`
  if (unit === 'dec') return (Math.round(Number(value) * 10) / 10).toFixed(1)
  return formatAmount(Number(value))
}

/**
 * La cifra que tendría la pieza un nivel más arriba.
 *
 * Sale de los mismos pasos que usa el servidor (`arena.py`), y están escritos aquí porque el
 * servidor manda **el estado**, no la derivada. Si alguna vez discrepan, lo que se ve mal es una
 * flecha de previsión y no una compra: el precio y el efecto real los sigue calculando el servidor.
 */
const STEP = { health: 22, damage: 3, armour: 0.035, speed: 0.22 }

function nextFigure(part, stats, figure) {
  const now = Number(stats[figure] ?? 0)
  const step = STEP[figure] ?? 0
  if (figure === 'armour') return Math.min(0.42, now + step)
  return Math.round((now + step) * 10) / 10
}
