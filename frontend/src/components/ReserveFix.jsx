import { reserveFix } from '../game/resources'

/** El botón al catálogo cuando una reserva impide pagar `cost`. Ver `reserveFix`. */
export default function ReserveFix({ cost, reservas, onShowSources }) {
  const fix = reserveFix(cost, reservas)
  if (!fix) return null
  return (
    <button
      type="button"
      className="btn btn-block"
      // En una ficha del catálogo el clic no puede llegar a la ficha, que la plegaría.
      onClick={(event) => { event.stopPropagation(); onShowSources?.(fix.key) }}
    >
      {fix.label}{'\u00a0'}›
    </button>
  )
}
