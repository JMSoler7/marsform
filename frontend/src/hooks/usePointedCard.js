import { useCallback, useEffect, useState } from 'react'

/** Lo que dura el contorno de la ficha señalada. */
const POINTED_MS = 2000

/**
 * Qué ficha del catálogo hay que señalar: `{ key, at }` o nada.
 *
 * `point(key)` la señala, y con la marca de tiempo señalar dos veces la misma vuelve a llevar a
 * ella. `point()` sin clave deja de señalar. A los dos segundos se olvida sola, así que volver a
 * abrir la sección no la encuentra.
 */
export function usePointedCard() {
  const [pointed, setPointed] = useState(null)

  useEffect(() => {
    if (!pointed) return undefined
    const timer = setTimeout(() => setPointed(null), POINTED_MS)
    return () => clearTimeout(timer)
  }, [pointed])

  const point = useCallback((key) => setPointed(key ? { key, at: Date.now() } : null), [])

  return [pointed, point]
}
