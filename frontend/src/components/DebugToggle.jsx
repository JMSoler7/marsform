import { useEffect, useState } from 'react'
import Glyph from './Glyph'
import { isInstant, onInstantChange, setInstant } from '../game/debug'

/**
 * El interruptor de obra instantánea, en la esquina del mapa.
 *
 * Aparece **solo si el servidor concede las herramientas de depuración** — `config.debug.tools`, que
 * únicamente enciende `settings/development.py`. Un interruptor que no hace nada es peor que no
 * tener interruptor, así que en producción no está.
 *
 * Y dice lo que está pasando, no lo que se puede pulsar: encendido lee «obra instantánea» en ámbar,
 * porque mientras lo esté, todo lo que el jugador vea del reloj y de las cuadrillas es mentira, y
 * eso hay que tenerlo delante.
 */
export default function DebugToggle({ config, onChange }) {
  const [on, setOn] = useState(isInstant)

  // El estado vive en el módulo, no aquí: la cabecera de las peticiones lo lee de ahí, así que
  // esto solo se sincroniza con él.
  useEffect(() => onInstantChange(setOn), [])

  if (!config?.debug?.tools) return null

  return (
    <button
      type="button"
      className={`hud-debug${on ? ' is-on' : ''}`}
      onClick={() => {
        const next = setInstant(!on)
        // Se pide el estado al momento: encender el interruptor vacía la cola de obras en el
        // servidor, y sin este refresco el mapa seguiría enseñando andamios que ya no existen.
        onChange?.(next)
      }}
      title={on
        ? 'Obra instantánea: construir y subir de nivel no tardan ni ocupan cuadrilla'
        : 'Depuración: construir al momento, sin obra y sin cuadrilla'}
    >
      <Glyph name={on ? 'fast' : 'clock'} size={12} />
      {on ? 'obra instantánea' : 'debug: obra al momento'}
    </button>
  )
}
