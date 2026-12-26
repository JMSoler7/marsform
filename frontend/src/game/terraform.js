/**
 * Las etapas de terraformación y las cifras del planeta.
 *
 * La etapa de cada celda **la calcula el servidor** (`motor/terraformacion.py`) y llega en
 * `player.etapas`, por clave de celda. Son 0 regolito crudo,
 * 1 explanada, 2 suelo húmedo, 3 líquenes y 4 verde con agua.
 */

/** La etapa en la que el edificio de la celda rinde más. */
export const GREEN_STAGE = 4

/** Una cifra del planeta: hasta dos decimales, con coma. */
export function formatPlanet(value) {
  return Number(value).toLocaleString('es-ES', { maximumFractionDigits: 2 })
}

/**
 * La barra de un parámetro, que va de su valor de partida al mínimo del siguiente umbral que lo
 * pide (el primero de `metas` sin conseguir que lo nombra).
 *
 * `fill` es el relleno, de 0 a 1. `mark` es ese mínimo, que cae al final de la barra, o `null` si
 * ningún umbral pendiente lo pide: entonces la barra sale llena si ya se cruzaron los que lo pedían,
 * y vacía si en este planeta no lo pide ninguno.
 */
export function paramBar(param, metas) {
  const asking = metas.filter((goal) => goal.minimos[param.key] != null)
  const next = asking.find((goal) => !goal.conseguido)
  if (!next) return { fill: asking.length > 0 ? 1 : 0, mark: null }
  const mark = Number(next.minimos[param.key])
  const start = Number(param.inicial)
  const done = mark > start ? (Number(param.valor) - start) / (mark - start) : 1
  return { fill: Math.min(1, Math.max(0, done)), mark }
}

/**
 * Los umbrales que se han cruzado entre dos sincronizaciones, como entradas de `metas`.
 *
 * `before` y `after` son `{ seed, planet }`: la semilla del mapa y `player.planeta`. Sin foto
 * anterior (la primera carga) o si es otra partida u otro planeta, no hay ninguno.
 */
export function crossedThresholds(before, after) {
  if (!before?.planet || !after?.planet) return []
  if (before.seed !== after.seed || before.planet.cuerpo !== after.planet.cuerpo) return []
  const had = new Set(before.planet.umbrales.map((one) => one.key))
  const fresh = new Set(after.planet.umbrales.map((one) => one.key).filter((key) => !had.has(key)))
  return after.planet.metas.filter((goal) => fresh.has(goal.key))
}

/** Cuánto se tarda en subir `missing` a `perHour`, o `null` si no sube. */
export function timeToGoal(missing, perHour) {
  if (!(perHour > 0)) return null
  const hours = Math.ceil(missing / perHour)
  if (hours < 24) return `unas ${hours} h`
  return `unos ${Math.floor(hours / 24)} d ${hours % 24} h`
}
