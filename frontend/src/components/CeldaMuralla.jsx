import AutomatonArt from './AutomatonArt'
import BuildingArt from './BuildingArt'
import Glyph from './Glyph'
import ResourceIcon from './ResourceIcon'
import { useTicker } from '../hooks/useTicker'
import { cuantos } from '../game/dificultad'
import { libres } from '../game/plazas'
import { formatAmount } from '../game/resources'

/**
 * La ficha de una celda libre (`docs/diseno.md` §18): contesta «¿podré con esa?» con qué hay
 * dentro, qué da y el botón de jugarla.
 */
export default function CeldaMuralla({ briefing, player, busy, onConquer }) {
  // Para que el botón vuelva solo cuando acaba una avería.
  useTicker(1000)
  const partida = briefing?.partida
  if (!partida) return <p className="note">Cargando el terreno…</p>
  // Una partida que se quedó abierta se cierra al entrar, y sus autómatas vuelven.
  const abiertas = (player?.conquistas ?? []).length > 0
  const free = libres(player)
  const levantado = Math.round(
    (partida.alturas.reduce((a, h) => a + h, 0) / partida.alturas.length) * 100)
  const found = briefing.enterrado
  const blocked = free === 0 && !abiertas

  return (
    <>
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
        <div className="report-loot">
          <span className="stat-value" role="img"
            aria-label={`Botín: ${formatAmount(briefing.loot ?? 0)}`}>
            <ResourceIcon resource="money" size={14} />
            +{formatAmount(briefing.loot ?? 0)}
          </span>
          {/* Lo enterrado, en miniatura: la máquina o el edificio. */}
          {found && (
            <span className="report-buried" role="img" aria-label={found.name}>
              {found.role
                ? <AutomatonArt size={30} level={1} role={found.role} />
                : <BuildingArt kind={found.key} size={30} />}
            </span>
          )}
        </div>
        {Number(briefing.chest ?? 0) > 0 && (
          <div className="stat">
            <span className="stat-label">Cofre</span>
            <span className="stat-value" style={{ color: '#E0A33A' }}>
              <ResourceIcon resource="money" size={14} />
              +{formatAmount(briefing.chest)}
            </span>
          </div>
        )}
      </div>

      {briefing.adjacent === false ? (
        // Fuera de la muralla no es un error, es mirar lejos.
        <p className="report-far">
          <span role="img" aria-label="Fuera de la muralla">
            <Glyph name="lock" size={12} />
          </span>
        </p>
      ) : (
        <div className="pop-principal">
          <button
            type="button"
            className="btn btn-go btn-block"
            disabled={busy || blocked}
            onClick={onConquer}
            data-conquistar
            data-coach="conquer"
          >
            {blocked
              ? 'Sin autómatas libres'
              : `Conquistar${abiertas ? '' : ` · ${free} ${free === 1 ? 'autómata' : 'autómatas'}`}`}
          </button>
        </div>
      )}
    </>
  )
}
