import AutomatonArt from './AutomatonArt'
import RoleBadge from './RoleBadge'
import Glyph from './Glyph'
import { ROLE_HINT } from '../render/automata'
import { milestonesAhead } from '../game/ladder'
import { formatReach } from '../game/spot'

/**
 * «Has desenterrado un chasis nuevo.»
 *
 * Encontrar una máquina es el acontecimiento más grande que tiene el juego: es lo único que cambia
 * *qué puedes hacer* en un asedio, y pasaba sin que nadie lo dijera — la celda se tomaba, el taller
 * aparecía en el mapa y el jugador tenía que darse cuenta solo. Esto lo cuenta.
 *
 * Se enseña **al volver al mapa**, no dentro del asedio. Dos razones: dentro del asedio el jugador
 * está mirando el tablero y un cartel tapándolo se cierra sin leerlo, y el taller del que habla
 * está en el mapa, así que el cartel y la cosa de la que habla se ven a la vez.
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
          edificio, así que ponlo donde te haga falta y mándalo al frente desde el asedio.
        </p>

        <div className="notice-stats">
          {/* El daño solo si pega. La Nevera y el Zumbador tienen potencia cero, y «0 por ronda»
              se lee como una máquina rota en vez de como una que no es para eso. */}
          {Number(soldier.power) > 0 && (
            <span><Glyph name="sword" size={11} /> {Number(soldier.power)} por ronda</span>
          )}
          <span><Glyph name="reach" size={11} /> {formatReach(soldier.reach)} casillas</span>
          <span><Glyph name="coins" size={11} /> {Number(soldier.deploy_cost)} desplegarlo</span>
        </div>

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
