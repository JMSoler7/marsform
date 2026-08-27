import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { authStyles as s } from './authStyles'

export default function RegisterPage() {
  const { register } = useAuth()
  const navigate = useNavigate()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(null)
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError(null)

    if (password.length < 8) {
      setError('La contraseña debe tener al menos 8 caracteres')
      return
    }

    setSubmitting(true)
    try {
      await register(username, password)
      navigate('/partidas')
    } catch (e) {
      setError(e.response?.data?.error || 'No se pudo crear la cuenta')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div style={s.page}>
      <form style={s.card} onSubmit={handleSubmit}>
        <h1 style={s.title}>🪐 MarsForm</h1>
        <p style={s.subtitle}>Crea tu cuenta de colono</p>

        <label style={s.label}>Usuario</label>
        <input style={s.input} value={username} onChange={(e) => setUsername(e.target.value)} autoFocus />

        <label style={s.label}>Contraseña</label>
        <input style={s.input} type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
        <p style={s.hint}>Mínimo 8 caracteres</p>

        {error && <p style={s.error}>{error}</p>}

        <button style={s.button} type="submit" disabled={submitting}>
          {submitting ? 'Creando...' : 'Crear cuenta'}
        </button>

        <p style={s.footer}>
          ¿Ya tienes cuenta? <Link to="/login" style={s.link}>Inicia sesión</Link>
        </p>
      </form>
    </div>
  )
}
