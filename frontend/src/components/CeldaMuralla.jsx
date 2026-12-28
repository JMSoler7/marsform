import { useRef } from 'react'
import { formatLeft, repairLeft } from '../game/clock'
import { automatasLibres } from '../game/muralla/libres'
import { useIntro } from '../hooks/useIntro'

/**
 * La parte de la ficha de una celda libre que contesta «¿podré con esa?» (`docs/diseno.md` §18):
 * qué hay dentro, con qué se entra y el botón. Lo que da la celda lo enseña el informe de debajo.
 */
export default function CeldaMuralla({ briefing, player, busy, onConquer }) {
  const entrar = useRef(null)
  useIntro(entrar)
  const partida = briefing?.partida
  if (!partida) return null
  // Una partida que se quedó abierta se cierra al entrar, y sus autómatas vuelven.
  const abiertas = (player?.conquistas ?? []).length > 0
  const libres = automatasLibres(player)
  const averiados = (player?.soldiers ?? []).reduce(
    (total, one) => total + Number(one.averiados ?? 0), 0)
  // Lo que falta para que vuelva el primero. Repinta el reloj de la ficha (`ParcelPanel`).
  const esperas = (player?.soldiers ?? []).map(repairLeft).filter((left) => left != null)
  const sinLibres = libres === 0 && !abiertas
  let boton = 'Conquistar'
  if (sinLibres) {
    boton = esperas.length > 0
      ? `Averiados · ${formatLeft(Math.min(...esperas))}`
      : 'Sin autómatas libres'
  } else if (!abiertas) {
    boton += ` · ${libres} ${libres === 1 ? 'autómata' : 'autómatas'}`
    if (averiados > 0) boton += `, ${averiados} ${averiados === 1 ? 'averiado' : 'averiados'}`
  }
  const levantado = Math.round(
    (partida.alturas.reduce((a, h) => a + h, 0) / partida.alturas.length) * 100)

  return (
    <div className="card">
      <div className="stat">
        <span className="stat-label">Bichos</span>
        <span className="stat-value">
          {cuantos(partida.ritmo)}
          {partida.vida_bichos >= 1.15 ? ' y duros' : ''}
          <span className="stat-next">hasta {partida.tope} a la vez</span>
        </span>
      </div>
      <div className="stat">
        <span className="stat-label">Gigante</span>
        <span className="stat-value" style={{ color: partida.gigantes ? '#E0A33A' : undefined }}>
          {partida.gigantes === 0 ? 'no' : partida.gigantes === 1 ? 'sí' : `${partida.gigantes}`}
        </span>
      </div>
      <div className="stat">
        <span className="stat-label">Muro en pie</span>
        <span className="stat-value">{levantado} %</span>
      </div>
      {briefing.adjacent !== false && (
        <button
          ref={entrar}
          type="button"
          className="btn btn-go btn-block"
          title="Intro"
          disabled={busy || sinLibres}
          onClick={onConquer}
          data-conquistar
          data-coach="conquer"
        >
          {boton}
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
