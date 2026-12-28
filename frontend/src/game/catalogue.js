import {
  FLOW_ORDER, canAfford, perHour, resourceMeta,
} from './resources'

/**
 * El orden de las familias en «Construir»: primero lo de la apertura (luz, monedas y piezas), que es
 * lo que más veces se abre. A qué familia va cada plano lo dice el servidor (`familia`).
 */
export const FAMILY_ORDER = [
  'energia', 'dinero', 'maquinas', 'terraformacion', 'extraccion', 'poblacion', 'obra',
]

/**
 * **Si un plano se puede levantar ahora**, y si no, por qué. Es el criterio de la franja
 * (`motor.ahora`) sin la parcela: sin umbral pendiente, pagable, sostenible, no repetido si es único
 * y con cuadrilla libre. Lo usan la ficha, la chapa de la pestaña y el orden del catálogo.
 *
 * Devuelve `{ can, sealed, affordable, short, taken, free }`: `sealed` es el umbral que falta (o
 * nada) y `short`, los pares `[recurso, consumo]` que la colonia no puede sostener.
 */
export function buildState(blueprint, { wallet, headroom, crewsFree, goals }) {
  // Sale del planeta que llega con cada sincronización, así que se desbloquea solo al cruzarlo.
  const sealed = goals?.find((goal) => goal.key === blueprint.pide_umbral && !goal.conseguido)
  const affordable = canAfford(wallet, blueprint.build_cost)
  // Los caudales no se pagan, se sostienen. Se cuenta lo que el edificio aporta además
  // de lo que se lleva, igual que hace el servidor: un pozo bebe luz y da agua.
  //
  // Lo que se mira es **antes contra después**, no si el resultado llega a cero, porque el margen
  // puede partir de rojo: los edificios que se desentierran por el mapa se plantan sin pasar por
  // esta puerta. Ver `Player.can_support`. Con la regla absoluta, una colonia a la que un
  // recolector dejó sin energía no podía construir la placa solar que lo arreglaba.
  const short = Object.entries(blueprint.upkeep_lvl1 ?? {}).filter(([key, rate]) => {
    const spare = Number(headroom?.[key] ?? 0)
    const gain = key === blueprint.produces ? perHour(blueprint.rate_lvl1) : 0
    const after = spare + gain - perHour(rate)
    return after < 0 && after < spare
  })
  const taken = !!blueprint.built
  const free = crewsFree > 0
  const can = !sealed && affordable && short.length === 0 && !taken && free
  return { can, sealed, affordable, short, taken, free }
}

/** El orden dentro de una familia: las que se pueden, las que no y las que piden un umbral. */
export function byReadiness(blueprints, colony) {
  const rank = (blueprint) => {
    const { can, sealed } = buildState(blueprint, colony)
    if (sealed) return 2
    return can ? 0 : 1
  }
  // `sort` es estable: dentro de cada grupo queda el orden del catálogo.
  return [...blueprints].sort((a, b) => rank(a) - rank(b))
}


/** El plano del catálogo que produce ese caudal; sin él, la colonia todavía no puede levantarlo. */
export function producerOf(blueprints, resource) {
  return (blueprints ?? []).find((blueprint) => blueprint.produces === resource) ?? null
}

/**
 * Qué caudal falta, dicho como lo dice la barra de arriba: «falta luz», «faltan piezas», «falta luz
 * y piezas». La luz va primero, y el verbo concuerda con lo primero que se nombra.
 */
export function missingFlows(keys) {
  const names = [...keys]
    .sort((a, b) => FLOW_ORDER.indexOf(a) - FLOW_ORDER.indexOf(b))
    .map((key) => (key === 'energy' ? 'luz' : resourceMeta(key).label.toLowerCase()))
  if (names.length === 0) return null
  const list = names.length > 1
    ? `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`
    : names[0]
  return `${names[0].endsWith('s') ? 'faltan' : 'falta'} ${list}`
}

/**
 * A quién llevar si falta caudal: el productor del primero que se nombra y que se pueda levantar.
 * `short` es el de `buildState`. Devuelve `{ key, source }`, o nada.
 */
export function flowFix(short, blueprints) {
  return FLOW_ORDER.filter((key) => short.some(([missing]) => missing === key))
    .map((key) => ({ key, source: producerOf(blueprints, key) }))
    .find(({ source }) => source) ?? null
}

/** Si en un grupo de `byFamily` hay algo que levantar ahora. */
export function hasBuildable(group, colony) {
  return !!group && group.cards.some((blueprint) => buildState(blueprint, colony).can)
}

/**
 * La familia en la que se abre «Construir»: la primera con algo que levantar; si no hay ninguna, la
 * primera que no esté entera tras un umbral.
 */
export function defaultFamily(groups, colony) {
  const unsealed = (group) => group.cards.some((blueprint) => !buildState(blueprint, colony).sealed)
  const group = groups.find((one) => hasBuildable(one, colony))
    ?? groups.find(unsealed) ?? groups[0]
  return group?.familia ?? null
}

/**
 * El catálogo agrupado por familia, sin las familias vacías.
 *
 * Lo que pide un hito posterior al próximo no sale: tardará demasiado para ocupar sitio. `asked`
 * son las claves que salen siempre, porque alguien las está señalando.
 */
export function byFamily(blueprints, colony, asked = []) {
  const { goals } = colony
  const next = goals?.find((goal) => !goal.conseguido)
  const near = ({ key, pide_umbral: umbral }) => !umbral || asked.includes(key)
    || umbral === next?.key || !!goals?.some((goal) => goal.key === umbral && goal.conseguido)
  const visible = (blueprints ?? []).filter(near)
  return FAMILY_ORDER
    .map((familia) => ({
      familia,
      cards: byReadiness(visible.filter((blueprint) => blueprint.familia === familia), colony),
    }))
    .filter((group) => group.cards.length > 0)
}
