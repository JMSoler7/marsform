/**
 * El tour del arranque: la primera conquista, la cadena, y la puerta de salida.
 *
 * ### Qué enseña, y por qué en este orden
 *
 * No es «un tutorial de la obra»: es **la apertura entera**, y son once objetivos que encadenan solos.
 *
 *     conquista → placa → conquista → pozo → conquista → huerto → conquista → banco
 *                                                                              ↓
 *                                          explora ← sube el taller ← cobra el banco
 *
 * Cada conquista da una celda vacía y cada celda vacía pide el siguiente eslabón de la cadena, así
 * que el tour no tiene que inventarse deberes: **va detrás del bucle que el juego ya tiene**.
 *
 * ### Objetivos y pasos
 *
 * Un objetivo —«conquista una celda»— son varios pasos: pulsa la celda, abre la obra, manda la
 * máquina, mira cómo avanza. Cada paso **ilumina una sola cosa y apaga el resto de la pantalla**, y
 * el foco no se suelta hasta que el tour acaba: mientras dura no se puede hacer la cosa equivocada,
 * así que no hay que explicar cuál es la correcta.
 *
 * Los pasos del primer objetivo explican; los de los otros tres son la misma secuencia dicha en
 * tres palabras, porque repetir la explicación de algo que acabas de hacer es ruido.
 *
 * ### No guarda estado
 *
 * El paso se **deduce de la partida**, como todo en este juego: cuántas celdas tienes, qué has
 * construido, si hay obra abierta y con qué máquinas. No hay un contador que pueda quedarse a
 * medias, así que cerrar el juego y volver mañana deja el tour donde estaba porque *la partida* está
 * donde estaba. En `localStorage` solo van los dos avisos que se leen. Si se enseña o no lo dice la
 * cuenta, en el servidor (`player.tutorial`): se pregunta una vez.
 *
 * ### Las tres lecciones de las versiones anteriores
 *
 * La primera explicaba la obra **en prosa dentro del panel**: catorce líneas de texto delante de un
 * mapa al que el jugador ya miraba. La segunda era una tarjeta discreta en una esquina, del color de
 * la chapa del HUD, y tampoco se veía. La tercera ya tenía foco, pero **lo soltaba** en cuanto
 * empezaba la cadena — y sobre todo, iluminaba el botón de abrir la obra mientras dejaba a oscuras
 * las cuatro fases que estaba explicando. Ahora cada paso ilumina *lo que está contando*.
 */

import { cacheKey, cellDefence } from './terrain'
import { groupOf } from './catalogue'

/** Dónde se recuerda lo poco que hay que recordar. */
const STORE = 'marsform:tutorial'

/** Los pasos que no se deducen de la partida, y el valor con el que quedan atrás. */
const READ_PLAN = 1
/*
 * Cobrar es el único paso del tour que **no se puede deducir**: el banco vuelve a tener monedas
 * cinco segundos después de vaciarlo, así que «tiene monedas» no distingue entre antes y después. Lo
 * apunta quien cobra — ver `GamePage` — que es la única que sabe que acaba de pasar.
 */
const COLLECTED = 2
const FINISHED = 3

export const TUTORIAL_COLLECTED = COLLECTED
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
 * monedas, la fábrica deja crecer al taller, y el taller conquista más rápido.
 *
 * Lo que viene después ya no es una lista, es una elección —otro banco, otra fábrica, más serie— y
 * eso no se enseña con un foco.
 */
export const CHAIN = [
  { key: 'solar', name: 'placa solar', article: 'una',
    why: 'no consume nada, así que siempre se puede empezar por ahí' },
  { key: 'banco', name: 'banco', article: 'un',
    why: 'bebe luz, y es lo único que hace monedas' },
  { key: 'piezas', name: 'fábrica de piezas', article: 'una',
    why: 'tu Trípode se mantiene con piezas, y sin ellas no puede subir de serie' },
]

/*
 * **El repaso**, para «Volver a ver el tutorial» en una colonia que ya ha pasado la apertura: ahí no
 * queda nada que deducir de la partida, así que son las mismas lecciones en tarjetas, sin foco.
 */
const REVIEW = [
  ['Conquistar', 'Pulsa una celda junto a tu muralla y abre la obra.'],
  ['La brigada', 'Manda máquinas: sin ellas la obra no avanza.'],
  ['Construir', 'En tu celda: placa solar, banco y fábrica de piezas.'],
  ['Cobrar', 'Pulsa el banco para pasar sus monedas a tu cartera.'],
  ['Subir el taller', 'Cada serie hace que su máquina rinda más.'],
  ['El mapa', 'Cada taller que desentierras abre otro anillo.'],
]

/** La tarjeta `index` del repaso, o `null` si ya no quedan. `ack` es la siguiente. */
export function reviewStep(index) {
  if (index == null || index >= REVIEW.length) return null
  const [title, text] = REVIEW[index]
  return { key: `review:${index}`, title, text, goal: index, of: REVIEW.length, ack: index + 1 }
}

/** Cuántos objetivos tiene el tour: cuatro celdas, cuatro edificios, cobrar, subir y salir. */
export function total() {
  return CHAIN.length * 2 + 3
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

  // ── el final: cobrar, subir el taller y salir a explorar ────────────────
  if (CHAIN.every((link) => built.has(link.key))) {
    const post = mine.find((parcel) => parcel.soldier)
    if (Number(post?.level ?? 1) > 1) return { ...LAST, goal: total() - 1 }
    // Cobrar va **siempre** antes de subir, y no solo cuando falta dinero. Es la única forma de
    // convertir un banco en monedas, y una colonia que no lo sepa se queda parada con la cadena
    // montada — que es el estado en el que más fácil es abandonar un juego.
    if (read < COLLECTED) return { ...COLLECT, goal: total() - 3, at: bank(mine) }
    /*
     * **Y si no llega el dinero, el paso no es el botón apagado.** El foco no se suelta hasta el
     * final del tour, así que señalar un botón que no se puede pulsar no es un paso: es un cierre.
     * Con la cartera de aterrizaje de ahora la cuenta sale con holgura —lo mide
     * `test_the_opening_pays_for_its_own_tour`, jugando el tour— pero «no debería pasar» y una
     * pantalla bloqueada no caben en la misma frase. Así que mientras falte caja, el paso vuelve al
     * banco con la cifra que falta: es lo único que hace monedas, y pulsarlo siempre avanza.
     */
    const price = Number(post?.next_upgrade_cost?.money ?? 0)
    const short = price - Number(player?.money ?? 0)
    if (short > 0) return { ...shortStep(short), goal: total() - 3, at: bank(mine) }
    return { ...onCell(UPGRADE, post, state), goal: total() - 2 }
  }

  // ── la cadena: una celda y su eslabón, cuatro veces ─────────────────────
  const link = CHAIN.find((one) => !built.has(one.key))
  const step = CHAIN.indexOf(link)
  const empty = mine.find((parcel) => parcel.level < 1 && !parcel.building)
  if (empty) return { ...buildStep(link, state, empty, step), goal: step * 2 + 1 }
  return { ...takeStep(state, step, read, link), goal: step * 2 }
}

/**
 * Los pasos de una conquista: pulsa, lee el plan, abre, manda, mira.
 *
 * El primero de los cuatro objetivos explica; los otros tres son la misma secuencia en tres
 * palabras. Y el paso que cuenta de qué va una obra **ilumina el plan de fases**, no el botón de al
 * lado: era el fallo de la versión anterior — explicaba las cuatro fases con las cuatro fases a
 * oscuras.
 */
function takeStep(state, step, read, link) {
  const { player, selected, parcel, briefing, narrow } = state
  const first = step === 0
  const front = (player?.operations ?? [])[0] ?? null

  if (front) {
    const there = { x: front.x, y: front.y }
    /*
     * **Las dos plazas, no una.** El paso no se cierra hasta que la brigada tiene todas las que el
     * taller puede sacar (dos, en el Trípode de aterrizaje): mandar una y seguir es aprender la
     * mitad de la regla, y encima deja la primera obra al doble de lento en el momento en el que la
     * paciencia del jugador está más cara.
     */
    const slots = (player?.soldiers ?? []).reduce(
      (most, soldier) => Math.max(most, Number(soldier.slots ?? 1)), 1,
    )
    if ((front.machines ?? []).length < Math.min(slots, 2)) {
      // En estrecho la ventana de la celda no convive con el mapa: si está cerrada, primero hay que
      // volver a abrirla, o el paso señalaría un mando que no está en pantalla.
      if (narrow && !(selected?.x === front.x && selected?.y === front.y)) {
        return {
          key: 'send:cell', target: 'map', at: there,
          title: 'Manda la brigada', text: 'Toca la obra marcada.',
        }
      }
      return {
        key: 'send',
        target: '[data-coach="assign"]',
        at: there,
        title: first ? 'Una obra sin máquinas no avanza' : 'Manda la brigada',
        text: first
          ? 'Tu taller tiene dos plazas: mándalas las dos y la obra irá al doble de rápido. Una '
            + 'máquina que trabaja aquí no está en otro frente: ésa es la decisión de todo el juego.'
          : 'Mándale las dos plazas del Trípode.',
      }
    }
    return {
      key: 'watch',
      /*
       * **La consola entera**, y no solo el plan de fases.
       *
       * Es el único paso del tour en el que no hay nada que pulsar: la obra avanza sola y hay que
       * verla. Con el foco clavado en el plan, la pantalla se quedaba bloqueada media docena de
       * segundos sin que el jugador pudiera tocar nada — y «no puedo empezar a jugar» es justo la
       * queja que este tour viene a arreglar. Iluminando la consola se puede mirar la barra, mandar
       * la otra plaza del Trípode o leer lo que pide cada fase; lo que no se puede es irse.
       */
      // En estrecho no hay foco: la consola está plegada, y la obra se mira en la ventana de la celda.
      target: narrow ? null : '.dock',
      at: there,
      title: first ? 'Ya está trabajando' : 'En marcha',
      text: first
        ? 'La fase encendida es la que se está haciendo, y su barra es lo que lleva. Avanza con el '
          + 'reloj aunque cierres el juego: cuando llegue al final, la celda y su botín son tuyos.'
        : 'Cuando el trabajo llegue al final, la celda es tuya.',
    }
  }

  // Con una celda libre de la frontera seleccionada, toca leer el plan y abrirla.
  if (selected && !parcel?.owner && briefing?.adjacent !== false) {
    // El plan sale en el popup de la celda, que se abre solo al pulsarla: ya no hay pestaña que
    // comprobar. Antes esto pedía `section === 'parcel'` y era la misma condición dicha con la
    // maquetación vieja. Ver `ParcelPopup`.
    if (first && read < READ_PLAN) {
      return {
        key: 'plan',
        ack: READ_PLAN,
        target: '[data-coach="plan"]',
        title: 'Tomarla es una obra, y ésta tiene una sola fase',
        text: 'Limpieza: vaciar el nido. La hace el Trípode, y es la única fase que tienen las '
          + 'celdas de aquí cerca. Más lejos las obras tienen más fases —romper el suelo, enfriar '
          + 'los túneles, prospectar— y cada una pide su propia máquina.',
      }
    }
    return {
      key: 'open',
      target: '[data-coach="open"]',
      title: 'Abre la obra',
      text: first
        ? 'La brigada se planta en la celda y empieza a trabajar. Lo vas a ver ahí fuera, en el '
          + 'mapa: no hay otra pantalla.'
        : `Hace falta sitio para levantar ${link.article} ${link.name}.`,
    }
  }
  return {
    key: 'pick',
    target: 'map',
    at: state.hint ?? null,
    title: first ? 'Ahí fuera está todo infestado' : 'Otra celda',
    text: first
      ? 'Cada celda del desierto es un nido, y se toman de una en una: solo las que tocan tu '
        + 'muralla. Para vaciarlas hay que mandar máquinas. Empieza por la que está marcada.'
      : 'Pulsa la celda marcada para tomarla.',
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
      title: first ? 'La celda ya es tuya' : `Ahora ${link.article} ${link.name}`,
      text: 'Toca la celda marcada.',
    }
  }
  /*
   * **En qué sección del catálogo vive esta ficha**, que desde que el menú tiene tres ya no es una
   * sola pestaña: la placa y el banco están en Recursos y la fábrica de piezas en Piezas.
   *
   * Se pregunta al plano de verdad (`groupOf`) en vez de escribirlo en la cadena: una segunda copia
   * de la regla dejaría al tour señalando la pestaña equivocada el día que la regla cambie, y un
   * tour que señala donde no está es peor que ningún tour.
   */
  const home = groupOf(card)
  if (section !== home) {
    return {
      key: `build:${link.key}:tab`,
      target: `[data-coach="tab-${home}"]`,
      at: { x: empty.x, y: empty.y },
      title: first ? 'La celda ya es tuya' : `Ahora ${link.article} ${link.name}`,
      text: first
        ? 'El nido está limpio y el suelo nivelado: ahí se puede construir. Abre el catálogo.'
        : `${cap(link.name)}: ${link.why}. Está en esta sección del catálogo.`,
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
   * **Arrastrar, no pulsar.** La ficha del catálogo se puede pulsar cuando hay una parcela vacía
   * seleccionada, y es un atajo; lo que hay que aprender es el arrastre, que funciona siempre y es
   * cómo se construye el resto de la partida. Así que el tour no selecciona la celda —sin selección
   * el atajo no existe— e ilumina **las dos cosas**: la ficha de donde sale y la celda donde cae.
   */
  return {
    key: `build:${link.key}:drag`,
    targets: [`[data-coach="build-${link.key}"]`, 'map'],
    at: { x: empty.x, y: empty.y },
    title: `${cap(link.name)}`,
    text: first
      ? 'Arrástralo desde el catálogo hasta la celda marcada. Se construye al momento: mientras la '
        + 'colonia no se sostenga, las obras no tardan nada.'
      : `${cap(link.why)}. Arrástralo a la celda marcada.`,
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

const COLLECT = {
  key: 'collect',
  target: 'map',
  title: 'El banco no se cobra solo',
  text: 'Hace monedas y las guarda en su silo. Púlsalo en el mapa para pasarlas a tu cartera: es la '
    + 'única forma de cobrar, así que dónde pongas los bancos importa.',
}

/** Cobrar otra vez, cuando el ascenso todavía no se puede pagar. */
function shortStep(missing) {
  return {
    key: 'collect',
    target: 'map',
    title: 'Falta caja',
    text: `Subir el taller cuesta ${Math.ceil(missing)} monedas más de las que tienes, y el banco `
      + 'es lo único que las hace. Púlsalo cada vez que su silo tenga algo.',
  }
}

const UPGRADE = {
  key: 'upgrade',
  target: '[data-coach="upgrade"]',
  title: 'Sube el taller del Trípode',
  text: 'Una serie más es una máquina que rinde más, y es en lo que se gasta el dinero de una '
    + 'colonia. Súbelo.',
}

const LAST = {
  key: 'explore',
  ack: FINISHED,
  title: 'Y ahora, el mapa',
  text: 'Cuanto más lejos, más fases tiene una obra y más máquinas pide. Las celdas que piden una '
    + 'que no tienes llevan su chapa con un candado, y los talleres están medio enterrados en la '
    + 'arena con la óptica encendida: tomar esa celda es conseguirlo. De eso va el juego — cada '
    + 'máquina que encuentras abre un anillo más de mapa.',
}

/** Las parcelas de esta colonia, como lista. */
function owned(parcels, player) {
  const mine = []
  parcels?.forEach((parcel) => {
    if (parcel.owner === player?.username) mine.push(parcel)
  })
  return mine
}

/** El banco de la colonia, para señalarlo cuando toca cobrar. */
function bank(mine) {
  const found = mine.find((parcel) => parcel.blueprint === 'banco' && parcel.level >= 1)
  return found ? { x: found.x, y: found.y } : null
}

const cap = (text) => text.charAt(0).toUpperCase() + text.slice(1)

/**
 * Qué celda señalar para conquistar: la más blanda que toque la ciudad **y que se pueda tomar**.
 *
 * Tres condiciones, y las tres son la misma: que la primera conquista de una partida no sea una
 * derrota. Sin nada enterrado —esas las defiende un jefe—, sin puerta que la colonia no pueda abrir,
 * y la más blanda de las que quedan.
 *
 * El desempate va por coordenada para que la marca no salte de sitio entre fotogramas.
 */
export function suggestedCell(parcels, player, config, locked) {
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
        // Y sin puerta: una celda que pide una máquina que no tienes no es sitio para empezar.
        if (locked && locked(x, y).length > 0) continue
        candidates.push({ x, y, cost: Number(cellDefence(x, y, config, origin)) })
      }
    }
  })
  candidates.sort((a, b) => a.cost - b.cost || a.y - b.y || a.x - b.x)
  return candidates[0] ?? null
}
