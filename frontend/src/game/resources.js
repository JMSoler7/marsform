/**
 * Display metadata for every resource in the economy. The backend owns the balances
 * and the costs; this file only decides how they look.
 */
// `glyph` es el nombre del icono en components/Glyph.jsx. El campo `icon` con el emoji
// desaparece: se renderizaba con la fuente del sistema operativo, así que cada recurso se
// veía distinto en Windows, macOS y Linux.
export const RESOURCES = {
  energy: { key: 'energy', label: 'Energía', glyph: 'bolt', color: '#b39cff' },
  water: { key: 'water', label: 'Agua', glyph: 'drop', color: '#48b0f7' },
  food: { key: 'food', label: 'Comida', glyph: 'sprout', color: '#00d9a3' },
  money: { key: 'money', label: 'Monedas', glyph: 'coins', color: '#fdcb6e' },
}

// Follows the production chain: energy feeds water, water feeds food, food feeds coins.
/**
 * Los recursos que son **caudal**: los que se enseñan como producción y consumo por hora.
 *
 * El dinero se queda fuera porque es el único que se guarda, y mezclarlo invitaría a leer su
 * caudal como se leen los otros — «me sobra» — cuando lo que dice es lo contrario.
 */
export const FLOW_ORDER = ['energy', 'water', 'food']

export const RESOURCE_ORDER = ['energy', 'water', 'food', 'money']

export function resourceMeta(key) {
  return RESOURCES[key] ?? { key, label: key, glyph: 'help', color: '#b2bec3' }
}

export function formatAmount(value) {
  const n = Math.floor(Number(value ?? 0))
  return n.toLocaleString('es-ES')
}

/**
 * Una tasa por segundo, pasada a por hora.
 *
 * **Todas las tasas se enseñan por hora**, y no es una preferencia: por segundo son décimas — «0,01
 * de agua» — y una cifra que hay que multiplicar por 3600 para poder compararla con otra no
 * informa, da trabajo. El servidor ya manda por hora lo que calcula él; esto es para lo que llega
 * por segundo desde una parcela.
 */
export function perHour(value) {
  return Number(value ?? 0) * 3600
}

/** True when the wallet covers every entry of a {resource: amount} cost. */
export function canAfford(wallet, cost) {
  if (!cost || !wallet) return false
  return Object.entries(cost).every(([key, amount]) => Number(wallet[key] ?? 0) >= Number(amount))
}

/** Cost entries paired with their metadata and whether the player can pay each one. */
export function costEntries(cost, wallet) {
  return Object.entries(cost ?? {}).map(([key, amount]) => ({
    ...resourceMeta(key),
    amount,
    enough: Number(wallet?.[key] ?? 0) >= Number(amount),
  }))
}
