/**
 * Display metadata for every resource in the economy. The backend owns the balances
 * and the costs; this file only decides how they look.
 */
// `glyph` es el nombre del icono en components/Glyph.jsx. El campo `icon` con el emoji
// desaparece: se renderizaba con la fuente del sistema operativo, así que cada recurso se
// veía distinto en Windows, macOS y Linux.
export const RESOURCES = {
  energy: { key: 'energy', label: 'Electricidad', glyph: 'bolt', color: '#b39cff' },
  // **La escalera de los componentes**: uno por chasis, en el orden en el que se descubren. El
  // color no es decorativo — es el que el mapa le pone a la fábrica y a la chapa del taller que lo
  // consume, así que mirar la fila de arriba y mirar la ciudad tienen que dar la misma respuesta.
  parts: { key: 'parts', label: 'Piezas', glyph: 'gear', color: '#c9a227' },
  coolant: { key: 'coolant', label: 'Refrigerante', glyph: 'snow', color: '#48b0f7' },
  blast: { key: 'blast', label: 'Explosivos', glyph: 'blast', color: '#e0684c' },
  optics: { key: 'optics', label: 'Ópticas', glyph: 'lens', color: '#00d9a3' },
  fluid: { key: 'fluid', label: 'Hidráulica', glyph: 'piston', color: '#8fa6c9' },
  rivets: { key: 'rivets', label: 'Remaches', glyph: 'rivet', color: '#d98a4a' },
  money: { key: 'money', label: 'Monedas', glyph: 'coins', color: '#fdcb6e' },
  // La comida es caudal pero no va en `FLOW_ORDER`: no la produce ningún edificio sino las celdas
  // verdes, y llega aparte en `player.comida`.
  comida: { key: 'comida', label: 'Comida', glyph: 'sprout', color: '#8ccf5f' },
  // **Las reservas**, que como el dinero se guardan y se gastan. Cada una con su silueta y su tono
  // —cubo cian, lingotes de cobre, prismas magenta—, los mismos que su yacimiento en el mapa. Nada de
  // grises: el metal plateado se leía como hielo.
  hielo: { key: 'hielo', label: 'Hielo', glyph: 'ice', color: '#9be7ff', unit: 't' },
  metales: { key: 'metales', label: 'Metales', glyph: 'ingot', color: '#d08443', unit: 't' },
  minerales: { key: 'minerales', label: 'Minerales', glyph: 'crystal', color: '#e57fdc', unit: 't' },
}

/** Con lo que se pagan los precios: las monedas y lo que hay de cada reserva. */
export function walletOf(player) {
  return {
    money: Number(player?.money ?? 0),
    ...Object.fromEntries(
      (player?.reservas ?? []).map((reserve) => [reserve.key, Number(reserve.cantidad)])),
  }
}

/** Qué falta para pagar un precio, en una frase («12 t de metales»). Vacía si alcanza. */
export function missingText(cost, wallet) {
  return costEntries(cost, wallet)
    .filter((entry) => !entry.enough)
    .map((entry) => {
      const missing = Math.ceil(Number(entry.amount) - Number(wallet?.[entry.key] ?? 0))
      const unit = entry.unit ? `${entry.unit} ` : ''
      return `${missing.toLocaleString('es-ES')} ${unit}de ${entry.label.toLowerCase()}`
    })
    .join(' y ')
}

/**
 * A qué edificio llevar cuando una reserva impide pagar un precio: `{ key, label }`, o `null`.
 *
 * `reservas` son las del jugador. La perforadora, si de la que falta no entra nada; la nave de
 * acopio, si el precio no cabe en el techo. Si está entrando y cabe solo hay que esperar, y lo que
 * falte de monedas no cuenta. Sale uno solo, y sin entrada va antes que sin sitio.
 */
export function reserveFix(cost, reservas) {
  const missing = (reservas ?? []).filter(
    (reserve) => Number(cost?.[reserve.key] ?? 0) > Number(reserve.cantidad))
  if (missing.some((reserve) => Number(reserve.por_hora) === 0)) {
    return { key: 'perforadora', label: 'Perforadora' }
  }
  if (missing.some((reserve) => Number(cost[reserve.key]) > Number(reserve.techo))) {
    return { key: 'acopio', label: 'Nave de acopio' }
  }
  return null
}

/**
 * Los recursos que son **caudal**: los que se enseñan como producción y consumo por hora.
 *
 * El dinero se queda fuera porque es el único que se guarda, y mezclarlo invitaría a leer su
 * caudal como se leen los otros — «me sobra» — cuando lo que dice es lo contrario.
 *
 * Van en el orden de la escalera, que es el orden en el que una partida los va conociendo. La barra
 * de arriba **no enseña los siete**: enseña la electricidad y los componentes que esta colonia ya
 * produce o consume, porque siete huecos vacíos son siete cosas que el jugador todavía no puede
 * hacer. Ver `ResourceBar`.
 */
export const FLOW_ORDER = ['energy', 'parts', 'coolant', 'blast', 'optics', 'fluid', 'rivets']

export const RESOURCE_ORDER = [...FLOW_ORDER, 'money']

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
