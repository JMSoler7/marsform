import { formatAmount, resourceMeta } from '../game/resources'
import { ReloadButton } from './News'
import ResourceIcon from './ResourceIcon'

const MATERIALES = ['hielo', 'metales', 'minerales']

/**
 * El HUD de arriba: las monedas y los tres materiales (`docs/diseno.md` §23).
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
      {MATERIALES.map((key) => {
        const meta = resourceMeta(key)
        const amount = formatAmount(player?.reservas?.find((one) => one.key === key)?.cantidad)
        const text = `${meta.label}: ${amount} t`
        return (
          <div key={key} className="well res" style={{ '--res': meta.color }} role="img" aria-label={text} title={text}>
            <ResourceIcon resource={key} size={17} framed />
            <b className="res-fig">{amount}</b>
          </div>
        )
      })}
      {children}
      {/* En la fila y no flotando: así no queda encima de nada. */}
      <ReloadButton />
    </div>
  )
}
