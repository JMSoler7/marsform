import { useState } from 'react'
import { formatLeft } from '../game/clock'
import { FAMILIES } from '../game/families'
import { STAGE_NAMES, formatPlanet, paramBar, timeToGoal } from '../game/terraform'
import Glyph from './Glyph'

/** El tanto por ciento que un umbral acorta las obras, o cero. */
function shorterWorks(goal) {
  return Math.round((1 - Number(goal.efecto?.duracion_obras ?? 1)) * 100)
}

/** El nombre de un edificio y, si aún no se puede levantar, el umbral que pide. */
function sourceLabel({ name, pide }) {
  return pide ? `${name} (pide ${pide.toLowerCase()})` : name
}

/**
 * Un parámetro: su icono y su barra hasta el siguiente umbral. Al tocar, el detalle. Lo que no sube
 * se distingue en la barra, sin texto.
 */
function ParamRow({ param, metas, open, onToggle, onShowSources }) {
  const { fill, mark } = paramBar(param, metas)
  const rate = Number(param.por_hora)
  const value = `${formatPlanet(param.valor)} ${param.unidad}`
  const missing = mark == null ? 0 : Math.max(0, mark - Number(param.valor))
  const wait = missing > 0 ? timeToGoal(missing, rate) : null
  const detailId = `planet-param-${param.key}`

  return (
    <li>
      <button
        type="button"
        className={`hud-planet-bar${rate > 0 ? ' is-rising' : ''}`}
        aria-label={`${param.name}: ${value}${rate > 0 ? '' : ', no sube'}`}
        aria-expanded={open}
        aria-controls={open ? detailId : undefined}
        onClick={onToggle}
      >
        <span className="hud-planet-icon" style={{ color: FAMILIES.terraformacion.color }}>
          <Glyph name={param.key} size={15} />
        </span>
        <span className="hud-planet-track">
          <span className="hud-planet-fill" style={{ width: `${fill * 100}%` }} />
          {mark != null && <span className={`hud-planet-mark${missing ? '' : ' is-reached'}`} />}
        </span>
      </button>
      {open && (
        <div id={detailId} className="hud-planet-detail">
          <b>{param.name}</b>
          <span>{value} · {rate < 0 ? '' : '+'}{formatPlanet(rate)}/h</span>
          {param.resta && (
            <span>{param.resta.name} −{formatPlanet(param.resta.por_hora)}/h</span>
          )}
          {missing > 0 && (
            <span>
              faltan {formatPlanet(missing)} {param.unidad}
              {wait ? ` · ${wait}` : ''}
            </span>
          )}
          {param.la_suben?.length > 0 && (
            <button type="button" onClick={() => onShowSources(param.la_suben[0].key)}>
              Lo sube: {param.la_suben.map(sourceLabel).join(', ')}{'\u00a0'}›
            </button>
          )}
        </div>
      )}
    </li>
  )
}

/**
 * El planeta: una barra por parámetro y el próximo hito (el primero sin conseguir). Los demás hitos
 * no ocupan sitio en la columna.
 *
 * Todas las cifras llegan del servidor (`serialize_planet`), que es quien sabe qué edificios están
 * sostenidos. Se ponen al día con la sincronización periódica: se mueven demasiado despacio para
 * extrapolarlas entre medias.
 *
 * El detalle de cada parámetro dice qué edificio lo sube, y pulsarlo llama a `onShowSources` con
 * la clave del primero. Solo hay un detalle abierto a la vez.
 *
 * Al final, la historia: los fragmentos de los umbrales ya cruzados y de los hitos ya alcanzados
 * (los primeros colonos y el Puerto), para releerlos.
 */
export default function PlanetPanel({ planet, onShowSources }) {
  const [openKey, setOpenKey] = useState(null)
  if (!planet) return null
  const cap = planet.tope_de_etapa
  const next = planet.metas.find((goal) => !goal.conseguido)
  // El primer umbral sin cruzar que deja llegar más lejos que hoy.
  const raise = planet.metas.find((goal) => !goal.conseguido && goal.tope_de_etapa > cap)

  return (
    <div className="hud-planet-row">
      <section className="well hud-planet" aria-label="El planeta">
        <span className="stencil">Marte</span>
        <ul className="hud-planet-params">
          {planet.parametros.map((param) => (
            <ParamRow
              key={param.key}
              param={param}
              metas={planet.metas}
              open={openKey === param.key}
              onToggle={() => setOpenKey(openKey === param.key ? null : param.key)}
              onShowSources={onShowSources}
            />
          ))}
        </ul>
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
        {/* Solo el próximo hito: con todos a la vista, las reservas quedaban fuera (#204). */}
        {next && (
          <p className="hud-planet-goal">
            <b>{next.name}</b>
            {next.sale_de_la_muralla && <span>Con él, las personas podrán salir de la muralla</span>}
            {next.desbloquea.length > 0 && <span>Desbloquea: {next.desbloquea.join(', ')}</span>}
            {shorterWorks(next) > 0 && <span>Las obras durarán un {shorterWorks(next)} % menos</span>}
          </p>
        )}
        {!next && planet.metas.length > 0 && (
          <p className="hud-planet-goal is-done">✓ Todos los hitos conseguidos</p>
        )}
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
