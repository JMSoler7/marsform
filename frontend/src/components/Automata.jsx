import AutomatonArt from './AutomatonArt'
import { chassisCount } from '../game/chasis'

/** «+N» y la máquina: cuántos autómatas más. */
export default function Automata({ count, level, role, size = 28 }) {
  const label = `+${count} ${chassisCount(role, count)}`
  return (
    <span className="automata-gain" role="img" aria-label={label} title={label}>
      +{count}
      <AutomatonArt size={size} level={level} role={role} />
    </span>
  )
}
