/**
 * Si un punto del tablero de asedio vale para plantar una máquina.
 *
 * **Espejo de `siege.spot_trouble` del servidor**, y por el mismo motivo que `cellDefence` lo es de
 * `cell_defence`: el que decide es el servidor, pero el cursor tiene que poder decir «aquí no» antes
 * de que el jugador pulse. Con la colocación libre eso pasó de ser un detalle a ser imprescindible —
 * antes había casillas legales marcadas y ahora el tablero entero es pulsable.
 *
 * Los tres números —medio ancho del camino, separación mínima y el enganche del cursor— llegan en
 * `/config/`, así que no hay dos copias que se puedan separar.
 */

/**
 * Un radio, como se escribe: «3» y no «3.0», «3,5» y no «3.5».
 *
 * Los radios pasaron a ser decimales con el alcance circular, y el servidor los manda en texto tal
 * cual —«3.0»— porque son Decimales. Enseñar eso en una ficha lee como una cifra de laboratorio, y
 * el decimal solo importa cuando existe: el rodillo llega a 1,5 y el trípode a 3.
 */
export function formatReach(value) {
  const n = Number(value ?? 0)
  return Number.isInteger(n) ? String(n) : n.toLocaleString('es-ES', { maximumFractionDigits: 1 })
}

/** El punto al que se engancha el cursor, en casillas. */
export function snap(value, step) {
  const grid = Number(step) || 0.125
  return Math.round(value / grid) * grid
}

/** Distancia de un punto al segmento AB. */
function toSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax
  const dy = by - ay
  const span = dx * dx + dy * dy
  if (span <= 0) return Math.hypot(px - ax, py - ay)
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / span))
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t))
}

/** A qué distancia del camino está un punto, en casillas. */
export function trackDistance(board, x, y) {
  const lines = board?.track ?? []
  let best = Infinity
  lines.forEach((line) => {
    if (line.length === 1) {
      best = Math.min(best, Math.hypot(x - line[0][0], y - line[0][1]))
      return
    }
    for (let i = 0; i < line.length - 1; i++) {
      best = Math.min(best, toSegment(x, y, line[i][0], line[i][1], line[i + 1][0], line[i + 1][1]))
    }
  })
  return best
}

/**
 * Qué impide plantar aquí, o null si no impide nada.
 *
 * Devuelve el motivo y no un booleano, igual que el servidor: con el tablero entero pulsable, un
 * cursor rojo sin explicación es un misterio, y la frase se puede enseñar tal cual.
 */
export function spotTrouble(board, x, y, role, taken = [], limits = {}) {
  const half = Number(limits.track_half ?? 0.5)
  const footprint = Number(limits.footprint ?? 0.7)
  const onRoute = role === 'roller'

  if (!board) return 'Sin tablero'
  if (x < 0 || y < 0 || x > board.width || y > board.height) return 'Eso está fuera del tablero'

  const cell = [Math.floor(x), Math.floor(y)]
  const centre = board.centre ?? []
  if (cell[0] === centre[0] && cell[1] === centre[1]) return 'Ahí está tu cabeza de puente'
  if ((board.rubble ?? []).some(([rx, ry]) => rx === cell[0] && ry === cell[1])) {
    return 'Ahí hay roca'
  }

  const far = trackDistance(board, x, y)
  if (onRoute && far > half) return 'Éste va en el camino: por ahí pasan todos'
  if (!onRoute && far <= half) return 'Encima del camino no: se cubre desde fuera'

  const tight = taken.some((unit) => Math.hypot(x - unit.x, y - unit.y) < footprint)
  return tight ? 'Demasiado pegado a otro autómata' : null
}
