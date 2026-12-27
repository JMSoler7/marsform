import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { ReloadButton } from '../components/News'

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
      navigate('/')
    } catch (e) {
      setError(e.response?.data?.detail ? 'Usuario o contraseña incorrectos' : 'No se pudo iniciar sesión')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="door">
      <form className="door-plate plate riveted" onSubmit={handleSubmit}>
        <h1 className="door-title">MarsForm</h1>
        <p className="door-subtitle">Inicia sesión para seguir terraformando</p>

        <div className="well door-fields">
          <label className="stencil" htmlFor="door-user">Usuario</label>
          <input id="door-user" className="door-input" value={username} onChange={(e) => setUsername(e.target.value)} autoFocus />

          <label className="stencil" htmlFor="door-password">Contraseña</label>
          <input id="door-password" className="door-input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>

        {error && <p className="alarm door-error" role="alert">{error}</p>}

        <button className="btn btn-go btn-block door-submit" type="submit" disabled={submitting}>
          {submitting ? 'Entrando...' : 'Entrar'}
        </button>

        <p className="door-footer">
          ¿No tienes cuenta? <Link to="/register">Crea una</Link>
        </p>

        <ReloadButton />
      </form>
    </div>
  )
}
