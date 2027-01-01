import AutomatonArt from './AutomatonArt'
import ResourceIcon from './ResourceIcon'
import { useEscape } from '../hooks/useEscape'
import { formatAmount, resourceMeta } from '../game/resources'

/**
 * Lo que te llevas al ganar una celda: monedas, material, y el plano o la máquina que guardaba.
 * Sale una vez, al volver al mapa; la celda después ya no lo cuenta.
 */
export default function Ganado({ ganado, soldier, puedeConstruir, onBuild, onClose }) {
  useEscape(onClose, !!ganado)
  if (!ganado) return null
  const { monedas, materiales, plano, maquina } = ganado
  return (
    <div className="notice-scrim" role="presentation">
      <div className="notice-card ganado" role="dialog" aria-label="Celda conquistada" data-testid="ganado">
        <span className="notice-name">Celda conquistada</span>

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
        {maquina && (
          <div className="well ganado-premio">
            <span className="notice-eyebrow">Autómata nuevo</span>
            {soldier && <AutomatonArt size={72} level={1} role={soldier.role} />}
            <b>{maquina.nombre}</b>
          </div>
        )}

        {puedeConstruir && (
          <button type="button" className="btn btn-go btn-block" onClick={onBuild}>Construir aquí</button>
        )}
        <button
          type="button" className={`btn btn-block${puedeConstruir ? '' : ' btn-go'}`} onClick={onClose}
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
