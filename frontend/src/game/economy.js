/**
 * Lo que llevan las perforadoras desde la última partida, su tope y si ya está lleno. `null` si el
 * servidor no lo dice.
 */
export function drillsLoad(player) {
  const data = player?.perforadoras
  if (!data) return null
  const tope = Number(data.tope)
  const lleva = Number(data.lleva)
  // Media tonelada de margen, por los redondeos.
  return { lleva: Math.min(lleva, tope), tope, lleno: lleva >= tope - 0.5 }
}
