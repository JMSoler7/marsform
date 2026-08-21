import { useEffect, useRef } from 'react'
import { drawAutomaton } from '../render/automata'

/**
 * El autómata, fuera del tablero.
 *
 * Dibuja **la misma máquina que la arena**, con la misma función. En la ficha del parque hace
 * falta el chasis y no su taller: `BuildingArt` con la clave `raso` pinta el taller con el
 * autómata dentro, que es lo que hay en el mapa, pero aquí lo que se elige es *qué* mandas.
 */
export default function AutomatonArt({ size = 34, level = 1, role = 'shooter' }) {
  const ref = useRef(null)

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    canvas.width = Math.round(size * dpr)
    canvas.height = Math.round(size * dpr)
    const ctx = canvas.getContext('2d')
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, size, size)
    // El chasis llena la ficha: en el tablero comparte la casilla con el suelo y la plataforma,
    // así que a 32 px quedaba una máquina de nueve píxeles. Aquí se dibuja a celda grande y se
    // recentra, sin plataforma - los números ya están en la ficha.
    const cell = size * 2.1
    ctx.translate(-cell * 0.5 + size * 0.5, -cell * 0.74 + size * 0.9)
    drawAutomaton(ctx, 0.5, 0.5, cell, { level, role, facing: 1, dug: false })
  }, [size, level, role])

  return (
    <canvas
      ref={ref}
      style={{ display: 'block', width: size, height: size }}
      aria-hidden="true"
    />
  )
}
