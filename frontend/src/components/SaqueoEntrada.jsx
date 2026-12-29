import { useEffect, useState } from 'react'
import api from '../api/client'
import { cuadrillaDeSaqueo, ESCOLTA } from '../game/incursion/escolta'
import { useEscape } from '../hooks/useEscape'
import { formatAmount, resourceMeta } from '../game/resources'
import AutomatonArt from './AutomatonArt'
import './Muralla.css'
import './Saqueo.css'

/**
 * La entrada del saqueo (`docs/diseno.md` §20): tres destinos y con quién se sale. No cuesta nada.
 * `onGo(destino, escolta)`: el índice del destino y los `id` de la escolta, o `null` si no se ha
 * tocado.
 */
export default function SaqueoEntrada({ player, onGo, onClose }) {
  const { lider, libres } = cuadrillaDeSaqueo(player)
  // Los elegidos, por su sitio entre los libres. Sin tocar nada, los primeros.
  const [elegidos, setElegidos] = useState(null)
  const escolta = (elegidos ?? [...Array(ESCOLTA).keys()]).filter((i) => i < libres.length)
  const ids = escolta.map((i) => libres[i].id)
  const [oferta, setOferta] = useState(null)
  const [error, setError] = useState(null)
  useEscape(onClose)

  // El nivel sale de quién entra: se pregunta otra vez al cambiar la escolta.
  useEffect(() => {
    let vale = true
    api.get('/marsform/saqueo/', { params: { escolta: ids.join(',') } })
      .then((res) => { if (vale) setOferta(res.data) })
      .catch((e) => { if (vale) setError(e.response?.data?.error || 'No se ha podido ver los destinos') })
    return () => { vale = false }
  }, [ids.join(',')])

  const alterna = (i) => setElegidos(escolta.includes(i)
    ? escolta.filter((one) => one !== i)
    : [...escolta, i].slice(-ESCOLTA))

  return (
    <div className="muralla saqueo-entrada" role="dialog" aria-label="Saqueo">
      <div className="saqueo-hoja">
        <header>
          <h2>Saqueo</h2>
          <button type="button" className="btn" title="Esc" onClick={onClose}>Volver al mapa</button>
        </header>
        {error && <p className="alarm">{error}</p>}
        <ul className="saqueo-destinos">
          {oferta?.destinos.map((one, i) => (
            <li key={`${one.recurso}-${one.tipo}`} className={one.arriba ? 'is-arriba' : undefined}>
              <h3>{one.nombre}</h3>
              <p className={`saqueo-trae ${one.recurso}`}>
                {one.recurso === 'monedas' ? 'Monedas' : resourceMeta(one.recurso).label}
              </p>
              <p className="saqueo-cuanto">
                {one.recurso !== 'monedas' && <b>{formatAmount(one.material)} t</b>}
                <b>{formatAmount(one.monedas)} monedas</b>
              </p>
              <p>{one.lema}</p>
              <p className="saqueo-nivel">Nivel {one.nivel}{one.arriba && ' · peligroso'}</p>
              <button type="button" className="btn btn-go" onClick={() => onGo(i, elegidos && ids)}>
                Salir
              </button>
            </li>
          ))}
        </ul>
        <div className="saqueo-escolta" role="group" aria-label="Con quién sales">
          <span className="nido-automata is-lider" title="Trípode, tú">
            <AutomatonArt size={34} level={lider?.level ?? 1} chasis="raso" />
            <b>{lider ? 'Tú' : 'De repuesto'}</b>
          </span>
          {libres.map((one, i) => (
            <button
              key={`${one.id}-${i}`}
              type="button"
              className={`nido-automata${escolta.includes(i) ? ' is-on' : ''}`}
              aria-pressed={escolta.includes(i)}
              title={one.type.name}
              aria-label={one.type.name}
              onClick={() => alterna(i)}
            >
              <AutomatonArt size={34} level={one.level} chasis={one.type.key} />
              <b>Nv {one.level}</b>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
