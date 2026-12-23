import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useEscape } from '../hooks/useEscape'
import { loadNews, markSeen, readSeen, sameEntry, unseenNews } from '../game/news'

const NewsContext = createContext(null)

/** Cada cuánto se mira si hay versión nueva, y cuánto dura el aviso antes de recargar. */
const CHECK_EVERY_MS = 2 * 60 * 1000
const RELOAD_AFTER_MS = 5000

const DATE = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', timeZone: 'UTC' })

function formatDate(fecha) {
  const date = new Date(fecha)
  return Number.isNaN(date.getTime()) ? fecha : DATE.format(date)
}

/**
 * «Mientras no estabas».
 *
 * Vive por encima de las rutas y no dentro de una pantalla: tiene que salir en la de entrada, en la
 * selección de partida y en el mapa. Las novedades son del juego y no de la cuenta, así que no
 * esperan a la sesión.
 *
 * Y como el juego cambia con la pestaña abierta, vuelve a mirar cada poco: si arriba hay otra
 * entrada que al cargar, recarga la página (la partida vive en el servidor, no se pierde nada).
 *
 * Da a quien cuelgue de él una función para releerlas todas, o `null` si no hay nada que releer.
 */
export function NewsProvider({ children }) {
  // Lo que enseña la ventana, `{ title, entries }`, o `null` si está cerrada.
  const [shown, setShown] = useState(null)
  const [news, setNews] = useState([])
  const [reloading, setReloading] = useState(false)

  useEffect(() => {
    let alive = true
    // La lista que había al cargar la página; `null` mientras ninguna petición haya salido bien.
    let loaded = null
    let changed = false
    let interval = null
    let timeout = null

    const reloadWhenVisible = () => {
      if (!document.hidden) window.location.reload()
    }

    const check = async () => {
      const list = await loadNews()
      if (!alive || changed || list === null) return

      if (loaded === null) {
        loaded = list
        setNews(list)
        const fresh = unseenNews(list, readSeen())
        if (fresh.length > 0) setShown({ title: 'Mientras no estabas', entries: fresh })
        return
      }

      if (sameEntry(list[0], loaded[0])) return
      changed = true
      clearInterval(interval)
      // Con la pestaña oculta no hay a quién avisar: se recarga al volver.
      if (document.hidden) {
        document.addEventListener('visibilitychange', reloadWhenVisible)
      } else {
        setReloading(true)
        timeout = setTimeout(() => window.location.reload(), RELOAD_AFTER_MS)
      }
    }

    interval = setInterval(check, CHECK_EVERY_MS)
    check()

    return () => {
      alive = false
      clearInterval(interval)
      clearTimeout(timeout)
      document.removeEventListener('visibilitychange', reloadWhenVisible)
    }
  }, [])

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
      {reloading && (
        <div className="news-reload riveted" role="status">
          Hay una versión nueva: recargando…
        </div>
      )}
    </NewsContext.Provider>
  )
}

export function useNews() {
  return useContext(NewsContext)
}

function NewsNotice({ title, entries, onClose }) {
  const button = useRef(null)
  const { pathname } = useLocation()

  // Con el foco puesto: si no, Intro seguiría pulsando lo que quedó detrás. Y otra vez al cambiar
  // de pantalla, porque la de entrada puede llegar después que la ventana y se lo lleva.
  useEffect(() => {
    button.current.focus()
  }, [pathname])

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

        <button type="button" className="btn btn-go btn-block" onClick={onClose} ref={button}>
          Entendido
        </button>
      </div>
    </div>
  )
}
