import { useState } from 'react'
import AutomatonArt from './AutomatonArt'
import Dots from './Dots'
import { useTicker } from '../hooks/useTicker'
import { tradeChassis } from '../game/chasis'
import { formatLeft, repairLeft } from '../game/clock'
import { scoutAt } from '../game/scouting'

/** Cómo están las plazas de un autómata: libres, jugando una conquista o averiadas. */
function plazasDe(soldier) {
  const slots = Number(soldier.slots ?? 0)
  return {
    slots,
    playing: Number(soldier.jugando ?? 0),
    broken: Number(soldier.averiados ?? 0),
    free: Math.max(0, slots - Number(soldier.out ?? 0)),
  }
}

/**
 * **Lo que la brigada tiene que contar**: los chasis con alguna máquina jugando o averiada, con
 * cuántas están libres, jugando y averiadas, y lo que falta para que vuelva la primera. Al tocarlo
 * se va a su taller.
 *
 * Con niebla y alguna explorando, detrás van **las sondas**. Al tocarlas, dónde va cada una.
 *
 * Sin ninguna ficha que enseñar, no pinta nada.
 */
export default function BrigadeStrip({ player, onShow }) {
  const [open, setOpen] = useState(false)
  // Para que los relojes de la tira corran entre sincronizaciones.
  useTicker(1000)
  const fog = player?.niebla
  const trips = (fog?.exploradores ?? []).map((one) => scoutAt(player, one.x, one.y))
  const shown = (player?.soldiers ?? []).filter(
    (soldier) => Number(soldier.out ?? 0) > 0)
  if (shown.length === 0 && trips.length === 0) return null

  const slots = Number(fog?.plazas ?? 0)
  const away = Math.min(slots, trips.length)
  const probeLabel = `Sondas: ${away} de ${slots} explorando`

  return (
    <div className="fleet">
      <div className="fleet-row">
        {shown.map((soldier) => {
          const state = plazasDe(soldier)
          const left = state.broken > 0 ? repairLeft(soldier) : null
          // Con una sola plaza, la palabra basta; con varias, cuántas en cada estado.
          const many = (count) => (state.slots > 1 ? `${count} ` : '')
          const words = [
            state.free > 0 && `${many(state.free)}${state.free > 1 ? 'libres' : 'libre'}`,
            state.playing > 0 && `${many(state.playing)}jugando`,
            state.broken > 0 && `${many(state.broken)}${
              state.broken > 1 ? 'averiados' : 'averiado'}${
              left == null ? '' : ` ${formatLeft(left)}`}`,
          ].filter(Boolean)
          return (
            <button
              type="button"
              key={soldier.id}
              className="fleet-chip"
              aria-label={`${tradeChassis(soldier.role)}: ${words.join(', ')}`}
              title="Ir a su taller"
              onClick={() => onShow?.(soldier.x, soldier.y)}
            >
              <AutomatonArt size={28} level={soldier.level} role={soldier.role} />
              <Dots role={soldier.role} state={state} />
              {words.map((word) => <small key={word} className="fleet-state">{word}</small>)}
            </button>
          )
        })}
        {trips.length > 0 && (
          <button
            type="button"
            className="fleet-chip is-probe"
            aria-label={probeLabel}
            title={probeLabel}
            aria-expanded={open}
            onClick={() => setOpen((was) => !was)}
          >
            <AutomatonArt size={28} role="scout" />
            <span className="dots" aria-hidden="true">
              {Array.from({ length: slots }, (unused, i) => (
                <span key={i} className={`dot is-${i < away ? 'out' : 'home'}`} />
              ))}
            </span>
          </button>
        )}
      </div>
      {open && trips.length > 0 && (
        <div className="fleet-works">
          {trips.map((trip) => (
            <div className="fleet-work" key={`${trip.x},${trip.y}`}>
              <button
                type="button"
                className="fleet-cell"
                title="Ir a la celda"
                onClick={() => onShow?.(trip.x, trip.y)}
              >
                <b>({trip.x}, {trip.y})</b>
                <span>{formatLeft(Math.ceil(trip.left))}</span>
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
