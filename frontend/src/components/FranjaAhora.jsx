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

const UPCOMING = {
  obra: 'una obra',
  conquista: 'una conquista',
  explorador: 'un explorador',
}

/**
 * **La franja de abajo: qué se puede hacer ahora** (`docs/diseno.md` §9).
 *
 * La lista la decide el servidor (`motor.ahora`) y viaja con el jugador. Cada entrada se pulsa y
 * lleva a donde se hace (`onGo`). Sin nada que hacer, dice cuándo acaba lo próximo.
 *
 * Recibe `player` por props para que `mapcheck` la monte sin servidor. Va dentro de `.hud-left`,
 * pegada abajo; `beside` la aparta de la ficha de la celda en pantallas anchas.
 */
export default function FranjaAhora({ player, onGo, beside = false }) {
  const now = player?.ahora
  const options = now?.opciones ?? []
  const upcoming = now?.proximo
  const waiting = options.length === 0 && !!upcoming

  // La cuenta atrás corre sola entre sincronizaciones.
  const [, setTick] = useState(0)
  useEffect(() => {
    if (!waiting) return undefined
    const timer = setInterval(() => setTick((tick) => tick + 1), 1000)
    return () => clearInterval(timer)
  }, [waiting])

  if (!now) return null
  const since = player._syncedAt ? (Date.now() - player._syncedAt) / 1000 : 0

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
      {options.length === 0 && (upcoming ? (
        <button type="button" className="franja-item" onClick={() => onGo?.(upcoming)}>
          <b>Nada que hacer todavía</b>
          <span>
            Lo próximo, {UPCOMING[upcoming.tipo]} en ({upcoming.x}, {upcoming.y}), acaba en{' '}
            {formatLeft(upcoming.segundos - since)}
          </span>
        </button>
      ) : (
        <span className="franja-empty">Nada que hacer ahora, y no hay nada en marcha.</span>
      ))}
    </nav>
  )
}
