import { useEffect, useState } from 'react'
import { formatLeft } from '../game/clock'
import Glyph from './Glyph'

/** Lo que dice cada opción: el verbo y el detalle. Los botones callan el detalle; el parte, no. */
export function textOf(option) {
  const more = option.cuantas > 1 ? ` y ${option.cuantas - 1} más` : ''
  const cells = option.cuantas > 1 ? `${option.cuantas} celdas` : `(${option.x}, ${option.y})`
  switch (option.tipo) {
    case 'construir': return ['Construir', `${option.nombre}${more}`]
    case 'subir': return ['Subir de nivel', `${option.nombre}${more}`]
    case 'conquistar': return ['Conquistar', cells]
    case 'reconocer': return ['Reconocer', cells]
    case 'faena': return ['Trabajar la tierra', cells]
    case 'almacen': return [
      'Almacén lleno', option.reservas.map((name) => name.toLowerCase()).join(', '),
    ]
    default: return [option.tipo, '']
  }
}

/** El verbo corto del botón. */
const SHORT_VERBS = {
  construir: 'Construir', subir: 'Subir', conquistar: 'Conquistar', reconocer: 'Reconocer',
  faena: 'Trabajar', almacen: 'Lleno',
}

/** El icono de cada botón en la columna. */
const OPTION_GLYPHS = {
  construir: 'build', subir: 'upgrade', conquistar: 'flag', reconocer: 'target',
  faena: 'sprout', almacen: 'warn',
}

/** Cuántos botones caben en la columna; salen los primeros, en el orden del servidor. */
const COLUMN_OPTIONS = 3

/** Lo que puede estar en marcha. */
const UPCOMING = { obra: 'obra', conquista: 'conquista', explorador: 'explorador' }

/** El icono de lo que está en marcha. */
const RUNNING_GLYPHS = {
  obra: 'build', conquista: 'build', explorador: 'target', expedicion: 'nave',
}

/** Lo que está en marcha, en pocas palabras. */
function runningText(one) {
  if (one.tipo === 'expedicion') return `expedición a ${one.nombre}`
  return `${UPCOMING[one.tipo]} en (${one.x}, ${one.y})`
}

/**
 * **Qué está en marcha y qué se puede hacer ahora** (`docs/diseno.md` §9).
 *
 * La lista la decide el servidor (`motor.ahora`) y viaja con el jugador. Cada entrada es un verbo,
 * sin cifras; al pulsarla lleva a donde se hace (`onGo`). De lo que está en marcha, su icono y lo
 * que le queda: lo primero que va a acabar, y la expedición en camino (`player.expedicion`), que sale
 * siempre.
 *
 * Tiene dos formas. Con `column` (ancho) va dentro de la columna de situación: primero lo que está en
 * marcha, en filas grandes, y debajo hasta tres botones. Sin ella (estrecho) es la franja de abajo:
 * los botones y, detrás, lo que está en marcha.
 *
 * Recibe `player` por props para que `mapcheck` la monte sin servidor.
 */
export default function FranjaAhora({ player, onGo, column = false }) {
  const now = player?.ahora
  const all = now?.opciones ?? []
  const options = column ? all.slice(0, COLUMN_OPTIONS) : all
  const trip = player?.expedicion?.segundos != null
    ? { ...player.expedicion, tipo: 'expedicion' }
    : null
  // Lo que está en marcha, de lo que antes acaba a lo que más tarde.
  const going = [now?.proximo, trip].filter(Boolean).sort((a, b) => a.segundos - b.segundos)
  const running = going.length > 0

  // La cuenta atrás corre sola entre sincronizaciones.
  const [, setTick] = useState(0)
  useEffect(() => {
    if (!running) return undefined
    const timer = setInterval(() => setTick((tick) => tick + 1), 1000)
    return () => clearInterval(timer)
  }, [running])

  if (!now) return null
  const since = player._syncedAt ? (Date.now() - player._syncedAt) / 1000 : 0
  const leftOf = (one) => formatLeft(one.segundos - since)

  const buttons = options.map((option) => {
    const [verb, detail] = textOf(option)
    return (
      <button
        key={option.tipo}
        type="button"
        className={`franja-item${option.tipo === 'almacen' ? ' is-full' : ''}`}
        title={`${verb}: ${detail}`}
        aria-label={`${verb}: ${detail}`}
        onClick={() => onGo?.(option)}
      >
        {column && <Glyph name={OPTION_GLYPHS[option.tipo]} size={18} />}
        <b>{SHORT_VERBS[option.tipo] ?? verb}</b>
      </button>
    )
  })
  const clocks = going.map((one) => (
    <button
      key={one.tipo}
      type="button"
      className="franja-item is-running"
      title={`En marcha: ${runningText(one)}`}
      aria-label={`En marcha: ${runningText(one)}, ${leftOf(one)}`}
      onClick={() => onGo?.(one)}
    >
      <Glyph name={RUNNING_GLYPHS[one.tipo] ?? 'clock'} size={column ? 24 : 14} />
      <span>{leftOf(one)}</span>
    </button>
  ))

  return (
    <nav className={column ? 'ahora' : 'plate franja'} aria-label="Qué puedes hacer ahora">
      {column ? clocks : buttons}
      {column ? buttons : clocks}
      {options.length === 0 && !running && (
        <span className="franja-empty">Nada pendiente</span>
      )}
    </nav>
  )
}
