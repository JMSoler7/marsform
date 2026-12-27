/** El nombre de cada chasis, por su oficio (`role`), en singular y en plural. */
const CHASIS = {
  shooter: ['Trípode', 'Trípodes'],
  freezer: ['Nevera', 'Neveras'],
  mortar: ['Oruga', 'Orugas'],
  scout: ['Zumbador', 'Zumbadores'],
  roller: ['Rodillo', 'Rodillos'],
  mender: ['Remachadora', 'Remachadoras'],
}

export function tradeChassis(role) {
  return CHASIS[role]?.[0] ?? role
}

/** «Trípode» o «Trípodes», según cuántos. */
export function chassisCount(role, count) {
  return CHASIS[role]?.[count === 1 ? 0 : 1] ?? role
}
