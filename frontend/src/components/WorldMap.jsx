import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import api from '../api/client'
import { segundaMaquina } from '../game/convoy'
import { encuadre } from '../game/encuadre'
import { cacheMap, inWorld } from '../game/terrain'
import { inFog, knownCells } from '../game/niebla'
import { WORKSHOP_ROLE } from '../render/buildings'
import Glyph from './Glyph'
import RoleBadge from './RoleBadge'
import { useEscape } from '../hooks/useEscape'

/**
 * **El mapa del sector, en pequeño**: cómo vas.
 *
 * > «Quiero un botón que abra un mapa y que me muestre el mapa entero en pequeño, para yo ver cómo
 * > voy del juego.»
 *
 * El mapa de jugar viaja por ventanas —un radio alrededor de la cámara— porque el sector son 10.201
 * celdas y pintarlas todas a 96 píxeles no cabe en ninguna pantalla. Esto es la otra pregunta: no
 * *dónde pongo esto* sino **cuánto llevo**, y para eso hace falta todo lo conocido y ningún detalle.
 *
 * El cuadro no enseña el sector entero, sino lo conocido, lo tuyo y las máquinas que faltan, con un
 * margen y la niebla en el borde (#681). Ver `game/encuadre`.
 *
 * ### Qué se dibuja, y qué no
 *
 * Lo tuyo (suelo, edificios, talleres y obras abiertas, todo igual) y **las máquinas que te faltan**,
 * cada una con su chapa: son los únicos destinos, y en un mapa de «cómo voy» la mitad de la
 * respuesta es «y ahora hacia dónde». Los cofres se abren solos y los edificios enterrados no
 * enseñan nada nuevo, así que aquí no salen (en el mapa grande, sí).
 *
 * Nada de niveles, silos ni caudales: a dos píxeles por celda no se puede enseñar un nivel, y
 * añadirlo sería un mapa que hay que aprender a leer para contestar una pregunta de un vistazo.
 *
 * ### De dónde salen los datos
 *
 * De `views.get_overview`, que manda una fila por celda conquistada —coordenada y un código— y las
 * obras abiertas. Doscientas celdas son cuatro kilobytes. Se pide **al abrir** y no en cada
 * sincronización: es una pantalla que se consulta, no un panel que vive encendido.
 */

const YOURS = '#6B8E4E' // suelo, edificios, talleres y obras
const GROUND = '#8A5A38'
const FOG = '#4E3627'
const BEYOND = '#231A14'

export default function WorldMap({
  config, player, soldierTypes, open, onClose, onGo,
}) {
  // Escape lo cierra, y se apunta solo mientras está abierto: cerrado no tiene nada que deshacer y
  // la tecla es de quien esté encima. Ver `useEscape`.
  useEscape(onClose, open)
  const canvasRef = useRef(null)
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)

  const load = useCallback(async () => {
    try {
      const res = await api.get('/marsform/overview/')
      setData(res.data)
    } catch (e) {
      setError(e.response?.data?.error || 'No se ha podido leer el sector')
    }
  }, [])

  useEffect(() => {
    if (!open) return
    setError(null)
    load()
  }, [open, load])

  // Lo que se enseña: lo usan el dibujo, las chapas y `jump`.
  const view = useMemo(() => {
    if (!data) return null
    const radius = Number(data.radius ?? 50)
    const sector = { world: { radius } }
    const origin = [config?.origin?.x ?? 0, config?.origin?.y ?? 0]
    const known = knownCells(player)

    // Los chasis que aún no tienes y que la niebla deja ver, más la segunda máquina, que se ve
    // siempre (#683). La misma regla que el mapa grande.
    const missing = []
    const seed = player?.map_seed
    if (seed != null) {
      const unlocked = new Set(player?.unlocked ?? [])
      const goal = segundaMaquina(config, player)?.key
      cacheMap(config?.caches?.bands ?? [], Number(seed)).forEach((key, cell) => {
        const role = WORKSHOP_ROLE[key]
        const [x, y] = cell.split(',').map(Number)
        if (!role || unlocked.has(key)) return
        if (!inWorld(x, y, sector, config?.origin) || (key !== goal && inFog(known, x, y))) return
        missing.push({ key, role, x, y })
      })
    }

    const frame = encuadre(known, [
      origin, ...(data.cells ?? []), ...missing.map((one) => [one.x, one.y]),
    ])
    return { radius, sector, origin, known, missing, frame }
  }, [data, config, player])

  // El dibujo, a los píxeles que de verdad ocupa el lienzo: se ve a `min(640px, 70vh)` y uno
  // dibujado más pequeño y estirado sale borroso. Se repinta si cambia ese lado (la ventana).
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !view) return undefined
    const { radius, sector, origin, known, frame } = view
    const { side } = frame

    const draw = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const size = Math.round(canvas.clientWidth * dpr)
      if (!size) return
      canvas.width = size
      canvas.height = size
      const ctx = canvas.getContext('2d')

      // El borde izquierdo (o de arriba) de la columna `i`, en píxeles enteros: sin costuras.
      const edge = (i) => Math.round((i * size) / side)
      const paint = (x, y, margin = 0) => {
        const left = edge(x - frame.x)
        const top = edge(y - frame.y)
        ctx.fillRect(
          left - margin, top - margin,
          edge(x - frame.x + 1) - left + margin * 2, edge(y - frame.y + 1) - top + margin * 2,
        )
      }

      // El fondo: lo que hay fuera del sector. Dentro, regolito o niebla.
      ctx.fillStyle = BEYOND
      ctx.fillRect(0, 0, size, size)
      for (let x = frame.x; x < frame.x + side; x++) {
        for (let y = frame.y; y < frame.y + side; y++) {
          if (!inWorld(x, y, sector, config?.origin)) continue
          ctx.fillStyle = inFog(known, x, y) ? FOG : GROUND
          paint(x, y)
        }
      }

      // Lo tuyo.
      ctx.fillStyle = YOURS
      ;(data.cells ?? []).forEach(([x, y]) => paint(x, y))

      // El Núcleo, y los anillos de diez en diez: es lo que convierte una mancha en una distancia.
      // Los que caen fuera del encuadre no se ven.
      const line = Math.max(1, Math.round(dpr))
      ctx.strokeStyle = 'rgba(20,14,11,.35)'
      ctx.lineWidth = line
      const [ox, oy] = origin
      for (let ring = 10; ring <= radius; ring += 10) {
        const left = edge(ox - ring - frame.x)
        const top = edge(oy - ring - frame.y)
        ctx.strokeRect(
          left + line / 2, top + line / 2,
          edge(ox + ring + 1 - frame.x) - left, edge(oy + ring + 1 - frame.y) - top,
        )
      }
      ctx.fillStyle = '#FFE7A8'
      paint(ox, oy, line)
    }

    const observer = new ResizeObserver(draw)
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [open, data, view, config])

  if (!open) return null

  const owned = Number(data?.owned ?? 0)

  const go = (x, y) => {
    onGo?.(x, y)
    onClose?.()
  }

  /** Llevar la cámara del mapa grande a donde se pulse aquí. */
  const jump = (event) => {
    const canvas = canvasRef.current
    if (!canvas || !view) return
    const { sector, frame } = view
    const box = canvas.getBoundingClientRect()
    // Cada celda ocupa un tramo entero desde su borde izquierdo: se trunca, no se redondea.
    const x = Math.floor(((event.clientX - box.left) / box.width) * frame.side) + frame.x
    const y = Math.floor(((event.clientY - box.top) / box.height) * frame.side) + frame.y
    if (!inWorld(x, y, sector, config?.origin)) return
    go(x, y)
  }

  return (
    <div className="world-shell" onClick={onClose} role="presentation">
      <div
        className="plate riveted world-plate"
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-label="El sector"
      >
        <header className="world-head">
          <p className="note world-sub">
            <strong>{owned}</strong>
          </p>
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Cerrar">
            <Glyph name="close" size={12} />
          </button>
        </header>

        {error && <p className="alarm">{error}</p>}
        {!data && !error && <p className="note">Cargando el sector…</p>}

        <div className="world-board">
          <div className="world-sheet">
            <canvas ref={canvasRef} className="world-canvas" onClick={jump} />
            {/* Las chapas van encima del lienzo y no dentro: miden 16 px se escale como se escale. */}
            {view?.missing.map((one) => (
              <button
                type="button"
                key={one.key}
                className="world-chassis"
                style={{
                  left: `${((one.x - view.frame.x + 0.5) / view.frame.side) * 100}%`,
                  top: `${((one.y - view.frame.y + 0.5) / view.frame.side) * 100}%`,
                }}
                onClick={() => go(one.x, one.y)}
                aria-label={soldierTypes?.find((t) => t.key === one.key)?.name ?? one.key}
              >
                <RoleBadge role={one.role} size={16} />
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
