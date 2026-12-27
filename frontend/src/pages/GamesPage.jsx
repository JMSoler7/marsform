import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import api from '../api/client'
import { useAuth } from '../auth/AuthContext'
import BuildingArt from '../components/BuildingArt'
import Glyph from './../components/Glyph'
import { ReloadButton } from '../components/News'
import { formatAmount } from '../game/resources'

/**
 * **Elegir con qué colonia se sigue.** Sale una vez, a quien tiene varias de cuando la cuenta
 * guardaba tres partidas.
 *
 * La cuenta tiene ahora una sola partida (`docs/diseno.md` §8). Al elegir, las demás se archivan:
 * no se borra nada, pero dejan de poder jugarse. Por eso la elección va en **dos pulsaciones**, con
 * la consecuencia escrita antes de la segunda.
 *
 * Cada tarjeta lleva un resumen de una línea —nivel, celdas, monedas y chasis—, que es lo que
 * contesta «¿cuál era ésta?» sin entrar.
 */
export default function GamesPage() {
  const navigate = useNavigate()
  const { syncPlayer, logout } = useAuth()
  const [games, setGames] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    api.get('/marsform/games/')
      .then((res) => setGames(res.data.slots))
      .catch((e) => setError(e.response?.data?.error || 'No se han podido leer las partidas'))
  }, [])

  /**
   * Quedarse con una colonia.
   *
   * El servidor archiva las demás y contesta con el jugador entero, que se siembra en el contexto
   * antes de navegar. Sin eso, `GamePage` pintaría un fotograma de la colonia que no es.
   */
  const choose = async (slot) => {
    setBusy(true)
    setError(null)
    try {
      const res = await api.post('/marsform/games/select/', { slot })
      syncPlayer(res.data.player)
      navigate('/')
    } catch (e) {
      setError(e.response?.data?.error || 'No se ha podido elegir la partida')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="games-screen">
      <div className="plate riveted games-plate">
        <header className="games-head">
          <BuildingArt kind="core" size={44} />
          <div>
            <h1 className="games-title">MarsForm</h1>
            <p className="note games-sub">
              Ahora cada cuenta tiene una sola partida. Elige con qué colonia sigues.
            </p>
          </div>
          <button type="button" className="btn btn-sm games-out" onClick={logout}>
            <Glyph name="exit" size={13} /> Salir
          </button>
        </header>

        <ReloadButton />

        {error && <p className="alarm">{error}</p>}

        {games == null ? (
          !error && <p className="note">Cargando…</p>
        ) : (
          <div className="games-row">
            {games.map((game) => (
              <GameCard
                key={game.slot}
                game={game}
                busy={busy}
                onChoose={() => choose(game.slot)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

/** Una de las colonias entre las que se elige. */
function GameCard({ game, busy, onChoose }) {
  const [armed, setArmed] = useState(false)

  return (
    <div className={`card games-card${game.active ? ' is-active' : ''}`}>
      <p className="games-slot">
        Colonia {game.slot}
        {game.active && <span className="games-flag">la última que jugaste</span>}
      </p>
      <div className="games-stats">
        <span className="stat">
          <span className="stat-label">Nivel</span>
          <span className="stat-value">{game.level}</span>
        </span>
        <span className="stat">
          <span className="stat-label">Celdas</span>
          <span className="stat-value">{formatAmount(game.cells)}</span>
        </span>
        <span className="stat">
          <span className="stat-label">Monedas</span>
          <span className="stat-value">{formatAmount(Number(game.money))}</span>
        </span>
        <span className="stat">
          <span className="stat-label">Chasis</span>
          <span className="stat-value">{game.chassis}</span>
        </span>
      </div>
      {armed ? (
        <>
          <p className="note">
            Las otras colonias se guardan archivadas y dejan de poder jugarse.
          </p>
          <div className="games-confirm">
            <button type="button" className="btn btn-sm btn-go" disabled={busy} onClick={onChoose}>
              Sí: quedarme con ésta
            </button>
            <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => setArmed(false)}>
              No
            </button>
          </div>
        </>
      ) : (
        <button type="button" className="btn btn-go btn-block" disabled={busy} onClick={() => setArmed(true)}>
          Elegir ésta
        </button>
      )}
    </div>
  )
}
