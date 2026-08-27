import { useCallback, useEffect, useState } from 'react'

import api from '../api/client'
import Glyph from './Glyph'
import { useEscape } from '../hooks/useEscape'

/**
 * **El inventario de edificaciones**: cuántas tengo de cada clase y cuántas hay.
 *
 * > «Hazme un botón de debug que me muestre una lista de las edificaciones y me muestre las que ya
 * > tengo / las totales. Y que se muestren todos los edificios del mapa, incluso aunque no haya
 * > construido nada (puedo tener un 0/1). De esta manera también sabré cuántas grúas, torres vigías,
 * > etc. hay en el juego.»
 *
 * Sale **el catálogo entero**, incluso lo que no tienes: la pregunta que contesta esta lista es «¿qué
 * me falta?», y lo que falta es justo lo que no está en la colonia.
 *
 * Lo interesante es el denominador, y hay tres clases porque son tres cosas distintas (ver
 * `views.get_stock`):
 *
 * * **Enterrado** — grúas, vigías, recolector: el mapa reparte un número fijo, así que `0/3` es una
 *   cifra de verdad, y al lado va **cuántos quedan por desenterrar en esta partida**, que es lo que
 *   dice si merece la pena seguir empujando en una dirección.
 * * **Único** — La Fragua, los talleres: `0/1` por definición.
 * * **Sin tope** — bancos, placas, fábricas: el denominador es el terreno, así que va la cifra sola.
 *
 * Es una herramienta de depuración porque **puede que no se quede**: el jugador dijo «no sé si es una
 * feature que implementaré o no». Vive detrás del interruptor de depuración como los otros cuatro
 * botones de la esquina, y el día que se decida que es del juego, lo único que hay que mover es el
 * botón — la lista ya es una lista de jugar, no un volcado.
 */
export default function DebugStock({ config }) {
  const [open, setOpen] = useState(false)
  const [rows, setRows] = useState(null)
  const [error, setError] = useState(null)

  const load = useCallback(async () => {
    try {
      const res = await api.get('/marsform/stock/')
      setRows(res.data.buildings)
    } catch (e) {
      setError(e.response?.data?.error || 'No se ha podido leer el inventario')
    }
  }, [])

  useEffect(() => {
    if (!open) return
    setError(null)
    load()
  }, [open, load])

  // Escape cierra la bandeja, como en todo lo demás que se abre encima del mapa.
  useEscape(() => setOpen(false), open)

  if (!config?.debug?.tools) return null

  return (
    <>
      <button
        type="button"
        className="hud-debug is-stock"
        onClick={() => setOpen(true)}
        title="Depuración: qué edificios tengo y cuántos hay en el mapa"
      >
        <Glyph name="build" size={12} />
        debug: edificios
      </button>

      {open && (
        <div className="world-shell" onClick={() => setOpen(false)} role="presentation">
          <div
            className="plate riveted stock-plate"
            onClick={(event) => event.stopPropagation()}
            role="presentation"
          >
            <header className="world-head">
              <p className="world-title">Edificaciones</p>
              <button type="button" className="btn btn-sm" onClick={() => setOpen(false)}>
                <Glyph name="exit" size={12} /> Cerrar
              </button>
            </header>

            {error && <p className="alarm">{error}</p>}
            {!rows && !error && <p className="note">Contando…</p>}

            {rows && (
              <div className="stock-list">
                {rows.map((row) => (
                  <div
                    className={`stock-row${row.mine > 0 ? ' is-mine' : ''}`}
                    key={row.key}
                  >
                    <span className="stock-name">
                      {row.name}
                      {row.siege_only && <span className="stock-tag">solo asedio</span>}
                      {row.buried && <span className="stock-tag is-buried">enterrado</span>}
                    </span>
                    <span className="stock-count">
                      <strong>{row.mine}</strong>
                      {row.total != null ? ` / ${row.total}` : ''}
                      {row.building > 0 && (
                        <span className="stock-works">+{row.building} en obra</span>
                      )}
                    </span>
                    <span className="stock-left">
                      {row.left > 0 ? `${row.left} sin desenterrar` : ''}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  )
}
