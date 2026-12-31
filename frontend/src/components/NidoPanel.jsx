import { useRef, useState } from 'react'
import AutomatonArt from './AutomatonArt'
import Glyph from './Glyph'
import { formatLeft } from '../game/clock'
import { NIVELES } from '../game/dificultad'
import { cuadrilla, ESCOLTA, LIDER } from '../game/incursion/escolta'
import { primerRegreso } from '../game/muralla/libres'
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
 * La ficha de un nido (`docs/diseno.md` §19): qué despeja, su dificultad, la pista, con quién se entra y
 * «Entrar». Con una vigía cerca, además, qué hay dentro. Sin quien mande, el saqueo (§20), salvo que
 * la ficha de la celda ya lo ofrezca (`conSaqueo`).
 */
export default function NidoPanel({
  nido, player, config, busy, onEnter, onLoot, conConquista, conSaqueo,
}) {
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
  const sinMando = !lider && !abierta
  // Cuándo vuelve quien puede mandar: un Trípode, o cualquiera donde no hay ninguno (`cuadrilla`).
  const soldados = player?.soldiers ?? []
  const tripodes = soldados.filter((one) => one.type?.key === LIDER)
  const mandan = tripodes.length > 0 ? tripodes : soldados
  const regreso = sinMando ? primerRegreso({ soldiers: mandan }) : null
  const averiados = mandan.reduce((total, one) => total + Number(one.averiados ?? 0), 0)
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
    <div className="card nido-ficha" data-coach="nido">
      <div className="celda-reto">
        <p className="card-title">Nido</p>
        <span className="celda-bichos">{NIVELES[nido.dificultad]}</span>
      </div>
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
      {!sinMando && (
        <button
          ref={entrar}
          type="button"
          className="btn btn-go btn-block"
          disabled={busy}
          onClick={() => onEnter(nido, elegidos && escolta.map((i) => libres[i].id))}
        >
          Entrar
        </button>
      )}
      {sinMando && !conSaqueo && (
        <>
          <button
            ref={entrar}
            type="button"
            className="btn btn-go btn-block"
            title="Intro"
            onClick={onLoot}
          >
            <Glyph name="chest" size={14} />
            Saqueo
          </button>
          {regreso != null && (
            <p className="note">
              {averiados} {averiados === 1 ? 'averiado' : 'averiados'} · {formatLeft(regreso)}
            </p>
          )}
        </>
      )}
    </div>
  )
}
