/**
 * La escalera de un taller, en palabras.
 *
 * El servidor manda los hitos como datos crudos — `{'5': {'slots': 2}}` — porque es lo que la
 * simulación de balance necesita leer y escribir. Aquí se traducen, y se traducen **una sola vez
 * para toda la interfaz**: la ficha del parque, el anuncio de un chasis nuevo y lo que venga
 * después tienen que llamar «dos autómatas fuera a la vez» a lo mismo, o el jugador acaba creyendo
 * que son dos cosas distintas.
 *
 * De lo que trae un hito, en la obra solo cuentan las plazas. El resto de claves del catálogo no
 * las usa ninguna fase, así que no se le cuentan al jugador.
 */

/** Una ganancia de un hito, en una frase corta. `null` si no hay nada que contar. */
export function milestoneLabel(key, value) {
  return key === 'slots' ? `${Number(value)} autómatas fuera a la vez` : null
}

/**
 * Las plazas que da el chasis en un nivel, sin contar cocheras: manda el último hito alcanzado, y
 * sin ninguno es una. La misma cuenta que `motor.talleres.abilities_at`; la escalera llega ordenada.
 */
export function slotsAt(ladder, level) {
  return (ladder ?? [])
    .filter((step) => Number(step.level) <= level)
    .reduce((slots, step) => Number(step.gains?.slots ?? slots), 1)
}

/** Los hitos de un tramo de la escalera, ya en frases. `from` es exclusivo. */
export function milestonesAhead(ladder, from = 0, limit = 3) {
  return (ladder ?? [])
    .filter((step) => Number(step.level) > from)
    .map((step) => ({
      level: Number(step.level),
      gains: Object.entries(step.gains ?? {})
        .map(([key, value]) => milestoneLabel(key, value))
        .filter(Boolean),
    }))
    .filter((step) => step.gains.length > 0)
    .slice(0, limit)
}
