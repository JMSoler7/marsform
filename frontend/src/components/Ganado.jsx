import AutomatonArt from './AutomatonArt'
import ResourceIcon from './ResourceIcon'
import { useEscape } from '../hooks/useEscape'
import { formatAmount, resourceMeta } from '../game/resources'

/**
 * Lo que te llevas al ganar una celda o despejar un nido: monedas, material, y el plano o la máquina que guardaba.
 * Sale una vez, al volver al mapa; la celda después ya no lo cuenta.
 */
export default function Ganado({ ganado, soldier, onClose }) {
  useEscape(onClose, !!ganado)
  if (!ganado) return null
  const { monedas, materiales, plano, maquina, mejora, nido } = ganado
  const titulo = nido ? 'Nido despejado' : 'Celda conquistada'
  return (
    <div className="notice-scrim" role="presentation">
      <div className="notice-card ganado" role="dialog" aria-label={titulo} data-testid="ganado">
        <span className="notice-name">{titulo}</span>

        <ul className="ganado-lista">
          {Number(monedas) > 0 && (
            <li><ResourceIcon resource="money" size={22} /><b>+{formatAmount(monedas)}</b> monedas</li>
          )}
          {Object.entries(materiales).map(([key, cantidad]) => (
            <li key={key}>
              <ResourceIcon resource={key} size={22} /><b>+{cantidad}</b> {resourceMeta(key).label.toLowerCase()}
            </li>
          ))}
        </ul>

        {plano && (
          <div className="well ganado-premio">
            <span className="notice-eyebrow">Plano nuevo</span>
            <b>{plano.nombre}</b>
            <span>{plano.efecto}</span>
          </div>
        )}
        {mejora && (
          <div className="well ganado-premio">
            <span className="notice-eyebrow">Módulo mejorado</span>
            <b>{mejora.nombre}</b>
            <span>Sube a nivel {mejora.nivel}</span>
          </div>
        )}
        {maquina && (
          <div className="well ganado-premio">
            <span className="notice-eyebrow">Autómata nuevo</span>
            {soldier && <AutomatonArt size={72} level={1} role={soldier.role} />}
            <b>{maquina.nombre}</b>
          </div>
        )}

        <button
          type="button" className="btn btn-block btn-go" onClick={onClose}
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
