import { useState } from 'react'
import AutomatonArt from './AutomatonArt'
import CrewButtons, { Dots, clockText } from './Fleet'
import { useTicker } from '../hooks/useTicker'
import { leftWith, onSite, rolesLeft, tradeChassis } from '../game/operations'

/**
 * **La brigada de un vistazo**: cada chasis con sus máquinas en puntos (trabajando o en casa). Al
 * tocar uno, sus obras con «−» y «+»: mover una máquina de una obra a otra son dos toques. Sin
 * obras donde sirva, tocarlo lleva a su taller.
 */
export default function BrigadeStrip({ player, config, busy, onAssign, onShow }) {
  const [openId, setOpenId] = useState(null)
  // Para que los relojes de la tira desplegada corran entre sincronizaciones.
  useTicker(1000)
  const soldiers = player?.soldiers ?? []
  const operations = player?.operations ?? []
  if (soldiers.length === 0) return null

  const worksFor = (soldier) => operations.filter((operation) => (
    onSite(operation, soldier.id) > 0 || rolesLeft(operation).has(soldier.role)))
  const open = soldiers.find((soldier) => soldier.id === openId)
  const works = open ? worksFor(open) : []

  return (
    <div className="fleet">
      <div className="fleet-row">
        {soldiers.map((soldier) => (
          <button
            type="button"
            key={soldier.id}
            className="fleet-chip"
            aria-label={`${tradeChassis(soldier.role)}: ${soldier.out ?? 0} de ${soldier.slots} trabajando`}
            aria-expanded={soldier.id === openId}
            onClick={() => {
              if (worksFor(soldier).length === 0) onShow?.(soldier.x, soldier.y)
              else setOpenId(soldier.id === openId ? null : soldier.id)
            }}
          >
            <AutomatonArt size={28} level={soldier.level} role={soldier.role} />
            <Dots soldier={soldier} />
          </button>
        ))}
      </div>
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
