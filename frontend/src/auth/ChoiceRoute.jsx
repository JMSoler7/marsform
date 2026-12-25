import { Navigate } from 'react-router-dom'
import { useAuth } from './AuthContext'

/**
 * Manda a cada cuenta donde le toca: con colonias por elegir (`por_elegir`), a la pantalla de elegir;
 * sin ellas, al juego. `pending` marca la ruta que es para elegir.
 */
export default function ChoiceRoute({ pending = false, children }) {
  const { player } = useAuth()

  if (Boolean(player.por_elegir) !== pending) {
    return <Navigate to={pending ? '/' : '/partidas'} replace />
  }

  return children
}
