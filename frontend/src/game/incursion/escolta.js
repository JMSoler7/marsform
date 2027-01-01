/** Quién puede entrar en una incursión o salir de saqueo, con lo que dice `player.soldiers`. */
// El Trípode que mandas en el saqueo.
export const LIDER = 'raso'
// Cuántas máquinas te siguen como mucho a un nido y a un saqueo.
export const ESCOLTA = 3
export const ESCOLTA_DE_SAQUEO = 2

/** Un elemento por plaza libre: ni trabajando, ni jugando, ni averiada. */
function plazasLibres(player) {
  return (player?.soldiers ?? []).flatMap((one) => Array(
    Math.max(0, Number(one.slots ?? 0) - Number(one.out ?? 0))).fill(one))
}

/** Las máquinas que pueden seguirte a un nido: todas las plazas libres, del chasis que sea. */
export function cuadrilla(player) {
  return plazasLibres(player)
}

/**
 * En el saqueo mandas un Trípode (`lider`) y no deja a nadie fuera: sin uno libre se sale con uno
 * de repuesto (`null`) y los libres siguen pudiendo acompañar.
 */
export function cuadrillaDeSaqueo(player) {
  const libres = plazasLibres(player)
  const i = libres.findIndex((one) => one.type?.key === LIDER)
  const [lider] = i >= 0 ? libres.splice(i, 1) : []
  return { lider: lider ?? null, libres }
}
