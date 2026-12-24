import { formatLeft } from '../game/clock'
import { formatAmount } from '../game/resources'

/** Lo que hay que hacer para cada cosa que falta, según `player.poblacion.faltas`. */
const NEEDS = {
  plazas: 'plazas libres: levanta un módulo de vivienda',
  comida: 'comida: hacen falta más celdas verdes',
}

/**
 * La gente de la colonia: cuántas personas hay, cuántas plazas quedan y cuándo llega la próxima
 * nave o qué falta para que salga.
 *
 * Todo llega del servidor (`serialize_population`) y se pone al día con la sincronización, como las
 * reservas: la cuenta atrás es la de la última.
 */
export default function PopulationPanel({ population }) {
  if (!population) return null
  const { personas, tripulacion, colonos, plazas, faltas } = population
  const left = population.segundos_para_la_nave
  const missing = faltas.map((key) => NEEDS[key]).join(' y ')

  return (
    <section className="well hud-planet" aria-label="La población">
      <span className="stencil">Colonia</span>
      <dl className="hud-people">
        <dt title={`${tripulacion} de la tripulación del módulo de aterrizaje, que no gastan comida `
          + `ni plaza, y ${colonos} llegadas después`}>Personas</dt>
        <dd>{formatAmount(personas)}</dd>
        <dt title={`Cada módulo de vivienda da ${population.plazas_por_modulo}`}>Plazas libres</dt>
        <dd>{formatAmount(population.plazas_libres)} de {formatAmount(plazas)}</dd>
      </dl>
      <p className="hud-planet-goal">
        {left != null ? (
          <>
            <b>{left > 0 ? `Nave en ${formatLeft(left)}` : 'La nave está aterrizando'}</b>
            {missing
              ? <span>Si al llegar no hay sitio, no baja nadie. Falta {missing}</span>
              : <span>Trae hasta {population.colonos_por_nave} personas</span>}
          </>
        ) : (
          <>
            <b>{missing ? 'No sale ninguna nave' : 'Nave a punto de salir'}</b>
            {missing && <span>Falta {missing}</span>}
          </>
        )}
      </p>
    </section>
  )
}
