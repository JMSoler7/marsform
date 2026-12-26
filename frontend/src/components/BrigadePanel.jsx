import { useCallback, useEffect, useState } from 'react'

import api from '../api/client'
import Glyph from './Glyph'
import AmountTags from './AmountTags'

/**
 * **Dónde invertir**: la mejor compra para la brigada, en una línea, y hasta dónde llega.
 *
 * La mejor compra la calcula el servidor (`brigade._best`). Se pide aquí y no viaja con el jugador
 * porque el informe cuesta cincuenta llamadas a la aritmética de la obra (ver `brigade.reach`) y
 * sólo interesa mientras esta pestaña está abierta.
 */
export default function BrigadePanel() {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)

  const load = useCallback(async () => {
    try {
      const res = await api.get('/marsform/brigade/')
      setData(res.data)
    } catch (e) {
      setError(e.response?.data?.error || 'No se ha podido leer la brigada')
    }
  }, [])

  useEffect(() => { load() }, [load])

  if (error) return <p className="alarm">{error}</p>
  if (!data) return <p className="note">Midiendo la brigada…</p>

  const best = data.best
  const what = !best ? null
    : best.what === 'garage' ? `Cochera · ${best.chassis}` : `${best.chassis} ${best.level}`

  return (
    <div className="card brigade-advice">
      {best ? (
        <p
          className="advice-head"
          title={best.what === 'garage'
            ? `${best.kind === 'ampliar' ? 'Ampliar' : 'Otra'} cochera: ahorra en cada obra`
            : `Subir a serie ${best.level}: ahorra en cada obra`}
        >
          <Glyph name="upgrade" size={13} />
          <strong>{what}</strong>
          <span className="advice-gain">−{Math.round(best.saves_share * 100)} %</span>
          <AmountTags amounts={best.price} />
        </p>
      ) : (
        <p className="note">Nada que comprar.</p>
      )}

      {/* El alcance, que es la cifra de «cómo voy». El candado: a partir de ahí las celdas piden un
          chasis que no tienes, y eso no se arregla con dinero. */}
      <p className="advice-reach">
        <span className="stat-label">Alcance</span> · anillo {data.reach?.ring}
        {data.reach?.blocked && (
          <span
            className="advice-lock"
            role="img"
            aria-label={`Falta un chasis en el anillo ${data.reach.wall}`}
            title={`Falta un chasis en el anillo ${data.reach.wall}`}
          >
            <Glyph name="lock" size={13} />
          </span>
        )}
      </p>
    </div>
  )
}
