import { useEffect, useState } from 'react'
import { formatLeft } from '../game/clock'

/** Lo que dice cada opción: el verbo, y el detalle que en estrecho se calla. */
export function textOf(option) {
  const more = option.cuantas > 1 ? ` y ${option.cuantas - 1} más` : ''
  const cells = option.cuantas > 1 ? `${option.cuantas} celdas` : `(${option.x}, ${option.y})`
  switch (option.tipo) {
    case 'construir': return ['Construir', `${option.nombre}${more}`]
    case 'subir': return ['Subir de nivel', `${option.nombre}${more}`]
    case 'conquistar': return ['Conquistar', cells]
    case 'reconocer': return ['Reconocer', cells]
    case 'almacen': return [
      'Almacén lleno', option.reservas.map((name) => name.toLowerCase()).join(', '),
    ]
    default: return [option.tipo, '']
  }
}

/** Lo que puede estar en marcha, con su artículo para cuando va dentro de una frase. */
const UPCOMING = {
  obra: ['una', 'obra'],
  conquista: ['una', 'conquista'],
  explorador: ['un', 'explorador'],
}

/** Lo que está en marcha, en pocas palabras. */
function runningText(one) {
  if (one.tipo === 'expedicion') return `expedición a ${one.nombre}`
  return `${UPCOMING[one.tipo][1]} en (${one.x}, ${one.y})`
}

/**
 * **La franja de abajo: qué se puede hacer ahora** (`docs/diseno.md` §9).
 *
 * La lista la decide el servidor (`motor.ahora`) y viaja con el jugador. Cada entrada se pulsa y
 * lleva a donde se hace (`onGo`). Si hay algo en marcha, dice siempre cuánto le queda a lo primero
 * que va a acabar: como una entrada aparte detrás de las opciones, o en una frase si no hay ninguna.
 * La expedición en camino (`player.expedicion`) sale siempre, acabe antes o después que lo demás.
 *
 * Recibe `player` por props para que `mapcheck` la monte sin servidor. Va dentro de `.hud-left`,
 * pegada abajo; `beside` la aparta de la ficha de la celda en pantallas anchas.
 */
export default function FranjaAhora({ player, onGo, beside = false }) {
  const now = player?.ahora
  const options = now?.opciones ?? []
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
  // Sin nada que hacer, lo primero que acaba se dice en una frase y el resto va detrás.
  const first = options.length === 0 ? going[0] : null

  return (
    <nav className={`plate franja${beside ? ' is-beside' : ''}`} aria-label="Qué puedes hacer ahora">
      <span className="franja-title">Ahora</span>
      {options.map((option) => {
        const [verb, detail] = textOf(option)
        return (
          <button
            key={option.tipo}
            type="button"
            className={`franja-item${option.tipo === 'almacen' ? ' is-full' : ''}`}
            title={`${verb}: ${detail}`}
            onClick={() => onGo?.(option)}
          >
            <b>{verb}</b>
            <span className="franja-detail">{detail}</span>
          </button>
        )
      })}
      {first && (
        <button type="button" className="franja-item" onClick={() => onGo?.(first)}>
          <b>Nada que hacer todavía</b>
          <span>
            {first.tipo === 'expedicion'
              ? `Lo próximo, la expedición a ${first.nombre}, llega en ${leftOf(first)}`
              : `Lo próximo, ${UPCOMING[first.tipo].join(' ')} en (${first.x}, ${first.y}), acaba en ${leftOf(first)}`}
          </span>
        </button>
      )}
      {going.slice(first ? 1 : 0).map((one) => (
        <button
          key={one.tipo}
          type="button"
          className="franja-item is-running"
          title={`En marcha: ${runningText(one)}`}
          onClick={() => onGo?.(one)}
        >
          <b>En marcha</b>
          <span className="franja-detail">{runningText(one)}</span>
          <span>· {leftOf(one)}</span>
        </button>
      ))}
      {options.length === 0 && !running && (
        <span className="franja-empty">Nada que hacer ahora, y no hay nada en marcha.</span>
      )}
    </nav>
  )
}
