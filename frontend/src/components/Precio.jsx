import ResourceIcon from './ResourceIcon'
import { formatAmount } from '../game/resources'
import { alcanza } from '../game/construir'

/**
 * Monedas y, si cuesta o devuelve material, toneladas del suyo. Con `player`, lo que no le llega
 * sale en rojo.
 */
export default function Precio({ monedas, material, cantidad, player }) {
  const clase = (falta) => `precio-uno${player && falta ? ' falta' : ''}`
  return (
    <span className="precio">
      <span className={clase(!alcanza(player, { monedas }))}>
        <ResourceIcon resource="money" size={14} /> {formatAmount(monedas)}
      </span>
      {material && (
        <span className={clase(!alcanza(player, { monedas: 0, material, cantidad }))}>
          <ResourceIcon resource={material} size={14} /> {cantidad}
        </span>
      )}
    </span>
  )
}
