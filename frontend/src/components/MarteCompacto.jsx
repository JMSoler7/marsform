import { useLayoutEffect, useRef } from 'react'
import PlanetPanel from './PlanetPanel'
import PopulationPanel from './PopulationPanel'

/**
 * Marte en escritorio: arriba a la derecha, las cuatro barras y la gente. El próximo hito, al tocar.
 * Hasta que algo sube, solo el hito y la gente (ver `PlanetPanel`).
 * En el móvil va en `SituationColumn`.
 *
 * Publica su alto en `--marte-h`, que es lo que baja la ficha de la celda para no taparlo.
 */
export default function MarteCompacto({ player, busy, onShowSources, onPlanetWork }) {
  const ref = useRef(null)
  useLayoutEffect(() => {
    const node = ref.current
    const shell = node?.closest('.game-shell')
    if (!shell) return undefined
    const publish = () => shell.style.setProperty('--marte-h', `${node.offsetHeight}px`)
    publish()
    const observer = new ResizeObserver(publish)
    observer.observe(node)
    return () => {
      observer.disconnect()
      shell.style.removeProperty('--marte-h')
    }
  }, [])

  return (
    <aside ref={ref} className="plate marte" aria-label="Marte">
      <PlanetPanel
        compact
        planet={player?.planeta}
        player={player}
        busy={busy}
        onShowSources={onShowSources}
        onPlanetWork={onPlanetWork}
        people={(
          <PopulationPanel population={player?.poblacion} onShowSources={onShowSources} />
        )}
      />
    </aside>
  )
}
