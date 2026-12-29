import { formatAmount } from '../game/resources'
import { useDetail } from '../hooks/useDetail'
import Glyph from './Glyph'

/**
 * La gente de la colonia en una línea: cuántas personas hay y, si hay alguno, los mecánicos que forman
 * los colonos, que acortan las averías.
 * Al tocar, las plazas de los módulos, con un botón que llama a `onShowSources`, como en
 * `PlanetPanel`.
 *
 * Todo llega del servidor (`serialize_population`) y se pone al día con la sincronización.
 */
export default function PopulationPanel({ population, onShowSources }) {
  const { open, toggle } = useDetail('people')
  if (!population) return null
  const { personas, plazas } = population
  const mechanics = Number(population.mecanicos ?? 0)
  const mechanicsLabel = `Mecánicos: ${mechanics}. Acortan las averías`

  return (
    <section className="hud-people" aria-label="La población">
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
        <div className="hud-people-detail">
          <div className="hud-people-row">
            <Glyph name="plaza" size={14} title="Plazas" />
            {formatAmount(plazas)}
            <button type="button" onClick={() => onShowSources('vivienda')}>Vivienda{'\u00a0'}›</button>
          </div>
        </div>
      )}
    </section>
  )
}
