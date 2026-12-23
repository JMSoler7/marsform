import { Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './auth/AuthContext'
import ProtectedRoute from './auth/ProtectedRoute'
import { NewsProvider } from './components/News'
import LoginPage from './pages/LoginPage'
import RegisterPage from './pages/RegisterPage'
import GamePage from './pages/GamePage'
import GamesPage from './pages/GamesPage'

function App() {
  return (
    <AuthProvider>
      <NewsProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          {/*
            La selección de partida, **la primera pantalla de dentro**. Entrar en el juego es entrar en
            una colonia concreta: la cuenta tiene tres. Ver `pages/GamesPage`.
          */}
          <Route
            path="/partidas"
            element={
              <ProtectedRoute>
                <GamesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <GamePage />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </NewsProvider>
    </AuthProvider>
  )
}

export default App
