import AutomatonArt from './AutomatonArt'
import Dots from './Dots'
import { useTicker } from '../hooks/useTicker'
import { tradeChassis } from '../game/chasis'
import { formatLeft, repairLeft } from '../game/clock'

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
 * Sin ninguna ficha que enseñar, no pinta nada.
 */
export default function BrigadeStrip({ player, onShow }) {
  // Para que los relojes de la tira corran entre sincronizaciones.
  useTicker(1000)
  const shown = (player?.soldiers ?? []).filter(
    (soldier) => Number(soldier.out ?? 0) > 0)
  if (shown.length === 0) return null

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
      </div>
    </div>
  )
}
