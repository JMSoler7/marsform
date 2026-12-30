import AutomatonArt from './AutomatonArt'
import { chassisCount } from '../game/chasis'

/** El aviso de que ha llegado una máquina: su dibujo y «+1 Trípode». Se va solo. */
export default function MachineNotice({ machines }) {
  return (
    <div className="aviso-explorador riveted" role="status">
      {machines.map((one) => (
        <div key={one.id} className="aviso-hallazgo">
          <AutomatonArt size={34} level={one.level} role={one.role} />
          <b>+{one.count} {chassisCount(one.role, one.count)}</b>
        </div>
      ))}
    </div>
  )
}
