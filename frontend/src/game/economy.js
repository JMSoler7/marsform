/**
 * Lo que la colonia hace entre sincronizaciones, para que el HUD se mueva sin preguntar.
 *
 * ### Lo que se ha ido de aquí, y por qué
 *
 * Esto extrapolaba una cartera que se drenaba: existencias de energía, agua y comida bajando al
 * ritmo del mantenimiento, con un horizonte de hambruna a partir del cual dejaba de adivinar
 * porque el servidor empezaba a apagar edificios.
 *
 * Ya no hay nada de eso. **Energía, agua y comida son caudal, no existencias**: se producen y se
 * consumen a la vez, así que no hay ningún montón que baje y ninguna hambruna que contar. Lo único
 * que se acumula es el dinero, en los bancos, y eso sí sigue subiendo entre sincronizaciones.
 *
 * El servidor sigue siendo la autoridad; esto solo predice lo que va a contestar.
 */

const since = (syncedAt) => (syncedAt ? (Date.now() - syncedAt) / 1000 : 0)

/**
 * Lo que un banco tiene dentro ahora mismo: lo cobrado más lo que ha hecho desde la sincronización.
 *
 * Solo los bancos acumulan. Lo demás produce un caudal que se consume en el momento, así que su
 * silo está siempre a cero y esto devuelve cero sin tener que saber de qué edificio se trata.
 */
export function livePending(parcel) {
  if (!parcel?.blueprint || parcel.level < 1 || parcel.pending == null) return 0
  const capacity = Number(parcel.capacity)
  if (!(capacity > 0)) return 0
  return Math.min(capacity, Number(parcel.pending) + Number(parcel.rate) * since(parcel._syncedAt))
}

/** El silo está en el tope: el banco ya no produce. Sin silo, nunca. */
export function siloFull(parcel) {
  const capacity = Number(parcel?.capacity)
  return capacity > 0 && livePending(parcel) >= capacity * 0.999
}

/**
 * La subvención del Núcleo.
 *
 * Sigue acumulando siempre, que es el suelo del que una colonia arruinada puede salir. Y ahora es
 * el suelo de verdad: al ser lo único que entra sin edificios, es lo que paga la primera placa.
 */
export function liveStipend(player, market) {
  const current = Number(player?.stipend ?? 0)
  const rate = Number(market?.stipend_rate ?? 0)
  const cap = Number(market?.stipend_cap ?? 0)
  if (!rate) return current
  return Math.min(cap, current + rate * since(player?._syncedAt))
}

/** Las monedas sin recolectar de toda la colonia, sumando los bancos y la subvención. */
export function liveHarvest(parcels, player, market) {
  let total = liveStipend(player, market)
  parcels.forEach((parcel) => {
    if (parcel.owner !== player?.username) return
    total += livePending(parcel)
  })
  return total
}

/** Las monedas del monedero. No se drenan: nada se paga por segundo. */
export function liveMoney(player) {
  return Number(player?.money ?? 0)
}
