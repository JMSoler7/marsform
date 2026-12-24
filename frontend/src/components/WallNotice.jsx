import { useEffect, useState } from 'react'
import { useNewsBusy } from './News'

/** Lo que ya se ha leído se apunta en este navegador, por planeta (su semilla). */
function wasRead(key) {
  try {
    return localStorage.getItem(key) !== null
  } catch {
    return false
  }
}

function setRead(key, read) {
  try {
    if (read) localStorage.setItem(key, '1')
    else localStorage.removeItem(key)
  } catch {
    // Sin almacenamiento, el aviso vuelve a salir al recargar.
  }
}

/**
 * «Las personas ya pueden salir de la muralla.»
 *
 * Sale una vez, al cruzar el umbral que trae `sale_de_la_muralla`, también si se cruzó sin el
 * jugador delante. Qué umbral es y si está cruzado lo dice el servidor. Si deja de estarlo (una
 * partida reiniciada), se olvida que se leyó.
 */
export default function WallNotice({ planet, seed, waiting }) {
  const busy = useNewsBusy()
  const [closed, setClosed] = useState(null)
  const goal = planet?.metas.find((one) => one.sale_de_la_muralla)
  const key = `marsform.salida_de_la_muralla.${seed}`
  const pending = goal && !goal.conseguido

  useEffect(() => {
    if (!pending) return
    setRead(key, false)
    setClosed(null)
  }, [pending, key])

  if (!goal?.conseguido || waiting || busy || closed === key || wasRead(key)) return null

  const close = () => {
    setRead(key, true)
    setClosed(key)
  }

  return (
    <div className="notice-scrim" role="presentation">
      <div className="notice-card riveted" role="dialog" aria-label={goal.name}>
        <span className="notice-eyebrow">{goal.name}</span>
        <h2 className="news-title">Las personas ya pueden salir de la muralla</h2>
        <p className="note">
          Marte tiene oxígeno y presión suficientes para respirar fuera.
        </p>
        <button type="button" className="btn btn-go btn-block" onClick={close} autoFocus>
          Entendido
        </button>
      </div>
    </div>
  )
}
