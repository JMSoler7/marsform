import { Navigate } from 'react-router-dom'
import { useAuth } from './AuthContext'

export default function ProtectedRoute({ children }) {
  const { player, loading } = useAuth()

  if (loading) return null
  if (!player) return <Navigate to="/login" replace />

  return children
}
