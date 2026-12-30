import { useEffect, useRef } from 'react'

import { yacimiento } from '../game/terrain'
import { drawAfloramiento } from '../render/yacimiento'

const LADO = 40

/**
 * El yacimiento de la celda elegida, en su ficha. Sin yacimiento no ocupa sitio. Con `soloIcono`,
 * sin palabra: el nombre queda al pasar el ratón.
 */
export default function Yacimiento({ cell, config, seed, soloIcono = false }) {
  const clase = yacimiento(cell.x, cell.y, config, seed)
  const canvasRef = useRef(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    canvas.width = LADO * dpr
    canvas.height = LADO * dpr
    const ctx = canvas.getContext('2d')
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    // La misma marca que en el mapa, a la escala de una celda de 110 píxeles.
    drawAfloramiento(ctx, LADO / 2, LADO * 0.65, 110, clase)
  }, [clase])

  if (!clase) return null
  const nombre = config.yacimientos.clases.find((c) => c.key === clase)?.name ?? clase

  return (
    <div
      className="yacimiento"
      {...(soloIcono && { role: 'img', 'aria-label': nombre, title: nombre })}
    >
      <canvas ref={canvasRef} style={{ width: 28, height: 28 }} />
      {!soloIcono && <span>{nombre}</span>}
    </div>
  )
}
