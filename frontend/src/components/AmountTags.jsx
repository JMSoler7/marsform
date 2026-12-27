import ResourceIcon from './ResourceIcon'
import { costEntries, formatAmount, missingText, perHour } from '../game/resources'

/**
 * Una fila de {recurso: cantidad}. Los costes se ponen rojos cuando el jugador no puede pagar; los
 * caudales — todo lo que lleva `perHour` — no son «impagables», así que conservan su color.
 *
 * `muted` quita el color, para cifras que no son las de ahora - lo que consumiría un edificio
 * dentro de un nivel, por ejemplo. El color es como esta fila dice «esto es real y esto es lo
 * que te cuesta», así que una hipótesis no debe llevarlo.
 *
 * Con `sign` la cifra lleva ese signo delante y el icono pasa detrás: «−39/h ⚡».
 */
export default function AmountTags({ amounts, wallet, perHour: rate = false, muted = false, sign = '' }) {
  const entries = costEntries(amounts, wallet)
  if (entries.length === 0) return <span className="tag is-muted">—</span>

  return (
    <span className="tags">
      {entries.map((entry) => {
        // Sin monedero no hay con qué comparar: la cifra va en su color.
        const short = !rate && !!wallet && !entry.enough
        return (
          <span
            key={entry.key}
            className={`tag${muted ? ' is-muted' : short ? ' is-short' : ''}${sign ? ' is-signed' : ''}`}
            style={{ '--res': entry.color }}
            title={short ? `Te faltan: ${missingText({ [entry.key]: entry.amount }, wallet)}`
              : entry.label}
          >
            <ResourceIcon resource={entry.key} size={14} />
            {sign}
            {rate ? `${formatAmount(perHour(entry.amount))}/h` : formatAmount(entry.amount)}
          </span>
        )
      })}
    </span>
  )
}
