import { useRef } from 'react'
import AutomatonArt from './AutomatonArt'
import BuildingArt from './BuildingArt'
import Glyph from './Glyph'
import ResourceIcon from './ResourceIcon'
import { formatLeft } from '../game/clock'
import { automatasLibres, primerRegreso } from '../game/muralla/libres'
import { muroLevantado } from '../game/muralla/muro'
import { formatAmount } from '../game/resources'
import { bichos } from '../game/dificultad'
import { useIntro } from '../hooks/useIntro'

/**
 * La ficha de una celda libre: contesta «¿podré con esa?» (`docs/diseno.md` §18) con qué hay
 * dentro, qué da y el botón. Una celda que no toca la colonia lleva un candado y no lleva botón.
 */
export default function CeldaMuralla({ briefing, parcel, player, busy, onConquer }) {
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
  const regreso = primerRegreso(player)
  const sinLibres = libres === 0 && !abiertas
  const averiados = (player?.soldiers ?? []).reduce(
    (total, one) => total + Number(one.averiados ?? 0), 0)
  const levantado = muroLevantado(parcel)
  let boton = levantado > 0 ? `Seguir · ${levantado} %` : 'Conquistar'
  // Todos averiados: el botón enseña solo el icono y el tiempo.
  const reparando = sinLibres && regreso != null
  if (sinLibres) {
    boton = 'Sin autómatas libres'
  } else if (!abiertas && levantado === 0) {
    boton += ` · ${libres}`
  }
  const conCuantos = !sinLibres && !abiertas && levantado === 0
  let etiqueta
  if (reparando) etiqueta = `Averiados · ${formatLeft(regreso)}`
  else if (conCuantos) etiqueta = `Conquistar · ${libres} ${libres === 1 ? 'autómata' : 'autómatas'}`
  else if (!sinLibres && levantado > 0) etiqueta = `Seguir: muro al ${levantado} %`

  return (
    <div className="card">
      <div className="celda-reto">
        <span className="celda-bichos">
          {bichos(partida)} bichos{partida.vida_bichos >= 1.15 ? ' duros' : ''}
        </span>
        {partida.gigantes > 0 && (
          <span className="celda-gigante">
            {partida.gigantes === 1 ? 'con gigante' : `con ${partida.gigantes} gigantes`}
          </span>
        )}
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
          aria-label={etiqueta}
          disabled={busy || sinLibres}
          onClick={onConquer}
          data-conquistar
          data-coach="conquer"
        >
          {reparando ? (
            <>
              <Glyph name="maquinas" size={14} />
              <span className="btn-tiempo">{formatLeft(regreso)}</span>
            </>
          ) : boton}
          {conCuantos && <Glyph name="maquinas" size={14} />}
        </button>
      )}
      {!fuera && !sinLibres && regreso != null && averiados > 0 && (
        <p className="note">
          {averiados} {averiados === 1 ? 'averiado' : 'averiados'} · {formatLeft(regreso)}
        </p>
      )}
    </div>
  )
}
