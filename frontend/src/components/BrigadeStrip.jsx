import { useState } from 'react'
import AutomatonArt from './AutomatonArt'
import CrewButtons, { Dots, clockText, fleetLabel } from './Fleet'
import { useTicker } from '../hooks/useTicker'
import { formatLeft, repairLeft } from '../game/clock'
import { leftWith, onSite, rolesLeft, tradeChassis } from '../game/operations'
import { scoutAt } from '../game/scouting'

/** La ficha de las sondas no es una máquina de `player.soldiers`. */
const PROBES = 'sondas'

/**
 * **Lo que la brigada tiene que contar**: solo los chasis con máquinas averiadas (sus puntos y lo
 * que falta para que vuelva la primera) o con una obra donde sirvan. Al tocar uno, sus obras con
 * «−» y «+»: mover una máquina de una obra a otra son dos toques. Sin obras donde sirva, tocarlo
 * lleva a su taller.
 *
 * Con niebla y alguna explorando, detrás van **las sondas**, con los mismos puntos. Al tocarlas,
 * dónde va cada una.
 *
 * Sin ninguna ficha que enseñar, no pinta nada.
 */
export default function BrigadeStrip({ player, config, busy, onAssign, onShow }) {
  const [openId, setOpenId] = useState(null)
  // Para que los relojes de la tira corran entre sincronizaciones.
  useTicker(1000)
  const soldiers = player?.soldiers ?? []
  const operations = player?.operations ?? []
  const fog = player?.niebla
  const trips = (fog?.exploradores ?? []).map((one) => scoutAt(player, one.x, one.y))

  const worksFor = (soldier) => operations.filter((operation) => (
    onSite(operation, soldier.id) > 0 || rolesLeft(operation).has(soldier.role)))
  const shown = soldiers.filter((soldier) => (
    Number(soldier.averiados ?? 0) > 0 || worksFor(soldier).length > 0))
  if (shown.length === 0 && trips.length === 0) return null

  const slots = Number(fog?.plazas ?? 0)
  const away = Math.min(slots, trips.length)
  const probeLabel = `Sondas: ${away} de ${slots} explorando`
  const open = shown.find((soldier) => soldier.id === openId)
  const works = open ? worksFor(open) : []

  return (
    <div className="fleet">
      <div className="fleet-row">
        {shown.map((soldier) => {
          const left = Number(soldier.averiados ?? 0) > 0 ? repairLeft(soldier) : null
          const repair = left == null ? null : formatLeft(left)
          return (
            <button
              type="button"
              key={soldier.id}
              className="fleet-chip"
              aria-label={fleetLabel(soldier) + (repair == null ? '' : `, ${repair}`)}
              aria-expanded={soldier.id === openId}
              onClick={() => {
                if (worksFor(soldier).length === 0) onShow?.(soldier.x, soldier.y)
                else setOpenId(soldier.id === openId ? null : soldier.id)
              }}
            >
              <AutomatonArt size={28} level={soldier.level} role={soldier.role} />
              <Dots soldier={soldier} />
              {repair != null && <small className="fleet-repair">{repair}</small>}
            </button>
          )
        })}
        {trips.length > 0 && (
          <button
            type="button"
            className="fleet-chip is-probe"
            aria-label={probeLabel}
            title={probeLabel}
            aria-expanded={openId === PROBES}
            onClick={() => setOpenId(openId === PROBES ? null : PROBES)}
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
      {openId === PROBES && trips.length > 0 && (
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
                <span>{clockText(Math.ceil(trip.left))}</span>
              </button>
            </div>
          ))}
        </div>
      )}
      {works.length > 0 && (
        <div className="fleet-works">
          {works.map((operation) => (
            <div className="fleet-work" key={operation.id}>
              <button
                type="button"
                className="fleet-cell"
                title="Ir a la obra"
                onClick={() => onShow?.(operation.x, operation.y)}
              >
                <b>({operation.x}, {operation.y})</b>
                <span>{clockText(leftWith(operation, config, operation.machines ?? []))}</span>
                <span className="dots" aria-label={`${onSite(operation, open.id)} aquí`} role="img">
                  {Array.from({ length: onSite(operation, open.id) }, (unused, i) => (
                    <span key={i} className="dot is-out" />
                  ))}
                </span>
              </button>
              <CrewButtons
                operation={operation} soldier={open} operations={operations} config={config}
                busy={busy} onAssign={onAssign}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
