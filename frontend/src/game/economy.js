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

/** Las monedas del monedero. No se drenan: suben solas con los bancos y la subvención. */
export function liveMoney(player) {
  return Number(player?.money ?? 0) + Number(player?.ingreso_monedas ?? 0) * since(player?._syncedAt)
}
