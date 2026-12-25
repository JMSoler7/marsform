import { formatLeft } from '../game/clock'
import { formatAmount } from '../game/resources'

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
      <div className="hud-planet-source">
        <button type="button" onClick={() => onShowSources()}>
          Lo da: Módulo de vivienda{'\u00a0'}›
        </button>
      </div>
    </div>
  ) : (
    <span key={key} className="hud-people-need">
      {stageCap < GREEN_STAGE
        ? 'Falta comida: la dan las celdas verdes, y aún no puede haberlas. Antes hacen falta las '
          + 'primeras plantas (temperatura y agua).'
        : 'Falta comida: hacen falta más celdas verdes (edificio de nivel 3 o más y cinco vecinas '
          + 'tuyas).'}
    </span>
  )))
}

/**
 * La gente de la colonia: cuántas personas hay, cuántas plazas quedan y cuándo llega la próxima
 * nave o qué falta para que salga.
 *
 * Todo llega del servidor (`serialize_population`) y se pone al día con la sincronización, como las
 * reservas: la cuenta atrás es la de la última.
 *
 * Si faltan plazas, hay un botón que llama a `onShowSources`, como en `PlanetPanel`.
 */
export default function PopulationPanel({ population, stageCap, onShowSources }) {
  if (!population) return null
  const { personas, tripulacion, colonos, plazas, faltas } = population
  const left = population.segundos_para_la_nave
  const missing = faltas.length > 0
    ? <Needs missing={faltas} stageCap={stageCap} onShowSources={onShowSources} />
    : null

  return (
    <section className="well hud-planet" aria-label="La población">
      <span className="stencil">Colonia</span>
      <dl className="hud-people">
        <dt title={`${tripulacion} de la tripulación del módulo de aterrizaje, que no gastan comida `
          + `ni plaza, y ${colonos} llegadas después`}>Personas</dt>
        <dd>{formatAmount(personas)}</dd>
        <dt title={`Cada módulo de vivienda da ${population.plazas_por_modulo}`}>Plazas libres</dt>
        <dd>{formatAmount(population.plazas_libres)} de {formatAmount(plazas)}</dd>
        {population.huertos > 0 && (
          <>
            <dt title={`Cada huerto ocupa ${population.colonos_por_huerto} personas llegadas y da `
              + `${population.raciones_por_huerto} raciones`}>Huertos con gente</dt>
            <dd>
              {formatAmount(population.huertos_atendidos)} de {formatAmount(population.huertos)}
            </dd>
          </>
        )}
      </dl>
      <div className="hud-planet-goal">
        {left != null ? (
          <>
            <b>{left > 0 ? `Nave en ${formatLeft(left)}` : 'La nave está aterrizando'}</b>
            {missing
              ? (
                <>
                  <span>Si al llegar no hay sitio, no baja nadie.</span>
                  {missing}
                </>
              )
              : <span>Trae hasta {population.colonos_por_nave} personas</span>}
          </>
        ) : (
          <>
            <b>{missing ? 'No sale ninguna nave' : 'Nave a punto de salir'}</b>
            {missing}
          </>
        )}
      </div>
    </section>
  )
}
