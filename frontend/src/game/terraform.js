/**
 * Las etapas de terraformación y las cifras del planeta.
 *
 * La etapa de cada celda **la calcula el servidor** (`motor/terraformacion.py`) y llega en
 * `player.etapas`, por clave de celda. Aquí solo están sus nombres: son 0 regolito crudo,
 * 1 explanada, 2 suelo húmedo, 3 líquenes y 4 verde con agua.
 */

/** El nombre de cada etapa, por su número. */
export const STAGE_NAMES = [
  'regolito', 'explanada', 'suelo húmedo', 'líquenes', 'verde con agua',
]

/** La etapa en la que el edificio de la celda rinde más. */
export const GREEN_STAGE = 4

/** Una cifra del planeta: hasta dos decimales, con coma. */
export function formatPlanet(value) {
  return Number(value).toLocaleString('es-ES', { maximumFractionDigits: 2 })
}

/** Cuánto se tarda en subir `missing` a `perHour`, o `null` si no sube. */
export function timeToGoal(missing, perHour) {
  if (!(perHour > 0)) return null
  const hours = Math.ceil(missing / perHour)
  if (hours < 24) return `unas ${hours} h`
  return `unos ${Math.floor(hours / 24)} d ${hours % 24} h`
}
