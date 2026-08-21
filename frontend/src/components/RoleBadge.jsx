import { useEffect, useRef } from 'react'
import { drawRoleBadge } from '../render/automata'

/**
 * La chapa de función de un chasis, fuera del mapa.
 *
 * **La misma función de dibujo que el mapa**, y ahí está el punto: la chapa que el jugador ve
 * encima de un taller solo sirve si puede descifrarla, y el sitio donde se descifra es la leyenda
 * del panel de ayuda. Si fueran dos dibujos, tarde o temprano dejarían de ser el mismo.
 */
export default function RoleBadge({ role, size = 26 }) {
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
    // Un pelo de margen: la chapa proyecta sombra abajo-derecha y sin sitio se recorta.
    drawRoleBadge(ctx, size * 0.47, size * 0.46, size * 0.44, role)
  }, [role, size])

  return (
    <canvas
      ref={ref}
      style={{ display: 'block', width: size, height: size, flex: '0 0 auto' }}
      aria-hidden="true"
    />
  )
}
