import { useRef, useState } from 'react'
import AutomatonArt from './AutomatonArt'
import Glyph from './Glyph'
import { formatLeft } from '../game/clock'
import { cuadrilla, ESCOLTA } from '../game/incursion/escolta'
import { automatasLibres, primerRegreso } from '../game/muralla/libres'
import { biomeOfCell } from '../render/terrain'
import { useIntro } from '../hooks/useIntro'

const PISTAS = {
  gigante: 'Algo enorme respira',
  hielo: 'Huele a hielo',
  deposito: 'Asoma una veta',
}
const TERRENOS = { dune: 'Dunas', basalt: 'Basalto', ice: 'Escarcha', oxide: 'Óxido' }

/** `{clave: n}` en «Basalto 4 · Dunas 2». */
const cuantos = (cuenta, nombre) => Object.entries(cuenta)
  .sort((a, b) => b[1] - a[1])
  .map(([clave, n]) => `${nombre(clave)} ${n}`)
  .join(' · ')

/**
 * La ficha de un nido (`docs/diseno.md` §19): qué despeja, su nivel, la pista, con quién se entra y
 * «Entrar». Con una vigía cerca, además, qué hay dentro.
 */
export default function NidoPanel({ nido, player, config, busy, onEnter, conConquista }) {
  const entrar = useRef(null)
  // Con la celda a la vista, Intro es de «Conquistar».
  const nada = useRef(null)
  useIntro(conConquista ? nada : entrar)
  const { lider, libres } = cuadrilla(player)
  // Los elegidos, por su sitio entre los libres. Sin tocar nada, los primeros.
  const [elegidos, setElegidos] = useState(null)
  const escolta = (elegidos ?? [...Array(ESCOLTA).keys()]).filter((i) => i < libres.length)
  const alterna = (i) => setElegidos(escolta.includes(i)
    ? escolta.filter((one) => one !== i)
    : [...escolta, i].slice(-ESCOLTA))
  const abierta = (player?.incursiones ?? []).length > 0
  const regreso = !lider && automatasLibres(player) === 0 ? primerRegreso(player) : null
  const { detalle } = nido
  const terrenos = {}
  if (detalle && config?.origin) {
    for (const [x, y] of nido.celdas) {
      const uno = biomeOfCell(x, y, config.origin)
      if (uno) terrenos[uno] = (terrenos[uno] ?? 0) + 1
    }
  }
  const deposito = (clave) => (
    config?.yacimientos?.clases?.find((one) => one.key === clave)?.name ?? clave)

  return (
    <div className="card nido-ficha">
      <p className="card-title">Nido · nivel {nido.nivel}</p>
      <p className="nido-despeja">
        Despeja {nido.despeja} {nido.despeja === 1 ? 'celda' : 'celdas'}
      </p>
      {PISTAS[nido.pista] && <p className="note">{PISTAS[nido.pista]}</p>}
      {detalle && (
        <ul className="list nido-detalle" aria-label="Lo que ve la vigía">
          {Object.keys(terrenos).length > 0 && <li>{cuantos(terrenos, (k) => TERRENOS[k])}</li>}
          {Object.keys(detalle.depositos).length > 0 && <li>{cuantos(detalle.depositos, deposito)}</li>}
          {detalle.gigantes > 0 && <li>Gigantes {detalle.gigantes}</li>}
          {detalle.nidos > 0 && <li>Madrigueras {detalle.nidos}</li>}
        </ul>
      )}
      {nido.sellados.length > 0 && (
        <p className="note">Túneles sellados {nido.sellados.length} de {nido.tuneles}</p>
      )}
      {lider && (
        <div className="nido-escolta" role="group" aria-label="Con quién entras">
          <span className="nido-automata is-lider" title={`${lider.type.name}, tú`}>
            <AutomatonArt size={34} level={lider.level} chasis={lider.type.key} />
            <b>Tú</b>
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
      )}
      <button
        ref={entrar}
        type="button"
        className="btn btn-go btn-block"
        disabled={busy || (!lider && !abierta)}
        onClick={() => onEnter(nido, elegidos && escolta.map((i) => libres[i].id))}
      >
        {regreso != null ? (
          <>
            <Glyph name="maquinas" size={14} />
            <span className="btn-tiempo">{formatLeft(regreso)}</span>
          </>
        ) : lider || abierta ? 'Entrar' : 'Trípode ocupado'}
      </button>
    </div>
  )
}
