/**
 * En qué etapa de terraformación está una celda.
 *
 * Derivado, no almacenado. Sale de estado que el servidor ya envía - dueño, nivel, si el
 * edificio está funcionando - más cuántos vecinos propios tiene la celda, que el mapa ya
 * sabe. Cero cambios de esquema y cero peticiones nuevas: la terraformación es, de momento,
 * una lectura del mundo y no una mecánica. Ver la decisión abierta nº3 del documento.
 *
 * Las cinco etapas son 0 regolito crudo, 1 explanada, 2 suelo húmedo, 3 líquenes y
 * 4 verde con agua.
 *
 * Y por encima de todo está **el planeta**, que pone el tope (`planet.tope_de_etapa`): sin agua
 * líquida no hay celda que pase de explanada, por mucha ciudad que la rodee.
 *
 * El servidor tiene una gemela para el visor 3D, `motor/terraformacion.py`: si cambia una, cambia
 * la otra.
 */

import { cellKey } from './city'

/** El nombre de cada etapa, por su número. */
export const STAGE_NAMES = [
  'regolito', 'explanada', 'suelo húmedo', 'líquenes', 'verde con agua',
]

/** Vecinos propios de una celda, diagonales incluidas. Máximo 8. */
function ownedNeighbours(owned, x, y) {
  let count = 0
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      if ((dx || dy) && owned.has(cellKey(x + dx, y + dy))) count++
    }
  }
  return count
}

/**
 * La etapa de una celda conquistada, como mucho `cap`.
 *
 * La progresión que se busca es: tomarla nivela el suelo, construir lo humedece, subir de
 * nivel lo llena de líquenes, y estar rodeada de ciudad lo pone verde. Así el interior de
 * una colonia madura es una mancha verde y su frontera recién tomada es tierra pelada, que
 * es exactamente lo que cuenta la historia de la partida.
 *
 * Aquí retrocedía una etapa si el edificio estaba parado por falta de suministro. Con los recursos
 * convertidos en caudal eso dejó de existir: un edificio que no se puede sostener no se puede
 * construir, así que estar parado ya no es un estado alcanzable.
 */
export function terraformStage(parcel, owned, x, y, cap) {
  if (!parcel?.owner) return 0

  let stage = 1
  if (parcel.level >= 1) stage = 2
  if (parcel.level >= 3) stage = 3
  if (ownedNeighbours(owned, x, y) >= 5) stage += 1
  return Math.max(0, Math.min(4, cap, stage))
}

/**
 * La etapa del Núcleo cuando queda dentro de una muralla.
 *
 * Fija y a media escala: es terreno neutral que nadie posee ni mejora, pero está dentro de
 * la ciudad, así que dejarlo como regolito crudo abriría un agujero naranja en el centro
 * del verde. El tope del planeta también vale para él.
 */
export const ORIGIN_STAGE = 3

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
