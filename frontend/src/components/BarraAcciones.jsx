import { useEffect, useRef, useState } from 'react'
import { formatLeft } from '../game/clock'
import { automatasLibres, primerRegreso } from '../game/muralla/libres'
import { VENTANAS } from '../hooks/useIntro'
import { useApaisado, useNarrow } from '../hooks/useNarrow'
import Glyph from './Glyph'
import ResourceIcon from './ResourceIcon'

// Con el foco aquí, un número es algo que se escribe.
const CAMPOS = 'input, textarea, select, [contenteditable="true"]'

/**
 * **La barra de abajo**: Máquinas, Construir, Saqueo y ☰, siempre en el mismo sitio (#831). En el móvil, además,
 * ▦ (el sector en pequeño); en escritorio se quitó (#842).
 *
 * «Máquinas» abre lo que antes era «Construir»: el tirador con sus mejoras y cada máquina con sus
 * módulos (`bandeja`). Conquistar se hace pulsando una celda del mapa. `menu` es el de ☰
 * (`MenuAyuda`), encima del suyo. Con todas las máquinas averiadas, la barra dice cuánto falta.
 *
 * «Máquinas» lleva una moneda cuando hay una mejora nueva a tu alcance (`game/mejoras.js`).
 *
 * «Construir» abre el menú de lo que se levanta en tus celdas (§24).
 *
 * Las teclas 1, 2 y 3 pulsan «Máquinas», «Construir» y «Saqueo».
 */
export default function BarraAcciones({
  player, machinesOpen, buildOpen, mejoraNueva, helpOpen, onMachines, onBuild, onLoot, onWorld, onHelp, bandeja, menu,
}) {
  const repair = automatasLibres(player) === 0 ? primerRegreso(player) : null
  const pendientes = (player?.modulos_guardados ?? []).length
  const estrecho = useNarrow()
  const apaisado = useApaisado()
  // La cuenta atrás corre sola entre sincronizaciones.
  const [, setTick] = useState(0)
  useEffect(() => {
    if (repair == null) return undefined
    const timer = setInterval(() => setTick((tick) => tick + 1), 1000)
    return () => clearInterval(timer)
  }, [repair == null])

  // Se pulsa el propio botón. Ni con una ventana delante ni con el foco del tutorial puesto.
  const keyed = useRef({})
  useEffect(() => {
    const onKey = (e) => {
      if (e.defaultPrevented || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return
      const button = keyed.current[e.key]
      if (!button || e.target?.closest?.(CAMPOS)) return
      if (document.querySelector(`${VENTANAS}, .coach-mask`)) return
      e.preventDefault()
      button.click()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  const keyRef = (key) => (node) => { keyed.current[key] = node }

  return (
    <div className="barra">
      {repair != null && repair > 0 && (
        <div className="barra-relojes">
          <span className="franja-item is-running" role="status" title="Todas tus máquinas están averiadas">
            <Glyph name="maquinas" size={16} />
            <span>Averiadas · {formatLeft(repair)}</span>
          </span>
        </div>
      )}
      {bandeja}
      <nav className="plate barra-botones" aria-label="Qué puedes hacer">
        <button
          ref={keyRef('1')}
          type="button"
          className={`franja-item${machinesOpen ? ' is-on' : ''}`}
          title={pendientes > 0 ? `Máquinas (1) · ${pendientes} por montar` : 'Máquinas (1)'}
          onClick={onMachines}
          aria-expanded={machinesOpen}
          // El asidero del tutorial. Ver `game/tutorial.js`.
          data-coach="tab-machines"
        >
          <Glyph name="maquinas" size={18} />
          <b>Máquinas{pendientes > 0 ? ` · ${pendientes}` : ''}</b>
          {mejoraNueva && <ResourceIcon resource="money" size={14} title="Mejora a tu alcance" />}
        </button>
        <button
          ref={keyRef('2')}
          type="button"
          className={`franja-item${buildOpen ? ' is-on' : ''}`}
          title="Construir (2)"
          onClick={onBuild}
          aria-expanded={buildOpen}
          data-coach="tab-build"
        >
          <Glyph name="build" size={18} />
          <b>Construir</b>
        </button>
        <button
          ref={keyRef('3')}
          type="button"
          className="franja-item"
          title="Saqueo (3)"
          onClick={onLoot}
          data-coach="loot"
        >
          <Glyph name="chest" size={18} />
          <b>Saqueo</b>
        </button>
        {(estrecho || apaisado) && (
          <button
            type="button"
            className="franja-item barra-icono"
            onClick={onWorld}
            title="El sector entero, en pequeño"
            aria-label="El sector"
          >
            ▦
          </button>
        )}
        <div className="barra-menu-ancla">
          <button
            type="button"
            className={`franja-item barra-icono${helpOpen ? ' is-on' : ''}`}
            onClick={onHelp}
            title="Ayuda"
            aria-label="Ayuda"
            aria-expanded={helpOpen}
          >
            <Glyph name="menu" size={20} />
          </button>
          {menu}
        </div>
      </nav>
    </div>
  )
}
