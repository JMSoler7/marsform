import { reserveFix } from '../game/resources'

/**
 * El botón cuando no se puede pagar `cost`: al saqueo o a la nave de acopio. Ver `reserveFix`.
 * Sin `onLoot` no se ofrece el saqueo: lo que frena es otra cosa.
 */
export default function ReserveFix({ cost, wallet, reservas, onShowSources, onLoot }) {
  const fix = reserveFix(cost, wallet, reservas)
  if (!fix || (fix.key === 'saqueo' && !onLoot)) return null
  return (
    <button
      type="button"
      className="btn btn-block"
      // En una ficha del catálogo el clic no puede llegar a la ficha, que la plegaría.
      onClick={(event) => {
        event.stopPropagation()
        if (fix.key === 'saqueo') onLoot()
        else onShowSources?.(fix.key)
      }}
    >
      {fix.label}{'\u00a0'}›
    </button>
  )
}
