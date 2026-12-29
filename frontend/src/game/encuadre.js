/**
 * El encuadre del mapa del sector (▦): el cuadrado que contiene lo que hay que ver, y no el
 * sector entero (#681).
 */

/**
 * `known` son las celdas conocidas como las da `knownCells` (`null` si la partida no tiene niebla);
 * `cells`, las demás que tienen que salir, como pares `[x, y]` (las propias, las máquinas y el
 * Núcleo: al menos una). Devuelve la esquina de arriba a la izquierda y el lado, en celdas.
 */
export function encuadre(known, cells, margin = 2) {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  const add = ([x, y]) => {
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x)
    maxY = Math.max(maxY, y)
  }
  known?.forEach((key) => add(key.split(',').map(Number)))
  cells.forEach(add)

  const width = maxX - minX + 1
  const height = maxY - minY + 1
  const side = Math.max(width, height) + margin * 2
  // El lado corto se reparte a partes iguales; la celda que sobre, abajo o a la derecha.
  return {
    x: minX - Math.floor((side - width) / 2),
    y: minY - Math.floor((side - height) / 2),
    side,
  }
}
