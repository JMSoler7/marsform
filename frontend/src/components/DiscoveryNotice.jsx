import AutomatonArt from './AutomatonArt'
import { useEscape } from '../hooks/useEscape'
import { CHASSIS } from '../game/muralla/chasis'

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
 * Y dice lo justo (`docs/diseno.md` §17): el dibujo, el nombre y lo que hace en la muralla (§18),
 * si tiene habilidad. Lo demás se mira en el taller, sin tapar el mapa.
 *
 * Se cierra con Intro (el botón nace con el foco) y con Escape.
 */
export default function DiscoveryNotice({ soldier, onClose }) {
  // Siempre montado: la tecla solo es suya con el aviso a la vista.
  useEscape(onClose, !!soldier)
  if (!soldier) return null

  const role = soldier.role ?? 'shooter'
  const name = soldier.type?.name ?? 'Chasis desconocido'
  const power = CHASSIS.find((one) => one.role === role)?.habilidad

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
            {power && <span className="notice-power">{power}</span>}
          </span>
        </div>

        <button
          type="button"
          className="btn btn-go btn-block"
          onClick={onClose}
          // Un Intro que venía mantenido de antes no cierra lo que aún no se ha visto.
          onKeyDown={(event) => { if (event.repeat) event.preventDefault() }}
          autoFocus
        >
          Al mapa
        </button>
      </div>
    </div>
  )
}
