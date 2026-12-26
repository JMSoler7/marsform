import { useState } from 'react'
import { formatLeft } from '../game/clock'
import { formatAmount } from '../game/resources'
import Glyph from './Glyph'

/** La etapa de una celda verde, la única que da comida (ver `motor/terraformacion.py`). */
const GREEN_STAGE = 4

/**
 * Una línea (o dos) por cada cosa que falta, según `player.poblacion.faltas`. `stageCap` es hasta
 * qué etapa deja llegar hoy el planeta: sin celdas verdes posibles, no se piden.
 */
function Needs({ missing, stageCap, onShowSources }) {
  return missing.map((key) => (key === 'plazas' ? (
    <div key={key} className="hud-people-need">
      <span>Faltan plazas libres.</span>
      <div className="hud-planet-detail">
        <button type="button" onClick={() => onShowSources()}>
          Lo da: Módulo de vivienda{'\u00a0'}›
        </button>
      </div>
    </div>
  ) : (
    <span key={key} className="hud-people-need">
      {stageCap < GREEN_STAGE
        ? 'Falta comida: la dan las celdas verdes. Antes, las primeras plantas.'
        : 'Falta comida: más celdas verdes (edificio de nivel 3 y cinco vecinas tuyas).'}
    </span>
  )))
}

/**
 * La gente de la colonia en una línea: cuántas personas hay, las plazas libres sobre las que hay y
 * la nave. Sin plazas (antes del primer módulo de vivienda), solo las personas. Al tocar, el detalle y
 * lo que falta para que salga la nave.
 *
 * Todo llega del servidor (`serialize_population`) y se pone al día con la sincronización, como las
 * reservas: la cuenta atrás es la de la última.
 *
 * Si faltan plazas, el detalle tiene un botón que llama a `onShowSources`, como en `PlanetPanel`.
 *
 * Con `compact` la cuenta atrás de la nave se queda en su primera unidad («7 h»), para caber en la
 * misma fila que las reservas.
 */
export default function PopulationPanel({
  population, stageCap, onShowSources, compact = false,
}) {
  const [open, setOpen] = useState(false)
  if (!population) return null
  const { personas, tripulacion, colonos, plazas, faltas } = population
  const left = population.segundos_para_la_nave
  const missing = faltas.length > 0
  const housed = Number(plazas) > 0
  let ship = missing ? 'Sin nave' : 'Nave lista'
  if (left != null) ship = left > 0 ? formatLeft(left) : 'Aterriza'
  const shipLabel = left != null && left > 0 ? `nave en ${ship}` : ship.toLowerCase()
  const shipShort = compact ? ship.replace(/^(\d+ (?:d|h|min|s)) .*$/, '$1') : ship

  return (
    <section className="well hud-planet" aria-label="La población">
      <button
        type="button"
        className="hud-people-line"
        aria-label={`Colonia: ${personas} personas` + (housed
          ? `, ${population.plazas_libres} de ${plazas} plazas libres, ${shipLabel}`
          : '')}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span><Glyph name="poblacion" size={14} />{formatAmount(personas)}</span>
        {housed && (
          <>
            <span>
              <Glyph name="plaza" size={14} />
              {formatAmount(population.plazas_libres)}/{formatAmount(plazas)}
            </span>
            <span className={missing ? 'is-missing' : undefined}>
              <Glyph name="nave" size={14} />{shipShort}
            </span>
          </>
        )}
      </button>
      {open && (
        <div className="hud-people-detail">
          <dl className="hud-people">
            <dt title={`${tripulacion} de la tripulación del módulo de aterrizaje, que no gastan `
              + `comida ni plaza, y ${colonos} llegadas después`}>Personas</dt>
            <dd>{formatAmount(personas)}</dd>
            <dt title={`Cada módulo de vivienda da ${population.plazas_por_modulo}`}>
              Plazas libres
            </dt>
            <dd>{formatAmount(population.plazas_libres)} de {formatAmount(plazas)}</dd>
            {population.huertos > 0 && (
              <>
                <dt title={`Cada huerto ocupa ${population.colonos_por_huerto} personas llegadas `
                  + `y da ${population.raciones_por_huerto} raciones`}>Huertos con gente</dt>
                <dd>
                  {formatAmount(population.huertos_atendidos)} de {formatAmount(population.huertos)}
                </dd>
              </>
            )}
          </dl>
          <div className="hud-planet-goal">
            {left != null && !missing && (
              <span>Trae hasta {population.colonos_por_nave} personas</span>
            )}
            {left != null && missing && <span>Si al llegar no hay sitio, no baja nadie.</span>}
            {missing && (
              <Needs missing={faltas} stageCap={stageCap} onShowSources={onShowSources} />
            )}
          </div>
        </div>
      )}
    </section>
  )
}
