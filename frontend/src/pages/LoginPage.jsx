import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { authStyles as s } from './authStyles'

export default function LoginPage() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(null)
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      await login(username, password)
      navigate('/partidas')
    } catch (e) {
      setError(e.response?.data?.detail ? 'Usuario o contraseña incorrectos' : 'No se pudo iniciar sesión')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div style={s.page}>
      <form style={s.card} onSubmit={handleSubmit}>
        <h1 style={s.title}>🪐 MarsForm</h1>
        <p style={s.subtitle}>Inicia sesión para seguir terraformando</p>

        <label style={s.label}>Usuario</label>
        <input style={s.input} value={username} onChange={(e) => setUsername(e.target.value)} autoFocus />

        <label style={s.label}>Contraseña</label>
        <input style={s.input} type="password" value={password} onChange={(e) => setPassword(e.target.value)} />

        {error && <p style={s.error}>{error}</p>}

        <button style={s.button} type="submit" disabled={submitting}>
          {submitting ? 'Entrando...' : 'Entrar'}
        </button>

        <p style={s.footer}>
          ¿No tienes cuenta? <Link to="/register" style={s.link}>Crea una</Link>
        </p>
      </form>
    </div>
  )
}
