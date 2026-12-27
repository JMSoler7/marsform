import { useState } from 'react'
import Glyph from './Glyph'
import ResourceIcon from './ResourceIcon'
import { formatAmount, missingText, perHour, resourceMeta } from '../game/resources'
import { workYield } from '../game/operations'

/**
 * **Los niveles del edificio**: qué cuesta cada uno y qué da a cambio, todos.
 *
 * Plegada tras una fila, «Niveles» («Series» en un taller): el precio del siguiente ya está en el
 * botón de subir, y la tabla entera es para quien la pide (diseño §17).
 *
 * > «Cuando selecciono un edificio (que se muestra la vista parcela y para subir de nivel y eso),
 * > quiero que abajo se pinte una tabla con nivel, coste y producción.»
 *
 * Tres columnas y nada más, que son las tres de la pregunta. El panel de encima ya contesta «¿me
 * conviene el siguiente?» —cada cifra de ahora con la del nivel+1 atenuada al lado— y eso es una
 * decisión de un paso. Esto contesta la otra, la que no se podía ni plantear: **¿hasta dónde subo
 * este edificio?** Para eso hay que ver el precio del nivel 8 desde el nivel 3, porque la curva del
 * coste crece más deprisa que la de la producción y el punto donde deja de valer la pena está
 * escrito en la tabla mucho antes de llegar a él.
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
 * ### Las tres marcas
 *
 * * **Los niveles pagados van atenuados.** Son historia: ocupan sitio porque la forma de la curva
 *   solo se ve completa, pero no compiten con lo que queda por decidir.
 * * **El nivel de ahora lleva su marca.** Es el único punto fijo de la tabla; sin él, veinte filas
 *   de números no dicen dónde estás.
 * * **El siguiente lleva su precio en color**, y en ámbar si no te llega. Es la fila que el botón de
 *   subir cobra, así que es la única de la tabla que es un botón disfrazado de fila... y no lo es:
 *   no se pulsa. El botón está aparte, con su glifo, porque una tabla donde una fila hace algo y las
 *   demás no es una trampa.
 *
 * En un taller la tercera columna es **el daño del autómata** y no un caudal: lo que compra el nivel
 * de un taller es la máquina que vive dentro. Ver `blueprint_levels`, que manda `power` cuando el
 * plano tiene chasis.
 *
 * No se dibuja para los edificios de un solo nivel —casi todos los de apoyo—: una tabla de una fila
 * con el precio que ya pagaste no es una tabla, es ruido con líneas.
 *
 * Y en **la cochera**, que es el único de apoyo con escalera, la
 * tercera columna son **máquinas a la vez**: no produce ningún caudal, y una columna de ceros al lado de precios
 * de seis cifras diría que ampliarla no sirve de nada.
 */
/**
 * El daño, con un decimal mientras la cifra es pequeña.
 *
 * Redondeado a entero, las primeras series de un taller salían «2, 2, 3, 4»: dos filas iguales y una
 * escalera que parece plana justo donde el jugador está. Y con un decimal arriba —«598,9»— el
 * decimal no dice nada y descuadra la columna. Así que depende del tamaño, que es lo que hace
 * legible una progresión geométrica.
 */
function damage(value) {
  const power = Number(value ?? 0)
  return power.toLocaleString('es-ES', { maximumFractionDigits: power < 10 ? 1 : 0 })
}

export default function LevelTable({
  rows, level, wallet, isPost, resource, config, slots = false,
}) {
  // Se pliega sola al abrir otra ficha: `BuildingPanel` lleva la celda de `key`.
  const [open, setOpen] = useState(false)
  if (!rows || rows.length <= 1) return null

  const meta = isPost ? null : resourceMeta(resource)
  const money = resourceMeta('money')
  const lacks = (key, amount) => Number(wallet?.[key] ?? 0) < Number(amount)
  /*
   * **En un taller, la columna es lo que rinde su máquina por segundo**, que es la cifra que la
   * tarjeta de encima enseña y sale de la misma función (`workYield`).
   */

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
              <th className="ladder-out">
                {slots ? 'A la vez' : isPost ? 'Rinde'
                  : <><ResourceIcon resource={resource} size={12} /> Produce</>}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const cost = Number(row.cost?.money ?? 0)
              const next = row.level === level + 1
              const now = row.level === level
              const short = next && lacks('money', cost)
              const reserves = Object.entries(row.cost ?? {}).filter(([key]) => key !== 'money')
              return (
                <tr
                  key={row.level}
                  className={[
                    row.level <= level ? 'is-done' : '',
                    now ? 'is-now' : '',
                    next ? 'is-next' : '',
                  ].filter(Boolean).join(' ')}
                >
                  <td className="ladder-lvl">
                    {row.level}
                    {now && <span className="ladder-mark">ahora</span>}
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
                  <td
                    className="ladder-out"
                    style={next ? { color: meta?.color ?? '#FFB894' } : undefined}
                  >
                    {slots ? row.level
                      : isPost ? `${workYield(row.level, config)}/s`
                        : `${formatAmount(perHour(row.rate))}/h`}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </div>
  )
}
