import { formatLeft } from '../game/clock'
import { canScout, probeWait, scoutAt, scoutSeconds } from '../game/scouting'

/** La ventana de una celda en la niebla: lo único que se puede hacer es mandar un explorador. */
export default function ScoutPanel({ selected, known, parcels, player, config, busy, onScout }) {
  const trip = scoutAt(player, selected.x, selected.y)
  const wait = probeWait(player)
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
          <p className="note">No se sabe qué hay aquí. Reconócela antes de conquistarla.</p>
          <button
            type="button"
            className="btn btn-go btn-block"
            disabled={busy || wait != null}
            onClick={() => onScout?.(selected)}
          >
            Reconocer{seconds ? ` · ${formatLeft(seconds)}` : ''}
          </button>
          {wait != null && (
            <p className="note">Sin sondas libres. La primera vuelve en {formatLeft(wait)}.</p>
          )}
        </>
      )}
    </>
  )
}
