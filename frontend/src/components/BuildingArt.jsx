import { useEffect, useRef } from 'react'
import { drawBuilding } from '../render/buildings'

/**
 * El arte de un edificio, fuera del mapa.
 *
 * Dibuja **el mismo edificio que el mapa**, con las mismas funciones. Antes las tarjetas y
 * los paneles usaban los SVG de `game/sprites.js` y el mapa dibujaba otra cosa, así que la
 * misma placa solar tenía dos aspectos según dónde la mirases - que es peor que tener un
 * aspecto mediocre.
 *
 * Cuando exista el arte definitivo en `public/sprites/`, este componente es el sitio donde
 * preferirlo, igual que hace `Sprite`.
 */
export default function BuildingArt({ kind, size = 46, level = 1, stopped = false }) {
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
    // El edificio se dibuja en la celda (0,0) con la base al 80 % de su alto, así que a
    // tamaño de ficha queda centrado con un poco de aire por arriba.
    drawBuilding(ctx, { kind, x: 0, y: 0, tile: size, level, stopped, ratio: null })
  }, [kind, size, level, stopped])

  return (
    <canvas
      ref={ref}
      style={{ display: 'block', width: size, height: size }}
      aria-hidden="true"
    />
  )
}
