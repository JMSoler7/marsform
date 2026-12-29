import { useEffect, useRef } from 'react'
import { drawBuilding, drawRetrato } from '../render/buildings'
import { piezasListas } from '../render/piezas3d'

/**
 * El arte de un edificio, fuera del mapa.
 *
 * Es **el mismo dibujo que el del mapa**: la imagen sacada del 3D, sin su suelo y llenando la ficha.
 * El Núcleo, que no es del catálogo, se dibuja como en su celda.
 */
export default function BuildingArt({ kind, size = 46 }) {
  const ref = useRef(null)

  useEffect(() => {
    let vivo = true
    piezasListas.then(() => {
      const canvas = ref.current
      if (!vivo || !canvas) return
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      canvas.width = Math.round(size * dpr)
      canvas.height = Math.round(size * dpr)
      const ctx = canvas.getContext('2d')
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, size, size)
      // El Núcleo se dibuja en la celda (0,0) con la base al 80 % de su alto.
      if (kind === 'core') drawBuilding(ctx, { kind, x: 0, y: 0, tile: size })
      else drawRetrato(ctx, kind, size)
    })
    return () => { vivo = false }
  }, [kind, size])

  return (
    <canvas
      ref={ref}
      style={{ display: 'block', width: size, height: size }}
      aria-hidden="true"
    />
  )
}
