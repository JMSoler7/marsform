import ResourceIcon from './ResourceIcon'
import { formatAmount, perHour, resourceMeta } from '../game/resources'
import { workYield } from '../game/operations'

/**
 * **La escalera del edificio**: qué cuesta cada nivel y qué da a cambio, entera.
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
 * dos aritméticas distintas, y el día que una migración mueva una curva —ya ha pasado— la tabla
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
 *   abajo cobra, así que es la única de la tabla que es un botón disfrazado de fila... y no lo es:
 *   no se pulsa. El botón está debajo, con su glifo, porque una tabla donde una fila hace algo y las
 *   demás no es una trampa.
 *
 * En un taller la tercera columna es **el daño del autómata** y no un caudal: lo que compra el nivel
 * de un taller es la máquina que vive dentro. Ver `blueprint_levels`, que manda `power` cuando el
 * plano tiene chasis.
 *
 * No se dibuja para los edificios de un solo nivel —los de apoyo y La Fragua—: una tabla de una fila
 * con el precio que ya pagaste no es una tabla, es ruido con líneas.
 *
 * Y en **la cochera**, que es el único de apoyo con escalera (ver `0054_las_cocheras_se_amplian`), la
 * tercera columna son **plazas**: no produce ningún caudal, y una columna de ceros al lado de precios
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
  if (!rows || rows.length <= 1) return null

  const meta = isPost ? null : resourceMeta(resource)
  const money = resourceMeta('money')
  /*
   * **Y en un taller, la columna es la del juego que se está jugando.**
   *
   * En el modo obra un autómata no dispara: cava. Su cifra es lo que rinde por segundo, que es la
   * que la tarjeta de encima enseña —«rinde 1,4 por segundo»— y sale de la misma función
   * (`workYield`). El daño solo se enseña donde significa algo, que es el asedio; y de paso eso
   * arregla que la tabla del Zumbador y la de la Nevera salieran con veinte ceros, porque un
   * autómata de apoyo no tiene daño ninguno.
   */
  const digs = isPost && (config?.conquest?.mode ?? 'operations') === 'operations'

  return (
    <div className="ladder-block">
      <p className="section-title">La escalera</p>
      <table className="ladder">
        <thead>
          <tr>
            <th className="ladder-lvl">{isPost ? 'Serie' : 'Nivel'}</th>
            <th className="ladder-cost">
              <ResourceIcon resource="money" size={12} /> Cuesta
            </th>
            <th className="ladder-out">
              {slots ? 'Plazas' : digs ? 'Rinde' : isPost ? 'Daño'
                : <><ResourceIcon resource={resource} size={12} /> Produce</>}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const cost = Number(row.cost?.money ?? 0)
            const next = row.level === level + 1
            const now = row.level === level
            const short = next && Number(wallet?.money ?? 0) < cost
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
                </td>
                <td
                  className="ladder-out"
                  style={next ? { color: meta?.color ?? '#FFB894' } : undefined}
                >
                  {slots ? row.level
                    : digs ? `${workYield(row.level, config)}/s`
                      : isPost ? damage(row.power)
                        : `${formatAmount(perHour(row.rate))}/h`}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <p className="note">
        El precio de cada {isPost ? 'serie' : 'nivel'} es lo que cuesta llegar a{' '}
        {isPost ? 'ella' : 'él'}: la primera fila es lo que costó levantarlo.
        {digs && ' Lo que rinde es por segundo, y su autómata rinde el doble en su fase.'}
        {isPost && !digs && ' El daño es el del autómata en esa serie.'}
      </p>
    </div>
  )
}
