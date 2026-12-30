import { useEffect } from 'react'
import HelpPanel from './HelpPanel'
import { useEscape } from '../hooks/useEscape'

/**
 * El menú de ☰ en escritorio: la ayuda en una chapa pequeña, encima de su botón (ver
 * `BarraAcciones`). No le quita sitio a nada: flota sobre el mapa.
 *
 * Se cierra con ☰, con Escape y con un clic fuera. Solo está montado mientras está abierto, así que
 * su Escape queda encima del de `GamePage` y no suelta de paso la celda elegida. En el móvil la ayuda
 * sigue en `SidePanel`.
 */
export default function MenuAyuda({ error, onClose, ...ayuda }) {
  useEscape(onClose)

  useEffect(() => {
    // En captura: el clic de fuera cuenta aunque quien lo reciba lo pare.
    const onDown = (e) => { if (!e.target.closest?.('.barra-menu-ancla')) onClose() }
    document.addEventListener('pointerdown', onDown, true)
    return () => document.removeEventListener('pointerdown', onDown, true)
  }, [onClose])

  return (
    <div className="plate riveted menu-ayuda">
      {error && <p className="console-error">{error}</p>}
      <div className="well menu-ayuda-cuerpo">
        <HelpPanel {...ayuda} />
      </div>
    </div>
  )
}
