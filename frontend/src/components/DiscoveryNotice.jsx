import AutomatonArt from './AutomatonArt'
import RoleBadge from './RoleBadge'
import { milestonesAhead } from '../game/ladder'
import { tradeName } from '../game/operations'

/**
 * «Has desenterrado un chasis nuevo.»
 *
 * Encontrar una máquina es el acontecimiento más grande que tiene el juego: es lo único que cambia
 * *qué puedes hacer* ahí fuera, y pasaba sin que nadie lo dijera — la celda se tomaba, el taller
 * aparecía en el mapa y el jugador tenía que darse cuenta solo. Esto lo cuenta.
 *
 * Se enseña **en el mapa**, que es donde está el taller del que habla: el cartel y la cosa de la
 * que habla se ven a la vez.
 *
 * Y dice lo justo (`docs/diseno.md` §17): qué es, su oficio y la siguiente mejora. Lo demás se
 * mira en el taller, sin tapar el mapa.
 */
export default function DiscoveryNotice({ soldier, onClose }) {
  if (!soldier) return null

  const role = soldier.role ?? 'shooter'
  const name = soldier.type?.name ?? 'Chasis desconocido'
  const [next] = milestonesAhead(soldier.type?.ladder, soldier.level ?? 1, 1)

  return (
    <div className="notice-scrim" onClick={onClose} role="presentation">
      {/* El clic de dentro no cierra: el de fuera sí. Un cartel que se cierra al tocar su propio
          texto se cierra por accidente mientras se lee. */}
      <div
        className="notice-card"
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-label={`Chasis recuperado: ${name}`}
      >
        <span className="notice-eyebrow">Chasis recuperado</span>

        <div className="notice-head">
          <span className="notice-art">
            <AutomatonArt size={92} level={soldier.level ?? 1} role={role} />
          </span>
          <span className="notice-id">
            <span className="notice-name">{name}</span>
            <span className="notice-role">
              <RoleBadge role={role} size={20} />
              Oficio: {tradeName(role)}
            </span>
          </span>
        </div>

        {next && (
          <>
            <span className="notice-eyebrow">Siguiente mejora</span>
            <ul className="notice-ladder">
              <li>
                <span className="notice-level">{next.level}</span>
                <span>{next.gains.join(' · ')}</span>
              </li>
            </ul>
          </>
        )}

        <button type="button" className="btn btn-go btn-block" onClick={onClose}>
          A la obra
        </button>
      </div>
    </div>
  )
}
