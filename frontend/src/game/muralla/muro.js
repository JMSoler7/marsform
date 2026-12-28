/**
 * El tanto por ciento de muro de una celda a medias; 0 si está sin empezar.
 *
 * Una celda intacta ya trae tramos de partida, así que no vale mirar las alturas de la partida: el
 * servidor solo manda `muralla` en la celda cuando difieren de las iniciales.
 */
export function muroLevantado(parcel) {
  const alturas = parcel?.muralla
  if (!alturas?.length) return 0
  return Math.round((alturas.reduce((a, h) => a + h, 0) / alturas.length) * 100)
}
