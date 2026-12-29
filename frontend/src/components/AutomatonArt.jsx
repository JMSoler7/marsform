import { useEffect, useRef } from 'react'
import { CHASIS_DE, drawIcono } from '../render/automata'
import { piezasListas } from '../render/piezas3d'

/**
 * El icono de un autómata: la misma máquina que el mapa, sobre una chapa.
 *
 * Se pide por `role` (lo que manda el servidor) o por `chasis` (lo que usa la batalla).
 */
export default function AutomatonArt({ size = 34, level = 1, role = 'shooter', chasis }) {
  const ref = useRef(null)
  const cual = chasis ?? CHASIS_DE[role] ?? 'raso'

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
      drawIcono(ctx, size, cual, level)
    })
    return () => { vivo = false }
  }, [size, level, cual])

  return (
    <canvas
      ref={ref}
      style={{ display: 'block', width: size, height: size }}
      aria-hidden="true"
    />
  )
}
