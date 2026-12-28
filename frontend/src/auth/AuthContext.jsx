import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import api, { clearTokens, getAccessToken, setTokens } from '../api/client'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [player, setPlayer] = useState(null)
  const [loading, setLoading] = useState(true)
  const [authError, setAuthError] = useState(null)

  // Every player payload is stamped on arrival: the HUD extrapolates upkeep and
  // production from that instant until the next sync.
  //
  // Y las obras de conquista se sellan **una a una**, no solo el jugador que las trae. Suena
  // redundante y no lo es: cada obra extrapola su propio progreso con su propio ritmo — ver
  // `game/operations.js` — y hacerlo desde la marca del jugador obligaría a que todo el que quiera
  // mover una barra tenga a mano el jugador entero. Sellándolas aquí, una obra se explica sola.
  const syncPlayer = useCallback((data) => {
    const at = Date.now()
    const stamped = { ...data }
    for (const key of ['operations', 'soldiers']) {
      if (data?.[key]) stamped[key] = data[key].map((one) => ({ ...one, _syncedAt: at }))
    }
    setPlayer((prev) => ({ ...prev, ...stamped, _syncedAt: at }))
  }, [])

  const loadPlayer = useCallback(async () => {
    const res = await api.get('/marsform/player/')
    syncPlayer(res.data)
    return res.data
  }, [syncPlayer])

  useEffect(() => {
    const onLogout = () => setPlayer(null)
    window.addEventListener('marsform:logout', onLogout)

    if (getAccessToken()) {
      loadPlayer()
        .catch(() => clearTokens())
        .finally(() => setLoading(false))
    } else {
      setLoading(false)
    }

    return () => window.removeEventListener('marsform:logout', onLogout)
  }, [loadPlayer])

  const login = async (username, password) => {
    setAuthError(null)
    try {
      const res = await api.post('/auth/token/', { username, password })
      setTokens(res.data.access, res.data.refresh)
      await loadPlayer()
    } catch (e) {
      setAuthError('Usuario o contraseña incorrectos')
      throw e
    }
  }

  const register = async (username, password) => {
    setAuthError(null)
    try {
      const res = await api.post('/auth/register/', { username, password })
      setTokens(res.data.access, res.data.refresh)
      syncPlayer(res.data.player)
    } catch (e) {
      setAuthError(e.response?.data?.error || 'No se pudo crear la cuenta')
      throw e
    }
  }

  const logout = () => {
    clearTokens()
    setPlayer(null)
  }

  return (
    <AuthContext.Provider
      value={{ player, loading, authError, login, register, logout, syncPlayer, refreshPlayer: loadPlayer }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth debe usarse dentro de AuthProvider')
  return ctx
}
