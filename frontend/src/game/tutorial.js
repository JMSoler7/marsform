/**
 * El tour del arranque: la primera conquista, la cadena, y la puerta de salida.
 *
 * ### Qué enseña, y por qué en este orden
 *
 * Es **la apertura entera**: objetivos que encadenan solos.
 *
 *     conquista → placa → conquista → banco → conquista → fábrica de piezas
 *                                                              ↓
 *                      el mapa ← saqueo ← niebla ← sube el taller
 *
 * Cada conquista da una celda vacía y cada celda vacía pide el siguiente eslabón de la cadena, así
 * que el tour no tiene que inventarse deberes: **va detrás del bucle que el juego ya tiene**.
 *
 * ### Objetivos y pasos
 *
 * Un objetivo —«conquista una celda»— son dos pasos: pulsa la celda y pulsa «Conquistar», que abre
 * la partida. Cada paso **ilumina una sola cosa y apaga el resto de la pantalla**, y
 * el foco no se suelta hasta que el tour acaba: mientras dura no se puede hacer la cosa equivocada,
 * así que no hay que explicar cuál es la correcta.
 *
 * Los pasos del primer objetivo explican; los de los demás son la misma secuencia dicha en
 * tres palabras, porque repetir la explicación de algo que acabas de hacer es ruido.
 *
 * ### No guarda estado
 *
 * El paso se **deduce de la partida**, como todo en este juego: cuántas celdas tienes, qué has
 * construido y si quedan autómatas libres. No hay un contador que pueda quedarse a
 * medias, así que cerrar el juego y volver mañana deja el tour donde estaba porque *la partida* está
 * donde estaba. En `localStorage` solo van los avisos que se leen. Si se enseña o no lo dice la
 * cuenta, en el servidor (`player.tutorial`): se pregunta una vez.
 *
 * ### Las tres lecciones de las versiones anteriores
 *
 * La primera explicaba la obra **en prosa dentro del panel**: catorce líneas de texto delante de un
 * mapa al que el jugador ya miraba. La segunda era una tarjeta discreta en una esquina, del color de
 * la chapa del HUD, y tampoco se veía. La tercera ya tenía foco, pero **lo soltaba** en cuanto
 * empezaba la cadena. Ahora cada paso ilumina *lo que está contando*.
 */

import { formatLeft } from './clock'
import { liveMoney } from './economy'
import { primerRegreso } from './muralla/libres'
import { muroLevantado } from './muralla/muro'
import { nearestNest } from './niebla'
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
const READ_FOG = 2.4
const READ_LOOT = 2.7
const FINISHED = 3

/** El tour cerrado. Lo usa el atajo de depuración, que deja la partida donde el tour la deja. */
export const TUTORIAL_FINISHED = FINISHED

/**
 * **La cadena**, en el orden en el que se puede construir.
 *
 * No es una lista de deberes: es una dependencia. La placa no consume nada y el banco bebe luz, así
 * que construirlos al revés es imposible — el servidor no deja levantar lo que no se puede
 * sostener, ver `Player.can_support` — y el tour solo sigue el orden que la propia colonia impone.
 *
 * **Eran cuatro** —placa, pozo, huerto, banco— cuando el agua y la comida existían. La escalera de
 * los componentes se llevó esos dos y puso otro: la **fábrica de piezas**, que es lo que el taller
 * necesita para crecer desde que el módulo de aterrizaje no las regala. Y ése es el tour entero,
 * porque es la partida entera en pequeño: conquistar da sitio, la placa da luz, el banco da
 * monedas, la fábrica deja crecer al taller, y el taller da máquinas más fuertes.
 *
 * Lo que viene después ya no es una lista, es una elección —otro banco, otra fábrica, más serie— y
 * eso no se enseña con un foco.
 */
export const CHAIN = [
  { key: 'solar', name: 'placa solar', article: 'una',
    why: 'da luz sin consumir nada' },
  { key: 'banco', name: 'banco', article: 'un',
    why: 'hace monedas' },
  { key: 'piezas', name: 'fábrica de piezas', article: 'una',
    why: 'sin piezas el Trípode no sube' },
]

/*
 * **El repaso**, para «Volver a ver el tutorial» en una colonia que ya ha pasado la apertura: ahí no
 * queda nada que deducir de la partida, así que son las mismas lecciones en tarjetas, sin foco.
 */
const NIEBLA_DE_SIEMPRE = 'Ganar una celda despeja las de alrededor.'
const NIEBLA_DE_NIDOS = 'Entra en un nido de la niebla. Destrúyelo y su zona se abre.'
const MAPA_DE_SIEMPRE = 'Cada taller trae una máquina nueva.'
const MAPA_DE_NIDOS = 'Destruye nidos para llegar a los talleres enterrados: traen máquinas nuevas.'
const SAQUEO = 'Sal a por monedas y material.'
/** El botón «Saqueo» de la barra. */
const SAQUEO_BOTON = '[data-coach="loot"]'

const REVIEW = [
  ['Conquistar', 'Pulsa una celda junto a tu muralla y «Conquistar».'],
  ['Disparar', 'Clic izquierdo dispara. Cada baja levanta muro.'],
  ['Autómatas', 'Clic derecho mueve al autómata. Quieto junto a un tramo, el muro sube ahí.'],
  ['Construir', 'En tu celda: placa solar, banco y fábrica de piezas.'],
  ['Subir el taller', 'Cada serie hace más fuerte a su autómata; algunas traen otro.'],
  ['Niebla', NIEBLA_DE_SIEMPRE],
  ['Saqueo', SAQUEO],
  ['El mapa', MAPA_DE_SIEMPRE],
]

/** La tarjeta `index` del repaso, o `null` si ya no quedan. `ack` es la siguiente. */
export function reviewStep(index, incursiones) {
  if (index == null || index >= REVIEW.length) return null
  const [title, siempre] = REVIEW[index]
  const conNidos = { [NIEBLA_DE_SIEMPRE]: NIEBLA_DE_NIDOS, [MAPA_DE_SIEMPRE]: MAPA_DE_NIDOS }
  const text = (incursiones && conNidos[siempre]) || siempre
  return { key: `review:${index}`, title, text, goal: index, of: REVIEW.length, ack: index + 1 }
}

/** Cuántos objetivos tiene el tour: una celda y un edificio por eslabón, subir, niebla, saqueo
 * y salir. */
export function total() {
  return CHAIN.length * 2 + 4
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
 * Se mira **de atrás hacia delante**: primero si la cadena ya está, luego qué eslabón falta, y solo
 * al final en qué punto va la conquista. Así, si el jugador se adelanta por su cuenta, el tour no le
 * hace volver: se pone donde él está.
 */
export function tutorialStep(state) {
  const { player, config, seen } = state
  const read = seen ?? acked()
  if (read >= FINISHED) return null

  const mine = owned(state.parcels, player)
  if (mine.length === 0) return null
  const built = new Set(
    mine.filter((parcel) => parcel.level >= 1 && parcel.blueprint).map((p) => p.blueprint),
  )

  // ── el final: subir el taller, niebla, saqueo y salir ──────────────────────
  if (CHAIN.every((link) => built.has(link.key))) {
    const post = mine.find((parcel) => parcel.soldier)
    if (Number(post?.level ?? 1) > 1) {
      if (read < READ_FOG) {
        return { ...fogStep(player, [config?.origin, ...mine].filter(Boolean)), goal: total() - 3 }
      }
      if (read < READ_LOOT) return { ...LOOT, goal: total() - 2 }
      const text = player.con_incursiones ? MAPA_DE_NIDOS : LAST.text
      return { ...LAST, text, goal: total() - 1 }
    }
    /*
     * **Si no llega el dinero, el paso no es el botón apagado.** El foco no se suelta hasta el
     * final del tour, así que señalar un botón que no se puede pulsar no es un paso: es un cierre.
     * Con la cartera de aterrizaje la cuenta sale con holgura —lo mide
     * `test_the_opening_pays_for_its_own_tour`, jugando el tour—. Si aun así falta, la tarjeta dice
     * cuánto e ilumina «Saqueo»: la espera sola puede no acabarse, que los bancos tienen tope. El
     * paso avanza en cuanto las monedas llegan, vengan de donde vengan.
     */
    const price = Number(post?.next_upgrade_cost?.money ?? 0)
    const short = price - liveMoney(player)
    if (short > 0) return { ...waitStep(short), goal: total() - 4 }
    return { ...onCell(UPGRADE, post, state), goal: total() - 4 }
  }

  // ── la cadena: una celda y su eslabón, cuatro veces ─────────────────────
  const link = CHAIN.find((one) => !built.has(one.key))
  const step = CHAIN.indexOf(link)
  const empty = mine.find((parcel) => parcel.level < 1 && !parcel.building)
  if (empty) return { ...buildStep(link, state, empty, step), goal: step * 2 + 1 }
  return { ...takeStep(state, step), goal: step * 2 }
}

/**
 * Los pasos de una conquista, que se juega (`docs/diseno.md` §18): pulsar la celda y «Conquistar»
 * («Seguir», si quedó a medias).
 *
 * Sin autómatas libres —caídos en una partida perdida o abandonada— el botón está apagado: la
 * tarjeta dice lo que falta para el primero e ilumina «Saqueo», que se puede jugar mientras.
 */
function takeStep(state, step) {
  const { player, selected, parcel, briefing } = state
  const first = step === 0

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
      target: '[data-coach="conquer"]',
      title: first ? 'Levanta el muro' : 'A por ella',
      // A medias, el botón de la ficha dice «Seguir».
      text: muroLevantado(parcel) > 0 ? 'Pulsa «Seguir».' : 'Pulsa «Conquistar».',
    }
  }
  return {
    key: 'pick',
    target: 'map',
    at: state.hint ?? null,
    title: first ? 'Todo está infestado' : 'Otra celda',
    text: first
      ? 'Pulsa la celda marcada para tomarla.'
      : 'Pulsa la celda marcada.',
  }
}

/**
 * El paso de construir, con el foco puesto donde haya que pulsar **ahora**.
 *
 * Tres escalones dentro de un objetivo —la celda, la pestaña, la ficha— porque construir son tres
 * clics y partirlo en tres tarjetas sería contar tres veces lo mismo. El aro se mueve solo.
 */
function buildStep(link, state, empty, step) {
  const { section, blueprints, selected, narrow, dockOpen } = state
  const first = step === 0
  const card = (blueprints ?? []).find((one) => one.key === link.key)
  /*
   * **En estrecho no se arrastra: se toca la celda y después la ficha.** Con el dedo no hay arrastre,
   * y la consola abierta tapa el mapa, así que las dos cosas no se pueden señalar a la vez: primero
   * la celda, y cuando está elegida —que es cuando la consola se abre— la ficha.
   */
  const chosen = dockOpen && selected?.x === empty.x && selected?.y === empty.y
  if (narrow && !chosen) {
    return {
      key: `build:${link.key}:cell`,
      target: 'map',
      at: { x: empty.x, y: empty.y },
      title: first ? 'La celda es tuya' : cap(link.name),
      text: 'Toca la celda marcada.',
    }
  }
  // En escritorio, con el catálogo cerrado se ilumina «Construir», en la barra de abajo.
  if (section !== 'build' || (!narrow && !dockOpen)) {
    return {
      key: `build:${link.key}:tab`,
      target: '[data-coach="tab-build"]',
      at: { x: empty.x, y: empty.y },
      title: first ? 'La celda es tuya' : cap(link.name),
      text: first
        ? 'Ya puedes construir. Abre «Construir».'
        : `${cap(link.name)}: ${link.why}. Abre «Construir».`,
    }
  }
  if (narrow) {
    const pronoun = link.article === 'un' ? 'lo' : 'la'
    return {
      key: `build:${link.key}:tap`,
      target: `[data-coach="build-${link.key}"]`,
      at: { x: empty.x, y: empty.y },
      title: cap(link.name),
      text: `Toca ${card?.name ?? cap(link.name)} para levantar${pronoun} aquí.`,
    }
  }
  /*
   * **La ficha y después la celda**, que es cómo se construye en escritorio: pulsar la ficha coge el
   * edificio y el clic en el mapa lo planta (arrastrar también vale). Se iluminan las dos cosas, y
   * en este paso la ficha se coge aunque la celda ya esté elegida (ver `GamePage`): si no, el
   * primer clic construiría y la tarjeta pediría un segundo que sobra.
   */
  return {
    key: `build:${link.key}:place`,
    targets: [`[data-coach="build-${link.key}"]`, 'map'],
    at: { x: empty.x, y: empty.y },
    title: cap(link.name),
    text: first
      ? 'Pulsa la ficha y después la celda marcada.'
      : `${cap(link.why)}. Pulsa la ficha y después la celda marcada.`,
  }
}

/** Un paso cuyo mando vive en el panel de una celda: primero la celda, luego el mando. */
function onCell(step, post, state) {
  const here = state.selected && post
    && state.selected.x === post.x && state.selected.y === post.y
  return {
    ...step,
    at: post ? { x: post.x, y: post.y } : null,
    target: here ? step.target : 'map',
    text: here ? step.text : 'Pulsa tu taller del Trípode.',
  }
}

/** La tarjeta de la niebla. Con incursiones señala el nido más cercano y, abierta, su ficha. */
function fogStep(player, colonia) {
  if (!player.con_incursiones) return FOG
  const card = { ...FOG, text: NIEBLA_DE_NIDOS }
  const nido = nearestNest(player.niebla?.nidos, colonia)
  if (!nido) return card
  return { ...card, at: { x: nido.x, y: nido.y }, targets: ['map', '[data-coach="nido"]'] }
}

/** La cuenta de lo que falta para el ascenso, con el foco en donde se consigue. */
function waitStep(missing) {
  return {
    key: 'money',
    target: SAQUEO_BOTON,
    title: 'Falta caja',
    text: `Faltan monedas: ${Math.ceil(missing)}. Ve de saqueo.`,
  }
}

const UPGRADE = {
  key: 'upgrade',
  target: '[data-coach="upgrade"]',
  title: 'Sube el taller',
  text: 'Súbelo: ganas otro Trípode.',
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
  text: NIEBLA_DE_SIEMPRE,
}

const LOOT = {
  key: 'loot',
  target: SAQUEO_BOTON,
  closing: true,
  ack: READ_LOOT,
  title: 'Saqueo',
  text: SAQUEO,
}

const LAST = {
  key: 'explore',
  closing: true,
  ack: FINISHED,
  title: 'Ahora, el mapa',
  text: 'Toma celdas con talleres enterrados: traen máquinas nuevas.',
}

/** Las parcelas de esta colonia, como lista. */
function owned(parcels, player) {
  const mine = []
  parcels?.forEach((parcel) => {
    if (parcel.owner === player?.username) mine.push(parcel)
  })
  return mine
}

const cap = (text) => text.charAt(0).toUpperCase() + text.slice(1)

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
