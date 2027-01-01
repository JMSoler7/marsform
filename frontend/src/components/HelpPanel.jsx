import { useEffect, useRef, useState } from 'react'
import Glyph from './Glyph'
import { setDebugShown, useDebugShown } from '../game/debug'
import { setMapa3d, useMapa3d } from '../game/mapa3d/preferencia'
import { setRapida, useRapida } from '../game/rapida'

export default function HelpPanel({
  config, player, onOnFoot, onReset, onNews, onTutorial, onLogout, busy,
}) {
  const debugShown = useDebugShown()
  const mapa3d = useMapa3d()
  const rapida = useRapida()

  return (
    <div>
      <div className="help-tools">
        {onTutorial && (
          <button type="button" className="btn" onClick={onTutorial} disabled={busy}>Tutorial</button>
        )}
        {/* `onNews` es `null` mientras no haya novedades que releer. */}
        {onNews && <button type="button" className="btn" onClick={onNews}>Novedades</button>}
        {onLogout && (
          <button type="button" className="btn" onClick={onLogout}>
            <Glyph name="exit" size={13} />
            Salir
          </button>
        )}
      </div>

      {/* Para probar: las dos formas de conquistar (§21), el mapa en 3D o en 2D y ganar sin jugar. */}
      {player && (
        <div className="help-tools is-pruebas" role="group" aria-label="Pruebas">
          <button
            type="button"
            role="switch"
            aria-checked={!!player.conquistas_a_pie}
            className="btn help-switch"
            disabled={busy}
            onClick={() => onOnFoot(!player.conquistas_a_pie)}
          >
            <span>Conquistas a pie</span>
            <i className="help-knob" aria-hidden="true" />
          </button>
          <button
            type="button"
            role="switch"
            aria-checked={mapa3d}
            className="btn help-switch"
            onClick={() => setMapa3d(!mapa3d)}
          >
            <span>Mapa en 3D</span>
            <i className="help-knob" aria-hidden="true" />
          </button>
          {config?.debug?.rapida && (
            <button
              type="button"
              role="switch"
              aria-checked={rapida}
              className="btn help-switch"
              onClick={() => setRapida(!rapida)}
            >
              <span>Conquista rápida</span>
              <i className="help-knob" aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      {/* Solo donde el servidor concede las herramientas: en los demás no habría nada que enseñar. */}
      {config?.debug?.tools && (
        <div className="help-tools">
          <button
            type="button"
            role="switch"
            aria-checked={debugShown}
            className="btn help-switch"
            onClick={() => setDebugShown(!debugShown)}
          >
            <span>Botones de depuración</span>
            <i className="help-knob" aria-hidden="true" />
          </button>
        </div>
      )}

      {onReset && <ResetButton onReset={onReset} busy={busy} />}
    </div>
  )
}

/**
 * El botón de reiniciar, en dos pulsaciones.
 *
 * Es la única acción del juego que destruye lo que el jugador ha hecho, y no hay deshacer ni
 * copia: un clic accidental le cuesta la partida. Así que se arma primero y se dispara después, y
 * el botón **cambia de texto y de color** entre los dos estados — «Empezar de nuevo» es una
 * opción, «Sí: borrar la colonia» es una frase que nadie pulsa sin querer.
 *
 * Dos detalles que lo hacen seguro de verdad:
 *
 * 1. **Se desarma solo.** A los cinco segundos vuelve a su sitio. Un botón que se queda armado es
 *    una trampa esperando el siguiente clic distraído, y el temporizador se limpia al desmontar
 *    para no tocar un componente que ya no está.
 * 2. **Y se puede cancelar.** Armado sale un «déjalo» al lado: si el segundo paso es el único
 *    camino de salida, la confirmación deja de ser una pregunta.
 *
 * `window.confirm` habría sido una línea, pero es un diálogo del navegador encima de un juego de
 * chapa remachada: rompe la ilusión justo en el momento en que hay que leer con atención.
 */
const ARMED_MS = 5000

function ResetButton({ onReset, busy }) {
  const [armed, setArmed] = useState(false)
  const timer = useRef(null)

  useEffect(() => {
    if (!armed) return undefined
    timer.current = setTimeout(() => setArmed(false), ARMED_MS)
    return () => clearTimeout(timer.current)
  }, [armed])

  if (!armed) {
    return (
      <button
        type="button"
        className="btn btn-block"
        disabled={busy}
        onClick={() => setArmed(true)}
      >
        <Glyph name="build" size={13} />
        Empezar de nuevo
      </button>
    )
  }

  return (
    <div className="reset-confirm">
      <p className="note">Se pierde la colonia entera. Tu cuenta se queda.</p>
      <button
        type="button"
        className="btn btn-danger btn-block"
        disabled={busy}
        onClick={() => { setArmed(false); onReset() }}
      >
        Sí: borrar la colonia
      </button>
      <button type="button" className="btn btn-ghost" onClick={() => setArmed(false)}>
        Déjalo
      </button>
    </div>
  )
}
