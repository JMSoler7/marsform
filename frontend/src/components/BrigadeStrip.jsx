import { useState } from 'react'
import AutomatonArt from './AutomatonArt'
import Dots from './Dots'
import { useTicker } from '../hooks/useTicker'
import { tradeChassis } from '../game/chasis'
import { formatLeft } from '../game/clock'
import { plazas } from '../game/plazas'
import { scoutAt } from '../game/scouting'

/**
 * **La brigada de un vistazo**: cada chasis con sus plazas en puntos y cómo está: libre, jugando o
 * averiado, con lo que falta contando atrás. Al tocarlo se va a su taller.
 *
 * Con niebla, detrás van **las sondas** (explorando o libres). Al tocarlas, dónde va cada una; sin
 * ninguna fuera, lleva a la celda que se puede reconocer.
 */
export default function BrigadeStrip({ player, onShow }) {
  const [open, setOpen] = useState(false)
  // Para que los relojes corran entre sincronizaciones.
  useTicker(1000)
  const soldiers = player?.soldiers ?? []
  const fog = player?.niebla
  if (soldiers.length === 0 && !fog) return null

  const trips = (fog?.exploradores ?? []).map((one) => scoutAt(player, one.x, one.y))
  const slots = Number(fog?.plazas ?? 0)
  const away = Math.min(slots, trips.length)
  const probeLabel = `Sondas: ${away} de ${slots} explorando`
  const target = player?.ahora?.opciones?.find((option) => option.tipo === 'reconocer')

  return (
    <div className="fleet">
      <div className="fleet-row">
        {soldiers.map((soldier) => {
          const state = plazas(soldier, player._syncedAt)
          // Con una sola plaza, la palabra basta; con varias, cuántas en cada estado.
          const many = (count) => (state.slots > 1 ? `${count} ` : '')
          const words = [
            state.free > 0 && `${many(state.free)}${state.free > 1 ? 'libres' : 'libre'}`,
            state.playing > 0 && `${many(state.playing)}jugando`,
            state.broken.length > 0 && `${many(state.broken.length)}${
              state.broken.length > 1 ? 'averiados' : 'averiado'} ${formatLeft(state.broken[0])}`,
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
        {fog && (
          <button
            type="button"
            className="fleet-chip is-probe"
            aria-label={probeLabel}
            title={probeLabel}
            aria-expanded={open && trips.length > 0}
            onClick={() => {
              if (trips.length > 0) setOpen((was) => !was)
              else if (target) onShow?.(target.x, target.y)
            }}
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
