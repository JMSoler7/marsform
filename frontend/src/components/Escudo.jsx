import { useEffect, useRef } from 'react'

// Cuánto tiene que estar todo quieto para que se quite.
const CALMA_MS = 600
// Las teclas de la batalla que en el mapa harían algo.
const TECLAS = [' ', 'Enter', 'Escape', 'p', 'P']

/**
 * Al ganar una celda se vuelve solo al mapa, quizá con el jugador aún disparando o pulsando
 * Espacio: nada de eso debe pulsar algo aquí. Tapa la pantalla y se traga esas teclas hasta que
 * pasa un momento sin ninguna pulsación.
 */
export default function Escudo({ onEnd }) {
  const acaba = useRef(onEnd)
  acaba.current = onEnd
  const sigue = useRef(() => {})

  useEffect(() => {
    let reloj = null
    sigue.current = () => {
      clearTimeout(reloj)
      reloj = setTimeout(() => acaba.current(), CALMA_MS)
    }
    const traga = (e) => {
      if (!TECLAS.includes(e.key)) return
      e.preventDefault()
      e.stopImmediatePropagation()
      sigue.current()
    }
    sigue.current()
    window.addEventListener('keydown', traga, true)
    window.addEventListener('keyup', traga, true)
    return () => {
      clearTimeout(reloj)
      window.removeEventListener('keydown', traga, true)
      window.removeEventListener('keyup', traga, true)
    }
  }, [])

  return (
    <div
      className="escudo" aria-hidden="true"
      onPointerDown={() => sigue.current()} onContextMenu={(e) => e.preventDefault()}
    />
  )
}
