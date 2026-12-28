import { useEffect, useState } from 'react'
import { formatLeft } from '../game/clock'
import { RUNNING_GLYPHS, runningText, textOf } from './FranjaAhora'
import Glyph from './Glyph'

/**
 * **La barra de abajo** del escritorio: Construir, Conquistar, Subir, ▦ y ☰, siempre en el mismo
 * sitio. En el móvil no sale: allí mandan «Ahora» (`FranjaAhora`) y los mandos del mapa.
 *
 * «Conquistar» y «Subir» son las opciones de `player.ahora` y hacen lo mismo que allí (`onGo`); sin
 * opción se quedan apagados. Lo que está en marcha va en piezas pequeñas encima. `bandeja` es el
 * catálogo de «Construir», que va pegado a los botones.
 */
export default function BarraAcciones({
  player, onGo, building, helpOpen, onBuild, onWorld, onHelp, bandeja,
}) {
  const now = player?.ahora
  const options = now?.opciones ?? []
  const trip = player?.expedicion?.segundos != null
    ? { ...player.expedicion, tipo: 'expedicion' }
    : null
  const going = [now?.proximo, trip].filter(Boolean).sort((a, b) => a.segundos - b.segundos)
  const running = going.length > 0

  // La cuenta atrás corre sola entre sincronizaciones.
  const [, setTick] = useState(0)
  useEffect(() => {
    if (!running) return undefined
    const timer = setInterval(() => setTick((tick) => tick + 1), 1000)
    return () => clearInterval(timer)
  }, [running])

  const since = player?._syncedAt ? (Date.now() - player._syncedAt) / 1000 : 0
  const leftOf = (one) => formatLeft(one.segundos - since)

  /** Un botón de «Ahora»: su opción. */
  const action = (tipo, verb, glyph) => {
    const option = options.find((one) => one.tipo === tipo)
    const label = option ? textOf(option).join(': ') : verb
    return (
      <button
        type="button"
        className="franja-item"
        title={label}
        aria-label={label}
        disabled={!option}
        onClick={() => onGo?.(option)}
      >
        <Glyph name={glyph} size={18} />
        <b>{verb}</b>
      </button>
    )
  }

  return (
    <div className="barra">
      {going.length > 0 && (
        <div className="barra-relojes">
          {going.map((one) => (
            <button
              key={one.tipo}
              type="button"
              className="franja-item is-running"
              title={`En marcha: ${runningText(one)}`}
              aria-label={`En marcha: ${runningText(one)}, ${leftOf(one)}`}
              onClick={() => onGo?.(one)}
            >
              <Glyph name={RUNNING_GLYPHS[one.tipo] ?? 'clock'} size={16} />
              <span>{leftOf(one)}</span>
            </button>
          ))}
        </div>
      )}
      {bandeja}
      <nav className="plate barra-botones" aria-label="Qué puedes hacer">
        <button
          type="button"
          className={`franja-item${building ? ' is-on' : ''}`}
          onClick={onBuild}
          aria-expanded={building}
          // El asidero del tutorial. Ver `game/tutorial.js`.
          data-coach="tab-build"
        >
          <Glyph name="build" size={18} />
          <b>Construir</b>
        </button>
        {action('conquistar', 'Conquistar', 'flag')}
        {action('subir', 'Subir', 'upgrade')}
        <button
          type="button"
          className="franja-item barra-icono"
          onClick={onWorld}
          title="El sector entero, en pequeño"
          aria-label="El sector"
        >
          ▦
        </button>
        <button
          type="button"
          className={`franja-item barra-icono${helpOpen ? ' is-on' : ''}`}
          onClick={onHelp}
          title="Ayuda"
          aria-label="Ayuda"
          aria-expanded={helpOpen}
        >
          <Glyph name="menu" size={20} />
        </button>
      </nav>
    </div>
  )
}
