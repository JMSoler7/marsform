/** El ruido con el que se hacen el suelo y las rocas del mapa. Siempre el mismo para el mismo sitio. */
const { sin, floor } = Math

const hash = (x, z) => {
  const s = sin(x * 127.1 + z * 311.7) * 43758.5453
  return s - floor(s)
}
export function ruido(x, z) {
  const i = floor(x)
  const j = floor(z)
  const u = x - i
  const v = z - j
  const a = u * u * (3 - 2 * u)
  const b = v * v * (3 - 2 * v)
  const n = hash(i, j) + (hash(i + 1, j) - hash(i, j)) * a
  const s = hash(i, j + 1) + (hash(i + 1, j + 1) - hash(i, j + 1)) * a
  return n + (s - n) * b
}
export const fbm = (x, z) => ruido(x, z) * 0.55 + ruido(x * 2.1, z * 2.1) * 0.3 + ruido(x * 4.3, z * 4.3) * 0.15
