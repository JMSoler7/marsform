import { useState } from 'react'
import { formatLeft } from '../game/clock'
import { FAMILIES } from '../game/families'
import { walletOf } from '../game/resources'
import { formatPlanet, paramBar, timeToGoal } from '../game/terraform'
import { closeDetail, useDetail } from '../hooks/useDetail'
import AmountTags from './AmountTags'
import Glyph from './Glyph'

/** El tanto por ciento que un umbral acorta las averías, o cero. */
function shorterRepairs(goal) {
  return Math.round((1 - Number(goal.efecto?.duracion_averias ?? 1)) * 100)
}

/** Si el planeta no se ha movido: ningún hito, y ningún parámetro que suba o tenga avance. */
function isStill({ parametros, metas }) {
  return metas.length > 0 && !metas.some((goal) => goal.conseguido) && parametros.every(
    (param) => !(Number(param.por_hora) > 0) && paramBar(param, metas).fill === 0,
  )
}

/**
 * Un parámetro: su icono y su barra hasta el siguiente umbral. Al tocar, el detalle. Lo que no sube
 * se distingue en la barra, sin texto. La marca va en ámbar si es del próximo hito (`next`), el que
 * se nombra encima de las barras. Con `storm`, el icono de tormenta y lo que le queda; en `compact`
 * la tormenta solo se cuenta en el detalle. `about`, lo del próximo hito, cierra el detalle de las
 * barras con la marca en ámbar.
 */
function ParamRow({
  param, metas, next, storm, open, onToggle, onShowSources, wallet, busy, onPlanetWork,
  compact, about,
}) {
  const { fill, mark } = paramBar(param, metas)
  const rate = Number(param.por_hora)
  const value = `${formatPlanet(param.valor)} ${param.unidad}`
  const missing = mark == null ? 0 : Math.max(0, mark - Number(param.valor))
  const wait = missing > 0 ? timeToGoal(missing, rate) : null
  const detailId = `planet-param-${param.key}`
  const source = param.la_suben?.[0]
  const ofNext = next?.minimos[param.key] != null
  let markClass = ' is-later'
  if (!missing) markClass = ' is-reached'
  else if (ofNext) markClass = ''
  const stormText = storm ? `tormenta de polvo, quedan ${formatLeft(storm.segundos)}` : null

  return (
    <li>
      <button
        type="button"
        className={`hud-planet-bar${rate > 0 ? ' is-rising' : ''}`}
        aria-label={`${param.name}: ${value}${rate > 0 ? '' : ', no sube'}`
          + (stormText ? `, ${stormText}` : '')}
        aria-expanded={open}
        aria-controls={open ? detailId : undefined}
        onClick={onToggle}
      >
        <span className="hud-planet-icon" style={{ color: FAMILIES.terraformacion.color }}>
          <Glyph name={param.key} size={15} />
        </span>
        <span className="hud-planet-track">
          <span className="hud-planet-fill" style={{ width: `${fill * 100}%` }} />
          {mark != null && <span className={`hud-planet-mark${markClass}`} />}
        </span>
        {storm && !compact && (
          <span className="hud-planet-storm">
            <Glyph name="tormenta" size={13} />
            {formatLeft(storm.segundos)}
          </span>
        )}
      </button>
      {open && (
        <div id={detailId} className="hud-planet-detail">
          <span className="hud-planet-value">
            <b>{param.name}</b>
            <span>{value}</span>
          </span>
          {wait && (
            <span className="hud-planet-wait">
              <Glyph name="clock" size={12} title="Tiempo" />
              {wait}
            </span>
          )}
          {param.resta && (
            <span>{param.resta.name} −{formatPlanet(param.resta.por_hora)}/h</span>
          )}
          {storm && (
            <span>
              {compact
                ? `Tormenta: mitad · ${formatLeft(storm.segundos)}`
                : 'Tormenta de polvo: sube a la mitad'}
            </span>
          )}
          {param.obra && onPlanetWork && (
            <button
              type="button"
              className="hud-planet-work"
              disabled={busy || wallet.money < Number(param.obra.precio)}
              onClick={() => onPlanetWork(param.key)}
            >
              <span>{param.obra.name}</span>
              <AmountTags amounts={{ money: param.obra.precio }} wallet={wallet} />
            </button>
          )}
          {source && (
            <button
              type="button"
              className="hud-planet-source"
              title={source.pide ? `Pide ${source.pide.toLowerCase()}` : undefined}
              onClick={() => onShowSources(source.key)}
            >
              <Glyph name={source.pide ? 'lock' : 'build'} size={13} />
              {source.name}{'\u00a0'}›
            </button>
          )}
          {markClass === '' && about}
        </div>
      )}
    </li>
  )
}

/**
 * El planeta: una barra por parámetro y, sobre las marcas, el próximo hito (el primero sin conseguir)
 * con un candado delante, para que no se lea como ya logrado. Al tocar la cabecera: qué abre y la historia.
 *
 * Todas las cifras llegan del servidor (`serialize_planet`), que es quien sabe qué edificios están
 * sostenidos. Se ponen al día con la sincronización periódica: se mueven demasiado despacio para
 * extrapolarlas entre medias.
 *
 * El detalle de cada parámetro dice qué edificio lo sube, y pulsarlo llama a `onShowSources` con
 * la clave del primero. Solo hay un detalle abierto a la vez en todo el HUD (ver `useDetail`).
 *
 * Con `obra` (solo en Marte), el detalle tiene además el botón de la obra de planeta, que llama a
 * `onPlanetWork` con la clave del parámetro. `player` da las monedas con las que se paga.
 *
 * `people` es la línea de la gente (`PopulationPanel`), que va en la misma fila que la cabecera.
 *
 * La historia son los fragmentos de los umbrales ya cruzados y de los hitos ya alcanzados (los
 * primeros colonos y el Puerto), para releerlos.
 *
 * Mientras nada sube ni ha avanzado y no hay ningún hito (`isStill`), las barras van plegadas: tocar
 * la cabecera las despliega, con el detalle del hito, y volver a tocarla las pliega.
 *
 * Con `compact` (escritorio, `MarteCompacto`), en cuanto algo se mueve las barras van a la vista y no
 * hay cabecera mientras quede un hito: su nombre, lo que abre y la historia salen al final del detalle
 * de las barras con la marca en ámbar. Sin hitos pendientes, la cabecera es el ✓.
 */
export default function PlanetPanel({
  planet, player, busy, onShowSources, onPlanetWork, people, compact = false,
}) {
  const { open: openKey, toggle } = useDetail('planet')
  const [unfolded, setUnfolded] = useState(false)
  if (!planet) return null
  const still = isStill(planet)
  const next = planet.metas.find((goal) => !goal.conseguido)
  // Plegado, la cabecera manda sobre las barras: abrir el detalle de un parámetro no las pliega.
  const toggleHead = () => {
    if (!still) return toggle('head')
    setUnfolded(!unfolded)
    if (unfolded) closeDetail()
    else if (openKey !== 'head') toggle('head')
  }
  const done = !next && planet.metas.length > 0
  // En compacto, con algo en marcha y un hito pendiente no hay cabecera: lo suyo va en sus barras.
  const inBars = Boolean(compact && next && !still)
  // Lo que el detalle del hito tiene que contar. Sin nada de esto ni historia, no hay caja.
  const tellsGoal = next
    && (next.sale_de_la_muralla || next.desbloquea.length > 0 || shorterRepairs(next) > 0)
  const hasAbout = inBars || tellsGoal || done || planet.historia.length > 0
  const wallet = walletOf(player)
  const about = hasAbout && (
    <div className="hud-planet-about">
      {inBars && (
        <b className="hud-planet-next"><Glyph name="lock" size={12} />{next.name}</b>
      )}
      {tellsGoal && (
        <p className="hud-planet-goal">
          {next.sale_de_la_muralla && <span>Las personas podrán salir de la muralla</span>}
          {next.desbloquea.length > 0 && (
            <span className="hud-planet-unlocks">
              <Glyph name="unlock" size={12} title="Desbloquea" />
              {next.desbloquea.join(', ')}
            </span>
          )}
          {shorterRepairs(next) > 0 && <span>Averías un {shorterRepairs(next)} % más cortas</span>}
        </p>
      )}
      {done && <p className="hud-planet-goal is-done">✓ Todos los hitos conseguidos</p>}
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
    </div>
  )

  return (
    <div className="hud-planet-row">
      <section className="well hud-planet" aria-label="El planeta">
        <div className="hud-planet-top">
          {!inBars && (
            <button
              type="button"
              className="hud-planet-head"
              aria-label={next ? `Próximo hito: ${next.name}` : 'Todos los hitos conseguidos'}
              aria-expanded={still ? unfolded : openKey === 'head'}
              onClick={toggleHead}
            >
              {next && (
                <b className="hud-planet-next">
                  <Glyph name="lock" size={12} />{next.name}
                </b>
              )}
              {done && <b className="hud-planet-next is-done">✓</b>}
            </button>
          )}
          {openKey === 'head' && !inBars && about}
          {people}
        </div>
        {(!still || unfolded) && (
          <ul className="hud-planet-params">
            {planet.parametros.map((param) => (
              <ParamRow
                key={param.key}
                param={param}
                metas={planet.metas}
                next={next}
                storm={param.key === 'temperatura' ? planet.tormenta : null}
                open={openKey === param.key}
                onToggle={() => toggle(param.key)}
                onShowSources={onShowSources}
                wallet={wallet}
                busy={busy}
                onPlanetWork={onPlanetWork}
                compact={compact}
                about={inBars ? about : null}
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
