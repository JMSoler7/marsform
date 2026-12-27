/**
 * Máquinas nuevas entre dos sincronizaciones: talleres que ya se tenían y ahora pueden sacar más a la
 * vez (una cochera terminada o ampliada, o un hito del taller). Ver `MachineNotice`.
 *
 * `before` y `now` son `{ key, soldiers }`; `key` distingue partida y planeta. Un taller que antes no
 * estaba no cuenta: eso es un chasis nuevo y tiene su propio cartel.
 */
export function newMachines(before, now) {
  if (!before || before.key !== now.key) return []
  const had = new Map(before.soldiers.map((soldier) => [soldier.id, Number(soldier.slots)]))
  return now.soldiers
    .filter((soldier) => had.has(soldier.id) && Number(soldier.slots) > had.get(soldier.id))
    .map((soldier) => ({
      id: soldier.id, role: soldier.role, level: soldier.level,
      count: Number(soldier.slots) - had.get(soldier.id),
    }))
}

/**
 * Los colonos que han llegado entre dos sincronizaciones, y las cuadrillas que han formado, o `null`
 * si no ha llegado nadie. Ver `CrewNotice`.
 *
 * `before` y `now` son `{ key, people, crews }`; `key` distingue la partida, `people` son
 * `poblacion.colonos` sin `poblacion.colonos_de_umbral` (esos los dice `ThresholdNotice`) y `crews`,
 * `poblacion.cuadrillas`.
 */
export function newPeople(before, now) {
  if (!before || before.key !== now.key) return null
  const people = Math.max(0, now.people - before.people)
  const crews = Math.max(0, now.crews - before.crews)
  return people > 0 || crews > 0 ? { people, crews } : null
}
