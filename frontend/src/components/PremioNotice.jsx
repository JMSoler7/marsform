import AutomatonArt from './AutomatonArt'
import { nombreDeMaquina } from './Maquinas'
import { useEscape } from '../hooks/useEscape'

/**
 * **Lo que guardaba la celda** (#831), al volver de ganarla: un módulo. No se sabe cuál hasta
 * ganarla. Con una sola máquina de su chasis ya viene montado; con varias, se elige aquí en cuál
 * va; sin ninguna, queda guardado hasta encontrar su taller.
 */
export default function PremioNotice({ premio, player, busy, onMount, onClose }) {
  useEscape(onClose, !!premio)
  if (!premio?.modulo) return null
  const { modulo } = premio
  const soldiers = player?.soldiers ?? []
  const suyas = soldiers.filter((one) => one.type?.key === modulo.chasis)
  const puesto = soldiers.find((one) => one.id === premio.soldier)
  // Sigue guardado: puede haberse montado ya desde aquí.
  const pendiente = premio.elegir && premio.indice != null

  return (
    <div className="notice-scrim" onClick={pendiente ? undefined : onClose} role="presentation">
      <div
        className="notice-card premio"
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-label={`Módulo encontrado: ${modulo.nombre}`}
        data-testid="premio"
      >
        <span className="notice-eyebrow">Módulo encontrado</span>
        <div className="notice-head">
          {suyas[0] && (
            <span className="notice-art">
              <AutomatonArt size={72} level={1} role={suyas[0].role} />
            </span>
          )}
          <span className="notice-id">
            <span className="notice-name">
              {modulo.nombre}{modulo.niveles > 1 ? ` +${modulo.niveles}` : ''}
            </span>
            {puesto && <span className="notice-power">Montado en {nombreDeMaquina(puesto)}</span>}
            {!puesto && suyas.length === 0 && (
              <span className="notice-power">Guardado: aún no tienes su máquina</span>
            )}
            {pendiente && <span className="notice-power">¿En cuál lo montas?</span>}
          </span>
        </div>

        {pendiente ? (
          <div className="premio-elegir">
            {suyas.map((soldier) => (
              <button
                key={soldier.id}
                type="button"
                className="btn btn-go"
                disabled={busy}
                onClick={() => onMount(premio.indice, soldier.id)}
              >
                {nombreDeMaquina(soldier)}
              </button>
            ))}
            <button type="button" className="btn" disabled={busy} onClick={onClose}>
              Luego
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="btn btn-go btn-block"
            onClick={onClose}
            onKeyDown={(event) => { if (event.repeat) event.preventDefault() }}
            autoFocus
          >
            Al mapa
          </button>
        )}
      </div>
    </div>
  )
}
