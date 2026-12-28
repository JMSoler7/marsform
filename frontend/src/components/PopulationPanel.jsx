import { formatAmount } from '../game/resources'
import { useDetail } from '../hooks/useDetail'
import Glyph from './Glyph'

/**
 * La gente de la colonia en una línea: cuántas personas hay y, si dan alguna, las cuadrillas de los
 * colonos.
 * Al tocar, las plazas de los módulos, con un botón que llama a `onShowSources`, como en
 * `PlanetPanel`.
 *
 * Todo llega del servidor (`serialize_population`) y se pone al día con la sincronización.
 */
export default function PopulationPanel({ population, onShowSources }) {
  const { open, toggle } = useDetail('people')
  if (!population) return null
  const { personas, plazas } = population
  const crews = Number(population.cuadrillas ?? 0)
  const crewsLabel = `Cuadrillas que dan los colonos: ${crews}`

  return (
    <section className="hud-people" aria-label="La población">
      <button
        type="button"
        className="hud-people-line"
        aria-label={`Colonia: ${personas} personas${crews > 0 ? `. ${crewsLabel}` : ''}`}
        aria-expanded={open != null}
        onClick={() => toggle('plazas')}
      >
        <span><Glyph name="poblacion" size={14} />{formatAmount(personas)}</span>
        {crews > 0 && (
          <span title={crewsLabel}>
            <Glyph name="build" size={14} />+{formatAmount(crews)}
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
