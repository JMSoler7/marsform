/**
 * La niebla, del lado del cliente (`docs/diseno.md` §13).
 *
 * Quién está en la niebla y qué se intuye lo dice el servidor (`player.niebla`); aquí solo se
 * pregunta. Las partidas sin niebla traen `null`, y entonces no hay celda que lo esté.
 */

// Con la extensión: los tests importan este módulo desde Node.
import { cellKey } from './city.js'

/** Las celdas que no están en la niebla, o `null` si la partida no tiene. */
export function knownCells(player) {
  const cells = player?.niebla?.conocidas
  return cells ? new Set(cells.map(([x, y]) => cellKey(x, y))) : null
}

export function inFog(known, x, y) {
  return !!known && !known.has(cellKey(x, y))
}

/** Lo que se intuye de (x, y), `{ brillo, veta }`, o `null`. */
export function hintAt(player, x, y) {
  return (player?.niebla?.pistas ?? []).find((one) => one.x === x && one.y === y) ?? null
}

/** El nido a tiro que hay en (x, y), o `null`. Sin incursiones no hay ninguno. */
export function nestAt(player, x, y) {
  return (player?.niebla?.nidos ?? []).find((one) => one.x === x && one.y === y) ?? null
}

/**
 * El nido más cercano a la colonia (`colonia`, sus celdas), o `null` si no hay ninguno. El desempate
 * va por coordenada para que la marca del tutorial no salte.
 */
export function nearestNest(nidos, colonia) {
  const lejos = (nido) => Math.min(...colonia.map((c) => (nido.x - c.x) ** 2 + (nido.y - c.y) ** 2))
  return [...(nidos ?? [])]
    .sort((a, b) => lejos(a) - lejos(b) || a.y - b.y || a.x - b.x)[0] ?? null
}

/** La pista en una frase corta, para la ficha. */
export function hintText(hint) {
  if (hint?.brillo && hint.veta) return 'Algo brilla y asoma una veta.'
  if (hint?.brillo) return 'Algo brilla.'
  if (hint?.veta) return 'Asoma una veta.'
  return 'Solo polvo.'
}
