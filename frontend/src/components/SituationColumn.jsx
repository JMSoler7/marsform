import { useLayoutEffect, useRef, useState } from 'react'
import { formatAmount } from '../game/resources'
import BrigadeStrip from './BrigadeStrip'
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
 * El asa de «Ahora» en el móvil: se toca o se arrastra. Hacia arriba (o hacia la izquierda, con
 * `axis="x"`) abre; al revés, cierra. En ámbar si hay un almacén lleno.
 */
function Handle({ open, full, onToggle, axis = 'y', className = 'hoja-asa', children }) {
  const from = useRef(null)
  const dragged = useRef(false)
  const label = `${open ? 'Plegar' : 'Desplegar'} Marte y la colonia${full ? ' · almacén lleno' : ''}`
  const at = (e) => (axis === 'x' ? e.clientX : e.clientY)
  return (
    <button
      type="button"
      className={`${className}${full ? ' is-full' : ''}`}
      aria-label={label}
      title={label}
      aria-expanded={open}
      onPointerDown={(e) => {
        from.current = at(e)
        dragged.current = false
        e.currentTarget.setPointerCapture?.(e.pointerId)
      }}
      onPointerUp={(e) => {
        const moved = from.current == null ? 0 : at(e) - from.current
        from.current = null
        if (Math.abs(moved) <= DRAG) return
        dragged.current = true
        onToggle(moved < 0)
      }}
      // El clic que sigue a un arrastre no cuenta; el del teclado (`detail` 0), siempre.
      onClick={(e) => { if (e.detail === 0 || !dragged.current) onToggle(!open) }}
    >
      {children}
    </button>
  )
}

/**
 * La columna de situación: cómo va el planeta, con la gente de la colonia en la fila del próximo
 * hito, y debajo lo que se acumula mientras no estás.
 *
 * En ancho va dentro de `.hud-left`, debajo de `ResourceBar`, así que baja sola cuando la fila se
 * parte. Está siempre abierta, sin título y sin botones de acción: esos van en `BarraAcciones`.
 *
 * En el móvil se pliega (`open`): plegada es una franja de una línea sobre el mapa, con lo primero
 * que se puede hacer y cuántas cosas más hay. Desplegada es un cajón: en estrecho (`narrow`) una
 * **hoja baja** pegada abajo y en horizontal (`apaisado`) el carril de la derecha. Las dos se cierran
 * con su asa, tocando o deslizando. En estrecho publica su alto en `--hoja-h`, que es lo que sube
 * los mandos del mapa (ver `MapCanvas`).
 *
 * Como `ResourceBar`, recibe `player` por props para que `mapcheck` la monte sin servidor.
 */
export default function SituationColumn({
  player, narrow = false, apaisado = false, open = false, onToggle, onShowSources, onGo,
  busy, onPlanetWork, config, onAssign, onShowCell,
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

  const fleet = (
    <BrigadeStrip
      player={player} config={config} busy={busy} onAssign={onAssign} onShow={onShowCell}
    />
  )

  // Marte primero: terraformar es el objetivo (diseño §3).
  const body = (
    <>
      <PlanetPanel
        planet={player?.planeta}
        player={player}
        busy={busy}
        onShowSources={onShowSources}
        onPlanetWork={onPlanetWork}
        people={(
          <PopulationPanel
            population={player?.poblacion}
            onShowSources={onShowSources}
          />
        )}
      />
      <div className="situation-stock">
        <Reserves reserves={reserves} />
      </div>
    </>
  )

  if ((narrow || apaisado) && !open) {
    return (
      <aside
        ref={ref}
        className={`plate situation is-fold ${narrow ? 'is-sheet' : 'is-float'}`}
        aria-label="Situación de la colonia"
      >
        <FranjaAhora
          player={player}
          onGo={onGo}
          folded
          more={(rest) => (
            <Handle
              open={false}
              full={full}
              onToggle={onToggle}
              axis={narrow ? 'y' : 'x'}
              className="franja-item franja-mas"
            >
              {rest > 0 && <b>+{rest}</b>}
              <Glyph name="chevron" size={18} />
            </Handle>
          )}
        />
      </aside>
    )
  }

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
          {fleet}
          {open && (
            <div className="situation-body">
              {body}
              {/* El atajo a la nave de acopio, que plegada no sale. */}
              {storage && (
                <div className="hoja-mandos">
                  <button
                    type="button"
                    className="franja-item hoja-almacen"
                    title={textOf(storage).join(': ')}
                    aria-label={textOf(storage).join(': ')}
                    onClick={() => onGo?.(storage)}
                  >
                    <Glyph name="warn" size={18} />
                  </button>
                </div>
              )}
            </div>
          )}
        </>
      ) : (
        <>
          {apaisado && (
            <Handle open onToggle={onToggle} axis="x" className="carril-asa">
              <Glyph name="chevron" size={18} />
            </Handle>
          )}
          <div className="situation-body">
            {/* En escritorio las acciones van en la barra de abajo (`BarraAcciones`). */}
            {apaisado && <FranjaAhora player={player} onGo={onGo} column />}
            {fleet}
            {body}
          </div>
        </>
      )}
    </aside>
  )
}
