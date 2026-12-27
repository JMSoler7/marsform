import { tradeChassis } from '../game/chasis'

/** A partir de cuántas plazas los puntos se vuelven cifra. */
const MAX_DOTS = 8

/** Las plazas de un autómata, en puntos: hueco, libre; ámbar, jugando; rojo, averiado. */
export default function Dots({ role, state }) {
  const { slots, playing, broken, free } = state
  const label = `${tradeChassis(role)}: ${free} de ${slots} libres`
  if (slots > MAX_DOTS) {
    return <span className="dots" aria-label={label} role="img">{free}/{slots}</span>
  }
  return (
    <span className="dots" role="img" aria-label={label} title={label}>
      {Array.from({ length: slots }, (unused, i) => {
        const kind = i < playing ? 'out' : i < playing + broken.length ? 'broken' : 'home'
        return <span key={i} className={`dot is-${kind}`} />
      })}
    </span>
  )
}
