import { useState } from 'react'

/** Dónde se recuerda, en este navegador, si «Ahora» se dejó desplegada en el móvil. */
const CLAVE = 'marsform.ahora.abierta'

function recordada() {
  try {
    return window.localStorage.getItem(CLAVE) === '1'
  } catch {
    return false
  }
}

/**
 * Si «Ahora» está desplegada en el móvil. Empieza plegada o como se dejó.
 *
 * Devuelve `[abierta, apartar, elegir]`: `elegir` es lo que hace el jugador y se recuerda; `apartar`
 * lo usa el juego para quitarla de en medio un momento, sin tocar lo recordado.
 */
export function useAhora(inicial) {
  const [open, setOpen] = useState(() => inicial || recordada())
  const choose = (next) => {
    setOpen(next)
    try {
      window.localStorage.setItem(CLAVE, next ? '1' : '0')
    } catch {
      // Sin almacenamiento (modo privado): se olvida al recargar, y ya.
    }
  }
  return [open, setOpen, choose]
}
