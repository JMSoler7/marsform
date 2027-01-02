/**
 * El tour del arranque: **una sola batalla** y lo que se gana con ella (§23).
 *
 *     conquista → construir el módulo del plano → subirlo de nivel → «Máquinas» → la primera mejora
 *                                                                          del tirador
 *                                                                        ↓
 *                              saqueo ← el mapa ← niebla ← el extractor
 *
 * El primer plano llega con lo que cuesta construirlo y subirlo un nivel. El extractor solo se
 * cuenta: la única celda ganada ya la ocupa el módulo.
 *
 * Cada paso **ilumina una sola cosa y apaga el resto de la pantalla**. El paso se **deduce de la
 * partida** —cuántas celdas tienes, si has mejorado al tirador— así que cerrar el juego y volver
 * deja el tour donde estaba. En `localStorage` solo van los avisos que se leen. Si se enseña o no
 * lo dice la cuenta, en el servidor (`player.tutorial`): se pregunta una vez.
 */

import { formatLeft } from './clock'
import { primerRegreso } from './muralla/libres'
import { nearestNest } from './niebla'
import { alcanza, precioDeSubir, sitiosDe } from './construir'
import { cacheKey, cellDefence } from './terrain'

/** Dónde se recuerda lo poco que hay que recordar. */
const STORE = 'marsform:tutorial'

/*
 * Los pasos que no se deducen de la partida, y el valor con el que quedan atrás.
 *
 * Las tarjetas de la niebla y del saqueo van entre subir el taller y terminar. Son decimales a
 * propósito: en los navegadores ya hay guardado un 3 (terminado) que tiene que seguir queriendo
 * decir lo mismo, y un 2 de cuando había que cobrar, que queda antes de las tarjetas.
 */
/* El módulo y la ametralladora quedan atrás al comprar la primera mejora, o al leer que aún no
 * llega el dinero. */
const READ_MACHINES = 2.2
const READ_EXTRACTOR = 2.3
const READ_FOG = 2.4
const READ_MAP = 2.7
const FINISHED = 3

/** El tour cerrado. Lo usa el atajo de depuración, que deja la partida donde el tour la deja. */
export const TUTORIAL_FINISHED = FINISHED

/*
 * **El repaso**, para «Volver a ver el tutorial» en una colonia que ya ha pasado la apertura: ahí no
 * queda nada que deducir de la partida, así que son las mismas lecciones en tarjetas, sin foco.
 */
const NIEBLA_DE_NIDOS = 'Entra en un nido de la niebla. Destrúyelo y su zona se abre.'
const MAPA_DE_NIDOS = 'Los resplandores de la niebla son talleres: cada uno es una máquina nueva. Abre camino hasta ellos.'
const SAQUEO = 'Sal a por monedas: mejoran tu ametralladora.'
/** El botón «Saqueo» de la barra. */
const SAQUEO_BOTON = '[data-coach="loot"]'

const REVIEW = [
  ['Conquistar', 'Pulsa una celda junto a tu muralla y «Conquistar».'],
  ['Disparar', 'Clic izquierdo dispara. Cada baja levanta muro.'],
  ['Autómatas', 'Clic derecho mueve al autómata. Quieto junto a un tramo, el muro sube ahí.'],
  ['Módulos', 'Con su plano, «Construir», pegado a su taller. Sube de nivel con monedas.'],
  ['Extractores', 'Dan material cada vez que ganas una batalla.'],
  ['Tu ametralladora', 'Las monedas la mejoran, en «Máquinas». Cada nivel cuesta más.'],
  ['Niebla', NIEBLA_DE_NIDOS],
  ['Saqueo', SAQUEO],
  ['El mapa', MAPA_DE_NIDOS],
]

/** La tarjeta `index` del repaso, o `null` si ya no quedan. `ack` es la siguiente. */
export function reviewStep(index) {
  if (index == null || index >= REVIEW.length) return null
  const [title, text] = REVIEW[index]
  return { key: `review:${index}`, title, text, goal: index, of: REVIEW.length, ack: index + 1 }
}

/** Cuántos objetivos tiene el tour: la celda, el módulo, subirlo, verlo, la mejora, extractor,
 * niebla, el mapa y el saqueo, que es lo primero que toca hacer solo. */
export function total() {
  return 9
}

/** Hasta qué aviso ha llegado este navegador. */
export function acked() {
  try {
    const saved = window.localStorage.getItem(STORE)
    return saved === 'off' ? Infinity : Number(saved ?? 0)
  } catch {
    // Un navegador sin almacenamiento no es un error: es un tour que se vuelve a ver.
    return 0
  }
}

/** Apuntar que un aviso ya se ha leído, o apagar el tour del todo con `off`. */
export function remember(value) {
  try {
    window.localStorage.setItem(STORE, String(value))
  } catch {
    // Da igual: lo que se pierde es la memoria de un aviso.
  }
}

/**
 * En qué paso va el tour, o `null` si no hay nada que enseñar.
 *
 * Se mira **de atrás hacia delante**: si el jugador se adelanta por su cuenta, el tour no le hace
 * volver, se pone donde él está.
 */
export function tutorialStep(state) {
  const { player, config, seen } = state
  const read = seen ?? acked()
  if (read >= FINISHED) return null

  const mine = owned(state.parcels, player)
  if (mine.length === 0) return null

  // ── la única batalla ──────────────────────────────────────────────────────
  // Se empieza con dos celdas: la del taller y la que lo une con el Núcleo.
  if (mine.length < 3) return { ...takeStep(state), goal: 0 }

  // ── el módulo, la mejora del tirador y el extractor ───────────────────────
  const barras = player?.tirador?.barras ?? []
  const mejorado = barras.some((one) => Number(one.nivel) > 0)
  if (read < READ_MACHINES && !mejorado) {
    const montado = (player?.soldiers ?? []).some(
      (one) => (one.modulos ?? []).some((m) => m.nivel > 0))
    const build = !montado && buildStep(state)
    if (build) return { ...build, goal: 1 }
    const upgrade = upgradeStep(state, mine)
    if (upgrade) return { ...upgrade, goal: 2 }
    // Quien ocupó la celda con otra cosa no ha mejorado nada todavía: no se le dice que sí.
    if (!state.machinesOpen) {
      return { ...MACHINES, ...(montado ? {} : { title: 'Máquinas', text: 'Aquí ves lo que lleva cada una.' }), goal: 3 }
    }
    const money = Number(player?.money ?? 0)
    const alcanza = barras.some((one) => !one.tope && Number(one.precio) <= money)
    return alcanza ? { ...GUNNER, goal: 4 } : { ...GUNNER_LATER, goal: 4 }
  }
  if (read < READ_EXTRACTOR) return { ...EXTRACTOR, goal: 5 }

  // ── el cierre: niebla, el mapa y el saqueo ─────────────────────────────────────
  if (read < READ_FOG) {
    return { ...fogStep(player, [config?.origin, ...mine].filter(Boolean)), goal: 6 }
  }
  if (read < READ_MAP) return { ...MAP, goal: 7 }
  return { ...LOOT, goal: 8 }
}

/**
 * Construir el módulo del plano: «Construir», elegirlo y pulsar la celda encendida. `null` si no hay
 * plano que se pueda pagar o celda donde quepa.
 */
function buildStep({ player, config, parcels, buildOpen, colocando }) {
  const origin = config?.origin
  const celdas = (opcion) => sitiosDe(opcion, { player, config, parcels, origin }).celdas
  const plano = (player?.planos ?? [])
    .map((one) => ({ tipo: 'modulo', chasis: one.chasis, key: one.key }))
    .find((opcion) => celdas(opcion).length > 0)
  if (!plano) return null
  const title = 'Tu primer plano'
  const elegido = colocando?.tipo === 'modulo' && celdas(colocando)[0]
  if (elegido) return { key: 'build:map', target: 'map', at: elegido, title, text: 'Pulsa el hueco junto a tu taller.' }
  if (buildOpen) return { key: 'build:menu', target: '[data-testid="construir-modulos"]', title, text: 'Elige el módulo.' }
  return { key: 'build', target: '[data-coach="tab-build"]', title, text: 'Pulsa «Construir».' }
}

/**
 * La primera subida de nivel: primero pulsar el módulo y luego «Subir». `null` si no hay ninguno a
 * nivel 1 que se pueda pagar, o si ya se ha subido alguno.
 */
function upgradeStep({ player, selected }, mine) {
  const subido = (player?.soldiers ?? []).some((one) => (one.modulos ?? []).some((m) => m.nivel > 1))
  const celda = !subido && mine.find((cell) => cell.modulo?.nivel === 1
    && cell.modulo.subir != null && alcanza(player, precioDeSubir(cell.modulo)))
  if (!celda) return null
  const abierta = selected?.x === celda.x && selected?.y === celda.y
  return {
    key: abierta ? 'upgrade' : 'upgrade:pick',
    ...(abierta
      ? { target: '.parcel-pop:has([data-testid="celda-taller"])' }
      : { target: 'map', at: { x: celda.x, y: celda.y } }),
    title: 'Sube de nivel',
    text: abierta ? 'Pulsa «Subir». Cuesta monedas y material.' : 'Pulsa tu módulo.',
  }
}

/**
 * Los pasos de una conquista, que se juega (`docs/diseno.md` §18): pulsar la celda y «Conquistar»
 * («Seguir», si quedó a medias).
 *
 * Sin autómatas libres —caídos en una partida perdida o abandonada— el botón está apagado: la
 * tarjeta dice lo que falta para el primero e ilumina «Saqueo», que se puede jugar mientras.
 */
function takeStep(state) {
  const { player, selected, parcel, briefing } = state

  // Una partida a medias deja el botón encendido: al entrar se cierra y sus autómatas vuelven.
  const free = (player?.soldiers ?? []).some((one) => Number(one.slots ?? 0) > Number(one.out ?? 0))
  if (!free && (player?.conquistas ?? []).length === 0) {
    const back = primerRegreso(player)
    return {
      key: 'rest',
      target: SAQUEO_BOTON,
      title: 'Sin autómatas libres',
      text: back == null
        ? 'Mientras vuelven, saqueo.'
        : `Vuelven en ${formatLeft(back)}. Mientras, saqueo.`,
    }
  }

  if (selected && !parcel?.owner && briefing?.adjacent !== false) {
    return {
      key: 'conquer',
      // La ficha entera: es donde se lee qué se va a jugar y qué se gana. Sin frase: el botón ya
      // dice qué pulsar.
      target: '[data-coach="conquer-ficha"]',
      title: 'Levanta el muro',
    }
  }
  return {
    key: 'pick',
    target: 'map',
    at: state.hint ?? null,
    title: 'Todo está infestado',
    text: 'Pulsa la celda marcada para tomarla.',
  }
}

/** El botón «Máquinas» de la barra y, dentro de su panel, el tirador. */
const MACHINES = {
  key: 'machines',
  // El botón y, al lado, la ficha de la celda, que la máscara no tiene que tapar.
  targets: ['[data-coach="tab-machines"]', '.parcel-pop:has([data-testid="celda-taller"])'],
  title: 'Tu máquina mejora',
  text: 'Míralo en «Máquinas».',
}

const GUNNER = {
  key: 'gunner',
  targets: ['[data-coach="gunner"]'],
  title: 'Tu ametralladora',
  text: 'Los módulos mejoran a tus máquinas; las monedas, a ti. Compra la primera mejora.',
}

const EXTRACTOR = {
  key: 'extractor',
  closing: true,
  ack: READ_EXTRACTOR,
  title: 'Extractores',
  text: 'En otra celda ganada, levanta uno: da material cada vez que ganas.',
}

/** Sin dinero para ninguna: se explica y se sigue, que el botón apagado no es un paso. */
const GUNNER_LATER = {
  key: 'gunner:later',
  target: '[data-coach="gunner"]',
  ack: READ_MACHINES,
  title: 'Tu ametralladora',
  text: 'Las monedas la mejoran. Salen de ganar celdas y del saqueo.',
}

/** La tarjeta de la niebla. Señala el nido más cercano y, abierta, su ficha. */
function fogStep(player, colonia) {
  const nido = nearestNest(player.niebla?.nidos, colonia)
  if (!nido) return FOG
  return { ...FOG, at: { x: nido.x, y: nido.y }, targets: ['map', '[data-coach="nido"]'] }
}

/*
 * Las tres tarjetas del cierre: solo se leen, y con `closing`, que dice que ya no queda nada por
 * hacer en la partida. La del saqueo además ilumina su botón de la barra, y pulsarlo cuenta como
 * leerla (ver `GamePage`); sin barra sale sin foco. La de la niebla ilumina un nido (`fogStep`), y
 * la da por leída entrar en la incursión.
 */
const FOG = {
  key: 'fog',
  closing: true,
  ack: READ_FOG,
  title: 'Niebla',
  text: NIEBLA_DE_NIDOS,
}

const LOOT = {
  key: 'loot',
  target: SAQUEO_BOTON,
  closing: true,
  ack: FINISHED,
  title: 'Saqueo',
  text: 'Sal a por monedas. Con un saqueo tienes para tu primer extractor.',
}

const MAP = {
  key: 'explore',
  closing: true,
  ack: READ_MAP,
  title: 'Ahora, el mapa',
  text: MAPA_DE_NIDOS,
}

/** Las parcelas de esta colonia, como lista. */
function owned(parcels, player) {
  const mine = []
  parcels?.forEach((parcel) => {
    if (parcel.owner === player?.username) mine.push(parcel)
  })
  return mine
}

/**
 * Qué celda señalar para conquistar: la más blanda que toque la ciudad **y que se pueda tomar**.
 *
 * Que la primera conquista de una partida no sea una derrota: sin nada enterrado —esas las defiende
 * un jefe—, a la vista, y la más blanda de las que quedan.
 *
 * El desempate va por coordenada para que la marca no salte de sitio entre fotogramas.
 */
export function suggestedCell(parcels, player, config, hidden) {
  const origin = config?.origin
  const candidates = []
  owned(parcels, player).forEach((parcel) => {
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        if (dx === 0 && dy === 0) continue
        const x = parcel.x + dx
        const y = parcel.y + dy
        if (origin && x === origin.x && y === origin.y) continue
        if (parcels.get(`${x},${y}`)?.owner) continue
        if (cacheKey(x, y, config, player?.map_seed)) continue
        if (hidden?.(x, y)) continue
        candidates.push({ x, y, cost: Number(cellDefence(x, y, config, origin)) })
      }
    }
  })
  candidates.sort((a, b) => a.cost - b.cost || a.y - b.y || a.x - b.x)
  return candidates[0] ?? null
}
