/** Quién puede entrar en una incursión, con lo que dice `player.soldiers`. */
export const LIDER = 'raso'
export const ESCOLTA = 2

/** Un elemento por plaza libre: ni trabajando, ni jugando, ni averiada. */
function plazasLibres(player) {
  return (player?.soldiers ?? []).flatMap((one) => Array(
    Math.max(0, Number(one.slots ?? 0) - Number(one.out ?? 0))).fill(one))
}

/**
 * Tú (`lider`, o `null` si ahora no puedes entrar) y los que pueden seguirte (`libres`). Como en el
 * servidor: manda un Trípode, y donde no hay ninguno, el primero libre.
 */
export function cuadrilla(player) {
  const libres = plazasLibres(player)
  const hayTripode = (player?.soldiers ?? []).some((one) => one.type?.key === LIDER)
  const i = hayTripode ? libres.findIndex((one) => one.type?.key === LIDER) : 0
  const [lider] = i >= 0 ? libres.splice(i, 1) : []
  return { lider: lider ?? null, libres: lider ? libres : [] }
}

/**
 * Lo mismo para el saqueo, que no deja a nadie fuera: sin un Trípode libre se sale con uno de
 * repuesto (`lider`, `null`) y los libres siguen pudiendo acompañar.
 */
export function cuadrillaDeSaqueo(player) {
  const libres = plazasLibres(player)
  const i = libres.findIndex((one) => one.type?.key === LIDER)
  const [lider] = i >= 0 ? libres.splice(i, 1) : []
  return { lider: lider ?? null, libres }
}
