/**
 * Lo que la colonia hace entre sincronizaciones, para que el HUD se mueva sin preguntar.
 *
 * ### Lo que se ha ido de aquí, y por qué
 *
 * Esto extrapolaba una cartera que se drenaba: existencias de energía, agua y comida bajando al
 * ritmo del mantenimiento, con un horizonte de hambruna a partir del cual dejaba de adivinar
 * porque el servidor empezaba a apagar edificios.
 *
 * Ya no hay nada de eso. **La energía y los componentes son caudal, no existencias**: se producen y se
 * consumen a la vez, así que no hay ningún montón que baje y ninguna hambruna que contar. Lo único
 * que se acumula es el dinero, en la cartera, y eso sí sigue subiendo entre sincronizaciones.
 *
 * El servidor sigue siendo la autoridad; esto solo predice lo que va a contestar.
 */

const since = (syncedAt) => (syncedAt ? (Date.now() - syncedAt) / 1000 : 0)

/** Lo que han entrado solas desde la última sincronización, sin pasar del tope de los bancos. */
function pending(player) {
  const soFar = Number(player?.ingreso_monedas ?? 0) * since(player?._syncedAt)
  const bank = player?.pasivo?.monedas
  return bank ? Math.min(soFar, Math.max(0, Number(bank.tope) - Number(bank.lleva))) : soFar
}

/** Las monedas del monedero. No se drenan: suben solas con los bancos y la subvención. */
export function liveMoney(player) {
  return Number(player?.money ?? 0) + pending(player)
}

/**
 * Lo que llevan los bancos (`monedas`) o las perforadoras (`material`) desde la última partida, su
 * tope y si ya está lleno. `null` si el servidor no lo dice.
 */
export function livePassive(player, kind) {
  const data = player?.pasivo?.[kind]
  if (!data) return null
  const tope = Number(data.tope)
  const lleva = Number(data.lleva) + (kind === 'monedas' ? pending(player) : 0)
  // Media moneda de margen, por los redondeos.
  return { lleva: Math.min(lleva, tope), tope, lleno: lleva >= tope - 0.5 }
}
