import { useRef } from 'react'
import AutomatonArt from './AutomatonArt'
import BuildingArt from './BuildingArt'
import Glyph from './Glyph'
import ResourceIcon from './ResourceIcon'
import { formatLeft, repairLeft } from '../game/clock'
import { automatasLibres } from '../game/muralla/libres'
import { formatAmount } from '../game/resources'
import { useIntro } from '../hooks/useIntro'

/**
 * La ficha de una celda libre: contesta «¿podré con esa?» (`docs/diseno.md` §18) con qué hay
 * dentro, qué da y el botón. Una celda que no toca la colonia lleva un candado y no lleva botón.
 */
export default function CeldaMuralla({ briefing, player, busy, onConquer }) {
  const entrar = useRef(null)
  useIntro(entrar)
  const partida = briefing?.partida
  if (!partida) return <p className="note">Cargando el terreno…</p>
  const fuera = briefing.adjacent === false
  const cofre = Number(briefing.chest ?? 0)
  const enterrado = briefing.enterrado
  // Una partida que se quedó abierta se cierra al entrar, y sus autómatas vuelven.
  const abiertas = (player?.conquistas ?? []).length > 0
  const libres = automatasLibres(player)
  // Lo que falta para que vuelva el primero. Repinta el reloj de la ficha (`ParcelPanel`).
  const esperas = (player?.soldiers ?? []).map(repairLeft).filter((left) => left != null)
  const sinLibres = libres === 0 && !abiertas
  let boton = 'Conquistar'
  if (sinLibres) {
    boton = esperas.length > 0
      ? `Averiados · ${formatLeft(Math.min(...esperas))}`
      : 'Sin autómatas libres'
  } else if (!abiertas) {
    boton += ` · ${libres}`
  }
  const conCuantos = !sinLibres && !abiertas
  const levantado = Math.round(
    (partida.alturas.reduce((a, h) => a + h, 0) / partida.alturas.length) * 100)

  return (
    <div className="card">
      <div className="stat">
        <span className="stat-label">Bichos</span>
        <span className="stat-value">
          {cuantos(partida.ritmo)}
          {partida.vida_bichos >= 1.15 ? ' y duros' : ''}
        </span>
      </div>
      <div className="stat">
        <span className="stat-label">Gigante</span>
        <span className="stat-value" style={{ color: partida.gigantes ? '#E0A33A' : undefined }}>
          {partida.gigantes === 0 ? 'no' : partida.gigantes === 1 ? 'sí' : `${partida.gigantes}`}
        </span>
      </div>
      <div className="stat">
        <span className="stat-label">Muro</span>
        <span className="stat-value">{levantado} %</span>
      </div>
      <div className="celda-premio">
        {fuera && (
          <span className="celda-fuera" role="img" aria-label="Fuera de la muralla"
            title="Fuera de la muralla">
            <Glyph name="lock" size={14} />
          </span>
        )}
        <span className="celda-monedas" role="img"
          aria-label={`Botín: ${formatAmount(briefing.loot ?? 0)}`} title="Botín">
          <ResourceIcon resource="money" size={14} />
          +{formatAmount(briefing.loot ?? 0)}
        </span>
        {cofre > 0 && (
          <span className="celda-monedas" role="img"
            aria-label={`Cofre: ${formatAmount(cofre)}`} title="Cofre">
            <Glyph name="chest" size={14} />
            +{formatAmount(cofre)}
          </span>
        )}
        {enterrado && (
          <span className="celda-enterrado" role="img" aria-label={enterrado.name}
            title={enterrado.name}>
            {enterrado.role
              ? <AutomatonArt size={30} level={1} role={enterrado.role} />
              : <BuildingArt kind={enterrado.key} size={30} />}
          </span>
        )}
      </div>
      {!fuera && (
        <button
          ref={entrar}
          type="button"
          className="btn btn-go btn-block"
          title="Intro"
          aria-label={conCuantos
            ? `Conquistar · ${libres} ${libres === 1 ? 'autómata' : 'autómatas'}` : undefined}
          disabled={busy || sinLibres}
          onClick={onConquer}
          data-conquistar
          data-coach="conquer"
        >
          {boton}
          {conCuantos && <Glyph name="maquinas" size={14} />}
        </button>
      )}
    </div>
  )
}

/** El ritmo al que llegan, en una palabra. */
function cuantos(ritmo) {
  if (ritmo <= 0.75) return 'pocos'
  if (ritmo <= 1.05) return 'muchos'
  return 'enjambre'
}
