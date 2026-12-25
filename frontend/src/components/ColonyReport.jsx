import { useCallback, useEffect, useRef, useState } from 'react'
import api from '../api/client'
import { useEscape } from '../hooks/useEscape'
import { formatLeft } from '../game/clock'
import { formatAmount } from '../game/resources'
import { formatPlanet } from '../game/terraform'
import { textOf } from './FranjaAhora'
import { useNewsBusy } from './News'

/**
 * El parte que toca enseñar, o `null`. Qué ha cambiado y si toca lo decide el servidor
 * (`views.get_report`).
 *
 * Se pide al entrar en el mapa y al volver a una pestaña que ha estado oculta `seconds` o más (en el
 * móvil se vuelve sin recargar). No con cada sincronización: saldría a media partida.
 */
export function useColonyReport(seconds) {
  const [report, setReport] = useState(null)

  const load = useCallback(() => {
    api.get('/marsform/parte/')
      .then((res) => setReport(res.data.parte))
      .catch(() => {})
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

  return { report, close, drop }
}

/**
 * «El parte de la colonia»: lo primero que se ve al volver.
 *
 * Espera a que la ventana de «Mientras no estabas» esté cerrada, para no pisarse con ella. Recibe el
 * parte por props para que `mapcheck` lo monte sin servidor.
 *
 * Cada obra, celda y opción de `options` (las de la franja, `player.ahora.opciones`) es un botón:
 * cierra el parte, que queda leído, y lleva a donde se hace (`onGo`).
 */
export default function ColonyReport({ report, options, onClose, onGo }) {
  const waiting = useNewsBusy()
  if (!report || waiting) return null
  return <ReportCard report={report} options={options} onClose={onClose} onGo={onGo} />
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

function ReportCard({ report, options = [], onClose, onGo }) {
  const button = useRef(null)
  useEscape(onClose)
  useEffect(() => { button.current.focus() }, [])

  const idle = report.cuadrillas_libres
  const full = report.llenos.map((name) => `Almacén de ${name.toLowerCase()} lleno: ya no entra más.`)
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
      <div className="notice-card riveted news-card" role="dialog" aria-label="Parte de la colonia">
        <span className="notice-eyebrow">Desde hace {formatLeft(report.segundos)}</span>
        <h2 className="news-title">Parte de la colonia</h2>

        <ul className="well news-list">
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
        </ul>

        <button type="button" className="btn btn-go btn-block" onClick={onClose} ref={button}>
          Entendido
        </button>
      </div>
    </div>
  )
}
