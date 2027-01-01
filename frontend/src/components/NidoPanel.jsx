import { useRef, useState } from 'react'
import AutomatonArt from './AutomatonArt'
import { Nivel, Premio, PremioMejora } from './CeldaMuralla'
import { Soldado } from './Combate'
import Glyph from './Glyph'
import ResourceIcon from './ResourceIcon'
import { formatLeft } from '../game/clock'
import { cuadrilla, ESCOLTA } from '../game/incursion/escolta'
import { primerRegreso } from '../game/muralla/libres'
import { formatAmount, resourceMeta } from '../game/resources'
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
 * «Entrar». Con una vigía cerca, además, qué hay dentro. Sin ninguna máquina libre, el saqueo (§20),
 * salvo que la ficha de la celda ya lo ofrezca (`conSaqueo`).
 */
export default function NidoPanel({
  nido, player, config, busy, onEnter, onLoot, conConquista, conSaqueo,
}) {
  const entrar = useRef(null)
  // Con la celda a la vista, Intro es de «Conquistar».
  const nada = useRef(null)
  useIntro(conConquista ? nada : entrar)
  const libres = cuadrilla(player)
  // Los elegidos, por su sitio entre los libres. Sin tocar nada, los primeros.
  const [elegidos, setElegidos] = useState(null)
  const escolta = (elegidos ?? [...Array(ESCOLTA).keys()]).filter((i) => i < libres.length)
  const alterna = (i) => setElegidos(escolta.includes(i)
    ? escolta.filter((one) => one !== i)
    : [...escolta, i].slice(-ESCOLTA))
  const abierta = (player?.incursiones ?? []).length > 0
  const sinNadie = libres.length === 0 && !abierta
  // Con una incursión a medias sus máquinas aún no están libres: se entra y el servidor elige.
  const sinMarcar = libres.length > 0 && escolta.length === 0
  const soldados = player?.soldiers ?? []
  const regreso = sinNadie ? primerRegreso(player) : null
  const averiados = soldados.reduce((total, one) => total + Number(one.averiados ?? 0), 0)
  const { detalle, premio } = nido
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
        <Nivel nivel={nido.dificultad} />
      </div>
      <p className="nido-despeja">
        Despeja {nido.despeja} {nido.despeja === 1 ? 'celda' : 'celdas'}
      </p>
      {premio && (
        <div className="celda-premio" aria-label="Lo que da">
          <Premio
            icono={<ResourceIcon resource="money" size={24} />}
            cifra={`+${formatAmount(premio.monedas)}`} nombre="Monedas"
          />
          <Premio
            icono={<ResourceIcon resource={premio.material.clase} size={24} />}
            cifra={`+${formatAmount(premio.material.cantidad)}`} nombre={resourceMeta(premio.material.clase).label}
          />
          {premio.plano && (
            <Premio icono={<Glyph name="plano" size={24} />} cifra="?" nombre="Plano" data-premio="plano" />
          )}
          {premio.mejora && <PremioMejora />}
        </div>
      )}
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
      {libres.length > 0 && (
        <div className="nido-escolta" role="group" aria-label="Con quién entras">
          <span className="nido-automata is-lider">
            <Soldado size={34} />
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
      {!sinNadie && (
        <button
          ref={entrar}
          type="button"
          className="btn btn-go btn-block"
          disabled={busy || sinMarcar}
          onClick={() => onEnter(
            nido, elegidos && escolta.length > 0 ? escolta.map((i) => libres[i].id) : null)}
        >
          Entrar
        </button>
      )}
      {sinNadie && !conSaqueo && (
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
