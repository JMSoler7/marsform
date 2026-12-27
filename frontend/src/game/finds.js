/**
 * Los edificios que no se construyen, se desentierran: cuándo la colonia tiene uno más.
 *
 * Se compara **cuántos hay de cada uno**, no dónde están, para que mudarlos no cuente.
 */

const BURIED_BUILDINGS = ['grua', 'vigia', 'recolector']

/** Cuántos edificios desenterrables de cada clase tiene `username`, por clave de plano. */
export function countFinds(parcels, username) {
  const counts = {}
  parcels.forEach((parcel) => {
    if (parcel.owner !== username || !BURIED_BUILDINGS.includes(parcel.blueprint)) return
    counts[parcel.blueprint] = (counts[parcel.blueprint] ?? 0) + 1
  })
  return counts
}

/**
 * Los desenterrados entre dos fotos de la colonia, una entrada por clase: `{ key, name, familia }`.
 *
 * `before` y `after` son `{ seed, body, counts }`. Sin foto anterior (la primera carga) o si es otra
 * partida u otro planeta, no hay ninguno. `parcels` pone el nombre y la familia.
 */
export function newFinds(before, after, parcels) {
  if (!before || before.seed !== after.seed || before.body !== after.body) return []
  const all = [...parcels.values()]
  return BURIED_BUILDINGS
    .filter((key) => (after.counts[key] ?? 0) > (before.counts[key] ?? 0))
    .map((key) => {
      const parcel = all.find((one) => one.blueprint === key)
      return { key, name: parcel.blueprint_name, familia: parcel.familia }
    })
}
