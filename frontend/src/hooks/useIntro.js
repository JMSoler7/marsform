import { useEffect } from 'react'

// Con el foco aquí, Intro ya significa otra cosa.
const CON_FOCO = 'button, a[href], input, textarea, select, summary, [contenteditable="true"]'
// Las pantallas que tapan lo de debajo: la partida, la entrada del saqueo, los avisos a toda pantalla
// y el sector.
export const VENTANAS = '.muralla, .saqueo-entrada, .notice-scrim, .world-shell'

/**
 * Intro pulsa el botón de `ref` sin tener que enfocarlo. No hace nada con el foco en otro botón o
 * en un campo, ni con otra ventana encima, ni con la tecla mantenida. Apagado, el clic no llega.
 */
export function useIntro(ref) {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Enter' || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return
      const foco = e.target?.closest?.(CON_FOCO)
      if (e.repeat) {
        // Si no, el navegador repite el clic del botón que tenga el foco.
        if (foco?.matches('button')) e.preventDefault()
        return
      }
      const boton = ref.current
      // Con el foco en el propio botón, el clic ya lo da el navegador.
      if (!boton || foco) return
      // La partida está por encima de todo: a sus botones no los tapa nada.
      const tapado = !boton.closest('.muralla') && document.querySelector(VENTANAS)
      if (tapado) return
      e.preventDefault()
      boton.click()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [ref])
}
