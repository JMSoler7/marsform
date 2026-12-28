import { formatLeft } from '../game/clock'
import { donorFor, leftWith, onSite, slotsFree, tradeChassis, withOne, withoutOne } from '../game/operations'

/** A partir de cuántas máquinas los puntos se vuelven cifra. */
const MAX_DOTS = 8

/** Las plazas fuera de un taller, separando las que trabajan de las averiadas. */
function crewState(soldier) {
  const slots = Number(soldier.slots ?? 0)
  const out = Math.min(slots, Number(soldier.out ?? 0))
  const broken = Math.min(out, Number(soldier.averiados ?? 0))
  return { slots, broken, working: out - broken }
}

/** «Trípode: 1 de 2 averiado»; sin averías, cuántas trabajan. */
export function fleetLabel(soldier) {
  const { slots, broken, working } = crewState(soldier)
  const parts = []
  if (working > 0 || broken === 0) parts.push(`${working} de ${slots} trabajando`)
  if (broken > 0) parts.push(`${broken} de ${slots} ${broken === 1 ? 'averiado' : 'averiados'}`)
  return `${tradeChassis(soldier.role)}: ${parts.join(', ')}`
}

/**
 * Las máquinas de un taller, en puntos: lleno, trabajando; rojo y tachado, averiada; hueco, en
 * casa. Con `here`, los de esa obra van en ámbar y los de las otras, apagados.
 */
export function Dots({ soldier, here }) {
  const { slots, broken, working } = crewState(soldier)
  const label = fleetLabel(soldier) + (here == null ? '' : `, ${here} aquí`)
  if (slots > MAX_DOTS) {
    return (
      <span className="dots" aria-label={label} title={label} role="img">
        {working}/{slots}
        {broken > 0 && <><span className="dot is-broken" />{broken}</>}
      </span>
    )
  }
  return (
    <span className="dots" role="img" aria-label={label} title={label}>
      {Array.from({ length: slots }, (unused, i) => {
        let kind = 'home'
        if (i < working) kind = here == null || i < here ? 'out' : 'away'
        else if (i < working + broken) kind = 'broken'
        return <span key={i} className={`dot is-${kind}`} />
      })}
    </span>
  )
}

/** El tiempo que queda, o la pausa si con esas máquinas la obra no avanza. */
export function clockText(seconds) {
  return seconds == null ? '⏸' : formatLeft(seconds)
}

/**
 * Quitar y poner una máquina en una obra. Cada botón lleva **lo que le quedará a la obra** si se
 * pulsa. Sin ninguna libre en casa, «+» la trae de otra obra (⇄), y debajo sale lo que le pasa a
 * esa.
 */
export default function CrewButtons({
  operation, soldier, operations, config, busy, onAssign, coach,
}) {
  const count = onSite(operation, soldier.id)
  const free = slotsFree(soldier)
  const donor = free > 0 ? null : donorFor(operations, operation, soldier.id)
  const less = count > 0 ? clockText(leftWith(operation, config, withoutOne(operation, soldier.id))) : null
  const more = free > 0 || donor
    ? clockText(leftWith(operation, config, withOne(operation, soldier))) : null
  const name = tradeChassis(soldier.role)
  const from = donor ? { x: donor.x, y: donor.y } : undefined
  const lessLabel = less == null ? `Quitar ${name}` : `Quitar ${name}: quedará ${less}`
  const moreLabel = (donor ? `Traer ${name} de (${donor.x}, ${donor.y})` : `Mandar ${name}`)
    + (more == null ? '' : `: quedará ${more}`)

  return (
    <span className="crew" data-coach={coach}>
      <span className="crew-buttons">
        <button
          type="button" className="btn btn-sm" disabled={busy || less == null}
          aria-label={lessLabel} title={lessLabel}
          onClick={() => onAssign?.(operation, soldier.id, { remove: true })}
        >
          −{less != null && <small>{less}</small>}
        </button>
        <button
          type="button" className={`btn btn-sm${free > 0 ? ' btn-go' : ''}`}
          disabled={busy || more == null}
          aria-label={moreLabel} title={moreLabel}
          onClick={() => onAssign?.(operation, soldier.id, { from })}
        >
          {donor ? '⇄' : '+'}{more != null && <small>{more}</small>}
        </button>
      </span>
      {donor && (
        <span className="crew-donor">
          ({donor.x}, {donor.y}) {clockText(leftWith(donor, config, donor.machines ?? []))}
          {' → '}
          {clockText(leftWith(donor, config, withoutOne(donor, soldier.id)))}
        </span>
      )}
    </span>
  )
}
