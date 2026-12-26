import { useState } from 'react'
import { formatAmount } from '../game/resources'
import Glyph from './Glyph'
import PlanetPanel from './PlanetPanel'
import PopulationPanel from './PopulationPanel'
import ResourceIcon from './ResourceIcon'

/**
 * Las reservas en una fila: el icono y lo que hay. Solo salen las que tienen algo o les entra algo, y
 * sin ninguna no hay fila. Al tocar una, su nombre, su techo y lo que entra. Una llena se marca en ámbar: ya no entra más. Las cifras son las de la última
 * sincronización.
 */
function Reserves({ reserves }) {
  const [openKey, setOpenKey] = useState(null)
  const present = reserves.filter(
    (reserve) => Number(reserve.cantidad) > 0 || Number(reserve.por_hora) > 0,
  )
  if (present.length === 0) return null
  const open = present.find((reserve) => reserve.key === openKey)
  const textOf = (reserve) => `${reserve.name}: ${formatAmount(reserve.cantidad)} de `
    + `${formatAmount(reserve.techo)} ${reserve.unidad}`
    + (reserve.llena
      ? ' · almacén lleno: una nave de acopio sube el techo'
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
            onClick={() => setOpenKey(openKey === reserve.key ? null : reserve.key)}
          >
            <ResourceIcon resource={reserve.key} size={14} />
            <b className="res-fig">{formatAmount(reserve.cantidad)}</b>
          </button>
        ))}
      </div>
      {open && <p className="hud-reserve-detail">{textOf(open)}</p>}
    </div>
  )
}

/**
 * La columna de situación: cómo va el planeta, lo que se acumula mientras no estás y la gente de la
 * colonia, en ese orden. En ancho lleva delante `now` (lo que está en marcha y qué hacer) y las
 * reservas y la gente comparten una fila.
 *
 * Va dentro de `.hud-left`, debajo de `ResourceBar`, así que baja sola cuando la fila se parte.
 *
 * En estrecho (`narrow`) se pliega a un botón para dejar ver el mapa. El botón avisa de que hay un
 * almacén lleno, que plegada no se vería. En ancho está siempre abierta y sin título.
 *
 * Como `ResourceBar`, recibe `player` por props para que `mapcheck` la monte sin servidor.
 */
export default function SituationColumn({
  player, narrow = false, open = false, onToggle, onShowSources, now,
}) {
  const reserves = player?.reservas ?? []
  const full = reserves.some((reserve) => reserve.llena)
  const shown = !narrow || open

  // Marte primero: terraformar es el objetivo (diseño §3).
  const planet = <PlanetPanel planet={player?.planeta} onShowSources={onShowSources} />
  const stock = (
    <>
      <Reserves reserves={reserves} />
      <PopulationPanel
        population={player?.poblacion}
        stageCap={player?.planeta?.tope_de_etapa}
        onShowSources={onShowSources}
        compact={!narrow}
      />
    </>
  )

  return (
    <aside
      className={`plate riveted situation${narrow ? '' : ' is-wide'}`}
      aria-label="Situación de la colonia"
    >
      {narrow && (
        <button
          type="button"
          className="situation-head"
          aria-expanded={shown}
          onClick={onToggle}
        >
          <Glyph name="chevron" size={11} />
          Situación
          {full && !shown && <span className="situation-alert">lleno</span>}
        </button>
      )}

      {shown && (
        <div className="situation-body">
          {!narrow && now}
          {planet}
          {narrow ? stock : <div className="situation-stock">{stock}</div>}
        </div>
      )}
    </aside>
  )
}
