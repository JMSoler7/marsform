import { useLayoutEffect, useRef, useState } from 'react'
import { formatAmount } from '../game/resources'
import FranjaAhora, { textOf } from './FranjaAhora'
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

/** Cuánto hay que arrastrar el asa, en píxeles, para que cuente como arrastre y no como toque. */
const DRAG = 12

/**
 * El asa de la hoja: se toca o se arrastra. Sin texto; en ámbar si hay un almacén lleno.
 */
function Handle({ open, full, onToggle }) {
  const from = useRef(null)
  const dragged = useRef(false)
  const label = `Marte y la colonia${full ? ' · almacén lleno' : ''}`
  return (
    <button
      type="button"
      className={`hoja-asa${full ? ' is-full' : ''}`}
      aria-label={label}
      title={label}
      aria-expanded={open}
      onPointerDown={(e) => {
        from.current = e.clientY
        dragged.current = false
        e.currentTarget.setPointerCapture?.(e.pointerId)
      }}
      onPointerUp={(e) => {
        const moved = from.current == null ? 0 : e.clientY - from.current
        from.current = null
        if (Math.abs(moved) <= DRAG) return
        dragged.current = true
        onToggle(moved < 0)
      }}
      // El clic que sigue a un arrastre no cuenta; el del teclado (`detail` 0), siempre.
      onClick={(e) => { if (e.detail === 0 || !dragged.current) onToggle(!open) }}
    />
  )
}

/**
 * La columna de situación: cómo va el planeta, lo que se acumula mientras no estás y la gente de la
 * colonia, en ese orden, con las reservas y la gente en una fila.
 *
 * En ancho va dentro de `.hud-left`, debajo de `ResourceBar`, así que baja sola cuando la fila se
 * parte. Lleva delante `now` (lo que está en marcha y qué hacer), está siempre abierta y sin título.
 *
 * En estrecho (`narrow`) es una **hoja baja** pegada abajo: el asa y «Ahora». Subida (`open`) añade
 * el planeta, las reservas, la gente, los mandos del mapa que `MapCanvas` pinta en `mapSlot` y el
 * botón del catálogo (`onCatalogue`). La hoja publica su alto en `--hoja-h`, que es lo que sube el
 * botón de centrar.
 *
 * Como `ResourceBar`, recibe `player` por props para que `mapcheck` la monte sin servidor.
 */
export default function SituationColumn({
  player, narrow = false, open = false, onToggle, onShowSources, onGo, onCatalogue, mapSlot,
  busy, onPlanetWork,
}) {
  const reserves = player?.reservas ?? []
  const full = reserves.some((reserve) => reserve.llena)
  const storage = player?.ahora?.opciones?.find((option) => option.tipo === 'almacen')

  const ref = useRef(null)
  useLayoutEffect(() => {
    const node = ref.current
    const shell = node?.closest('.game-shell')
    if (!narrow || !shell) return undefined
    const publish = () => shell.style.setProperty('--hoja-h', `${node.offsetHeight}px`)
    publish()
    const observer = new ResizeObserver(publish)
    observer.observe(node)
    return () => {
      observer.disconnect()
      shell.style.removeProperty('--hoja-h')
    }
  }, [narrow])

  // Marte primero: terraformar es el objetivo (diseño §3).
  const body = (
    <>
      <PlanetPanel
        planet={player?.planeta}
        player={player}
        busy={busy}
        onShowSources={onShowSources}
        onPlanetWork={onPlanetWork}
      />
      <div className="situation-stock">
        <Reserves reserves={reserves} />
        <PopulationPanel
          population={player?.poblacion}
          stageCap={player?.planeta?.tope_de_etapa}
          onShowSources={onShowSources}
          compact
        />
      </div>
    </>
  )

  return (
    <aside
      ref={ref}
      className={`plate riveted situation${narrow ? ' is-sheet' : ' is-wide'}`}
      aria-label="Situación de la colonia"
    >
      {narrow ? (
        <>
          <Handle open={open} full={full} onToggle={onToggle} />
          <FranjaAhora player={player} onGo={onGo} />
          {open && (
            <div className="situation-body">
              {body}
              <div className="hoja-mandos">
                {/* El atajo a la nave de acopio, que plegada no sale. */}
                {storage && (
                  <button
                    type="button"
                    className="franja-item hoja-almacen"
                    title={textOf(storage).join(': ')}
                    aria-label={textOf(storage).join(': ')}
                    onClick={() => onGo?.(storage)}
                  >
                    <Glyph name="warn" size={18} />
                  </button>
                )}
                <div ref={mapSlot} className="hoja-mapa" />
                <button
                  type="button"
                  className="map-btn hoja-catalogo"
                  onClick={onCatalogue}
                  title="Catálogo"
                  aria-label="Catálogo"
                >
                  <Glyph name="menu" size={20} />
                </button>
              </div>
            </div>
          )}
        </>
      ) : (
        <div className="situation-body">
          <FranjaAhora player={player} onGo={onGo} column />
          {body}
        </div>
      )}
    </aside>
  )
}
