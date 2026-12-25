import { Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './auth/AuthContext'
import ProtectedRoute from './auth/ProtectedRoute'
import ChoiceRoute from './auth/ChoiceRoute'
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
            Elegir colonia: solo lo ve quien tiene varias sin archivar, y hasta que elige no entra al
            juego. Ver `auth/ChoiceRoute`.
          */}
          <Route
            path="/partidas"
            element={
              <ProtectedRoute>
                <ChoiceRoute pending>
                  <GamesPage />
                </ChoiceRoute>
              </ProtectedRoute>
            }
          />
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <ChoiceRoute>
                  <GamePage />
                </ChoiceRoute>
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
