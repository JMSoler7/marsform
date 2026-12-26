import { useCallback, useEffect, useRef, useState } from 'react'
import api from '../api/client'
import { useEscape } from '../hooks/useEscape'
import { formatLeft } from '../game/clock'
import { formatAmount, resourceMeta } from '../game/resources'
import { formatPlanet } from '../game/terraform'
import { textOf } from './FranjaAhora'
import { BriefEntry } from './News'

/**
 * El parte que toca enseñar, o `null`. Qué ha cambiado y si toca lo decide el servidor
 * (`views.get_report`).
 *
 * Se pide al entrar en el mapa y al volver a una pestaña que ha estado oculta `seconds` o más (en el
 * móvil se vuelve sin recargar). No con cada sincronización: saldría a media partida.
 */
export function useColonyReport(seconds) {
  const [report, setReport] = useState(null)
  // Si el servidor ya ha contestado: hasta entonces la ventana de vuelta espera, para salir entera.
  const [loaded, setLoaded] = useState(false)

  const load = useCallback(() => {
    api.get('/marsform/parte/')
      .then((res) => setReport(res.data.parte))
      .catch(() => {})
      .finally(() => setLoaded(true))
  }, [])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    let hiddenAt = null
    const onChange = () => {
      if (document.hidden) hiddenAt = Date.now()
      else if (hiddenAt !== null && seconds != null && Date.now() - hiddenAt >= seconds * 1000) load()
    }
    document.addEventListener('visibilitychange', onChange)
    return () => document.removeEventListener('visibilitychange', onChange)
  }, [load, seconds])

  /** Cerrarlo es lo que renueva la foto de la última visita. */
  const close = useCallback(() => {
    setReport(null)
    api.post('/marsform/parte/cerrar/').catch(() => {})
  }, [])

  /** Quitarlo sin darlo por leído: al reiniciar la partida ya no vale. */
  const drop = useCallback(() => setReport(null), [])

  return { report, loaded, close, drop }
}

/**
 * **La ventana de vuelta, una sola**: el parte de la colonia arriba y, debajo y plegadas, las
 * novedades del juego. Recibe todo por props para que `mapcheck` la monte sin servidor.
 *
 * `scouts` son las vueltas de explorador sin ver y `news`, las novedades sin ver (`useNews`). Si no
 * hay nada de la colonia, las novedades salen desplegadas: no hay otra cosa que mirar.
 *
 * Cada obra, celda y opción de `options` (las de la franja, `player.ahora.opciones`) es un botón:
 * cierra la ventana, que queda leída, y lleva a donde se hace (`onGo`).
 */
export default function ColonyReport({ report, scouts = [], news = [], more = 0, options, onClose, onGo }) {
  if (!report && scouts.length === 0 && news.length === 0) return null
  return (
    <ReturnCard
      report={report} scouts={scouts} news={news} more={more}
      options={options} onClose={onClose} onGo={onGo}
    />
  )
}

function Section({ title, lines = [], children }) {
  if (lines.length === 0 && !children) return null
  return (
    <li>
      <span className="stencil">{title}</span>
      {lines.map((line) => <p key={line} className="note">{line}</p>)}
      {children}
    </li>
  )
}

function ReturnCard({ report, scouts, news, more, options = [], onClose, onGo }) {
  const button = useRef(null)
  useEscape(onClose)
  useEffect(() => { button.current.focus() }, [])

  const colony = !!report || scouts.length > 0
  const title = report ? 'Parte de la colonia' : 'Mientras no estabas'
  const entries = (
    <ul className="well news-list">
      {news.map((entry) => <BriefEntry key={`${entry.fecha} ${entry.titulo}`} entry={entry} />)}
      {more > 0 && (
        <li className="note">
          {more === 1 ? 'Y 1 cambio más, en la Ayuda.' : `Y ${more} cambios más, en la Ayuda.`}
        </li>
      )}
    </ul>
  )

  const idle = report?.cuadrillas_libres ?? 0
  const full = (report?.llenos ?? []).map(
    (name) => `Almacén de ${name.toLowerCase()} lleno: ya no entra más.`)
  const pending = [
    ...full,
    ...(idle > 0
      ? [idle === 1 ? '1 cuadrilla de obra parada.' : `${idle} cuadrillas de obra paradas.`]
      : []),
  ]
  const choices = options.slice(0, 3)

  const go = (target) => {
    onClose()
    onGo?.(target)
  }
  /** Los botones de las celdas y las obras, en fila. */
  const places = (list, label) => list.length > 0 && (
    <div className="parte-celdas">
      {list.map((one) => (
        <button
          key={`${one.x},${one.y},${one.nivel ?? ''}`}
          type="button"
          className="franja-item parte-ir"
          onClick={() => go({ x: one.x, y: one.y })}
        >
          {label(one)} ›
        </button>
      ))}
    </div>
  )

  return (
    <div className="notice-scrim" role="presentation">
      <div className="notice-card riveted news-card" role="dialog" aria-label={title}>
        <span className="notice-eyebrow">
          {report ? `Desde hace ${formatLeft(report.segundos)}` : 'Registro de la colonia'}
        </span>
        <h2 className="news-title">{title}</h2>

        {colony && <ul className="well news-list">
          {scouts.map((one) => (
            <li key={one.id}>
              <span className="stencil">Explorador de vuelta</span>
              <div className="parte-celdas">
                <button type="button" className="franja-item parte-ir" onClick={() => go({ x: one.x, y: one.y })}>
                  ({one.x}, {one.y}){one.yacimiento
                    && ` · yacimiento de ${resourceMeta(one.yacimiento).label.toLowerCase()}`} ›
                </button>
              </div>
            </li>
          ))}
          {report && <>
          {report.historia.map((story) => (
            <li key={story.key}>
              <span className="stencil">{story.name}: {story.titulo}</span>
              <p className="note">{story.texto}</p>
            </li>
          ))}
          <Section title="Obras terminadas">
            {places(report.obras, (work) => `${work.nombre} (${work.x}, ${work.y}), nivel ${work.nivel}`)}
          </Section>
          <Section title={`Celdas conquistadas: ${report.celdas.length}`}>
            {places(report.celdas, (cell) => `(${cell.x}, ${cell.y})`)}
          </Section>
          <Section
            title="Reservas"
            lines={report.reservas.map(
              (one) => `+${formatAmount(one.subida)} ${one.unidad} de ${one.name.toLowerCase()}`)}
          />
          <Section
            title="Marte"
            lines={report.planeta.map(
              (one) => `+${formatPlanet(one.subida)} ${one.unidad} de ${one.name.toLowerCase()}`)}
          />
          <Section title="Por decidir" lines={pending}>
            {choices.length > 0 && (
              <div className="parte-opciones">
                {choices.map((option) => {
                  const [verb, detail] = textOf(option)
                  return (
                    <button
                      key={option.tipo}
                      type="button"
                      className={`franja-item parte-ir${option.tipo === 'almacen' ? ' is-full' : ''}`}
                      onClick={() => go(option)}
                    >
                      <b>{verb}</b>
                      <span className="franja-detail">· {detail} ›</span>
                    </button>
                  )
                })}
              </div>
            )}
          </Section>
          </>}
        </ul>}

        {news.length > 0 && (colony ? (
          <details className="news-fold">
            <summary>Novedades del juego · {news.length + more}</summary>
            {entries}
          </details>
        ) : entries)}

        <button type="button" className="btn btn-go btn-block" onClick={onClose} ref={button}>
          Entendido
        </button>
      </div>
    </div>
  )
}
