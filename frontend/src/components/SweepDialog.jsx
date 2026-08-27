import { formatLeft } from '../game/clock'
import { useEscape } from '../hooks/useEscape'
import { tradeChassis } from '../game/operations'
import Glyph from './Glyph'

/**
 * **El diálogo del barrido**: qué vas a barrer, con qué y cuánto va a durar.
 *
 * > «Cuando clicas sobre la celda con Mayús NO empieza la obra, te debe abrir un diálogo como cuando
 * > vas a iniciar la obra en una, y este diálogo te dirá qué vas a construir y cuánto va a durar. A
 * > parte del diálogo, que se vea el área que forma.»
 *
 * Así que son dos cosas a la vez y las dos importan: **esta** tarjeta y **el área dibujada en el
 * mapa** (`overlay.areaOutline`, con las casillas iluminadas dentro). La tarjeta dice las cifras y
 * el mapa dice la forma; ninguna de las dos sola contesta «¿quiero esto?».
 *
 * ### Qué cifras, y por qué esas
 *
 * * **Cuántas celdas**, que es el tamaño de la decisión.
 * * **Cuánto va a durar**, y es el reloj de la celda que más tarde: un barrido acaba cuando acaba la
 *   última, así que dar la media sería prometer de menos.
 * * **Cuántas máquinas van**, porque un barrido se come la brigada y eso es lo que no se puede
 *   deshacer sin traerlas a mano.
 * * **Y los oficios que pide**, que es lo que explica por qué el área acaba donde acaba.
 *
 * Las cifras las calcula el servidor en un ensayo (`views.sweep_operations` con `dry`) con la misma
 * aritmética que usará al abrirlo: el diálogo no puede prometer un área y abrir otra.
 */
export default function SweepDialog({ proposal, busy, onConfirm, onCancel }) {
  // **Antes** del `return null`: un hook no se puede saltar. Y `!!proposal` es lo que hace que la
  // tecla sea suya solo cuando está en pantalla. Ver `useEscape`.
  useEscape(onCancel, !!proposal)

  if (!proposal) return null

  const plan = proposal.plan ?? {}
  const cells = plan.cells ?? []
  const trades = [...new Set(cells.flatMap((cell) => cell.needs ?? []))]
  const blocked = cells.filter((cell) => cell.eta == null).length

  return (
    <div className="plate riveted sweep-dialog">
      <header className="sweep-head">
        <Glyph name="build" size={16} />
        <p className="sweep-title">Barrido de {cells.length} celdas</p>
      </header>

      {/* Las cifras y la explicación, en una tarjeta oscura dentro de la placa: es el contraste que
          usa el resto de la interfaz para los números —el `stat-label` es color hueso y sobre la
          placa clara no se leía— y de paso separa «lo que es» de «lo que se decide». */}
      <div className="card sweep-figures">
        <span className="stat">
          <span className="stat-label">Durará</span>
          <span className="stat-value">
            {plan.eta == null ? 'no acaba' : formatLeft(plan.eta)}
          </span>
        </span>
        <span className="stat">
          <span className="stat-label">Máquinas</span>
          <span className="stat-value">{plan.machines ?? 0}</span>
        </span>
        <span className="stat">
          <span className="stat-label">Trabajo</span>
          <span className="stat-value">{Math.round(Number(plan.work ?? 0))}</span>
        </span>

        <p className="note sweep-note">
          {trades.length > 0 && (
            <>
              Pide <strong>{trades.map((role) => tradeChassis(role)).join(', ')}</strong>.{' '}
            </>
          )}
          El área se trabaja entera y a la vez; las celdas de dentro se anexionan en cuanto tocan la
          ciudad, y las de fuera esperan su turno.
          {blocked > 0 && (
            <>
              {' '}<strong>{blocked}</strong> no arrancarán hasta que vuelva una máquina.
            </>
          )}
        </p>
      </div>

      <div className="sweep-row">
        <button
          type="button"
          className="btn btn-go"
          disabled={busy || cells.length === 0}
          onClick={onConfirm}
        >
          <Glyph name="build" size={13} /> Barrer
        </button>
        <button type="button" className="btn btn-sm" disabled={busy} onClick={onCancel}>
          Dejarlo
        </button>
      </div>
    </div>
  )
}
