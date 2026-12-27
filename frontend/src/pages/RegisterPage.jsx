import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { ReloadButton } from '../components/News'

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
      navigate('/')
    } catch (e) {
      setError(e.response?.data?.error || 'No se pudo crear la cuenta')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="door">
      <form className="door-plate plate riveted" onSubmit={handleSubmit}>
        <h1 className="door-title">MarsForm</h1>
        <p className="door-subtitle">Crea tu cuenta de colono</p>

        <div className="well door-fields">
          <label className="stencil" htmlFor="door-user">Usuario</label>
          <input id="door-user" className="door-input" value={username} onChange={(e) => setUsername(e.target.value)} autoFocus />

          <label className="stencil" htmlFor="door-password">Contraseña</label>
          <input id="door-password" className="door-input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <p className="note">Mínimo 8 caracteres</p>
        </div>

        {error && <p className="alarm door-error" role="alert">{error}</p>}

        <button className="btn btn-go btn-block door-submit" type="submit" disabled={submitting}>
          {submitting ? 'Creando...' : 'Crear cuenta'}
        </button>

        <p className="door-footer">
          ¿Ya tienes cuenta? <Link to="/login">Inicia sesión</Link>
        </p>

        <ReloadButton />
      </form>
    </div>
  )
}
