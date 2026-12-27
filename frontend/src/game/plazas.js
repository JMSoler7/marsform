/**
 * Cómo están las plazas de cada autómata: libres, jugando una conquista o averiadas.
 *
 * El servidor manda `averias` (los segundos que le faltan a cada plaza averiada) y aquí se
 * descuentan desde la última sincronización: una que llega a cero vuelve a estar libre.
 */
export function plazas(soldier, syncedAt) {
  const since = syncedAt ? (Date.now() - syncedAt) / 1000 : 0
  const slots = Number(soldier?.slots ?? 0)
  const playing = Number(soldier?.jugando ?? 0)
  const broken = (soldier?.averias ?? [])
    .map((seconds) => Number(seconds) - since)
    .filter((seconds) => seconds > 0)
    .sort((a, b) => a - b)
  return { slots, playing, broken, free: Math.max(0, slots - playing - broken.length) }
}

/** Cuántos autómatas libres hay en toda la colonia. */
export function libres(player) {
  return (player?.soldiers ?? []).reduce(
    (total, one) => total + plazas(one, player._syncedAt).free, 0)
}
