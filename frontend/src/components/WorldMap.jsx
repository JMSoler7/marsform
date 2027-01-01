import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import api from '../api/client'
import { talleresPerdidos } from '../game/convoy'
import { encuadre } from '../game/encuadre'
import { inWorld } from '../game/terrain'
import { inFog, knownCells } from '../game/niebla'
import Glyph from './Glyph'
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

    // Los talleres por encontrar (#831): se ven todos, también a través de la niebla. La misma
    // regla que el mapa grande.
    // En una celda tuya ya no queda nada por encontrar, aunque su taller se haya mudado.
    const mias = new Set((data.cells ?? []).map(([x, y]) => `${x},${y}`))
    const missing = talleresPerdidos(config, player)
      .filter((one) => !mias.has(`${one.x},${one.y}`) && inWorld(one.x, one.y, sector, config?.origin))
    // El encuadre no se va hasta el último: lo conocido, y de la niebla solo el más cercano.
    const lejos = (one) => Math.max(Math.abs(one.x - origin[0]), Math.abs(one.y - origin[1]))
    const tapados = missing.filter((one) => inFog(known, one.x, one.y)).sort((a, b) => lejos(a) - lejos(b))
    const aLaVista = missing.filter((one) => !inFog(known, one.x, one.y))

    const frame = encuadre(known, [
      origin, ...(data.cells ?? []), ...[...aLaVista, ...tapados.slice(0, 1)].map((one) => [one.x, one.y]),
    ])
    // Solo las chapas que caben en el encuadre: las demás caerían fuera de la hoja.
    const dentro = missing.filter((one) => one.x >= frame.x && one.x < frame.x + frame.side
      && one.y >= frame.y && one.y < frame.y + frame.side)
    return { sector, origin, known, missing: dentro, frame }
  }, [data, config, player])

  // El dibujo, a los píxeles que de verdad ocupa el lienzo: se ve a `min(640px, 70vh)` y uno
  // dibujado más pequeño y estirado sale borroso. Se repinta si cambia ese lado (la ventana).
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !view) return undefined
    const { sector, origin, known, frame } = view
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

      // El Núcleo, un píxel más grande que su celda para que se vea.
      const line = Math.max(1, Math.round(dpr))
      const [ox, oy] = origin
      ctx.fillStyle = '#FFE7A8'
      paint(ox, oy, line)
    }

    const observer = new ResizeObserver(draw)
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [open, data, view, config])

  if (!open) return null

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
                key={`${one.x},${one.y}`}
                className="world-chassis"
                style={{
                  left: `${((one.x - view.frame.x + 0.5) / view.frame.side) * 100}%`,
                  top: `${((one.y - view.frame.y + 0.5) / view.frame.side) * 100}%`,
                }}
                onClick={() => go(one.x, one.y)}
                aria-label="Algo entre la niebla"
              >
                <span className="world-algo" />
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
