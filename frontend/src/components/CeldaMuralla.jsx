/**
 * La parte de la ficha de una celda libre que contesta «¿podré con esa?» (`docs/diseno.md` §18):
 * qué hay dentro, con qué se entra y el botón. Lo que da la celda lo enseña el informe de debajo.
 */
export default function CeldaMuralla({ briefing, player, busy, onConquer }) {
  const partida = briefing?.partida
  if (!partida) return null
  // Una partida que se quedó abierta se cierra al entrar, y sus autómatas vuelven.
  const abiertas = (player?.conquistas ?? []).length > 0
  const libres = (player?.soldiers ?? []).reduce(
    (total, one) => total + Math.max(0, Number(one.slots ?? 0) - Number(one.out ?? 0)), 0)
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
          type="button"
          className="btn btn-go btn-block"
          disabled={busy || (libres === 0 && !abiertas)}
          onClick={onConquer}
          data-conquistar
          data-coach="conquer"
        >
          {libres === 0 && !abiertas
            ? 'Sin autómatas libres'
            : `Conquistar${abiertas ? '' : ` · ${libres} ${libres === 1 ? 'autómata' : 'autómatas'}`}`}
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
