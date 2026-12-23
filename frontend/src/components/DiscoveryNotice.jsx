import AutomatonArt from './AutomatonArt'
import RoleBadge from './RoleBadge'
import { ROLE_HINT } from '../render/automata'
import { milestonesAhead } from '../game/ladder'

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
 * Y dice tres cosas, en este orden: qué es, qué hace, y qué gana si lo sube. La tercera es la que
 * convierte el hallazgo en un plan — un chasis nuevo sin escalera es un juguete; con ella es una
 * razón para farmear.
 */
export default function DiscoveryNotice({ soldier, onClose }) {
  if (!soldier) return null

  const role = soldier.role ?? 'shooter'
  const name = soldier.type?.name ?? 'Chasis desconocido'
  const ahead = milestonesAhead(soldier.type?.ladder, soldier.level ?? 1, role, 3)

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
              {ROLE_HINT[role] ?? ''}
            </span>
          </span>
        </div>

        {soldier.type?.description && (
          <p className="note">{soldier.type.description}</p>
        )}

        <p className="note">
          Su taller ya está en pie en la parcela que acabas de tomar. Se muda como cualquier otro
          edificio, así que ponlo donde te haga falta y manda su máquina a una obra.
        </p>

        {ahead.length > 0 && (
          <>
            <span className="notice-eyebrow">Lo que gana si subes su taller</span>
            <ul className="notice-ladder">
              {ahead.map((step) => (
                <li key={step.level}>
                  <span className="notice-level">{step.level}</span>
                  <span>{step.gains.join(' · ')}</span>
                </li>
              ))}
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
