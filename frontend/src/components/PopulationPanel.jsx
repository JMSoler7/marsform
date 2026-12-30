import { formatAmount } from '../game/resources'
import { useDetail } from '../hooks/useDetail'
import Glyph from './Glyph'

/**
 * La gente de la colonia en una línea: cuántas personas hay y, si hay alguno, los mecánicos que forman
 * los colonos, que acortan las averías.
 * Al tocar, las plazas de los módulos, con un botón que llama a `onShowSources` con la clave de la
 * vivienda, y los fragmentos de la historia ya alcanzados (`stories`), para releerlos.
 *
 * Con `bar` va en la fila de recursos (escritorio) y el detalle flota debajo.
 *
 * Todo llega del servidor (`serialize_population`) y se pone al día con la sincronización.
 */
export default function PopulationPanel({ population, stories = [], onShowSources, bar = false }) {
  const { open, toggle } = useDetail('people')
  if (!population) return null
  const { personas, plazas } = population
  const mechanics = Number(population.mecanicos ?? 0)
  const mechanicsLabel = `Mecánicos: ${mechanics}. Acortan las averías`

  return (
    <section className="well hud-people" aria-label="La población">
      <button
        type="button"
        className="hud-people-line"
        aria-label={`Colonia: ${personas} personas${mechanics > 0 ? `. ${mechanicsLabel}` : ''}`}
        aria-expanded={open != null}
        onClick={() => toggle('plazas')}
      >
        <span><Glyph name="poblacion" size={14} />{formatAmount(personas)}</span>
        {mechanics > 0 && (
          <span title={mechanicsLabel}>
            <Glyph name="build" size={14} />+{formatAmount(mechanics)}
          </span>
        )}
      </button>
      {open && (
        <div className={`hud-people-detail${bar ? ' plate riveted' : ''}`}>
          <div className="hud-people-row">
            <Glyph name="plaza" size={14} title="Plazas" />
            {formatAmount(plazas)}
            <button type="button" onClick={() => onShowSources('vivienda')}>Vivienda{'\u00a0'}›</button>
          </div>
          {stories.map((story) => (
            <details key={story.key} className="hud-people-story">
              <summary>{story.titulo}</summary>
              <p>{story.texto}</p>
            </details>
          ))}
        </div>
      )}
    </section>
  )
}
