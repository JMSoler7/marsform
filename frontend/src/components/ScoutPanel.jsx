import { formatLeft } from '../game/clock'
import Glyph from './Glyph'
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
          <Glyph name="clock" size={13} title="Explorando" /> <strong>{formatLeft(trip.left)}</strong>
        </p>
      ) : !canScout(known, selected.x, selected.y) ? (
        <p className="note">Demasiado lejos</p>
      ) : (
        <>
          <button
            type="button"
            className="btn btn-go btn-block"
            disabled={busy || wait != null}
            onClick={() => onScout?.(selected)}
          >
            Reconocer{seconds ? ` · ${formatLeft(seconds)}` : ''}
          </button>
          {wait != null && <p className="note">Sin sondas · {formatLeft(wait)}</p>}
        </>
      )}
    </>
  )
}
