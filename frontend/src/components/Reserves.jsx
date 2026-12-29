import { useState } from 'react'
import { formatAmount } from '../game/resources'
import { useDetail } from '../hooks/useDetail'
import ResourceIcon from './ResourceIcon'

/**
 * Las reservas en una fila: el icono y lo que hay. Solo salen las que tienen algo o les entra algo, y
 * sin ninguna no hay fila. Al tocar una, su nombre, su techo y lo que entra. Una llena se marca en
 * ámbar: ya no entra más. Las cifras son las de la última sincronización.
 *
 * Con `bar` van junto a los pozos (escritorio): el detalle flota debajo y cuenta para «un solo detalle
 * abierto» (`useDetail`). Sin él, en la hoja del móvil, se abre dentro.
 */
export default function Reserves({ reserves, bar = false }) {
  const [own, setOwn] = useState(null)
  const shared = useDetail('reserves')
  const openKey = bar ? shared.open : own
  const toggle = bar ? shared.toggle : (key) => setOwn(own === key ? null : key)
  const present = reserves.filter(
    (reserve) => Number(reserve.cantidad) > 0 || Number(reserve.por_hora) > 0,
  )
  if (present.length === 0) return null
  const open = present.find((reserve) => reserve.key === openKey)
  const textOf = (reserve) => `${reserve.name}: ${formatAmount(reserve.cantidad)} de `
    + `${formatAmount(reserve.techo)} ${reserve.unidad}`
    + (reserve.llena
      ? ' · almacén lleno: una nave de acopio sube el techo'
      : reserve.parada
        ? ' · Lleno: juega una partida'
        : ` · entran ${formatAmount(reserve.por_hora)} a la hora`)

  return (
    <div className="well hud-reserves">
      <div className="hud-reserve-row">
        {present.map((reserve) => (
          <button
            type="button"
            key={reserve.key}
            className={`hud-reserve${reserve.llena ? ' is-full' : ''}`}
            title={textOf(reserve)}
            aria-label={textOf(reserve)}
            aria-expanded={openKey === reserve.key}
            onClick={() => toggle(reserve.key)}
          >
            <ResourceIcon resource={reserve.key} size={14} />
            <b className="res-fig">{formatAmount(reserve.cantidad)}</b>
          </button>
        ))}
      </div>
      {open && (
        <p className={bar ? 'plate hud-tip hud-reserve-tip' : 'hud-reserve-detail'}>{textOf(open)}</p>
      )}
    </div>
  )
}
