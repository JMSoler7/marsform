import { useEffect, useRef, useState } from 'react'
import { formatLeft } from '../game/clock'
import { automatasLibres, primerRegreso } from '../game/muralla/libres'
import { VENTANAS } from '../hooks/useIntro'
import { RUNNING_GLYPHS, runningText, textOf } from './FranjaAhora'
import Glyph from './Glyph'

// Con el foco aquí, un número es algo que se escribe.
const CAMPOS = 'input, textarea, select, [contenteditable="true"]'

/**
 * **La barra de abajo** del escritorio: Construir, Conquistar, Subir, Saqueo, ▦ y ☰, siempre en el mismo
 * sitio. En el móvil no sale: allí mandan «Ahora» (`FranjaAhora`) y los mandos del mapa.
 *
 * «Conquistar» y «Subir» son las opciones de `player.ahora` y hacen lo mismo que allí (`onGo`); sin
 * opción se quedan apagados; si «Conquistar» lo está porque todos los autómatas están averiados,
 * enseña cuánto tarda en volver el primero. Lo que está en marcha va en piezas pequeñas encima. `bandeja` es el
 * catálogo de «Construir», que va pegado a los botones; `menu`, el de ☰ (`MenuAyuda`), encima del suyo.
 *
 * «Saqueo» está siempre encendido: se sale cuando se quiera (`SaqueoEntrada`).
 *
 * Las teclas 1, 2, 3 y 4 pulsan «Construir», «Conquistar», «Subir» y «Saqueo».
 */
export default function BarraAcciones({
  player, onGo, building, helpOpen, onBuild, onLoot, onWorld, onHelp, bandeja, menu,
}) {
  const now = player?.ahora
  const options = now?.opciones ?? []
  const trip = player?.expedicion?.segundos != null
    ? { ...player.expedicion, tipo: 'expedicion' }
    : null
  const going = [now?.proximo, trip].filter(Boolean).sort((a, b) => a.segundos - b.segundos)
  const running = going.length > 0

  // Sin opción, sin nadie libre y con averías: lo que falta para que vuelva el primero.
  const repair = !options.some((one) => one.tipo === 'conquistar') && automatasLibres(player) === 0
    ? primerRegreso(player)
    : null
  const ticking = running || repair != null

  // La cuenta atrás corre sola entre sincronizaciones.
  const [, setTick] = useState(0)
  useEffect(() => {
    if (!ticking) return undefined
    const timer = setInterval(() => setTick((tick) => tick + 1), 1000)
    return () => clearInterval(timer)
  }, [ticking])

  // Se pulsa el propio botón: apagado, el clic no llega. Ni con una ventana delante ni con el foco
  // del tutorial puesto (su máscara, ver `Coach`).
  const keyed = useRef({})
  useEffect(() => {
    const onKey = (e) => {
      if (e.defaultPrevented || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return
      const button = keyed.current[e.key]
      if (!button || e.target?.closest?.(CAMPOS)) return
      if (document.querySelector(`${VENTANAS}, .coach-mask`)) return
      e.preventDefault()
      button.click()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  const keyRef = (key) => (node) => { keyed.current[key] = node }

  const since = player?._syncedAt ? (Date.now() - player._syncedAt) / 1000 : 0
  const leftOf = (one) => formatLeft(one.segundos - since)

  /**
   * Un botón de «Ahora»: su opción. Con `wait` (segundos), apagado y con la cuenta atrás. El verbo
   * se queda debajo, sin verse, para que el botón no cambie de ancho.
   */
  const action = (key, tipo, verb, glyph, wait = null) => {
    const option = options.find((one) => one.tipo === tipo)
    let label = option ? textOf(option).join(': ') : verb
    if (wait != null) label = `Averiados · ${formatLeft(wait)}`
    return (
      <button
        ref={keyRef(key)}
        type="button"
        className="franja-item barra-accion"
        title={`${label} (${key})`}
        aria-label={label}
        disabled={!option}
        onClick={() => onGo?.(option)}
      >
        <span className={`barra-cara${wait != null ? ' is-hidden' : ''}`}>
          <Glyph name={glyph} size={18} />
          <b>{verb}</b>
        </span>
        {wait != null && (
          <span className="barra-cara">
            <Glyph name="maquinas" size={18} />
            <b>{formatLeft(wait)}</b>
          </span>
        )}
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
          ref={keyRef('1')}
          type="button"
          className={`franja-item${building ? ' is-on' : ''}`}
          title="Construir (1)"
          onClick={onBuild}
          aria-expanded={building}
          // El asidero del tutorial. Ver `game/tutorial.js`.
          data-coach="tab-build"
        >
          <Glyph name="build" size={18} />
          <b>Construir</b>
        </button>
        {/* Sin celda que conquistar y con un nido a tiro, el botón lleva a la incursión. */}
        {!options.some((one) => one.tipo === 'conquistar')
          && options.some((one) => one.tipo === 'incursion')
          ? action('2', 'incursion', 'Incursión', 'flag')
          : action('2', 'conquistar', 'Conquistar', 'flag', repair)}
        {action('3', 'subir', 'Subir', 'upgrade')}
        <button
          ref={keyRef('4')}
          type="button"
          className="franja-item"
          title="Saqueo (4)"
          onClick={onLoot}
          data-coach="loot"
        >
          <Glyph name="chest" size={18} />
          <b>Saqueo</b>
        </button>
        <button
          type="button"
          className="franja-item barra-icono"
          onClick={onWorld}
          title="El sector entero, en pequeño"
          aria-label="El sector"
        >
          ▦
        </button>
        <div className="barra-menu-ancla">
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
          {menu}
        </div>
      </nav>
    </div>
  )
}
