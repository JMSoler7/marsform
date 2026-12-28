import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
} from 'react'
import { useLocation } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { useEscape } from '../hooks/useEscape'
import { loadNews, markSeen, readSeen, sameEntry, unseenNews } from '../game/news'
import { NEW_VERSION } from '../game/pwa'

export const NewsContext = createContext({
  reread: null, checked: true, fresh: [], more: 0, markFresh: () => {}, stale: false,
})
// Si la ventana de releerlas está abierta o aún no se sabe qué hay. Ver `useNewsBusy`.
const NewsBusyContext = createContext(false)

/** Cada cuánto se mira si hay versión nueva. */
const CHECK_EVERY_MS = 2 * 60 * 1000
/** Cuántas novedades del juego enseña como mucho la ventana de vuelta. */
const AUTO_MAX = 3
/** Cuántas enseña la ventana de releerlas antes de «Anteriores». */
const NOTICE_MAX = 5
/** Las pantallas de entrada: en ellas no sale la ventana. */
const DOOR_PATHS = ['/login', '/register']

const DATE = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', timeZone: 'UTC' })

function formatDate(fecha) {
  const date = new Date(fecha)
  return Number.isNaN(date.getTime()) ? fecha : DATE.format(date)
}

/**
 * Las novedades del juego.
 *
 * Las que no se han visto van plegadas en la ventana del parte de la colonia, cuando sale (ver
 * `ColonyReport`): solas no abren ninguna. Aquí solo se llevan y se marcan como vistas. La Ayuda
 * abre su propia ventana para releerlas todas.
 *
 * Vive por encima de las rutas y no dentro de una pantalla: el juego cambia con la pestaña abierta,
 * así que vuelve a mirar cada poco y, si arriba hay otra entrada que al cargar, hay versión nueva (la
 * partida vive en el servidor, al recargar no se pierde nada). Mientras se juega no se recarga sola:
 * sale el botón «Recargar» (`ReloadButton`), y la página se recarga al ocultar la pestaña o al volver a
 * ella. El service worker (`game/pwa`) avisa por aquí mismo cuando lo desplegado cambia.
 */
export function NewsProvider({ children }) {
  // Si está abierta la ventana de releerlas.
  const [reading, setReading] = useState(false)
  const [news, setNews] = useState([])
  // Las que no se han visto y se notan jugando.
  const [fresh, setFresh] = useState([])
  // Si lo desplegado ya no es lo que corre en esta pestaña.
  const [stale, setStale] = useState(false)
  // Si ya se ha mirado si hay novedades sin ver.
  const [checked, setChecked] = useState(false)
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

    const reload = () => window.location.reload()

    // Una sola vez, avise quien avise primero.
    const announce = () => {
      if (changed) return
      changed = true
      clearInterval(interval)
      setStale(true)
      // Tanto al ocultarla como al volver (si ya estaba oculta): nunca en mitad de la partida.
      document.addEventListener('visibilitychange', reload)
    }

    const check = async () => {
      const list = await loadNews()
      if (alive) setChecked(true)
      if (!alive || changed || list === null) return

      if (loaded === null) {
        loaded = list
        setNews(list)
        const unseen = unseenNews(list, readSeen())
        const visible = unseen.filter((entry) => !entry.interno)
        setFresh(visible)
        // Todo lo nuevo es interno: no hay nada que contar, y queda visto.
        if (visible.length === 0 && unseen.length > 0) markSeen(list)
        return
      }

      if (!sameEntry(list[0], loaded[0])) announce()
    }

    window.addEventListener(NEW_VERSION, announce)
    interval = setInterval(check, CHECK_EVERY_MS)
    check()

    return () => {
      alive = false
      clearInterval(interval)
      window.removeEventListener(NEW_VERSION, announce)
      document.removeEventListener('visibilitychange', reload)
    }
  }, [])

  const markFresh = useCallback(() => {
    markSeen(news)
    setFresh([])
  }, [news])

  const close = useCallback(() => {
    markFresh()
    setReading(false)
  }, [markFresh])

  const open = inside && reading
  useEscape(close, open)

  const value = useMemo(() => ({
    // `null` si no hay nada que releer.
    reread: news.length > 0 ? () => setReading(true) : null,
    checked,
    fresh: fresh.slice(0, AUTO_MAX),
    more: Math.max(0, fresh.length - AUTO_MAX),
    markFresh,
    stale,
  }), [news, checked, fresh, markFresh, stale])

  return (
    <NewsContext.Provider value={value}>
      <NewsBusyContext.Provider value={!checked || open}>
        {children}
      </NewsBusyContext.Provider>
      {open && <NewsNotice entries={news} onClose={close} />}
    </NewsContext.Provider>
  )
}

/**
 * El botón de la versión nueva. No flota: cada pantalla lo pone dentro de lo suyo, para que no tape
 * nada. Sin versión nueva no pinta nada.
 */
export function ReloadButton() {
  const { stale } = useContext(NewsContext)
  if (!stale) return null
  return (
    <button
      type="button"
      className="btn news-reload"
      onClick={() => window.location.reload()}
      aria-label="Recargar: hay una versión nueva"
      title="Hay una versión nueva del juego"
    >
      Recargar
    </button>
  )
}

/** `{ reread, checked, fresh, more, markFresh, stale }`. */
export function useNews() {
  return useContext(NewsContext)
}

/** Si hay que esperar para abrir otra ventana: la de novedades abierta, o aún sin mirar si hay. */
export function useNewsBusy() {
  return useContext(NewsBusyContext)
}

/**
 * Una entrada del registro: solo el título, y el texto al pulsarlo. Las internas (`interno`: no se
 * notan jugando, pero el juego ha cambiado por dentro) llevan la marca y van más apagadas.
 */
function NewsEntry({ entry }) {
  const title = (
    <>
      <strong className="news-name">{entry.titulo}</strong>
      {entry.interno && <span className="news-tag stencil">Por dentro</span>}
    </>
  )
  return (
    <li className={entry.interno ? 'news-internal' : undefined}>
      {entry.texto ? (
        <details className="news-fold">
          <summary>{title}</summary>
          <p className="note">{entry.texto}</p>
        </details>
      ) : (
        <div className="news-plain">{title}</div>
      )}
    </li>
  )
}

/** Las entradas seguidas del mismo día, juntas: `[[día, entradas], …]`. */
function byDay(entries) {
  const days = []
  entries.forEach((entry) => {
    const day = formatDate(entry.fecha)
    if (days.at(-1)?.[0] !== day) days.push([day, []])
    days.at(-1)[1].push(entry)
  })
  return days
}

/** La entrada en la ventana de vuelta: la fecha y la frase para el jugador, sin el título. */
export function BriefEntry({ entry }) {
  return (
    <li>
      <span className="stencil">{formatDate(entry.fecha)}</span>
      <span className="news-name">{entry.texto || entry.titulo}</span>
    </li>
  )
}

/** La ventana de releerlas: las últimas que se notan jugando y, tras «Anteriores», todas. */
export function NewsNotice({ entries, onClose }) {
  const button = useRef(null)
  const [older, setOlder] = useState(false)
  useEffect(() => { button.current.focus() }, [])
  const latest = entries.filter((entry) => !entry.interno).slice(0, NOTICE_MAX)
  const shown = older ? entries : latest

  return (
    <div className="notice-scrim news-scrim" role="presentation">
      <div className="notice-card riveted news-card" role="dialog" aria-label="Novedades">
        <span className="notice-eyebrow">Registro de la colonia</span>
        <h2 className="news-title">Novedades</h2>

        <ul className="well news-list">
          {byDay(shown).map(([day, list]) => (
            <li key={day}>
              <span className="stencil">{day}</span>
              <ul className="news-day">
                {list.map((entry) => (
                  <NewsEntry key={`${entry.fecha} ${entry.titulo}`} entry={entry} />
                ))}
              </ul>
            </li>
          ))}
        </ul>

        {shown.length < entries.length && (
          <button type="button" className="btn btn-block" onClick={() => setOlder(true)}>
            Anteriores
          </button>
        )}
        <button type="button" className="btn btn-go btn-block" onClick={onClose} ref={button}>
          Entendido
        </button>
      </div>
    </div>
  )
}
