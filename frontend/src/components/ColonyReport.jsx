import { useCallback, useEffect, useRef, useState } from 'react'
import api from '../api/client'
import { useEscape } from '../hooks/useEscape'
import { formatLeft } from '../game/clock'
import { formatAmount, resourceMeta } from '../game/resources'
import { formatPlanet } from '../game/terraform'
import BuildingArt from './BuildingArt'
import Glyph from './Glyph'
import { BriefEntry } from './News'

/** Si el parte trae algo que enseñar: los almacenes llenos y las cuadrillas paradas no cuentan. */
function hasSomethingToTell(report) {
  return ['obras', 'celdas', 'reservas', 'planeta', 'historia'].some((key) => report[key].length > 0)
}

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
      .then((res) => {
        const { parte } = res.data
        if (parte && !hasSomethingToTell(parte)) {
          // Sin nada que contar no sale la ventana, y se da por leído.
          setReport(null)
          return api.post('/marsform/parte/cerrar/')
        }
        setReport(parte)
        return undefined
      })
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
 * Las obras van en una ficha por edificio y las celdas en una sola. Cada ficha y cada vuelta de
 * explorador es un botón: cierra la ventana, que queda leída, y lleva allí (`onGo`); una ficha de
 * varias lleva a la primera.
 */
export default function ColonyReport({ report, scouts = [], news = [], more = 0, onClose, onGo }) {
  if (!report && scouts.length === 0 && news.length === 0) return null
  return (
    <ReturnCard
      report={report} scouts={scouts} news={news} more={more}
      onClose={onClose} onGo={onGo}
    />
  )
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

/** Las obras del parte juntas por edificio, en el orden en que sale cada uno. */
function byBuilding(works) {
  const groups = new Map()
  for (const work of works) {
    const group = groups.get(work.nombre)
    if (group) group.push(work)
    else groups.set(work.nombre, [work])
  }
  return [...groups.values()]
}

function ReturnCard({ report, scouts, news, more, onClose, onGo }) {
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

  const go = (target) => {
    onClose()
    onGo?.(target)
  }
  /** La ficha de un grupo de obras o de celdas. `name` es lo que se lee sin ver el dibujo. */
  const chip = (key, [first], name, icon, text) => (
    <button
      key={key}
      type="button"
      className="franja-item parte-ir"
      aria-label={name}
      onClick={() => go({ x: first.x, y: first.y })}
    >
      {icon}
      <span>{text} ›</span>
    </button>
  )
  const works = report ? byBuilding(report.obras) : []
  const cells = report?.celdas ?? []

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
          {(works.length > 0 || cells.length > 0) && (
            <li className="parte-celdas">
              {works.map((group) => {
                const [{ nombre, plano, nivel }] = group
                const alone = group.length === 1
                return chip(
                  nombre,
                  group,
                  alone ? `${nombre}, nivel ${nivel}` : `${group.length} obras de ${nombre}`,
                  <BuildingArt kind={plano} size={40} level={nivel} />,
                  alone ? `${nombre} ${nivel}` : `${nombre} ×${group.length}`,
                )
              })}
              {cells.length > 0 && chip(
                'celdas',
                cells,
                cells.length === 1 ? '1 celda nueva' : `${cells.length} celdas nuevas`,
                <Glyph name="flag" size={18} />,
                `+${cells.length}`,
              )}
            </li>
          )}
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
