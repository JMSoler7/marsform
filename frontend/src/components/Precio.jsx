import ResourceIcon from './ResourceIcon'
import { formatAmount } from '../game/resources'

/** Monedas y, si cuesta o devuelve material, toneladas del suyo. */
export default function Precio({ monedas, material, cantidad }) {
  return (
    <>
      <ResourceIcon resource="money" size={14} /> {formatAmount(monedas)}
      {material && <> <ResourceIcon resource={material} size={14} /> {cantidad}</>}
    </>
  )
}
