import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { useEscape } from '../hooks/useEscape'
import { loadNews, markSeen, readSeen, sameEntry, unseenNews } from '../game/news'

const NewsContext = createContext(null)
// Lo que ha pasado en la colonia, que lo cuenta la pantalla del mapa. Ver `useColonyNews`.
const ColonyNewsContext = createContext(() => {})
// Si la ventana está abierta o puede abrirse enseguida. Ver `useNewsBusy`.
const NewsBusyContext = createContext(false)

/** Cada cuánto se mira si hay versión nueva, y cuánto dura el aviso antes de recargar. */
const CHECK_EVERY_MS = 2 * 60 * 1000
const RELOAD_AFTER_MS = 5000
/** Cuántas novedades del juego enseña como mucho la ventana que sale sola. */
const AUTO_MAX = 3
/** Las pantallas de entrada: en ellas no sale la ventana. */
const DOOR_PATHS = ['/login', '/register']

const DATE = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', timeZone: 'UTC' })

function formatDate(fecha) {
  const date = new Date(fecha)
  return Number.isNaN(date.getTime()) ? fecha : DATE.format(date)
}

/**
 * «Mientras no estabas».
 *
 * La ventana que sale sola solo cuenta lo que se nota jugando, en pocas líneas; releerlas (desde la
 * barra o la Ayuda) lo enseña todo.
 *
 * Vive por encima de las rutas y no dentro de una pantalla: tiene que salir en la selección de
 * partida y en el mapa. En la entrada y el registro no: a quien no tiene cuenta no le dice nada y
 * tapa el formulario. Sale al llegar a la primera pantalla con sesión, y hasta que no se cierra no
 * se marca como vista.
 *
 * Y como el juego cambia con la pestaña abierta, vuelve a mirar cada poco: si arriba hay otra
 * entrada que al cargar, recarga la página (la partida vive en el servidor, no se pierde nada).
 *
 * Da a quien cuelgue de él una función para releerlas todas, o `null` si no hay nada que releer.
 */
export function NewsProvider({ children }) {
  // Las novedades del juego que enseña la ventana, `{ title, entries, brief }`, o `null` si no hay.
  // `brief` es la que sale sola.
  const [shown, setShown] = useState(null)
  const [news, setNews] = useState([])
  const [reloading, setReloading] = useState(false)
  // Si ya se ha mirado si hay novedades sin ver.
  const [checked, setChecked] = useState(false)
  // `{ entries, onSeen }` de la partida, o `null`. Sale en la misma ventana que las del juego.
  const [colony, setColony] = useState(null)
  const { player } = useAuth()
  const { pathname } = useLocation()
  // Las dos condiciones: sin sesión, `/` se pinta un instante antes de mandar a la entrada.
  const inside = !!player && !DOOR_PATHS.includes(pathname)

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
      if (alive) setChecked(true)
      if (!alive || changed || list === null) return

      if (loaded === null) {
        loaded = list
        setNews(list)
        const fresh = unseenNews(list, readSeen())
        const visible = fresh.filter((entry) => !entry.interno)
        if (visible.length > 0) {
          setShown({ title: 'Mientras no estabas', entries: visible, brief: true })
        } else if (fresh.length > 0) {
          // Todo lo nuevo es interno: no hay nada que contar, y queda visto.
          markSeen(list)
        }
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
    if (shown) markSeen(news)
    colony?.onSeen()
    setShown(null)
    setColony(null)
  }, [news, shown, colony])

  const open = inside && (!!shown || !!colony)
  useEscape(close, open)

  const reread = news.length > 0
    ? () => setShown({ title: 'Novedades', entries: news })
    : null

  const limit = shown?.brief ? AUTO_MAX : Infinity

  return (
    <NewsContext.Provider value={reread}>
      <ColonyNewsContext.Provider value={setColony}>
        <NewsBusyContext.Provider value={!checked || open}>
          {children}
        </NewsBusyContext.Provider>
      </ColonyNewsContext.Provider>
      {open && (
        <NewsNotice
          title={shown?.title ?? 'Mientras no estabas'}
          colonyEntries={colony?.entries}
          entries={shown?.entries.slice(0, limit)}
          brief={shown?.brief}
          more={Math.max(0, (shown?.entries.length ?? 0) - limit)}
          onClose={close}
        />
      )}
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

/** Para contar lo de la colonia: se le pasa `{ entries, onSeen }`, o `null` para retirarlo. */
export function useColonyNews() {
  return useContext(ColonyNewsContext)
}

/** Si hay que esperar para abrir otra ventana: la de novedades está abierta o por decidir. */
export function useNewsBusy() {
  return useContext(NewsBusyContext)
}

/**
 * Una entrada del registro. Las internas (`interno`: no se notan jugando, pero el juego ha cambiado
 * por dentro) llevan la marca y van más apagadas.
 */
function NewsEntry({ entry }) {
  return (
    <li className={entry.interno ? 'news-internal' : undefined}>
      <span className="stencil">
        {formatDate(entry.fecha)}
        {entry.interno && <span className="news-tag">Por dentro</span>}
      </span>
      <strong className="news-name">{entry.titulo}</strong>
      {entry.texto && <p className="note">{entry.texto}</p>}
    </li>
  )
}

/** La entrada en la ventana que sale sola: la fecha y la frase para el jugador, sin el título. */
function BriefEntry({ entry }) {
  return (
    <li>
      <span className="stencil">{formatDate(entry.fecha)}</span>
      <span className="news-name">{entry.texto || entry.titulo}</span>
    </li>
  )
}

function NewsNotice({ title, colonyEntries = [], entries = [], brief, more, onClose }) {
  const button = useRef(null)
  const { pathname } = useLocation()
  const Entry = brief ? BriefEntry : NewsEntry

  // Con el foco puesto: si no, Intro seguiría pulsando lo que quedó detrás. Y otra vez al cambiar
  // de pantalla, porque la nueva puede llegar después que la ventana y llevárselo.
  useEffect(() => {
    button.current.focus()
  }, [pathname])

  return (
    <div className="notice-scrim news-scrim" role="presentation">
      <div className="notice-card riveted news-card" role="dialog" aria-label={title}>
        <span className="notice-eyebrow">Registro de la colonia</span>
        <h2 className="news-title">{title}</h2>

        <ul className="well news-list">
          {colonyEntries.map((entry) => (
            <NewsEntry key={`${entry.fecha} ${entry.titulo}`} entry={entry} />
          ))}
          {entries.map((entry) => (
            <Entry key={`${entry.fecha} ${entry.titulo}`} entry={entry} />
          ))}
          {more > 0 && (
            <li className="note">
              {more === 1 ? 'Y 1 cambio más, en la Ayuda.' : `Y ${more} cambios más, en la Ayuda.`}
            </li>
          )}
        </ul>

        <button type="button" className="btn btn-go btn-block" onClick={onClose} ref={button}>
          Entendido
        </button>
      </div>
    </div>
  )
}
