import { useEffect, useState } from 'react'
import { formatLeft } from '../game/clock'
import { RUNNING_GLYPHS, runningText, textOf } from './FranjaAhora'
import Glyph from './Glyph'

/**
 * **La barra de abajo** del escritorio: Construir, Conquistar, Subir, ▦ y ☰, siempre en el mismo
 * sitio. En el móvil no sale: allí mandan «Ahora» (`FranjaAhora`) y los mandos del mapa.
 *
 * «Conquistar» y «Subir» son las opciones de `player.ahora` y hacen lo mismo que allí (`onGo`); sin
 * opción se quedan apagados. Lo que está en marcha va en piezas pequeñas encima, menos la conquista,
 * cuyo tiempo va dentro de su botón.
 */
export default function BarraAcciones({
  player, onGo, building, consoleOpen, onBuild, onWorld, onConsole,
}) {
  const now = player?.ahora
  const options = now?.opciones ?? []
  const work = now?.proximo?.tipo === 'conquista' ? now.proximo : null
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

  /** Un botón de «Ahora»: su opción o, en «Conquistar», la obra en marcha. */
  const action = (tipo, verb, glyph) => {
    const option = options.find((one) => one.tipo === tipo)
    const timed = tipo === 'conquistar' ? work : null
    let label = verb
    if (option) label = textOf(option).join(': ')
    if (timed) label += `${option ? ';' : ':'} en marcha, ${runningText(timed)}, ${leftOf(timed)}`
    return (
      <button
        type="button"
        className="franja-item"
        title={label}
        aria-label={label}
        disabled={!option && !timed}
        onClick={() => onGo?.(option ?? timed)}
      >
        <Glyph name={glyph} size={18} />
        <b>{verb}</b>
        {timed && <span>· {leftOf(timed)}</span>}
      </button>
    )
  }

  const clocks = going.filter((one) => one !== work)

  return (
    <div className="barra">
      {clocks.length > 0 && (
        <div className="barra-relojes">
          {clocks.map((one) => (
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
          className="franja-item barra-icono"
          onClick={onConsole}
          title="Consola"
          aria-label="Consola"
          aria-expanded={consoleOpen}
        >
          <Glyph name="menu" size={20} />
        </button>
      </nav>
    </div>
  )
}
