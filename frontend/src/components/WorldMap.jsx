import { useCallback, useEffect, useRef, useState } from 'react'

import api from '../api/client'
import { segundaMaquina } from '../game/convoy'
import { cacheMap, inWorld } from '../game/terrain'
import { inFog, knownCells } from '../game/niebla'
import { WORKSHOP_ROLE } from '../render/buildings'
import Glyph from './Glyph'
import RoleBadge from './RoleBadge'
import { useEscape } from '../hooks/useEscape'

/**
 * **El sector entero, en pequeño**: cómo vas.
 *
 * > «Quiero un botón que abra un mapa y que me muestre el mapa entero en pequeño, para yo ver cómo
 * > voy del juego.»
 *
 * El mapa de jugar viaja por ventanas —un radio alrededor de la cámara— porque el sector son 10.201
 * celdas y pintarlas todas a 96 píxeles no cabe en ninguna pantalla. Esto es la otra pregunta: no
 * *dónde pongo esto* sino **cuánto llevo**, y para eso hace falta todo el sector y ningún detalle.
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

  // El dibujo, a los píxeles que de verdad ocupa el lienzo: se ve a `min(640px, 70vh)` y uno
  // dibujado más pequeño y estirado sale borroso. Se repinta si cambia ese lado (la ventana).
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !data) return undefined
    const radius = Number(data.radius ?? 50)
    const side = radius * 2 + 1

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
        const left = edge(x + radius)
        const top = edge(y + radius)
        ctx.fillRect(
          left - margin, top - margin,
          edge(x + radius + 1) - left + margin * 2, edge(y + radius + 1) - top + margin * 2,
        )
      }

      // El fondo: lo que hay fuera del sector, y dentro el regolito.
      ctx.fillStyle = BEYOND
      ctx.fillRect(0, 0, size, size)
      ctx.fillStyle = GROUND
      ctx.fillRect(0, 0, size, size)

      // Lo tuyo.
      ctx.fillStyle = YOURS
      ;(data.cells ?? []).forEach(([x, y]) => paint(x, y))

      // El Núcleo, y los anillos de diez en diez: es lo que convierte una mancha en una distancia.
      const line = Math.max(1, Math.round(dpr))
      ctx.strokeStyle = 'rgba(20,14,11,.35)'
      ctx.lineWidth = line
      for (let ring = 10; ring <= radius; ring += 10) {
        const from = edge(radius - ring)
        const width = edge(radius + ring + 1) - from
        ctx.strokeRect(from + line / 2, from + line / 2, width, width)
      }
      ctx.fillStyle = '#FFE7A8'
      paint(config?.origin?.x ?? 0, config?.origin?.y ?? 0, line)
    }

    const observer = new ResizeObserver(draw)
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [open, data, config])

  if (!open) return null

  const owned = Number(data?.owned ?? 0)

  const radius = Number(data?.radius ?? 50)
  const side = radius * 2 + 1

  // Los chasis que aún no tienes y que la niebla deja ver, más la segunda máquina, que se ve
  // siempre (#683). La misma regla que el mapa grande.
  const missing = []
  const seed = player?.map_seed
  if (data && seed != null) {
    const unlocked = new Set(player?.unlocked ?? [])
    const known = knownCells(player)
    const goal = segundaMaquina(config, player)?.key
    cacheMap(config?.caches?.bands ?? [], Number(seed)).forEach((key, cell) => {
      const role = WORKSHOP_ROLE[key]
      const [x, y] = cell.split(',').map(Number)
      if (!role || unlocked.has(key)) return
      if (!inWorld(x, y, config, config?.origin) || (key !== goal && inFog(known, x, y))) return
      missing.push({ key, role, x, y })
    })
  }

  const go = (x, y) => {
    onGo?.(x, y)
    onClose?.()
  }

  /** Llevar la cámara del mapa grande a donde se pulse aquí. */
  const jump = (event) => {
    const canvas = canvasRef.current
    if (!canvas || !data) return
    const box = canvas.getBoundingClientRect()
    // Cada celda ocupa un tramo entero desde su borde izquierdo: se trunca, no se redondea.
    const x = Math.floor(((event.clientX - box.left) / box.width) * side) - radius
    const y = Math.floor(((event.clientY - box.top) / box.height) * side) - radius
    if (!inWorld(x, y, config, config?.origin)) return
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
            {missing.map((one) => (
              <button
                type="button"
                key={one.key}
                className="world-chassis"
                style={{
                  left: `${((one.x + radius + 0.5) / side) * 100}%`,
                  top: `${((one.y + radius + 0.5) / side) * 100}%`,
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
