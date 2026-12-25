import { useCallback, useEffect, useRef, useState } from 'react'
import api from '../api/client'
import { useEscape } from '../hooks/useEscape'
import { formatLeft } from '../game/clock'
import { formatAmount } from '../game/resources'
import { formatPlanet } from '../game/terraform'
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
 */
export default function ColonyReport({ report, onClose }) {
  const waiting = useNewsBusy()
  if (!report || waiting) return null
  return <ReportCard report={report} onClose={onClose} />
}

function Section({ title, lines }) {
  if (lines.length === 0) return null
  return (
    <li>
      <span className="stencil">{title}</span>
      {lines.map((line) => <p key={line} className="note">{line}</p>)}
    </li>
  )
}

function ReportCard({ report, onClose }) {
  const button = useRef(null)
  useEscape(onClose)
  useEffect(() => { button.current.focus() }, [])

  const idle = report.cuadrillas_libres
  const full = report.llenos.map((name) => `Almacén de ${name.toLowerCase()} lleno: ya no entra más.`)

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
          <Section
            title="Obras terminadas"
            lines={report.obras.map(
              (work) => `${work.nombre} (${work.x}, ${work.y}), nivel ${work.nivel}`)}
          />
          <Section
            title={`Celdas conquistadas: ${report.celdas.length}`}
            lines={report.celdas.length > 0
              ? [report.celdas.map((cell) => `(${cell.x}, ${cell.y})`).join(' · ')]
              : []}
          />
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
          <Section
            title="Por decidir"
            lines={[
              ...full,
              ...(idle > 0
                ? [idle === 1 ? '1 cuadrilla de obra parada.' : `${idle} cuadrillas de obra paradas.`]
                : []),
            ]}
          />
        </ul>

        <button type="button" className="btn btn-go btn-block" onClick={onClose} ref={button}>
          Entendido
        </button>
      </div>
    </div>
  )
}
