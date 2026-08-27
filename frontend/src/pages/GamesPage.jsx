import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import api from '../api/client'
import { useAuth } from '../auth/AuthContext'
import BuildingArt from '../components/BuildingArt'
import Glyph from './../components/Glyph'
import { formatAmount } from '../game/resources'

/**
 * **Las tres partidas de la cuenta.** La pantalla que sale al entrar.
 *
 * ### Por qué existe
 *
 * Una cuenta era una colonia, así que para probar otra apertura —u otro planeta— había que **borrar
 * la que tenías**: el único botón que había era «reiniciar», que destruye y no pregunta dos veces
 * porque no puede. Y una colonia son horas.
 *
 * Con tres ranuras eso deja de ser una decisión: se empieza otra al lado. Cada una es un planeta
 * distinto (la semilla del mapa sale de la partida, ver `models.Player`), así que la ranura 2 no es
 * la 1 otra vez con otro nombre — los hallazgos están en otras celdas.
 *
 * ### Las tres decisiones de esta pantalla
 *
 * 1. **Los tres huecos siempre**, aunque estén vacíos. Una lista que solo enseña lo que hay no puede
 *    decir «aquí no hay nada todavía», que es justo lo que hay que ver para empezar otra.
 * 2. **Un resumen de una línea**, no un panel: nivel, celdas, monedas y chasis encontrados. Es lo
 *    que contesta «¿cuál era ésta?» sin entrar, y nada más — lo demás ya está dentro.
 * 3. **Borrar vive detrás de dos pulsaciones**, como el reinicio, y por lo mismo: no hay deshacer.
 */
export default function GamesPage() {
  const navigate = useNavigate()
  const { syncPlayer, logout } = useAuth()
  const [slots, setSlots] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const load = useCallback(async () => {
    try {
      const res = await api.get('/marsform/games/')
      setSlots(res.data.slots)
    } catch (e) {
      setError(e.response?.data?.error || 'No se han podido leer las partidas')
    }
  }, [])

  useEffect(() => { load() }, [load])

  /**
   * Entrar en una ranura.
   *
   * El servidor la marca y la aterriza si estaba vacía, y contesta con el jugador entero — que es lo
   * que se siembra en el contexto antes de navegar. Sin eso, `GamePage` arrancaría con el jugador de
   * la partida anterior en la mano y pintaría un fotograma de la colonia que no es.
   */
  const enter = async (slot) => {
    setBusy(true)
    setError(null)
    try {
      const res = await api.post('/marsform/games/select/', { slot })
      syncPlayer(res.data.player)
      navigate('/')
    } catch (e) {
      setError(e.response?.data?.error || 'No se ha podido entrar en la partida')
    } finally {
      setBusy(false)
    }
  }

  const remove = async (slot) => {
    setBusy(true)
    setError(null)
    try {
      const res = await api.post('/marsform/games/delete/', { slot })
      setSlots(res.data.slots)
    } catch (e) {
      setError(e.response?.data?.error || 'No se ha podido borrar la partida')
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
              Tres colonias, tres planetas. Elige en cuál sigues.
            </p>
          </div>
          <button type="button" className="btn btn-sm games-out" onClick={logout}>
            <Glyph name="exit" size={13} /> Salir
          </button>
        </header>

        {error && <p className="alarm">{error}</p>}

        {slots == null ? (
          <p className="note">Cargando…</p>
        ) : (
          <div className="games-row">
            {slots.map((slot) => (
              <GameSlot
                key={slot.slot}
                slot={slot}
                busy={busy}
                onEnter={() => enter(slot.slot)}
                onDelete={() => remove(slot.slot)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

/** Una ranura: la colonia que hay, o el hueco que hay. */
function GameSlot({ slot, busy, onEnter, onDelete }) {
  const [armed, setArmed] = useState(false)

  if (!slot.started) {
    return (
      <div className="card games-card is-empty">
        <p className="games-slot">Ranura {slot.slot}</p>
        <p className="note games-void">Sin colonia</p>
        <button type="button" className="btn btn-go btn-block" disabled={busy} onClick={onEnter}>
          Aterrizar aquí
        </button>
      </div>
    )
  }

  return (
    <div className={`card games-card${slot.active ? ' is-active' : ''}`}>
      <p className="games-slot">
        Ranura {slot.slot}
        {slot.active && <span className="games-flag">jugando</span>}
      </p>
      <div className="games-stats">
        <span className="stat">
          <span className="stat-label">Nivel</span>
          <span className="stat-value">{slot.level}</span>
        </span>
        <span className="stat">
          <span className="stat-label">Celdas</span>
          <span className="stat-value">{formatAmount(slot.cells)}</span>
        </span>
        <span className="stat">
          <span className="stat-label">Monedas</span>
          <span className="stat-value">{formatAmount(Number(slot.money))}</span>
        </span>
        <span className="stat">
          <span className="stat-label">Chasis</span>
          <span className="stat-value">{slot.chassis}</span>
        </span>
      </div>
      <button type="button" className="btn btn-go btn-block" disabled={busy} onClick={onEnter}>
        {slot.active ? 'Seguir' : 'Jugar ésta'}
      </button>
      {/*
        Borrar, en dos pulsaciones y con la frase entera en el botón armado. Es la misma regla que el
        reinicio (ver `HelpPanel.ResetButton`): lo que no se puede deshacer no se dispara con un clic,
        y un botón que cambia de texto y de color entre los dos estados no se pulsa sin querer.
      */}
      {armed ? (
        <div className="games-danger">
          <button type="button" className="btn btn-sm btn-danger" disabled={busy} onClick={onDelete}>
            Sí: borrar esta colonia
          </button>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setArmed(false)}>
            No
          </button>
        </div>
      ) : (
        <button type="button" className="btn btn-sm games-wipe" onClick={() => setArmed(true)}>
          Borrar
        </button>
      )}
    </div>
  )
}
