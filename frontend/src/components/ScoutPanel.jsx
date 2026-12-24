import { formatLeft } from '../game/clock'
import { slotsFree } from '../game/operations'
import { canScout, scoutAt, scoutSeconds } from '../game/scouting'

/** La ventana de una celda en la niebla: lo único que se puede hacer es mandar un explorador. */
export default function ScoutPanel({ selected, known, parcels, player, config, busy, onScout }) {
  const trip = scoutAt(player, selected.x, selected.y)
  const free = (player?.soldiers ?? []).some((soldier) => slotsFree(soldier) > 0)
  const seconds = scoutSeconds(selected.x, selected.y, parcels, player?.username, config)

  return (
    <>
      <p className="card-title">En la niebla ({selected.x}, {selected.y})</p>
      {trip ? (
        <p className="note">
          El explorador está reconociendo esta celda. Vuelve en{' '}
          <strong>{formatLeft(trip.left)}</strong>; no hace falta que esperes aquí.
        </p>
      ) : !canScout(known, selected.x, selected.y) ? (
        <p className="note">
          Queda demasiado lejos: el explorador solo llega a las celdas que tocan una reconocida.
        </p>
      ) : (
        <>
          <p className="note">
            No se sabe qué hay aquí. Reconócela antes de conquistarla: el explorador ocupa una
            máquina hasta que vuelve.
          </p>
          <button
            type="button"
            className="btn btn-go btn-block"
            disabled={busy || !free}
            onClick={() => onScout?.(selected)}
          >
            Reconocer{seconds ? ` · ${formatLeft(seconds)}` : ''}
          </button>
          {!free && <p className="note">No queda ninguna máquina libre.</p>}
        </>
      )}
    </>
  )
}
