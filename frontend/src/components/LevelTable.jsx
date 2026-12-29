import { useState } from 'react'
import Automata from './Automata'
import Glyph from './Glyph'
import ResourceIcon from './ResourceIcon'
import { slotsAt } from '../game/ladder'
import { formatAmount, missingText, perHour, resourceMeta } from '../game/resources'

/**
 * **Los niveles del edificio** que tocan decidir: el de ahora y los tres siguientes, con lo que
 * cuesta cada uno y qué da a cambio (decisión #717). Cerca del máximo salen los que queden.
 *
 * Plegada tras una fila, «Niveles» («Series» en un taller): el precio del siguiente ya está en el
 * botón de subir, y la tabla es para quien la pide (diseño §17). Contesta al paso que viene sin
 * scroll: cuánto cuestan los próximos niveles y, en un taller, cuál trae otro autómata («+1» con su
 * dibujo), que es por lo que ese nivel cuesta bastante más.
 *
 * ### De dónde salen las cifras
 *
 * Del servidor, calculadas con la **misma función que cobra**: `serializers.blueprint_levels`, que
 * llama a `cost_at` y `rate_at` del plano. Aquí no se multiplica nada. La pantalla tiene las curvas
 * a mano y habría sido más corto elevarlas en JS, pero entonces la tabla y el botón de subir serían
 * dos aritméticas distintas, y el día que el catálogo mueva una curva —ya ha pasado— la tabla
 * seguiría prometiendo el precio viejo.
 *
 * Llegan por su propia puerta (`views.list_ladders`) y no con el catálogo de construir, porque el
 * catálogo **esconde los talleres**: no se compran, se encuentran. Y son los que llegan al nivel 20.
 *
 * ### Las dos marcas
 *
 * * **El nivel de ahora lleva su marca.** Es la primera fila y dice dónde estás.
 * * **El siguiente lleva su precio en color**, y en ámbar si no te llega. Es la fila que el botón de
 *   subir cobra, así que es la única de la tabla que es un botón disfrazado de fila... y no lo es:
 *   no se pulsa. El botón está aparte, con su glifo, porque una tabla donde una fila hace algo y las
 *   demás no es una trampa.
 *
 * En un taller, en vez del caudal van **la vida y el daño del autómata** en la muralla: lo que
 * compra el nivel de un taller es la máquina que vive dentro. Las manda `blueprint_levels`.
 *
 * No se dibuja con una sola fila —los edificios de un solo nivel, casi todos los de apoyo, y
 * cualquiera en su nivel máximo—: una tabla de una fila con el precio que ya pagaste no es una
 * tabla, es ruido con líneas.
 *
 * Y en **la cochera**, que es el único de apoyo con escalera, la tercera columna es **lo que da su
 * mejora** a cada nivel (`efectos`): no produce ningún caudal.
 */
/** Cuántos niveles se enseñan por delante del de ahora. */
const AHEAD = 3

export default function LevelTable({
  rows, level, wallet, isPost, soldier = null, resource, efectos = null,
}) {
  // Se pliega sola al abrir otra ficha: `BuildingPanel` lleva la celda de `key`.
  const [open, setOpen] = useState(false)
  const near = (rows ?? []).filter((row) => row.level >= level && row.level <= level + AHEAD)
  if (near.length <= 1) return null

  const meta = isPost ? null : resourceMeta(resource)
  const money = resourceMeta('money')
  const lacks = (key, amount) => Number(wallet?.[key] ?? 0) < Number(amount)

  return (
    <div className="ladder-block">
      <button
        type="button"
        className="ladder-toggle"
        aria-expanded={open}
        onClick={() => setOpen((was) => !was)}
      >
        {isPost ? 'Series' : 'Niveles'}
        <Glyph name="chevron" size={12} />
      </button>
      {open && (
        <table className="ladder">
          <thead>
            <tr>
              <th className="ladder-lvl">{isPost ? 'Serie' : 'Nivel'}</th>
              <th className="ladder-cost">
                <ResourceIcon resource="money" size={12} /> Cuesta
              </th>
              {isPost ? (
                <>
                  <th className="ladder-out">Vida</th>
                  <th className="ladder-out">Daño</th>
                </>
              ) : (
                <th className="ladder-out">
                  {efectos ? 'Mejora'
                    : <><ResourceIcon resource={resource} size={12} /> Produce</>}
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {near.map((row) => {
              const cost = Number(row.cost?.money ?? 0)
              const next = row.level === level + 1
              const now = row.level === level
              const short = next && lacks('money', cost)
              const reserves = Object.entries(row.cost ?? {}).filter(([key]) => key !== 'money')
              // Las máquinas que suma este nivel. El 1 no suma: es con lo que se empieza.
              const chassis = soldier?.type?.ladder
              const slots = isPost && row.level > 1
                ? slotsAt(chassis, row.level) - slotsAt(chassis, row.level - 1)
                : 0
              return (
                <tr
                  key={row.level}
                  className={[
                    now ? 'is-now' : '',
                    next ? 'is-next' : '',
                  ].filter(Boolean).join(' ')}
                >
                  <td className="ladder-lvl">
                    {row.level}
                    {now && <span className="ladder-mark">ahora</span>}
                    {slots > 0 && (
                      <Automata count={slots} level={row.level} role={soldier.role} size={20} />
                    )}
                  </td>
                  <td
                    className={`ladder-cost${short ? ' is-short' : ''}`}
                    style={next && !short ? { color: money.color } : undefined}
                  >
                    {formatAmount(cost)}
                    {reserves.map(([key, amount]) => (
                      <span
                        key={key}
                        className={`tag${next && lacks(key, amount) ? ' is-short' : ''}`}
                        style={{ '--res': resourceMeta(key).color, marginLeft: 6 }}
                        title={next && lacks(key, amount)
                          ? `Te faltan: ${missingText({ [key]: amount }, wallet)}`
                          : resourceMeta(key).label}
                      >
                        <ResourceIcon resource={key} size={11} />
                        {formatAmount(amount)}
                      </span>
                    ))}
                  </td>
                  {(isPost
                    // Sin daño, una raya y no un cero.
                    ? [row.vida, row.dano].map((value) => (
                      Number(value) > 0 ? Number(value).toLocaleString('es-ES') : '—'
                    ))
                    : [efectos ? efectos[row.level - 1] ?? '—' : `${formatAmount(perHour(row.rate))}/h`]
                  ).map((value, i) => (
                    <td
                      key={i}
                      className="ladder-out"
                      style={next ? { color: meta?.color ?? '#FFB894' } : undefined}
                    >
                      {value}
                    </td>
                  ))}
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </div>
  )
}
