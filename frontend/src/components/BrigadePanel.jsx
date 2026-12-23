import { useCallback, useEffect, useState } from 'react'

import api from '../api/client'
import Glyph from './Glyph'
import ResourceIcon from './ResourceIcon'
import { formatLeft } from '../game/clock'
import { formatAmount } from '../game/resources'

/**
 * **El cuello de botella de la brigada**: qué oficio se come tu obra y qué compra vale la pena.
 *
 * > «Para que el usuario tenga idea de cómo está de balanceado y tal su partida… ¿se te ocurre alguna
 * > manera de que pueda ver qué es lo más sensato invertir?»
 *
 * Tres cosas, en el orden en el que se miran:
 *
 * 1. **El alcance.** Una línea: hasta qué anillo llega tu brigada antes de que una obra pase de una
 *    hora. Es «¿cómo voy?» en una cifra, y en la colonia que preguntó la respuesta era el anillo 33
 *    con la frontera en el 21 — o sea, doce anillos de margen que no sabía que tenía.
 * 2. **El reparto de la obra por oficios.** Cada fase la trabaja su oficio y nadie más, así que esta
 *    tabla no es una estimación: es la obra que vas a hacer, partida.
 * 3. **Las dos compras de cada oficio**, con lo que ahorran. Y un titular arriba con la mejor de
 *    todas, porque el trabajo de un panel de consejo es acabar en una frase.
 *
 * ### Lo que no es
 *
 * No es una tabla de amortización. Se midió esa primero y sale aburrida: en esa misma colonia,
 * levantar otro banco se paga en 0,97 h y todas las subidas de banco en 1,67 h, así que gana siempre
 * «otro banco». Eso ya se sabía. Queda una línea al pie con esa cifra, para que se vea que el lado
 * del dinero es trivial y la decisión de verdad está en la brigada.
 *
 * ### Por qué se pide y no viaja con el jugador
 *
 * El informe cuesta cincuenta llamadas a la aritmética de la obra (ver `brigade.reach`), y sólo
 * interesa mientras esta pestaña está abierta. Pedirlo aquí es una petición cuando se mira; meterlo
 * en `/player/` serían cincuenta multiplicaciones en cada sincronización de cada jugador.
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
  const trades = [...(data.trades ?? [])].sort((a, b) => b.share - a.share)

  return (
    <div className="card brigade-advice">
      <p className="section-title">
        <Glyph name="target" size={13} /> Dónde invertir
      </p>

      {/* El titular. Es la conclusión del informe y la calcula el servidor, así que el panel, la
          prueba y el arnés dicen la misma frase. Ver `brigade._best`. */}
      {best ? (
        <p className="advice-head">
          {best.what === 'garage'
            ? (best.kind === 'ampliar'
              ? <>Amplía una cochera del <strong>{best.chassis}</strong></>
              : <>Pon otra cochera en el <strong>{best.chassis}</strong></>)
            : <>Sube el <strong>{best.chassis}</strong> a serie {best.level}</>}
          {': '}
          <span className="advice-gain">−{Math.round(best.saves_share * 100)} % de cada obra</span>
          {' por '}
          <ResourceIcon resource="money" size={13} />
          {formatAmount(best.cost)}
        </p>
      ) : (
        <p className="note">
          No hay nada que comprar para la brigada: todos los talleres y todas las cocheras están al
          tope. Lo que queda es terreno.
        </p>
      )}

      {/* El alcance, que es la cifra de «cómo voy». */}
      <div className="stat">
        <span className="stat-label">Alcance</span>
        <span className="stat-value">
          anillo {data.reach?.ring}
          <span className="stat-next">
            {/* Dos cortes distintos y dos frases distintas: o la obra se hace larga, o a partir de
                ahí las celdas piden un chasis que no tienes. La segunda no se arregla con dinero. */}
            {data.reach?.blocked
              ? `en el ${data.reach.wall} te falta un chasis`
              : `${formatLeft(data.reach?.seconds ?? 0)} por celda`}
          </span>
        </span>
      </div>
      <div className="stat">
        <span className="stat-label">Tu frontera</span>
        <span className="stat-value">
          anillo {data.ring}
          <span className="stat-next">{formatLeft(data.seconds ?? 0)} por celda</span>
        </span>
      </div>

      {/* El reparto, ordenado por lo que se lleva cada oficio: el orden en que hay que mirar. */}
      <table className="brigade-table">
        <thead>
          <tr>
            <th>Oficio</th>
            <th>Serie</th>
            <th>Plz</th>
            <th>Obra</th>
            <th>Mejor compra</th>
          </tr>
        </thead>
        <tbody>
          {trades.map((row) => {
            const buy = pickBuy(row)
            const top = best && best.role === row.role && best.what === buy?.what
            return (
              <tr key={row.role} className={top ? 'is-top' : ''}>
                <td className="brigade-trade-cell">
                  {row.chassis ?? row.phase_name}
                  <span className="brigade-phase">{row.phase_name}</span>
                </td>
                <td>{row.level ?? '—'}</td>
                <td>{row.slots}</td>
                <td>{Math.round(row.share * 100)} %</td>
                <td className="brigade-buy">
                  {buy ? (
                    <>
                      {buy.label}
                      <span className="brigade-cost">
                        {formatAmount(buy.cost)} · −{Math.round(buy.saves_share * 100)} %
                      </span>
                    </>
                  ) : '—'}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>

      <p className="note">
        Cada fase la trabaja su oficio y nadie más, así que la columna <strong>Obra</strong> es lo que
        se lleva cada uno de la celda que viene. El de arriba es el que decide cuánto tarda.
        {data.money && (
          <>
            {' '}Del lado del dinero no hay decisión: otro banco se paga en{' '}
            {formatLeft(Math.round((data.money.payback ?? 0) * 3600))}.
          </>
        )}
      </p>
    </div>
  )
}

/**
 * La mejor de las dos compras de un oficio, con su rótulo.
 *
 * Se elige por segundos ahorrados **por moneda** y no por ahorro a secas: si no, la fila siempre
 * recomendaría la más cara, que es la que más ahorra en absoluto y casi nunca la que conviene.
 */
function pickBuy(row) {
  const options = [
    row.garage && {
      what: 'garage',
      label: row.garage.kind === 'ampliar' ? `Cochera a nivel ${row.garage.level}` : 'Otra cochera',
      ...row.garage,
    },
    row.level_up && { what: 'level_up', label: `Serie ${row.level_up.level}`, ...row.level_up },
  ].filter((one) => one && Number(one.per_coin) > 0)
  if (options.length === 0) return null
  return options.reduce((a, b) => (Number(b.per_coin) > Number(a.per_coin) ? b : a))
}
