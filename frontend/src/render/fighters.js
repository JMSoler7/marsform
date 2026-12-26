/**
 * Los bichos del tablero y del mapa, y los efectos de la pelea.
 *
 * ### La ficción
 *
 * Lo que hay ahí fuera no son colonos rivales: son **artrópodos**, al estilo de los bichos de
 * Starship Troopers. Eso resuelve de paso un problema de legibilidad que el planteamiento
 * anterior tenía de nacimiento — dos bandos de humanos sobre regolito naranja se distinguían
 * solo por el color de la tela — y lo cambia por el contraste más robusto que existe: siluetas
 * oscuras y quitinosas contra suelo claro.
 *
 * Enfrente ya no hay personas: hay máquinas, y viven en `render/automata.js`. Que la colonia no
 * mande a nadie fuera del muro es lo que remata este contraste — orgánico y cálido contra
 * geométrico y frío — y de paso lo que explica que una unidad propia no tenga puntos de vida.
 * Ver `docs/automatas.md`.
 *
 * ### Cómo están construidos
 *
 * Las dos familias siguen las mismas reglas que el resto del juego: sol a 315°, faceta clara
 * arriba-izquierda, sombra de contacto desplazada abajo-derecha, contorno de tinta en la
 * silueta y más fino en el detalle interior.
 *
 * Y las dos están escritas para **degradar bien**. En el tablero una casilla mide entre 26 y
 * 72 px, así que la prioridad es la silueta; los remaches, las costuras y la mira del fusil se
 * funden con el contorno cuando la escala baja, y no pasa nada, porque a esa escala lo que se
 * lee es la forma. El detalle fino se cobra en las fichas de la bandeja, que es donde el
 * jugador mira de cerca.
 */

import { contactShadow, ink, poly, roundRect } from './shapes'

export const BASE_UNIT = 64

/* ══════════════════════════════ los bichos ══════════════════════════════ */

/**
 * Las castas de bicho.
 *
 * `scale` es lo grande que se ve, y es deliberadamente la señal principal: la escalada de una
 * oleada tiene que leerse en la silueta antes que en la barra de vida. Las claves se conservan
 * de la plantilla de mobs ya diseñada, así que cuando se implemente basta con mandar el tipo
 * en los frames.
 */
export const CASTES = {
  // El guerrero: la referencia contra la que se leen los demás.
  milicia: {
    name: 'Guerrero', scale: 1, legs: 3, spikes: 2, eyes: 4,
    carapace: '#4A3226', ridge: '#6B4A34', belly: '#2E1F18', eye: '#FF7A3C',
    head: 1, abdomen: 1, armour: false, sac: false, wings: false,
  },
  // El saltador: pequeño, patas largas, muñones de ala. Cruza antes de que le disparen.
  corredor: {
    name: 'Saltador', scale: 0.8, legs: 3, spikes: 1, eyes: 2,
    carapace: '#5A3A22', ridge: '#7E5630', belly: '#33210F', eye: '#FFB03C',
    head: 0.9, abdomen: 0.82, armour: false, sac: false, wings: true,
  },
  soldado: {
    name: 'Guerrero blindado', scale: 1.1, legs: 3, spikes: 3, eyes: 4,
    carapace: '#43301F', ridge: '#69502E', belly: '#291D14', eye: '#FF6A2C',
    head: 1.05, abdomen: 1.05, armour: true, sac: false, wings: false,
  },
  // El tanque: enorme, blindado, cabeza roma. Hay que matarlo a lo largo del camino.
  bruto: {
    name: 'Tanque', scale: 1.45, legs: 3, spikes: 4, eyes: 2,
    carapace: '#3A2A20', ridge: '#5E4530', belly: '#241a13', eye: '#FF5024',
    head: 1.25, abdomen: 1.3, armour: true, sac: false, wings: false,
  },
  // El escupidor: abdomen alzado con un saco luminoso. Alcanza a dos casillas.
  zapador: {
    name: 'Escupidor', scale: 0.95, legs: 3, spikes: 1, eyes: 3,
    carapace: '#4A2D30', ridge: '#6E4440', belly: '#2C1A1C', eye: '#FF4E6A',
    head: 0.9, abdomen: 1.15, armour: false, sac: true, wings: false,
  },
  // La reina: solo sale en las celdas que esconden algo, y trae el 70 % de su oleada en el cuerpo.
  //
  // Se lee por **tamaño y por color**, en ese orden. El tamaño porque en este archivo `scale` es la
  // señal principal y ella es la mayor de largo: 1,6 contra el 1,45 del tanque, y su abdomen es el
  // doble. La primera versión iba a 1,9 y el sprite se salía de la arena: un jefe tiene que ser el
  // mayor del tablero, no taparlo. Y el color porque no basta con ser
  // grande: es la misma quitina de todos, **descolorida** — una reina vieja, blanqueada de años
  // debajo de la piedra — con la cresta clara. Sigue siendo la misma especie y no un bicho de otro
  // juego, que es la diferencia entre un jefe y un cameo.
  //
  // Sin saco, aunque el abdomen enorme lo pidiera: el saco luminoso es el tell del escupidor, y dos
  // castas con el mismo tell son dos castas que se confunden justo cuando importa. Lo que lleva son
  // alas atrofiadas, que ninguna otra grande tiene.
  reina: {
    name: 'Reina', scale: 1.6, legs: 3, spikes: 5, eyes: 6,
    carapace: '#6E5A3E', ridge: '#9A8258', belly: '#3A2E1E', eye: '#FF3020',
    head: 1.15, abdomen: 1.5, armour: true, sac: false, wings: true,
  },

  /*
   * ── las tres que piden una llave ──────────────────────────────────────────
   *
   * Estas no se distinguen por tamaño, y es la primera vez que este fichero rompe su propia regla
   * a propósito. `scale` es la señal principal cuando lo que hay que leer es **cuánto aguanta**, y
   * para eso sigue mandando. Pero lo que hay que leer de éstas no es cuánto aguantan: es **qué hace
   * falta para matarlas**, y eso no es una cantidad, así que un tamaño no lo puede decir.
   *
   * Así que cada una tiene un tell propio y ninguno se repite: el velado va **desvaído**, el
   * acorazado va **mineralizado** —el único bicho frío del planeta— y la nodriza lleva **las
   * crías a la vista** dentro del abdomen. Los tres se leen a tamaño de casilla, que es la única prueba que
   * cuenta, y los tres siguen siendo la misma especie: la quitina cambia de valor y de temperatura,
   * no de idioma. La misma licencia que se le dio a la reina descolorida.
   */

  // El acechador: **desvaído**. La quitina del color del polvo, el ojo casi apagado y un velo de
  // regolito encima — ver `veil` en `drawAttacker`. No se le ve venir, y eso es exactamente lo
  // que su rasgo hace en el tablero: un disparo que no venga señalado le hace un tercio.
  velado: {
    name: 'Acechador', scale: 0.95, legs: 3, spikes: 2, eyes: 3,
    carapace: '#8A7B68', ridge: '#A99A85', belly: '#5C5245', eye: '#C6A46A',
    head: 0.95, abdomen: 0.95, armour: false, sac: false, wings: false, veil: true,
  },
  // El acorazado: **mineralizado**. Gris frío y placas, que es el único sitio del bestiario donde
  // el color dice «esto es duro» en vez de «esto es grande»: pega el mismo tamaño que un guerrero
  // blindado y se come la mitad de cada bala.
  acorazado: {
    name: 'Acorazado', scale: 1.25, legs: 3, spikes: 5, eyes: 2,
    carapace: '#4A4A52', ridge: '#7C7F8A', belly: '#26262C', eye: '#FF7A3C',
    head: 1.1, abdomen: 1.15, armour: true, sac: false, wings: false,
  },
  // La nodriza: **las crías a la vista**. Abdomen enorme con dos vainas oscuras dentro, y ahí está
  // toda la información: matarla no la quita del tablero, la abre en dos.
  nodriza: {
    name: 'Nodriza', scale: 1.35, legs: 3, spikes: 2, eyes: 4,
    carapace: '#5A4630', ridge: '#836A48', belly: '#332616', eye: '#FFB03C',
    head: 0.95, abdomen: 1.5, armour: false, sac: false, wings: false, brood: 2,
  },
}

/*
 * ── las castas de Ceniza ────────────────────────────────────────────────────
 *
 * Otra luna, otro cuerpo: donde las de Marte son un abdomen alzado con espolones y cabeza en
 * cuña, éstas son **caparazones de placas con hielo encima** y van en frío —azules, verdes de
 * agua y violetas con la cresta de escarcha—, con los ojos claros en vez de encendidos. `body`
 * dice cuál de las siluetas de `ICE_BODIES` es la suya, y ninguna se repite. La escala sigue
 * significando lo mismo que en Marte: cuánto aguanta.
 *
 * El rasgo, en cambio, se dibuja **igual** que allí (`veil`): lo que se aprendió en un planeta
 * sirve en el otro.
 */
Object.assign(CASTES, {
  // La referencia de Ceniza: una cochinilla baja, con pinzas.
  escarchado: {
    name: 'Escarchado', body: 'placas', scale: 1,
    carapace: '#2E4A66', ridge: '#9CC7DE', belly: '#1A2C40', eye: '#7DF3FF',
  },
  // Zancudo: cuerpo fino en alto sobre cuatro patas con cuchillas.
  patinador: {
    name: 'Patinador', body: 'patin', scale: 0.8,
    carapace: '#1F6468', ridge: '#8FE3D8', belly: '#123A3E', eye: '#E9FF8A',
  },
  // Caparazón en punta y un pico de hielo por delante.
  picahielo: {
    name: 'Picahielo', body: 'pico', scale: 1.1,
    carapace: '#3B3766', ridge: '#ABA6E6', belly: '#221F40', eye: '#7DF3FF',
  },
  // El tanque: carga un témpano a la espalda.
  tempano: {
    name: 'Témpano', body: 'tempano', scale: 1.45,
    carapace: '#27405A', ridge: '#CDEAF6', belly: '#16263A', eye: '#7DF3FF',
  },
  // Cava: una broca por cabeza y dos palas.
  barrenero: {
    name: 'Barrenero', body: 'broca', scale: 0.95,
    carapace: '#54305F', ridge: '#C096D0', belly: '#2E1A36', eye: '#E9FF8A',
  },
  // El jefe: la mayor, pálida de puro vieja, con una corona de cristales.
  matriarca: {
    name: 'Matriarca de hielo', body: 'corona', scale: 1.6,
    carapace: '#7FA6BC', ridge: '#EAF8FF', belly: '#365570', eye: '#FF4FC8',
  },
  // Velo: la quitina pulida a facetas, desvaída, y el mismo velo que el acechador.
  espejado: {
    name: 'Espejado', body: 'espejo', scale: 0.95, veil: true,
    carapace: '#8B9BA6', ridge: '#DDE9EE', belly: '#56646E', eye: '#C6A46A',
  },
})

/**
 * Cuánto sobresale el morro de un bicho por delante de su centro, como fracción del `tile` que
 * se le pasa a `drawAttacker`.
 *
 * Existe porque quien lo coloca necesita saber su tamaño. Un bicho asaltando la muralla tiene
 * que **parar contra la piedra**, y para eso hay que poder calcular dónde le queda la cabeza:
 * sin esto, se posiciona el centro, el sprite se dibuja medio cuerpo más allá y el bicho aparece
 * atravesando el muro. El número sale de la geometría de ahí abajo - `s = tile * 0.23 * scale` y
 * la cabeza acaba en `headX + headR * 1.5`, o sea unos 2,2·s - y se queda aquí para que cambiar
 * el dibujo no deje la colisión mintiendo.
 */
export function bugNose(kind) {
  const c = CASTES[kind] ?? CASTES.milicia
  return 0.23 * c.scale * 2.2
}

function healthBar(ctx, cx, top, width, ratio, colour) {
  const clamped = Math.max(0, Math.min(1, ratio || 0))
  const height = Math.max(2.5, width * 0.16)
  roundRect(ctx, cx - width / 2, top, width, height, height / 2)
  ctx.fillStyle = 'rgba(20,14,11,.75)'
  ctx.fill()
  if (clamped > 0.02) {
    roundRect(ctx, cx - width / 2 + 1, top + 1, (width - 2) * clamped, height - 2, (height - 2) / 2)
    ctx.fillStyle = colour
    ctx.fill()
  }
}

/**
 * Una pata articulada, en dos tramos.
 *
 * El fémur sube y sale, la tibia baja y entra, y la punta remata en garra. Es la forma que
 * hace que se lea como pata de artrópodo y no como palo: la rodilla tiene que quedar *por
 * encima* del cuerpo, que es la silueta de araña que todo el mundo reconoce.
 */
function leg(ctx, hx, hy, dir, span, lift, drop, width, colour) {
  const kneeX = hx + dir * span * 0.62
  const kneeY = hy - lift
  const footX = hx + dir * span
  const footY = hy + drop

  ctx.strokeStyle = colour
  ctx.lineWidth = width
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(hx, hy)
  ctx.lineTo(kneeX, kneeY)
  ctx.lineTo(footX, footY)
  ctx.stroke()

  // La garra: un tramo corto y fino contra el suelo.
  ctx.lineWidth = width * 0.55
  ctx.beginPath()
  ctx.moveTo(footX, footY)
  ctx.lineTo(footX + dir * span * 0.14, footY + drop * 0.22)
  ctx.stroke()
}

/** El artrópodo de Marte: abdomen alzado, espolones y cabeza en cuña. */
function martianBody(ctx, { c, px, ground, s, u, phase, carapace, ridge, belly }) {
  const headX = px + s * 1.15 * c.head
  const abdomenX = px - s * 1.0
  const abdomenY = ground - s * 1.15 * c.abdomen

  // ── patas del lado lejano: más finas y más oscuras, para que haya profundidad ──
  for (let i = 0; i < c.legs; i++) {
    const t = phase * Math.PI * 2 + i * 2.1 + Math.PI
    const hx = px + s * (0.55 - i * 0.55)
    const swing = Math.sin(t) * s * 0.3
    leg(
      ctx, hx, ground - s * 0.62, 1, s * (1.15 + (c.wings ? 0.45 : 0)) + swing,
      s * (0.95 + Math.cos(t) * 0.18), s * 0.6, Math.max(1.1, s * 0.16), belly,
    )
    leg(
      ctx, hx, ground - s * 0.62, -1, s * (1.0 + (c.wings ? 0.4 : 0)) - swing,
      s * (0.85 - Math.cos(t) * 0.18), s * 0.6, Math.max(1.1, s * 0.16), belly,
    )
  }

  // ── abdomen alzado, con anillos ──
  const abdomenR = s * 1.05 * c.abdomen
  ctx.beginPath()
  ctx.ellipse(abdomenX, abdomenY, abdomenR * 1.15, abdomenR * 0.86, -0.32, 0, Math.PI * 2)
  ctx.fillStyle = carapace
  ctx.fill()
  ink(ctx, Math.max(1.6, 2.6 * u))
  // Anillos: tres arcos concéntricos aplastados. Es lo que dice «esto es un exoesqueleto».
  ctx.save()
  ctx.beginPath()
  ctx.ellipse(abdomenX, abdomenY, abdomenR * 1.15, abdomenR * 0.86, -0.32, 0, Math.PI * 2)
  ctx.clip()
  ctx.strokeStyle = 'rgba(28,20,16,.45)'
  ctx.lineWidth = Math.max(1, s * 0.11)
  for (let i = 1; i <= 3; i++) {
    ctx.beginPath()
    ctx.ellipse(
      abdomenX - abdomenR * 0.5 + i * abdomenR * 0.34, abdomenY,
      abdomenR * 0.18, abdomenR * 0.85, -0.32, 0, Math.PI * 2,
    )
    ctx.stroke()
  }
  // Faceta de luz arriba-izquierda.
  ctx.fillStyle = ridge
  ctx.globalAlpha = 0.75
  ctx.beginPath()
  ctx.ellipse(
    abdomenX - abdomenR * 0.28, abdomenY - abdomenR * 0.34,
    abdomenR * 0.7, abdomenR * 0.34, -0.32, 0, Math.PI * 2,
  )
  ctx.fill()
  ctx.restore()

  // ── el saco del escupidor: lo único emisivo de un bicho ──
  if (c.sac) {
    ctx.globalAlpha = 0.32
    ctx.fillStyle = c.eye
    ctx.beginPath()
    ctx.arc(abdomenX - abdomenR * 0.2, abdomenY, abdomenR * 0.9, 0, Math.PI * 2)
    ctx.fill()
    ctx.globalAlpha = 1
    ctx.fillStyle = c.eye
    ctx.beginPath()
    ctx.ellipse(abdomenX - abdomenR * 0.2, abdomenY, abdomenR * 0.4, abdomenR * 0.3, -0.3, 0, Math.PI * 2)
    ctx.fill()
    ink(ctx, Math.max(1.2, 1.8 * u))
  }

  // ── las vainas de la nodriza: dos crías a la vista dentro del abdomen ──
  //
  // Oscuras con reborde claro, no emisivas: el brillo es el tell del escupidor y dos castas con el
  // mismo tell son dos castas que se confunden justo cuando importa. Lo que dicen es «aquí dentro
  // hay dos cosas», que es literalmente lo que pasa al matarla.
  if (c.brood) {
    for (let i = 0; i < c.brood; i++) {
      const bx = abdomenX + (i - (c.brood - 1) / 2) * abdomenR * 0.62
      const by = abdomenY + abdomenR * 0.1
      ctx.beginPath()
      ctx.ellipse(bx, by, abdomenR * 0.28, abdomenR * 0.4, -0.32, 0, Math.PI * 2)
      ctx.fillStyle = belly
      ctx.fill()
      ink(ctx, Math.max(1.1, 1.6 * u))
      ctx.globalAlpha = 0.5
      ctx.fillStyle = ridge
      ctx.beginPath()
      ctx.ellipse(bx - abdomenR * 0.08, by - abdomenR * 0.12,
        abdomenR * 0.14, abdomenR * 0.2, -0.32, 0, Math.PI * 2)
      ctx.fill()
      ctx.globalAlpha = 1
    }
  }

  // ── espolones dorsales ──
  for (let i = 0; i < c.spikes; i++) {
    const bx = abdomenX - abdomenR * 0.35 + i * abdomenR * 0.44
    const by = abdomenY - abdomenR * (0.72 - i * 0.05)
    const len = s * (0.85 - i * 0.08)
    poly(ctx, [
      [bx - s * 0.16, by],
      [bx - s * 0.02, by - len],
      [bx + s * 0.2, by + s * 0.06],
    ])
    ctx.fillStyle = ridge
    ctx.fill()
    ink(ctx, Math.max(1.1, 1.7 * u))
  }

  // ── tórax ──
  ctx.beginPath()
  ctx.ellipse(px + s * 0.2, ground - s * 0.72, s * 0.86, s * 0.6, -0.12, 0, Math.PI * 2)
  ctx.fillStyle = carapace
  ctx.fill()
  ink(ctx, Math.max(1.6, 2.4 * u))
  if (c.armour) {
    // Placas dorsales del blindado y del tanque: dos escudos solapados.
    ;[0, 1].forEach((i) => {
      poly(ctx, [
        [px - s * 0.3 + i * s * 0.5, ground - s * 1.02],
        [px + s * 0.12 + i * s * 0.5, ground - s * 1.18],
        [px + s * 0.34 + i * s * 0.5, ground - s * 0.92],
        [px - s * 0.08 + i * s * 0.5, ground - s * 0.82],
      ])
      ctx.fillStyle = ridge
      ctx.fill()
      ink(ctx, Math.max(1.1, 1.7 * u))
    })
  }

  // ── patas del lado cercano: más gruesas y con la luz encima ──
  for (let i = 0; i < c.legs; i++) {
    const t = phase * Math.PI * 2 + i * 2.1
    const hx = px + s * (0.62 - i * 0.55)
    const swing = Math.sin(t) * s * 0.34
    leg(
      ctx, hx, ground - s * 0.68, 1, s * (1.3 + (c.wings ? 0.5 : 0)) + swing,
      s * (1.05 + Math.cos(t) * 0.2), s * 0.68, Math.max(1.4, s * 0.2), carapace,
    )
    leg(
      ctx, hx, ground - s * 0.68, -1, s * (1.1 + (c.wings ? 0.45 : 0)) - swing,
      s * (0.95 - Math.cos(t) * 0.2), s * 0.68, Math.max(1.4, s * 0.2), carapace,
    )
  }

  // ── muñones de ala del saltador ──
  if (c.wings) {
    ;[-1, 1].forEach((side) => {
      const flap = Math.sin(phase * Math.PI * 4) * s * 0.2
      poly(ctx, [
        [px - s * 0.1, ground - s * 1.0],
        [px - s * 0.9, ground - s * (1.5 + side * 0.1) - flap],
        [px - s * 0.2, ground - s * 0.78],
      ])
      ctx.fillStyle = 'rgba(255,220,190,.35)'
      ctx.fill()
      ink(ctx, Math.max(1, 1.4 * u))
    })
  }

  // ── cabeza en cuña, mandíbulas y ojos ──
  const headR = s * 0.62 * c.head
  poly(ctx, [
    [px + s * 0.5, ground - s * 1.05],
    [headX + headR * 0.9, ground - s * 0.78],
    [headX + headR, ground - s * 0.32],
    [px + s * 0.5, ground - s * 0.2],
  ])
  ctx.fillStyle = carapace
  ctx.fill()
  ink(ctx, Math.max(1.6, 2.4 * u))
  // Cresta iluminada de la cuña.
  poly(ctx, [
    [px + s * 0.5, ground - s * 1.05],
    [headX + headR * 0.9, ground - s * 0.78],
    [headX + headR * 0.3, ground - s * 0.66],
  ])
  ctx.fillStyle = ridge
  ctx.fill()

  // Mandíbulas: dos garras curvas que salen por delante. Son la firma del bicho.
  ;[-1, 1].forEach((side) => {
    ctx.strokeStyle = '#D9C9A8'
    ctx.lineWidth = Math.max(1.4, s * 0.19)
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(headX + headR * 0.75, ground - s * 0.56 + side * s * 0.16)
    ctx.quadraticCurveTo(
      headX + headR * 1.5, ground - s * 0.52 + side * s * 0.34,
      headX + headR * 1.15, ground - s * 0.26 + side * s * 0.42,
    )
    ctx.stroke()
  })

  // Ojos: pequeños, agrupados y encendidos. El único punto cálido saturado del bicho.
  for (let i = 0; i < c.eyes; i++) {
    const row = i % 2
    const col = Math.floor(i / 2)
    const ex = headX + headR * (0.2 + col * 0.42)
    const ey = ground - s * (0.82 - row * 0.28)
    ctx.globalAlpha = 0.35
    ctx.fillStyle = c.eye
    ctx.beginPath()
    ctx.arc(ex, ey, s * 0.26, 0, Math.PI * 2)
    ctx.fill()
    ctx.globalAlpha = 1
    ctx.fillStyle = c.eye
    ctx.beginPath()
    ctx.arc(ex, ey, s * 0.11, 0, Math.PI * 2)
    ctx.fill()
  }

  return abdomenY - abdomenR * 1.15
}

/* ── los cuerpos de Ceniza ── */

/*
 * Todos caben en la misma caja que los de Marte, que es la que recorta el atlas (`render/atlas.js`):
 * 2,9·s a cada lado, 4,2·s hacia arriba, y el morro no pasa de 2,2·s (`bugNose`).
 */

/** Rellena y entinta un polígono. */
function shard(ctx, points, fill, width) {
  poly(ctx, points)
  ctx.fillStyle = fill
  ctx.fill()
  ink(ctx, width)
}

function oval(ctx, x, y, rx, ry, fill, width = 0, angle = 0) {
  ctx.beginPath()
  ctx.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2)
  ctx.fillStyle = fill
  ctx.fill()
  if (width) ink(ctx, width)
}

/** `pairs` patas por lado, con el mismo tijereteo que las de Marte. */
function iceLegs(ctx, { px, ground, s, phase }, { pairs, hip, span, lift, width, colour, offset = 0 }) {
  for (let i = 0; i < pairs; i++) {
    const t = phase * Math.PI * 2 + i * 2.1 + offset
    const hx = px + s * (0.55 - i * (1.1 / Math.max(1, pairs - 1)))
    const swing = Math.sin(t) * s * 0.24
    ;[1, -1].forEach((dir) => {
      leg(
        ctx, hx, ground - s * hip, dir, s * span + swing * dir,
        s * (lift + Math.cos(t) * 0.14 * dir), s * hip, Math.max(1.2, s * width), colour,
      )
    })
  }
}

/** El caparazón: media cúpula de placas, con la escarcha arriba. */
function shell(ctx, { s, u, ridge }, cx, base, rx, ry, fill, plates) {
  const dome = () => {
    ctx.beginPath()
    ctx.ellipse(cx, base, rx, ry, 0, Math.PI, Math.PI * 2)
    ctx.closePath()
  }
  dome()
  ctx.fillStyle = fill
  ctx.fill()
  ctx.save()
  dome()
  ctx.clip()
  oval(ctx, cx - rx * 0.18, base - ry * 0.92, rx * 0.78, ry * 0.34, ridge)
  ctx.strokeStyle = 'rgba(12,20,32,.6)'
  ctx.lineWidth = Math.max(1, s * 0.12)
  for (let i = 1; i < plates; i++) {
    const x = cx - rx + (i * 2 * rx) / plates
    ctx.beginPath()
    ctx.moveTo(x, base)
    ctx.quadraticCurveTo(x + rx * 0.22, base - ry * 0.6, x, base - ry * 1.1)
    ctx.stroke()
  }
  ctx.restore()
  dome()
  ink(ctx, Math.max(1.6, 2.5 * u))
}

/** Cabeza roma con los ojos en fila. */
function iceHead(ctx, { c, s, u }, x, y, r, fill, eyes) {
  oval(ctx, x, y, r, r * 0.82, fill, Math.max(1.5, 2.3 * u))
  for (let i = 0; i < eyes; i++) {
    const ex = x + r * (0.55 - i * 0.48)
    const ey = y - r * 0.18
    ctx.globalAlpha = 0.35
    oval(ctx, ex, ey, s * 0.2, s * 0.2, c.eye)
    ctx.globalAlpha = 1
    oval(ctx, ex, ey, s * 0.1, s * 0.1, c.eye)
  }
}

const ICE_BODIES = {
  // Escarchado: cochinilla baja de cuatro placas, con dos pinzas.
  placas(ctx, g) {
    const { px, ground, s, u, carapace, ridge, belly } = g
    iceLegs(ctx, g, { pairs: 3, hip: 0.45, span: 1.55, lift: 0.3, width: 0.2, colour: belly })
    shell(ctx, g, px - s * 0.35, ground - s * 0.35, s * 1.55, s * 1.35, carapace, 4)
    iceHead(ctx, g, px + s * 1.25, ground - s * 0.62, s * 0.55, carapace, 2)
    ;[-1, 1].forEach((side) => {
      const x = px + s * 1.6
      const y = ground - s * 0.45 + side * s * 0.22
      shard(ctx, [
        [x, y - s * 0.12], [x + s * 0.55, y + side * s * 0.14], [x + s * 0.34, y + side * s * 0.04],
        [x, y + s * 0.12],
      ], ridge, Math.max(1, 1.5 * u))
    })
    return ground - s * 1.9
  },

  // Patinador: huso fino en alto, cuatro zancos y una cuchilla en cada pie.
  patin(ctx, g) {
    const { px, ground, s, u, phase, carapace, ridge, belly } = g
    const high = ground - s * 1.55
    ;[-1, 1].forEach((dir) => {
      ;[0, 1].forEach((far) => {
        const swing = Math.sin(phase * Math.PI * 2 + far * Math.PI) * s * 0.22
        const hx = px + s * (far ? -0.35 : 0.35)
        const fx = px + dir * s * (far ? 1.5 : 2.15) + swing
        const fy = ground + s * (far ? -0.1 : 0.22)
        ctx.strokeStyle = far ? belly : carapace
        ctx.lineCap = 'round'
        ctx.lineJoin = 'round'
        ctx.lineWidth = Math.max(1.2, s * 0.17)
        ctx.beginPath()
        ctx.moveTo(hx, high)
        ctx.lineTo((hx + fx) / 2 + dir * s * 0.2, high - s * 0.95)
        ctx.lineTo(fx, fy)
        ctx.stroke()
        ctx.strokeStyle = ridge
        ctx.lineWidth = Math.max(1.2, s * 0.2)
        ctx.beginPath()
        ctx.moveTo(fx - s * 0.42, fy)
        ctx.lineTo(fx + s * 0.42, fy)
        ctx.stroke()
      })
    })
    oval(ctx, px - s * 0.35, high, s * 1.3, s * 0.38, carapace, Math.max(1.5, 2.3 * u), -0.12)
    oval(ctx, px - s * 0.55, high - s * 0.12, s * 0.8, s * 0.12, ridge, 0, -0.12)
    iceHead(ctx, g, px + s * 1.2, high + s * 0.08, s * 0.46, carapace, 2)
    return high - s * 1.3
  },

  // Picahielo: caparazón en pirámide y un pico curvo de hielo por delante.
  pico(ctx, g) {
    const { px, ground, s, u, carapace, ridge, belly } = g
    const w = Math.max(1.6, 2.4 * u)
    iceLegs(ctx, g, { pairs: 3, hip: 0.6, span: 1.45, lift: 0.55, width: 0.2, colour: belly })
    shard(ctx, [
      [px - s * 1.9, ground - s * 0.45], [px - s * 0.75, ground - s * 2.45],
      [px + s * 0.85, ground - s * 0.95], [px + s * 0.6, ground - s * 0.4],
    ], carapace, w)
    shard(ctx, [
      [px - s * 0.75, ground - s * 2.45], [px - s * 1.5, ground - s * 1.15],
      [px - s * 0.65, ground - s * 1.35],
    ], ridge, Math.max(1, 1.5 * u))
    iceHead(ctx, g, px + s * 0.9, ground - s * 0.85, s * 0.58, carapace, 2)
    shard(ctx, [
      [px + s * 0.85, ground - s * 1.55], [px + s * 1.85, ground - s * 1.45],
      [px + s * 2.2, ground + s * 0.15], [px + s * 1.65, ground - s * 0.85],
      [px + s * 1.05, ground - s * 1.1],
    ], '#E6E3FF', w)
    return ground - s * 2.7
  },

  // Témpano: patas cortas y gruesas bajo un bloque de hielo de tres picos.
  tempano(ctx, g) {
    const { px, ground, s, u, carapace, ridge, belly } = g
    const w = Math.max(1.6, 2.5 * u)
    iceLegs(ctx, g, { pairs: 3, hip: 0.55, span: 1.6, lift: 0.35, width: 0.32, colour: belly })
    shell(ctx, g, px - s * 0.2, ground - s * 0.35, s * 1.65, s * 1.05, carapace, 3)
    shard(ctx, [
      [px - s * 1.75, ground - s * 1.05], [px - s * 1.6, ground - s * 2.4],
      [px - s * 1.0, ground - s * 2.1], [px - s * 0.55, ground - s * 3.25],
      [px + s * 0.1, ground - s * 2.3], [px + s * 0.6, ground - s * 2.7],
      [px + s * 0.95, ground - s * 1.15],
    ], ridge, w)
    // La cara en sombra del bloque: el sol está arriba a la izquierda.
    ctx.globalAlpha = 0.6
    poly(ctx, [
      [px - s * 0.55, ground - s * 3.15], [px + s * 0.05, ground - s * 2.25],
      [px + s * 0.55, ground - s * 2.55], [px + s * 0.85, ground - s * 1.2],
      [px - s * 0.3, ground - s * 1.2],
    ])
    ctx.fillStyle = '#5E93B4'
    ctx.fill()
    ctx.globalAlpha = 1
    iceHead(ctx, g, px + s * 1.5, ground - s * 0.65, s * 0.6, carapace, 2)
    return ground - s * 3.5
  },

  // Barrenero: tres segmentos a ras de suelo, palas de cavar y una broca por cabeza.
  broca(ctx, g) {
    const { px, ground, s, u, phase, carapace, ridge, belly } = g
    const w = Math.max(1.5, 2.3 * u)
    iceLegs(ctx, g, { pairs: 2, hip: 0.4, span: 1.5, lift: 0.3, width: 0.2, colour: belly })
    ;[[-1.65, 0.45], [-0.95, 0.62], [-0.1, 0.78]].forEach(([dx, r]) => {
      oval(ctx, px + s * dx, ground - s * (r + 0.1), s * r, s * r, carapace, w)
      oval(ctx, px + s * (dx - r * 0.2), ground - s * (r * 1.55 + 0.1), s * r * 0.5, s * r * 0.22, ridge)
    })
    // La broca: un cono con la rosca girando.
    const cone = [
      [px + s * 0.45, ground - s * 1.6], [px + s * 2.2, ground - s * 0.8],
      [px + s * 0.45, ground - s * 0.15],
    ]
    shard(ctx, cone, ridge, w)
    ctx.save()
    poly(ctx, cone)
    ctx.clip()
    ctx.strokeStyle = belly
    ctx.lineWidth = Math.max(1, s * 0.17)
    for (let i = 0; i < 4; i++) {
      const x = px + s * (0.4 + ((i * 0.5 + phase) % 2))
      ctx.beginPath()
      ctx.moveTo(x + s * 0.35, ground - s * 1.7)
      ctx.lineTo(x, ground)
      ctx.stroke()
    }
    ctx.restore()
    // La pala del lado cercano.
    shard(ctx, [
      [px + s * 0.1, ground - s * 0.7], [px + s * 1.15, ground - s * 0.25],
      [px + s * 1.25, ground + s * 0.3], [px + s * 0.9, ground + s * 0.05],
      [px + s * 0.65, ground + s * 0.35], [px + s * 0.25, ground - s * 0.1],
    ], carapace, w)
    iceHead(ctx, g, px + s * 0.25, ground - s * 1.05, s * 0.44, carapace, 3)
    return ground - s * 1.9
  },

  // Matriarca: un abanico de cristales sobre dos caparazones.
  corona(ctx, g) {
    const { px, ground, s, u, carapace, ridge, belly } = g
    iceLegs(ctx, g, { pairs: 3, hip: 0.7, span: 1.8, lift: 0.7, width: 0.24, colour: belly })
    const hubX = px - s * 0.55
    const hubY = ground - s * 1.25
    ;[[-2.75, 1.9], [-2.25, 2.35], [-1.65, 2.7], [-1.05, 2.3], [-0.5, 1.7]].forEach(([a, len]) => {
      const tip = [hubX + Math.cos(a) * s * len, hubY + Math.sin(a) * s * len]
      const side = (d) => [
        hubX + Math.cos(a + d) * s * len * 0.6, hubY + Math.sin(a + d) * s * len * 0.6,
      ]
      shard(ctx, [[hubX, hubY], side(-0.2), tip, side(0.2)], ridge, Math.max(1.1, 1.8 * u))
    })
    shell(ctx, g, px - s * 0.75, ground - s * 0.45, s * 1.45, s * 1.5, carapace, 4)
    shell(ctx, g, px + s * 0.55, ground - s * 0.45, s * 0.85, s * 1.05, carapace, 2)
    iceHead(ctx, g, px + s * 1.5, ground - s * 0.75, s * 0.6, carapace, 3)
    ;[-1, 1].forEach((side) => {
      shard(ctx, [
        [px + s * 1.75, ground - s * 0.55 + side * s * 0.15],
        [px + s * 2.2, ground - s * 0.2 + side * s * 0.3],
        [px + s * 1.7, ground - s * 0.3 + side * s * 0.15],
      ], ridge, Math.max(1, 1.4 * u))
    })
    return ground - s * 4.1
  },

  // Espejado: un caparazón tallado en facetas, unas claras y otras no.
  espejo(ctx, g) {
    const { px, ground, s, u, carapace, ridge, belly } = g
    iceLegs(ctx, g, { pairs: 3, hip: 0.75, span: 1.6, lift: 0.8, width: 0.16, colour: belly })
    const at = (dx, dy) => [px + s * dx, ground - s * dy]
    const hull = [at(-1.9, 1.1), at(-1.25, 2.1), at(0.05, 2.1), at(0.75, 1.1), at(0.05, 0.45), at(-1.25, 0.45)]
    shard(ctx, hull, carapace, Math.max(1.6, 2.4 * u))
    ;[[at(-1.9, 1.1), at(-1.25, 2.1), at(-0.6, 1.3)], [at(0.05, 2.1), at(0.75, 1.1), at(-0.6, 1.3)]]
      .forEach((face) => shard(ctx, face, ridge, Math.max(1, 1.3 * u)))
    shard(ctx, [at(-1.25, 0.45), at(-0.6, 1.3), at(0.05, 0.45)], belly, Math.max(1, 1.3 * u))
    iceHead(ctx, g, px + s * 1.2, ground - s * 0.95, s * 0.5, carapace, 3)
    return ground - s * 2.4
  },
}

/**
 * Un bicho. `px`/`py` van en píxeles porque se interpola entre ticks.
 *
 * `phase` mueve las patas: cada una desfasada un tercio de ciclo, así que a lo largo de un
 * paso el conjunto tijeretea como un insecto de verdad. Es lo que más aporta por línea escrita
 * de todo este fichero — un bicho quieto con patas quietas parece un icono, y uno con las
 * patas alternando parece que corre.
 */
export function drawAttacker(ctx, px, py, tile, options = {}) {
  const {
    ratio = 1, kind = 'milicia', facing = -1, hit = false, phase = 0, chilled = false,
    // `angle` gira el bicho entero sobre su punto de apoyo. Lo usa el asalto a la muralla: un
    // bicho trepando tiene que apuntar *al muro*, y en una vista cenital eso significa ponerse
    // en vertical cuando el muro corre en horizontal. Sin girarlo, un bicho tumbado al lado de
    // una muralla horizontal se lee como un bicho paseando, no como uno intentando subirla.
    angle = 0,
    // Los bichos del mapa no están en una pelea, así que no llevan barra: veinte barritas rojas
    // repartidas por el desierto son veinte cosas que dicen algo que nadie está mirando.
    bar = true,
    // Si proyecta sombra de contacto. Por defecto la lleva salvo cuando va girado, porque uno
    // encaramado a un muro no apoya en el suelo. Se puede forzar porque el atlas prerenderiza
    // el bicho sin girar y aplica el giro después: necesita poder pedir la versión sin sombra
    // sin pasar un ángulo. Ver render/atlas.js.
    shadow = !angle,
  } = options
  const c = CASTES[kind] ?? CASTES.milicia
  const u = tile / BASE_UNIT
  // Unidad del bicho: algo más grande que el soldado, porque son bajos y anchos y necesitan
  // huella para leerse.
  const s = tile * 0.23 * c.scale
  const ground = py + tile * 0.2

  // El destello de impacto aclara su propio caparazón en vez de sustituirlo por casi blanco:
  // con el blanco el bicho parecía otra criatura durante un tick, y lo que tiene que leerse es
  // «a este le acaban de dar», no «ha aparecido uno nuevo».
  const carapace = hit ? c.ridge : chilled ? '#4A5E74' : c.carapace
  const ridge = hit ? '#C29A72' : chilled ? '#7EA0BE' : c.ridge
  const belly = hit ? c.carapace : chilled ? '#2E3C4C' : c.belly

  ctx.save()
  // Un bicho encaramado a un muro no apoya en el suelo, así que no proyecta sombra de contacto.
  if (shadow) contactShadow(ctx, px, ground + 1.5 * u, s * 1.9, s * 0.5)
  if (angle) {
    ctx.translate(px, ground)
    ctx.rotate(angle)
    ctx.translate(-px, -ground)
  }

  ctx.save()
  ctx.translate(px, ground)
  ctx.scale(facing, 1)
  ctx.translate(-px, -ground)

  const draw = ICE_BODIES[c.body] ?? martianBody
  // Cada cuerpo se pinta y dice dónde acaba por arriba, que es donde va la barra.
  const top = draw(ctx, { c, px, ground, s, u, phase, carapace, ridge, belly })
  ctx.restore()

  // Corta y pegada al caparazón: a lo ancho de la casilla se leía como un palo rosa flotando
  // por encima del bicho, que competía con la silueta en vez de acompañarla.
  // Escarcha: cristales sobre el caparazón y un halo frío. Es la señal de que este va lento, y
  // tiene que leerse sin mirar la barra.
  // El velo: una capa de polvo del color del suelo por encima del bicho, y un contorno fantasma
  // desplazado. No lo esconde —un enemigo que no se ve no se puede jugar— lo **desdibuja**, que es
  // lo que hay que leer: sigue estando ahí y cuesta acertarle.
  if (c.veil) {
    ctx.globalAlpha = 0.34
    ctx.fillStyle = '#C7A882'
    ctx.beginPath()
    ctx.ellipse(px - s * 0.2, ground - s * 0.8, s * 1.9, s * 1.25, -0.2, 0, Math.PI * 2)
    ctx.fill()
    ctx.globalAlpha = 0.22
    ctx.strokeStyle = '#EFE0C8'
    ctx.lineWidth = Math.max(1, s * 0.12)
    ctx.beginPath()
    ctx.ellipse(px - s * 0.1, ground - s * 0.9, s * 1.5, s * 0.95, -0.2, 0, Math.PI * 2)
    ctx.stroke()
    ctx.globalAlpha = 1
  }

  if (chilled) {
    ctx.globalAlpha = 0.3
    ctx.fillStyle = '#BFE4F2'
    ctx.beginPath()
    ctx.arc(px, ground - s * 0.8, s * 1.7, 0, Math.PI * 2)
    ctx.fill()
    ctx.globalAlpha = 0.9
    ctx.strokeStyle = '#E4F6FC'
    ctx.lineWidth = Math.max(1, s * 0.1)
    ctx.lineCap = 'round'
    for (let i = 0; i < 4; i++) {
      const a = i * 1.6 + 0.4
      const rx = px + Math.cos(a) * s * 0.9
      const ry = ground - s * 0.85 + Math.sin(a) * s * 0.55
      const len = s * 0.3
      ctx.beginPath()
      ctx.moveTo(rx - len * 0.5, ry)
      ctx.lineTo(rx + len * 0.5, ry)
      ctx.moveTo(rx, ry - len * 0.5)
      ctx.lineTo(rx, ry + len * 0.5)
      ctx.stroke()
    }
    ctx.globalAlpha = 1
  }

  if (bar) healthBar(ctx, px, top, tile * 0.28, ratio, '#E8734F')
  ctx.restore()
}

/**
 * Un bicho a lo lejos: cuerpo, cabeza y tres trazos de pata.
 *
 * `drawAttacker` completo son unas cuarenta operaciones de trazado. Con el mapa alejado hay
 * seiscientas celdas en pantalla y dos o tres bichos en cada una, así que dibujarlos enteros
 * cuesta el fotograma - y encima no se verían: a doce píxeles, los anillos del abdomen, las
 * mandíbulas y los ojos se funden en una mancha.
 *
 * Así que a esa escala la mancha se dibuja **a propósito**, con ocho trazos en vez de cuarenta.
 * Es la misma decisión que el resto de los niveles de detalle del mapa: no es una versión pobre,
 * es el dibujo correcto para ese tamaño.
 */
export function drawBugSpeck(ctx, px, py, size, options = {}) {
  const { kind = 'milicia', phase = 0, angle = 0 } = options
  const c = CASTES[kind] ?? CASTES.milicia
  const r = size * 0.5 * c.scale

  ctx.save()
  ctx.translate(px, py)
  if (angle) ctx.rotate(angle)

  // Patas: tres trazos por lado, tijereteando con la fase. Es lo único que dice «vivo».
  //
  // Cortas y finas a propósito. La primera versión las sacaba casi un radio a cada lado y con
  // seiscientas celdas en pantalla el desierto se veía peludo: la mancha tiene que leerse como
  // un bicho pequeño en su celda, no como una araña que la ocupa entera.
  ctx.strokeStyle = c.belly
  ctx.lineWidth = Math.max(1, r * 0.13)
  ctx.lineCap = 'round'
  ctx.beginPath()
  for (let i = 0; i < 3; i++) {
    const swing = Math.sin(phase * Math.PI * 2 + i * 2.1) * r * 0.22
    const hx = r * (0.34 - i * 0.34)
    ctx.moveTo(hx, 0)
    ctx.lineTo(hx + swing, r * 0.58)
    ctx.moveTo(hx, 0)
    ctx.lineTo(hx - swing, -r * 0.58)
  }
  ctx.stroke()

  // Cuerpo: abdomen y tórax en una sola elipse alargada, más la cuña de la cabeza.
  ctx.fillStyle = c.carapace
  ctx.beginPath()
  ctx.ellipse(-r * 0.15, 0, r * 0.8, r * 0.42, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = c.ridge
  ctx.beginPath()
  ctx.ellipse(r * 0.62, 0, r * 0.34, r * 0.28, 0, 0, Math.PI * 2)
  ctx.fill()

  ctx.restore()
}

/* ══════════════════════════════ efectos ══════════════════════════════ */

/**
 * La sangre.
 *
 * Tres valores como cualquier material del juego, y **granate**: la hemolinfa de un artrópodo de
 * este tamaño es oscura, y oscura es además lo único que se lee sobre regolito naranja sin
 * parecer un icono pegado encima. El verde lima que había antes en `drawImpact` era exactamente
 * eso — un color que no existe en el planeta — y encima no decía «herida».
 */
export const GORE = { wet: '#B3213A', core: '#7E0F22', dark: '#41060F' }

/**
 * El reventón: lo que se ve en el instante en que un bicho muere de un disparo.
 *
 * `t` va de 0 a 1 a lo largo de su vida, que es corta. Tres capas, por la misma razón que las
 * tres de `drawBlast`: una sola lee como un círculo que crece.
 *
 * 1. **El chorro**, en la dirección del disparo. Es lo que dice que la muerte viene de un sitio
 *    concreto y no de una casualidad: un abanico simétrico se lee como una explosión.
 * 2. **Las gotas**, que salen en todas direcciones y caen. Cada una lleva su propia velocidad
 *    del hash, así que dos reventones no se ven iguales.
 * 3. **La mancha**, que crece a la vez y **se queda** — la pinta `drawStain`, porque vive mucho
 *    más que esto.
 */
export function drawGore(ctx, px, py, tile, t, angle = 0, seed = 0) {
  const e = 1 - (1 - t) ** 2.2
  ctx.save()

  // El chorro: un abanico corto en la dirección del disparo, que se estira y se apaga.
  ctx.globalAlpha = (1 - t) * 0.85
  ctx.fillStyle = GORE.core
  for (let i = 0; i < 5; i++) {
    const spread = ((i / 4) - 0.5) * 1.1
    const a = angle + spread
    const d = tile * e * (0.2 + (i % 2) * 0.12)
    ctx.beginPath()
    ctx.ellipse(px + Math.cos(a) * d, py + Math.sin(a) * d,
      tile * (0.075 - t * 0.03), tile * (0.045 - t * 0.02), a, 0, Math.PI * 2)
    ctx.fill()
  }

  // Las gotas. Salen radiales y caen: la parábola es lo que las separa de un destello.
  ctx.fillStyle = GORE.wet
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + seed
    const speed = 0.28 + ((i * 7 + seed * 13) % 5) * 0.07
    const d = tile * e * speed
    const fall = tile * t * t * 0.22
    ctx.globalAlpha = (1 - t) * 0.9
    ctx.beginPath()
    ctx.arc(px + Math.cos(a) * d, py + Math.sin(a) * d * 0.7 + fall,
      tile * (0.035 - t * 0.015), 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
}

/**
 * La mancha que queda en el suelo, y **es la mitad que importa**.
 *
 * El reventón dura un tercio de segundo: quien no esté mirando esa celda en ese momento no ve
 * nada. La mancha dura lo que dura el cadáver, así que el mapa acaba contando lo que ha pasado
 * ahí fuera aunque nadie lo haya visto pasar — que es lo mismo que hace el suelo masticado de la
 * infestación, y por eso se lee como parte del planeta.
 *
 * Orgánica y no un círculo: cinco lóbulos de radio distinto, del hash de la posición.
 */
export function drawStain(ctx, px, py, tile, alpha, seed = 0) {
  if (alpha <= 0.01) return
  ctx.save()
  ctx.globalAlpha = Math.min(1, alpha) * 0.72
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + seed
    const d = tile * (0.03 + ((i * 5 + seed * 11) % 4) * 0.02)
    // Dos valores, como cualquier material del juego: el charco oscuro y el borde más encendido.
    // Con un solo granate muy oscuro la mancha se lee como una sombra sobre la arena, que es
    // justo lo que no tiene que parecer.
    ctx.fillStyle = i % 2 ? GORE.core : GORE.dark
    ctx.beginPath()
    ctx.ellipse(px + Math.cos(a) * d, py + Math.sin(a) * d * 0.6,
      tile * (0.075 + ((i * 3 + seed * 7) % 5) * 0.014),
      tile * (0.04 + ((i * 3 + seed * 7) % 5) * 0.008), a, 0, Math.PI * 2)
    ctx.fill()
  }
  // Y unas gotas sueltas alrededor, que es lo que separa «una mancha» de «aquí ha reventado algo».
  ctx.fillStyle = GORE.wet
  ctx.globalAlpha = Math.min(1, alpha) * 0.5
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + seed * 1.7
    const d = tile * (0.12 + ((i * 7 + seed * 5) % 3) * 0.05)
    ctx.beginPath()
    ctx.arc(px + Math.cos(a) * d, py + Math.sin(a) * d * 0.55, tile * 0.022, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
}


/** Restos en el suelo. Se quedan el resto de la oleada: el campo cuenta lo que ha pasado. */
export function drawFallen(ctx, px, py, tile, seed = 0) {
  ctx.save()
  ctx.globalAlpha = 0.6
  // Mancha, y encima un caparazón boca arriba con dos patas encogidas: un bicho muerto se
  // reconoce por eso, no por un borrón.
  ctx.fillStyle = 'rgba(40,24,18,.85)'
  ctx.beginPath()
  ctx.ellipse(px, py + tile * 0.22, tile * 0.19, tile * 0.09, seed, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#3A2A20'
  ctx.beginPath()
  ctx.ellipse(px, py + tile * 0.19, tile * 0.12, tile * 0.07, seed, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = '#2E1F18'
  ctx.lineWidth = Math.max(1, tile * 0.022)
  ctx.lineCap = 'round'
  ;[-1, 1].forEach((side) => {
    ctx.beginPath()
    ctx.moveTo(px + side * tile * 0.06, py + tile * 0.15)
    ctx.lineTo(px + side * tile * 0.14, py + tile * 0.09)
    ctx.lineTo(px + side * tile * 0.08, py + tile * 0.05)
    ctx.stroke()
  })
  ctx.restore()
}

/**
 * El disparo, con tiempo de vuelo dentro del tick: se ve *viajar* en vez de aparecer como una
 * línea de un fotograma. `t` va de 0 a 1 dentro del tick.
 */
export function drawTracer(ctx, from, to, tile, t) {
  const head = Math.min(1, t * 1.8)
  const tail = Math.max(0, head - 0.4)
  const hx = from[0] + (to[0] - from[0]) * head
  const hy = from[1] + (to[1] - from[1]) * head
  const tx = from[0] + (to[0] - from[0]) * tail
  const ty = from[1] + (to[1] - from[1]) * tail

  ctx.save()
  ctx.lineCap = 'round'
  // Dos trazos: un halo ancho y tenue, y el núcleo fino. Un trazador de un solo grosor se lee
  // como una raya de bolígrafo.
  ctx.strokeStyle = 'rgba(255,196,96,.3)'
  ctx.lineWidth = Math.max(2.5, tile * 0.075)
  ctx.beginPath()
  ctx.moveTo(tx, ty)
  ctx.lineTo(hx, hy)
  ctx.stroke()
  ctx.strokeStyle = 'rgba(255,243,206,.95)'
  ctx.lineWidth = Math.max(1.2, tile * 0.028)
  ctx.beginPath()
  ctx.moveTo(tx, ty)
  ctx.lineTo(hx, hy)
  ctx.stroke()
  ctx.restore()
}

/**
 * El pepinazo del mortero. `t` va de 0 a 1 a lo largo de su vida.
 *
 * Tres capas que salen a distinta velocidad - destello, anillo de choque y polvo - porque una
 * explosión de una sola capa lee como un círculo que crece, no como algo que estalla.
 */
export function drawBlast(ctx, px, py, tile, t) {
  const e = 1 - (1 - t) ** 3
  ctx.save()

  // Polvo levantado: el que más tarda y el que más dura.
  ctx.globalAlpha = (1 - t) * 0.45
  ctx.fillStyle = '#C79A6E'
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05
    const d = tile * e * 0.9
    ctx.beginPath()
    ctx.arc(px + Math.cos(a) * d, py + Math.sin(a) * d * 0.6,
      tile * (0.16 + e * 0.1), 0, Math.PI * 2)
    ctx.fill()
  }

  // Anillo de choque.
  ctx.globalAlpha = (1 - t) * 0.9
  ctx.strokeStyle = '#FFD9A0'
  ctx.lineWidth = Math.max(2, tile * 0.07 * (1 - t))
  ctx.beginPath()
  ctx.ellipse(px, py, tile * e * 1.1, tile * e * 0.7, 0, 0, Math.PI * 2)
  ctx.stroke()

  // Destello, corto y brillante.
  if (t < 0.45) {
    ctx.globalAlpha = 1 - t / 0.45
    ctx.fillStyle = '#FFF6DC'
    ctx.beginPath()
    ctx.arc(px, py, tile * (0.34 - t * 0.3), 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#FFC65A'
    for (let i = 0; i < 7; i++) {
      const a = i * 0.9
      const d = tile * (0.3 + t * 0.7)
      ctx.beginPath()
      ctx.arc(px + Math.cos(a) * d, py + Math.sin(a) * d * 0.65, tile * 0.07, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  ctx.restore()
}

/** Chispa de impacto, cuando el disparo llega. */
export function drawImpact(ctx, px, py, tile, t) {
  const size = tile * (0.1 + t * 0.18)
  ctx.save()
  ctx.globalAlpha = 1 - t
  ctx.strokeStyle = '#FFE7A8'
  ctx.lineWidth = Math.max(1.5, tile * 0.03)
  ctx.lineCap = 'round'
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + t * 2
    ctx.beginPath()
    ctx.moveTo(px + Math.cos(a) * size * 0.35, py + Math.sin(a) * size * 0.35)
    ctx.lineTo(px + Math.cos(a) * size, py + Math.sin(a) * size)
    ctx.stroke()
  }
  // Salpicadura de sangre. Aquí decía «los bichos no sangran rojo humano» y salía un verde
  // lima, y era la decisión equivocada por dos razones: un chartreuse sobre regolito naranja es
  // el único color de la pantalla que no pertenece al planeta —se lee como un icono— y encima
  // no dice lo que tiene que decir. Un impacto tiene que leerse como una herida. La hemolinfa
  // de estos bichos es **granate oscuro**, que contra la arena clara es el contraste más
  // legible que hay y sigue siendo un color de este mundo. Ver `GORE`.
  ctx.globalAlpha = (1 - t) * 0.8
  ctx.fillStyle = GORE.wet
  for (let i = 0; i < 3; i++) {
    const a = i * 2.1 + t * 3
    ctx.beginPath()
    ctx.arc(px + Math.cos(a) * size * 0.7, py + Math.sin(a) * size * 0.7, size * 0.12, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
}
