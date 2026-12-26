import { useEffect, useState } from 'react'
import { formatLeft } from '../game/clock'
import { probeWait } from '../game/scouting'
import Glyph from './Glyph'

/** Lo que dice cada opción: el verbo y el detalle. El detalle solo sale al posarse en el botón. */
export function textOf(option) {
  const cells = option.cuantas > 1 ? `${option.cuantas} celdas` : `(${option.x}, ${option.y})`
  switch (option.tipo) {
    case 'cobrar': return ['Cobrar', option.cuantas > 1 ? 'bancos llenos' : 'banco lleno']
    case 'construir': return ['Construir', option.nombre]
    case 'subir': return ['Subir de nivel', option.nombre]
    case 'conquistar': return ['Conquistar', cells]
    case 'reconocer': return ['Reconocer', cells]
    case 'almacen': return [
      'Almacén lleno', option.reservas.map((name) => name.toLowerCase()).join(', '),
    ]
    default: return [option.tipo, '']
  }
}

/** El verbo corto del botón. */
const SHORT_VERBS = {
  cobrar: 'Cobrar', construir: 'Construir', subir: 'Subir', conquistar: 'Conquistar', reconocer: 'Reconocer',
  almacen: 'Lleno',
}

/** El icono de cada botón en la columna. */
const OPTION_GLYPHS = {
  cobrar: 'coins', construir: 'build', subir: 'upgrade', conquistar: 'flag', reconocer: 'target',
  almacen: 'warn',
}

/** Las opciones que, en el orden del servidor, van por delante de reconocer. */
const BEFORE_SCOUT = ['cobrar', 'construir', 'subir', 'conquistar']

/** Cuántos botones caben en la columna y en la hoja; salen los primeros, en el orden del servidor. */
const MAX_OPTIONS = 3

/** Lo que puede estar en marcha. */
const UPCOMING = { obra: 'obra', conquista: 'conquista', explorador: 'explorador' }

/** El icono de lo que está en marcha. */
const RUNNING_GLYPHS = {
  obra: 'build', conquista: 'flag', explorador: 'target', expedicion: 'nave',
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
 * sin cifras; al pulsarla lleva a donde se hace, o cobra (`onGo`). De lo que está en marcha, su icono y lo
 * que le queda: lo primero que va a acabar, y la expedición en camino (`player.expedicion`), que sale
 * siempre.
 *
 * Tiene dos formas, las dos dentro de `SituationColumn`: primero lo que está en marcha y debajo hasta
 * tres botones. Con `column` (ancho) va en filas, una debajo de otra. Sin ella (estrecho) es lo que
 * enseña la hoja plegada: una fila con lo que está en marcha (solo si hay algo, o «Nada pendiente»)
 * y otra con los botones. El almacén lleno no es botón allí: lo marca el asa de la hoja.
 *
 * Recibe `player` por props para que `mapcheck` la monte sin servidor.
 */
export default function FranjaAhora({ player, onGo, column = false }) {
  const now = player?.ahora
  const all = now?.opciones ?? []
  const listed = column ? [...all] : all.filter((option) => option.tipo !== 'almacen')
  // Sin sondas libres, «Reconocer» se queda en su sitio, apagado y con lo que falta.
  const wait = now ? probeWait(player) : null
  if (wait != null && !listed.some((option) => option.tipo === 'reconocer')) {
    const at = listed.filter((option) => BEFORE_SCOUT.includes(option.tipo)).length
    listed.splice(at, 0, { tipo: 'reconocer', wait })
  }
  const options = listed.slice(0, MAX_OPTIONS)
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

  if (!now && column) return null
  const since = player?._syncedAt ? (Date.now() - player._syncedAt) / 1000 : 0
  const leftOf = (one) => formatLeft(one.segundos - since)

  const buttons = options.map((option) => {
    const off = option.wait != null
    const [verb, detail] = off
      ? ['Reconocer', `sin sondas libres, la primera vuelve en ${formatLeft(option.wait)}`]
      : textOf(option)
    return (
      <button
        key={option.tipo}
        type="button"
        className={`franja-item${option.tipo === 'almacen' ? ' is-full' : ''}`}
        title={`${verb}: ${detail}`}
        aria-label={`${verb}: ${detail}`}
        disabled={off}
        onClick={() => onGo?.(option)}
      >
        <Glyph name={OPTION_GLYPHS[option.tipo]} size={18} />
        <b>{SHORT_VERBS[option.tipo] ?? verb}</b>
        {off && <span>{formatLeft(option.wait)}</span>}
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
      <Glyph name={RUNNING_GLYPHS[one.tipo] ?? 'clock'} size={24} />
      <span>{leftOf(one)}</span>
    </button>
  ))

  const empty = !!now && all.length === 0 && !running && (
    <span className="franja-empty">Nada pendiente</span>
  )

  return (
    <nav className={column ? 'ahora' : 'hoja-ahora'} aria-label="Qué puedes hacer ahora">
      {column ? (
        <>
          {clocks}
          {buttons}
          {empty}
        </>
      ) : (
        <>
          {(running || empty) && (
            <div className="hoja-marcha">
              {clocks}
              {empty}
            </div>
          )}
          {buttons.length > 0 && <div className="hoja-botones">{buttons}</div>}
        </>
      )}
    </nav>
  )
}
