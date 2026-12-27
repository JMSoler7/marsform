import { useCallback, useEffect, useRef, useState } from 'react'
import api from '../api/client'
import { useEscape } from '../hooks/useEscape'
import { formatLeft } from '../game/clock'
import { formatAmount, resourceMeta } from '../game/resources'
import { formatPlanet } from '../game/terraform'
import BuildingArt from './BuildingArt'
import Glyph from './Glyph'
import { BriefEntry } from './News'

/**
 * Si el parte abre la ventana por sí solo. Las subidas de reservas y de Marte no bastan (salen si
 * la ventana se abre por otra cosa); los almacenes llenos y las cuadrillas paradas no cuentan.
 */
function hasSomethingToTell(report) {
  return ['obras', 'celdas', 'historia'].some((key) => report[key].length > 0)
}

/** Las subidas que acompañan a la ventana cuando ya se abre por otra cosa. */
function hasRises(report) {
  return report.reservas.length > 0 || report.planeta.length > 0
}

/** Cada cuánto se le dice al servidor que se sigue jugando. */
const BEAT_MS = 60 * 1000

/**
 * Lo que toca contar al volver: el parte (o `null`) y los exploradores que han vuelto fuera.
 *
 * Se pide al abrir el mapa y al volver a la pestaña; si ha pasado bastante rato fuera lo decide el
 * servidor (`views.get_report`). Para que «fuera» sea de verdad fuera, mientras se juega y al
 * ocultar la pestaña se renueva la última visita. Con la ventana pendiente de cerrar no se renueva.
 */
export function useColonyReport() {
  const [report, setReport] = useState(null)
  const [scouts, setScouts] = useState([])
  // Si el servidor ya ha contestado: hasta entonces la ventana de vuelta espera, para salir entera.
  const [loaded, setLoaded] = useState(false)
  // Preguntando: aún no se sabe si un explorador de vuelta es de la ventana o de la partida en curso.
  const [pending, setPending] = useState(true)
  const asking = useRef(true)
  const holding = useRef(false)
  const lastBeat = useRef(Date.now())

  const renew = useCallback(() => {
    lastBeat.current = Date.now()
    api.post('/marsform/parte/cerrar/').catch(() => {})
  }, [])

  const load = useCallback(() => {
    asking.current = true
    lastBeat.current = Date.now()
    setPending(true)
    api.get('/marsform/parte/')
      .then((res) => {
        const { parte, vueltas } = res.data
        const shown = parte && (hasSomethingToTell(parte) || (vueltas.length > 0 && hasRises(parte)))
          ? parte
          : null
        setReport(shown)
        setScouts(vueltas)
        holding.current = !!shown || vueltas.length > 0
        if (!holding.current) renew()
      })
      .catch(() => {})
      .finally(() => {
        asking.current = false
        setPending(false)
        setLoaded(true)
      })
  }, [renew])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    const busy = () => asking.current || holding.current
    const onChange = () => {
      if (!document.hidden) load()
      else if (!busy()) renew()
    }
    const timer = setInterval(() => {
      if (document.hidden || busy()) return
      // Si el reloj ha dado un salto, el equipo ha estado dormido: eso es volver.
      if (Date.now() - lastBeat.current > 5 * BEAT_MS) load()
      else renew()
    }, BEAT_MS)
    document.addEventListener('visibilitychange', onChange)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onChange)
    }
  }, [load, renew])

  /** Quitarlo sin darlo por leído: al reiniciar la partida ya no vale. */
  const drop = useCallback(() => {
    holding.current = false
    setReport(null)
    setScouts([])
  }, [])

  const close = useCallback(() => {
    drop()
    renew()
  }, [drop, renew])

  return { report, scouts, loaded, pending, close, drop }
}

/**
 * **La ventana de vuelta, una sola**: el parte de la colonia arriba y, debajo y plegadas, las
 * novedades del juego. Las novedades solas no la abren. Recibe todo por props para que `mapcheck` la monte sin servidor.
 *
 * `scouts` son los exploradores que han vuelto mientras no estabas y `news`, las novedades sin ver (`useNews`).
 *
 * Las obras van en una ficha por edificio y las celdas en una sola. Cada ficha y cada vuelta de
 * explorador es un botón: cierra la ventana, que queda leída, y lleva allí (`onGo`); una ficha de
 * varias lleva a la primera.
 */
export default function ColonyReport({ report, scouts = [], news = [], more = 0, onClose, onGo }) {
  if (!report && scouts.length === 0) return null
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

  const title = report ? 'Parte de la colonia' : 'Mientras no estabas'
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

        <ul className="well news-list">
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
        </ul>

        {news.length > 0 && (
          <details className="news-fold">
            <summary>Novedades del juego · {news.length + more}</summary>
            <ul className="well news-list">
              {news.map((entry) => (
                <BriefEntry key={`${entry.fecha} ${entry.titulo}`} entry={entry} />
              ))}
              {more > 0 && (
                <li className="note">
                  {more === 1 ? 'Y 1 cambio más, en la Ayuda.' : `Y ${more} cambios más, en la Ayuda.`}
                </li>
              )}
            </ul>
          </details>
        )}

        <button type="button" className="btn btn-go btn-block" onClick={onClose} ref={button}>
          Entendido
        </button>
      </div>
    </div>
  )
}
