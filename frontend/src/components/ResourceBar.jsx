import { formatAmount, resourceMeta } from '../game/resources'
import { ReloadButton } from './News'
import ResourceIcon from './ResourceIcon'

/**
 * El HUD de arriba: **las monedas**, que son la única moneda (#831). Salen de ganar celdas y del
 * saqueo, y solo sirven para mejorar la ametralladora del tirador (`Maquinas`).
 *
 * `player` llega por props y no por contexto, para que el arnés de `mapcheck` pueda montar el HUD
 * sin envolverlo en un AuthProvider ni tener un token.
 */
export default function ResourceBar({ player, children }) {
  const money = Number(player?.money ?? 0)
  const coins = `${resourceMeta('money').label}: ${formatAmount(money)}`
  return (
    <div className="hud-bar">
      <div
        className="well res res-money"
        style={{ '--res': resourceMeta('money').color }}
        role="img"
        aria-label={coins}
        title={coins}
      >
        <ResourceIcon resource="money" size={17} framed />
        <b className="res-fig">{formatAmount(money)}</b>
      </div>
      {children}
      {/* En la fila y no flotando: así no queda encima de nada. */}
      <ReloadButton />
    </div>
  )
}
