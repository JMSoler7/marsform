import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { useEscape } from '../hooks/useEscape'
import { loadNews, markSeen, readSeen, unseenNews } from '../game/news'

const NewsContext = createContext(null)

const DATE = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', timeZone: 'UTC' })

function formatDate(fecha) {
  const date = new Date(fecha)
  return Number.isNaN(date.getTime()) ? fecha : DATE.format(date)
}

/**
 * «Mientras no estabas».
 *
 * Vive por encima de las rutas y no dentro de una pantalla: se entra al juego por la selección de
 * partida o directamente al mapa, y las novedades tienen que salir en cualquiera de las dos.
 *
 * Da a quien cuelgue de él una función para releerlas todas, o `null` si no hay nada que releer.
 */
export function NewsProvider({ children }) {
  const { player } = useAuth()
  const inside = !!player
  // Lo que enseña la ventana, `{ title, entries }`, o `null` si está cerrada.
  const [shown, setShown] = useState(null)
  const [news, setNews] = useState([])

  // Se pide al entrar: al abrir el juego con la sesión puesta, o al entrar con la cuenta.
  useEffect(() => {
    if (!inside) return undefined
    let alive = true
    loadNews().then((list) => {
      if (!alive) return
      setNews(list)
      const fresh = unseenNews(list, readSeen())
      if (fresh.length > 0) setShown({ title: 'Mientras no estabas', entries: fresh })
    })
    return () => {
      alive = false
      setShown(null)
    }
  }, [inside])

  const close = useCallback(() => {
    markSeen(news)
    setShown(null)
  }, [news])

  useEscape(close, !!shown)

  const reread = news.length > 0
    ? () => setShown({ title: 'Novedades', entries: news })
    : null

  return (
    <NewsContext.Provider value={reread}>
      {children}
      {shown && <NewsNotice title={shown.title} entries={shown.entries} onClose={close} />}
    </NewsContext.Provider>
  )
}

export function useNews() {
  return useContext(NewsContext)
}

function NewsNotice({ title, entries, onClose }) {
  return (
    <div className="notice-scrim news-scrim" role="presentation">
      <div className="notice-card riveted news-card" role="dialog" aria-label={title}>
        <span className="notice-eyebrow">Registro de la colonia</span>
        <h2 className="news-title">{title}</h2>

        <ul className="well news-list">
          {entries.map((entry) => (
            <li key={`${entry.fecha} ${entry.titulo}`}>
              <span className="stencil">{formatDate(entry.fecha)}</span>
              <strong className="news-name">{entry.titulo}</strong>
              <p className="note">{entry.texto}</p>
            </li>
          ))}
        </ul>

        {/* Con el foco puesto: si no, Intro seguiría pulsando el botón que quedó detrás. */}
        <button type="button" className="btn btn-go btn-block" onClick={onClose} autoFocus>
          Entendido
        </button>
      </div>
    </div>
  )
}
