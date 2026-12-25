/**
 * **Las tres secciones del menú de construcción.**
 *
 * > «El menú será básicamente para la construcción, y sus secciones serán: 1 - Recursos (marcada por
 * > defecto): con placas solares y bancos. 2 - Piezas: con plantas y talleres. 3 - Otros: cochera,
 * > almacén, y todo lo demás.»
 *
 * El catálogo tenía veintitantas fichas en una sola rejilla, ordenadas por el `order` del plano, y
 * eso convertía «quiero otra placa» en un barrido visual. Las tres secciones no son un cajón
 * ordenado: son **las tres preguntas distintas** con las que se abre este menú.
 *
 * * **Recursos** — lo que da lo que se gasta: monedas y luz. Es la sección por defecto porque es la
 *   que se abre veinte veces por partida; las otras dos se abren cuando toca.
 * * **Piezas** — la cadena de componentes: las plantas, las fábricas, la forja y el taller óptico.
 *   Son las que alimentan a los autómatas, y se levantan una vez por eslabón.
 * * **Otros** — lo que no produce nada y hace algo: la cochera, el almacén, la depuradora, la
 *   batería, los que terraforman (el calefactor, el extractor de gas, el condensador y el
 *   invernadero de algas), el módulo de vivienda, el huerto al aire
 *   libre y los de las
 *   reservas (la perforadora y la nave de acopio). Aquí la cifra que decide no es un caudal, es lo
 *   que hacen.
 *
 * ### Y sale de los datos, no de una lista
 *
 * La sección se deduce del plano —qué clase es y qué produce— en vez de escribirse a mano clave por
 * clave. Una lista escrita a mano es una segunda copia del catálogo: el día que aparezca la fábrica
 * del séptimo componente saldría en el menú sin sección, o peor, no saldría. Con la regla, cada
 * plano nuevo cae solo donde le toca.
 */

export const GROUP = {
  RESOURCES: 'resources',
  PARTS: 'parts',
  OTHER: 'other',
}

/** Los recursos que se gastan, y por eso son la primera sección. */
const SPENT = new Set(['money', 'energy'])

export function groupOf(blueprint) {
  if (blueprint?.kind !== 'producer') return GROUP.OTHER
  return SPENT.has(blueprint.produces) ? GROUP.RESOURCES : GROUP.PARTS
}

/** Las fichas de una sección, en el orden del catálogo. */
export function inGroup(blueprints, group) {
  return (blueprints ?? []).filter((blueprint) => groupOf(blueprint) === group)
}

/**
 * Lo que cada sección contesta, en una línea.
 *
 * Va debajo del raíl y no en un tooltip porque la primera vez que se abre una sección hay que saber
 * qué clase de decisión es. Son cortas a propósito: un párrafo aquí es lo que hacía que el catálogo
 * viejo tuviera instrucciones que nadie leía.
 */
export const GROUP_NOTE = {
  [GROUP.RESOURCES]: 'Lo que da lo que se gasta: monedas y luz.',
  [GROUP.PARTS]: 'La cadena de componentes: lo que alimenta a los autómatas.',
  [GROUP.OTHER]: 'No producen recursos. Cambian una regla del juego o el planeta.',
}
