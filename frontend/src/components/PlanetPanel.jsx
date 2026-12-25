import { formatLeft } from '../game/clock'
import { STAGE_NAMES, formatPlanet, timeToGoal } from '../game/terraform'

/** El tanto por ciento que un umbral acorta las obras, o cero. */
function shorterWorks(goal) {
  return Math.round((1 - Number(goal.efecto?.duracion_obras ?? 1)) * 100)
}

/** El nombre de un edificio y, si aún no se puede levantar, el umbral que pide. */
function sourceLabel({ name, pide }) {
  return pide ? `${name} (pide ${pide.toLowerCase()})` : name
}

/**
 * El planeta: sus cuatro parámetros, lo que suben por hora y cuánto falta para cada umbral.
 *
 * Todas las cifras llegan del servidor (`serialize_planet`), que es quien sabe qué edificios están
 * sostenidos. Se ponen al día con la sincronización periódica: se mueven demasiado despacio para
 * extrapolarlas entre medias.
 *
 * Lo que no sube dice debajo qué edificio lo sube, y pulsarlo llama a `onShowSources` con la
 * clave del primero.
 *
 * Al final, la historia: los fragmentos de los umbrales ya cruzados y de los hitos ya alcanzados
 * (los primeros colonos y el Puerto), para releerlos.
 */
export default function PlanetPanel({ planet, onShowSources }) {
  if (!planet) return null
  const params = new Map(planet.parametros.map((param) => [param.key, param]))
  const cap = planet.tope_de_etapa
  // El primer umbral sin cruzar que deja llegar más lejos que hoy.
  const raise = planet.metas.find((goal) => !goal.conseguido && goal.tope_de_etapa > cap)

  return (
    <div className="hud-planet-row">
      <section className="well hud-planet" aria-label="El planeta">
        <span className="stencil">Marte</span>
        <dl className="hud-planet-params">
          {planet.parametros.map((param) => (
            <div key={param.key}>
              <dt>{param.name}</dt>
              <dd>{formatPlanet(param.valor)} {param.unidad}</dd>
              <dd className={Number(param.por_hora) > 0 ? 'is-rising' : ''}>
                +{formatPlanet(param.por_hora)}/h
              </dd>
              {Number(param.por_hora) === 0 && param.la_suben?.length > 0 && (
                <dd className="hud-planet-source">
                  <button type="button" onClick={() => onShowSources(param.la_suben[0].key)}>
                    Lo sube: {param.la_suben.map(sourceLabel).join(', ')}{'\u00a0'}›
                  </button>
                </dd>
              )}
            </div>
          ))}
        </dl>
        {planet.tormenta && (
          <p className="hud-planet-goal">
            Tormenta de polvo: la temperatura sube a la mitad, quedan {formatLeft(planet.tormenta.segundos)}
          </p>
        )}
        <p className="hud-planet-goal">
          <span>Las celdas llegan hasta: {STAGE_NAMES[cap]} (etapa {cap} de 4)</span>
          <span>
            {raise
              ? `Sube a ${STAGE_NAMES[raise.tope_de_etapa]} con: ${raise.name.toLowerCase()}`
              : 'Ningún umbral conocido la sube más'}
          </span>
        </p>
        {planet.metas.map((goal) => (goal.conseguido ? (
          <p key={goal.key} className="hud-planet-goal is-done">
            ✓ {goal.name}: conseguido
            {goal.sale_de_la_muralla && <span>Las personas ya pueden salir de la muralla</span>}
            {goal.desbloquea.length > 0 && <span>Ya puedes construir: {goal.desbloquea.join(', ')}</span>}
            {shorterWorks(goal) > 0 && <span>Las obras nuevas duran un {shorterWorks(goal)} % menos</span>}
          </p>
        ) : (
          <p key={goal.key} className="hud-planet-goal">
            <b>{goal.name}</b>
            {goal.sale_de_la_muralla && <span>Con él, las personas podrán salir de la muralla</span>}
            {goal.desbloquea.length > 0 && <span>Desbloquea: {goal.desbloquea.join(', ')}</span>}
            {shorterWorks(goal) > 0 && <span>Las obras durarán un {shorterWorks(goal)} % menos</span>}
            {Object.entries(goal.minimos).map(([key, minimum]) => {
              const param = params.get(key)
              const missing = Math.max(0, Number(minimum) - Number(param.valor))
              // Lo que ya llega a su mínimo no tiene nada que contar.
              if (!missing) return null
              const wait = timeToGoal(missing, Number(param.por_hora))
              return (
                <span key={key}>
                  faltan {formatPlanet(missing)} {param.unidad} de {param.name.toLowerCase()}
                  {wait ? ` · ${wait}` : ''}
                </span>
              )
            })}
          </p>
        )))}
        {planet.historia.length > 0 && (
          <div className="hud-planet-goal">
            <b>La historia de Marte</b>
            {planet.historia.map((story) => (
              <details key={story.key} className="hud-planet-story">
                <summary>{story.titulo}</summary>
                <p>{story.texto}</p>
              </details>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
