/**
 * La obra de conquista, dibujada en el sitio.
 *
 * Es la pieza que justifica el modelo entero: **conquistar ya no saca al jugador del mapa.** Lo que
 * antes era una pantalla aparte con un tablero de 13×11 pasa aquí, en la celda, mientras la ciudad
 * sigue detrás.
 *
 * ### Lo que había antes, y por qué no valía
 *
 * Un corro de máquinas grandes mirando hacia fuera, polvo, y un anillo de progreso. Y los bichos
 * los traía la cacería de la muralla, o sea que **morían en las celdas de al lado**: la obra era un
 * grupo de máquinas de espaldas al sitio que venían a limpiar, disparando a cosas que pasaban por
 * ahí. No contaba nada de lo que el diseño dice que está pasando — «vaciar el nido» — y con las
 * máquinas a tamaño de mapa la celda parecía un desguace.
 *
 * ### Lo que cuenta ahora
 *
 * **Un cerco y una limpieza.** La celda se cierra con un muro provisional —estacas y alambre, nada
 * de piedra: esto se levanta en una tarde y se abandona— y dentro quedan los bichos del nido. Las
 * máquinas se plantan *en* el cerco, mirando **hacia dentro**, y van matando lo que hay dentro.
 *
 * Y el número de bichos vivos **es el progreso**: `share` cero es el nido entero, uno es la celda
 * vacía. Cada bicho que cae deja su cascarón y su mancha en el sitio, así que la celda no solo se
 * vacía, se llena de restos. Eso hace que el avance se lea sin mirar ningún número, y que mirar
 * una obra a medias diga exactamente cuánto le queda:
 *
 *     ▓▓▓▓▓▓  recién abierta      seis bichos dentro, ningún resto
 *     ▓▓▓·░░  a la mitad         tres vivos, tres cascarones
 *     ··░░░░  a punto de caer    uno vivo y el suelo lleno
 *
 * Entre muerte y muerte las máquinas no están quietas: **fuego de sujeción**, un trazador de vez
 * en cuando contra uno de los vivos, que se encoge y sigue. Es lo que hace que una obra lenta —una
 * celda del anillo diez son minutos— no parezca una foto.
 *
 * Las otras fases no tienen bichos que matar, así que ahí el cerco está y las máquinas trabajan de
 * cara al centro sin disparar. La limpieza es la única que pelea, y es la única que se ve pelear.
 */

import { drawBug } from './atlas'
import { drawAutomaton } from './automata'
import { drawFallen, drawGore, drawImpact, drawStain, drawTracer } from './fighters'
import { P } from './palette'
import { blobPath, contactShadow, roundRect } from './shapes'
import { h01 } from './terrain'

/** Cuántas máquinas se dibujan como mucho. Más no caben en el cerco sin apilarse. */
const CROWD = 6

/**
 * El nido entero, en bichos.
 *
 * Seis, y la cifra la puso el dibujo. Con ocho a tamaño de bicho del mapa la celda era **una mancha
 * marrón**: se tapaban entre ellos, tapaban el cerco y tapaban a las máquinas, así que no se
 * distinguía ni cuántos había ni que estuvieran dentro de algo. Seis, más pequeños y más repartidos,
 * se cuentan de un vistazo — y cada muerte es un sexto visible del avance.
 */
const NEST = 6

/** El radio del cerco, en fracción de celda. Y el del corro de bichos, más dentro. */
const FENCE = 0.42
const INSIDE = 0.29

/**
 * Cuánto se encoge una máquina en una obra, contra su tamaño de tablero.
 *
 * Dos tercios. Una máquina a tamaño de mapa **es** la celda: tres tapaban el cerco, el nido y los
 * restos, o sea todo lo que esta pieza tiene que contar. A dos tercios se siguen reconociendo el
 * chasis y el oficio, y se ve lo que están haciendo, que es de lo que va la escena.
 */
const MACHINE = 0.66

/** Cada cuánto una máquina suelta un trazador de sujeción, en segundos. */
const SUPPRESS = 1.6

/** Lo que dura el remate de un bicho, en fracción de su tramo de progreso. */
const KILL_TAIL = 0.22

/**
 * Dónde se pone el bicho número `i` de esta celda: un sitio propio, estable y repartido.
 *
 * Del hash de la celda, como todo el paisaje: la misma obra vista dos veces tiene sus bichos en el
 * mismo sitio, y dos obras vecinas no los tienen en el mismo. Se reparten por ángulo para que no se
 * apelotonen en el centro, con el radio y la fase sorteados.
 */
function anchorOf(x, y, i, tile) {
  const angle = (i / NEST) * Math.PI * 2 + h01(x, y, 900 + i) * 0.7
  const radius = INSIDE * (0.45 + h01(x, y, 920 + i) * 0.55)
  return [
    (x + 0.5 + Math.cos(angle) * radius) * tile,
    (y + 0.56 + Math.sin(angle) * radius * 0.62) * tile,
  ]
}

/**
 * **La explanada de un barrido**: el suelo removido de todas sus celdas, de una vez.
 *
 * Se pinta con un rectángulo redondeado por celda **sin borde**, así que las celdas contiguas se
 * fusionan y el área queda como una sola explanada. Con la elipse de una obra suelta no se fusiona:
 * doce elipses tangentes dejan doce lúnulas de regolito entre ellas y el área se lee como un collar.
 *
 * Y más clara que el suelo de alrededor, por lo mismo que una obra suelta: la celda está rodeada de
 * regolito infestado, y con el mismo tono la obra y su gente se leen como parte de la plaga de al
 * lado.
 */
export function sweepGround(ctx, cells, tile) {
  const single = cells.length === 1
  ctx.save()
  ctx.fillStyle = 'rgba(214, 176, 130, .85)'
  cells.forEach(({ x, y }) => {
    // Con una sola celda, redondeado y metido: es un claro. Con varias, **la celda entera y sin
    // redondear**, para que dos vecinas no dejen ni una lúnula de regolito entre ellas — es lo que
    // hace que el área se lea como una explanada y no como un collar de agujeros.
    if (single) {
      roundRect(ctx, x * tile + tile * 0.06, y * tile + tile * 0.14,
                tile * 0.88, tile * 0.8, tile * 0.2)
      ctx.fill()
    } else {
      ctx.fillRect(x * tile, y * tile + tile * 0.1, tile, tile * 0.9)
    }
  })
  // Y la tierra removida, en manchas sueltas: **textura, no borde**. Con un rectángulo por celda se
  // veía la retícula por dentro del área, que es justo lo que el cerco viene a negar.
  ctx.fillStyle = 'rgba(150, 104, 62, .28)'
  cells.forEach(({ x, y }) => {
    blobPath(ctx, x * tile + tile * 0.5, y * tile + tile * 0.56,
             tile * (single ? 0.3 : 0.42), h01(x, y, 271), 0.3, 18)
    ctx.fill()
  })
  ctx.restore()
}

/**
 * **El cerco de un barrido**: estacas y alambre por el perímetro del área.
 *
 * Es lo que convierte doce obras en **una**. Se recorren las celdas y se cercan solo los lados que
 * dan al exterior —el lado que toca a otra celda del área no se cerca, porque por ahí no hay fuera— y
 * eso da la silueta del área. De aquí sale la regla de que un barrido **no crece en diagonal**: dos
 * celdas tocándose por la esquina dejan un perímetro que se cruza consigo mismo, y eso no es una
 * valla, es un nudo.
 *
 * En dos mitades como el cerco de una celda, y por lo mismo: los lados del norte van **detrás** de
 * los bichos y los del sur **delante**, que es lo que hace que la valla cerque en vez de tapar.
 */
export function drawSweepFence(ctx, { cells, tile, clock = 0, half = 'back' }) {
  const inside = new Set(cells.map(({ x, y }) => `${x},${y}`))
  const has = (x, y) => inside.has(`${x},${y}`)
  ctx.save()
  cells.forEach(({ x, y }) => {
    const left = x * tile + tile * 0.06
    const right = x * tile + tile * 0.94
    const top = y * tile + tile * 0.16
    const bottom = y * tile + tile * 0.94
    // Norte y los dos lados van detrás; el sur, delante. El lado que da a una vecina del área no
    // existe: por ahí no hay fuera.
    if (half === 'back') {
      if (!has(x, y - 1)) fenceLine(ctx, left, top, right, top, tile, x, y, clock, 0)
      if (!has(x - 1, y)) fenceLine(ctx, left, top, left, bottom, tile, x, y, clock, 1)
      if (!has(x + 1, y)) fenceLine(ctx, right, top, right, bottom, tile, x, y, clock, 2)
    } else if (!has(x, y + 1)) {
      fenceLine(ctx, left, bottom, right, bottom, tile, x, y, clock, 3)
    }
  })
  ctx.restore()
}

/**
 * Un tramo recto de cerco: el alambre colgando y las estacas torcidas.
 *
 * La misma materia que el cerco de una celda —madera, alambre, alguna cinta— dicha en línea recta.
 * `salt` separa el sorteo de los cuatro lados de una misma celda: sin él, los cuatro salen con las
 * estacas torcidas igual y el área se ve troquelada.
 */
function fenceLine(ctx, x1, y1, x2, y2, tile, cx, cy, clock, salt) {
  const posts = 4
  const skip = Math.floor(h01(cx, cy, 941 + salt * 17) * (posts + 2))
  // El alambre: dos vueltas con su comba entre estaca y estaca.
  ctx.strokeStyle = 'rgba(48, 40, 34, .85)'
  ctx.lineWidth = Math.max(1.1, tile * 0.014)
  for (let ring = 0; ring < 2; ring++) {
    const lift = tile * (0.05 + ring * 0.035)
    ctx.beginPath()
    for (let i = 0; i <= posts; i++) {
      const t = i / posts
      const px = x1 + (x2 - x1) * t
      const py = y1 + (y2 - y1) * t - lift
      if (i === 0) ctx.moveTo(px, py)
      else {
        const mid = (i - 0.5) / posts
        ctx.quadraticCurveTo(
          x1 + (x2 - x1) * mid, y1 + (y2 - y1) * mid - lift + tile * 0.014, px, py,
        )
      }
    }
    ctx.stroke()
  }
  // Las estacas, con un hueco: un cerco cerrado del todo se lee como una valla de jardín.
  for (let i = 0; i <= posts; i++) {
    if (i === skip) continue
    const t = i / posts
    const px = x1 + (x2 - x1) * t
    const py = y1 + (y2 - y1) * t
    const tilt = (h01(cx * 7 + i, cy * 3 + salt, 613) - 0.5) * tile * 0.05
    ctx.strokeStyle = '#5E4228'
    ctx.lineWidth = Math.max(1.6, tile * 0.026)
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(px, py + tile * 0.02)
    ctx.lineTo(px + tilt, py - tile * 0.12)
    ctx.stroke()
  }
}

/**
 * El cerco: estacas y alambre, con los huecos por donde entran las máquinas.
 *
 * Se dibuja **en dos mitades**, `back` y luego `front`, con los bichos en medio: un cerco entero
 * pintado antes que ellos queda detrás de todo y no cerca nada; pintado después, tapa la escena. En
 * dos pasadas es lo que es — una valla alrededor de algo.
 */
function fence(ctx, cx, cy, tile, x, y, clock, half) {
  const rx = tile * FENCE
  const ry = tile * FENCE * 0.5
  const posts = 14
  const gap = Math.floor(h01(x, y, 941) * posts)

  // El alambre primero, por detrás de las estacas: dos vueltas flojas que cuelgan entre poste y
  // poste. Se dibuja como una sola línea con la comba metida en el punto medio.
  ctx.strokeStyle = 'rgba(48, 40, 34, .85)'
  ctx.lineWidth = Math.max(1.2, tile * 0.016)
  for (let ring = 0; ring < 2 && half === 'back'; ring++) {
    const lift = tile * (0.045 + ring * 0.03)
    ctx.beginPath()
    for (let i = 0; i <= posts; i++) {
      const a = (i / posts) * Math.PI * 2
      const px = cx + Math.cos(a) * rx
      const py = cy + Math.sin(a) * ry - lift
      if (i === 0) ctx.moveTo(px, py)
      else {
        const b = ((i - 0.5) / posts) * Math.PI * 2
        ctx.quadraticCurveTo(
          cx + Math.cos(b) * rx, cy + Math.sin(b) * ry - lift + tile * 0.012, px, py,
        )
      }
    }
    ctx.stroke()
  }

  // Las estacas: torcidas cada una lo suyo, y un par de ellas con la cinta de peligro atada. Dos
  // huecos seguidos a propósito — un cerco cerrado del todo se lee como una valla de jardín.
  for (let i = 0; i < posts; i++) {
    if (i === gap || i === (gap + 1) % posts) continue
    const a = (i / posts) * Math.PI * 2
    // La mitad de atrás son las estacas de arriba de la elipse; la de delante, las de abajo.
    if ((Math.sin(a) < 0) !== (half === 'back')) continue
    const px = cx + Math.cos(a) * rx
    const py = cy + Math.sin(a) * ry
    const lean = (h01(x, y, 960 + i) - 0.5) * tile * 0.05
    const high = tile * (0.1 + h01(x, y, 980 + i) * 0.035)
    ctx.strokeStyle = P.wood
    ctx.lineWidth = Math.max(1.8, tile * 0.03)
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(px, py)
    ctx.lineTo(px + lean, py - high)
    ctx.stroke()
    ctx.strokeStyle = 'rgba(28, 20, 16, .45)'
    ctx.lineWidth = Math.max(1, tile * 0.008)
    ctx.beginPath()
    ctx.moveTo(px, py)
    ctx.lineTo(px + lean, py - high)
    ctx.stroke()
    // La cinta: un trapo corto que ondea, en dos estacas de las catorce.
    if (i % 5 === 2) {
      const wave = Math.sin(clock * 3 + i) * tile * 0.012
      ctx.fillStyle = P.amber
      ctx.globalAlpha = 0.85
      ctx.beginPath()
      ctx.moveTo(px + lean, py - high)
      ctx.lineTo(px + lean + tile * 0.05, py - high + tile * 0.01 + wave)
      ctx.lineTo(px + lean + tile * 0.045, py - high + tile * 0.03 + wave)
      ctx.closePath()
      ctx.fill()
      ctx.globalAlpha = 1
    }
  }
}

/**
 * El corro de la obra.
 *
 * `machines` son `[{role, level}]`, `share` el trabajo hecho de 0 a 1, y `blocked` si le falta
 * alguna. El reloj mueve el polvo, la cinta, el paso de los bichos y el fuego de sujeción.
 */
export function drawWorkSite(ctx, {
  x, y, tile, clock = 0, machines = [], share = 0, phase = null, blocked = null, dpr = 1,
  // `mass` dice que esta celda es **parte de un barrido**: el suelo y el cerco los pinta el área
  // entera (ver `sweepGround` y `drawSweepFence`), y aquí solo van el nido, la gente y el polvo. Es
  // lo que hace que doce celdas se lean como una obra y no como doce vallas pegadas.
  mass = false,
}) {
  const cx = x * tile + tile / 2
  const cy = y * tile + tile * 0.56
  const working = !blocked && machines.length > 0
  const cleaning = phase === 'limpieza'

  ctx.save()

  // ── el claro ──
  // Tierra removida donde antes había regolito y matojos: el cerco se levanta sobre suelo pelado.
  // En un barrido lo pinta el área de una vez, porque doce claros con su borde se leen como doce
  // agujeros y no como una explanada.
  if (!mass) sweepGround(ctx, [{ x, y }], tile)
  // **Arena barrida, y a propósito más clara que el suelo de alrededor.** La celda de una obra está
  // rodeada de regolito infestado —bichos sueltos, oscuro— y con la tierra removida del mismo tono
  // el cerco y su gente se leían como parte de la plaga de al lado. El claro es lo que dice «esto ya
  // no es campo, es una obra» desde lejos.

  // ── el nido y su gente ──
  //
  // Los vivos y los caídos salen del **mismo reparto de sitios**: el bicho número i está siempre en
  // el mismo punto de la celda, y lo único que cambia con el avance es si está de pie o hecho un
  // cascarón. Por eso la celda se ve vaciarse en vez de verse cambiar.
  const done = Math.min(1, Math.max(0, share))
  const fallen = cleaning ? Math.min(NEST, Math.floor(done * NEST)) : 0
  const alive = cleaning ? NEST - fallen : 0
  // El que está cayendo ahora mismo, y cuánto le queda. Sale del propio progreso, así que el remate
  // ocurre exactamente cuando el trabajo cruza su octavo: la animación **es** la cifra.
  const step = done * NEST - fallen
  const dying = cleaning && fallen < NEST && step > 1 - KILL_TAIL
    ? { index: fallen, t: (step - (1 - KILL_TAIL)) / KILL_TAIL } : null

  /*
   * Los caídos, cada uno en el sitio donde estaba vivo. Y **la sangre solo en los dos últimos**.
   *
   * Con una mancha por cada muerto la celda acababa siendo un charco rojo de esquina a esquina: seis
   * manchas de un quinto de celda cada una, dentro de un corro de un tercio, se suman en una losa. Y
   * además contaba mal — lo que queda de una limpieza de hace un minuto es un cascarón seco, no un
   * charco fresco. Así que la sangre se queda en las dos bajas recientes, que es lo que dice «esto
   * está pasando ahora», y las de antes son caparazones. La celda se llena de restos sin volverse
   * roja.
   */
  for (let i = 0; i < fallen; i++) {
    const at = anchorOf(x, y, i, tile)
    const age = fallen - i
    if (age <= 2) drawStain(ctx, at[0], at[1] + tile * 0.04, tile, age === 1 ? 0.4 : 0.2, i * 1.7)
    drawFallen(ctx, at[0], at[1], tile, i * 2.3)
  }

  if (!mass) fence(ctx, cx, cy, tile, x, y, clock, 'back')

  // Los vivos, andando dentro del cerco. El vaivén es corto y con su propia fase: son bichos
  // acorralados, no una formación.
  for (let i = fallen; i < fallen + alive; i++) {
    const at = anchorOf(x, y, i, tile)
    const seed = h01(x, y, 1000 + i)
    const wander = Math.sin(clock * (0.7 + seed * 0.5) + seed * 6.28) * tile * 0.03
    const bob = Math.cos(clock * (0.9 + seed * 0.4) + seed * 3.1) * tile * 0.015
    const flinch = dying && dying.index === i ? (1 - dying.t) * tile * 0.02 : 0
    drawBug(ctx, at[0] + wander + flinch, at[1] + bob, tile * 0.26, {
      kind: seed > 0.8 ? 'soldado' : seed > 0.5 ? 'corredor' : 'milicia',
      facing: wander >= 0 ? 1 : -1,
      phase: (clock * 1.3 + seed * 4) % 1,
      dpr,
    })
  }

  if (!mass) fence(ctx, cx, cy, tile, x, y, clock, 'front')

  // ── las máquinas, en el cerco y de cara al centro ──
  const crowd = machines.slice(0, CROWD)
  const placed = crowd.map((machine, index) => {
    const angle = -Math.PI / 2 + (index / Math.max(1, crowd.length)) * Math.PI * 2
    const sway = Math.sin(clock * 1.4 + index * 1.7) * 0.012
    return {
      ...machine,
      px: x + 0.5 + Math.cos(angle) * (FENCE + sway),
      py: y + 0.56 + Math.sin(angle) * (FENCE + sway) * 0.52,
      // Mirando **hacia dentro**: están limpiando esta celda, no vigilando el horizonte.
      facing: Math.cos(angle) >= 0 ? -1 : 1,
      angle,
    }
  })
  placed.sort((a, b) => a.py - b.py)

  // El fuego: quién dispara a quién, decidido antes de dibujar para que el trazador salga de la
  // boca de la máquina que lo pega y no del centro de la celda.
  const shooters = placed.filter((machine) => machine.role === 'shooter')
  const shots = []
  if (cleaning && working && shooters.length > 0) {
    if (dying) {
      const gun = shooters[dying.index % shooters.length]
      shots.push({ gun, at: anchorOf(x, y, dying.index, tile), t: dying.t, kill: true })
    }
    // Fuego de sujeción: cada máquina suelta uno cada `SUPPRESS` segundos, con su desfase, contra
    // un vivo cualquiera. No mata: el que muere lo decide el trabajo, no el reloj.
    shooters.forEach((gun, index) => {
      const period = SUPPRESS * (0.8 + h01(x, y, 1040 + index) * 0.6)
      const t = ((clock + index * 0.7) % period) / period
      if (t > 0.16 || alive === 0) return
      const pick = fallen + Math.floor(h01(x, y, 1060 + index + Math.floor(clock / period)) * alive)
      shots.push({ gun, at: anchorOf(x, y, Math.min(pick, NEST - 1), tile), t: t / 0.16 })
    })
  }

  placed.forEach((machine) => {
    drawAutomaton(ctx, machine.px, machine.py, tile, {
      role: machine.role,
      level: machine.level,
      facing: machine.facing,
      scale: MACHINE,
      // El fogonazo, solo si esta máquina está disparando ahora mismo.
      firing: shots.some((shot) => shot.gun === machine && shot.t < 0.6),
      // Sin plataforma: no está desplegada en un tablero, está de pie en el regolito.
      dug: false,
    })
  })

  // ── los disparos, encima de todo lo del suelo ──
  shots.forEach((shot) => {
    const from = [shot.gun.px * tile, (shot.gun.py + 0.02) * tile]
    if (shot.t < 0.55) {
      drawTracer(ctx, from, shot.at, tile, Math.min(1, shot.t / 0.55))
    } else if (shot.kill) {
      const angle = Math.atan2(shot.at[1] - from[1], shot.at[0] - from[0])
      drawGore(ctx, shot.at[0], shot.at[1], tile, (shot.t - 0.55) / 0.45, angle, shot.gun.px)
    } else {
      drawImpact(ctx, shot.at[0], shot.at[1], tile, (shot.t - 0.55) / 0.45)
    }
  })

  // ── la barra de trabajo ──
  //
  // Aquí había un **arco** alrededor del corro, en el suelo. Se fue porque no se leía: medir un
  // ángulo sobre una elipse en perspectiva, con las máquinas encima, no dice si la obra va por la
  // mitad. Ahora es una barra horizontal con el tiempo que falta escrito —la cifra que decide algo,
  // si te da tiempo a ir a hacer otra cosa— y **la pinta `buildings.drawTags`**, en la pasada de
  // chapas que va después de todos los edificios: si se pintara aquí, el contador de monedas de un
  // banco de la fila de delante la taparía. Ver `shapes.workBar`.

  // ── el polvo ──
  // Dos nubes bajas, y solo cuando la obra avanza: una obra parada se queda quieta, y eso se lee
  // desde el mapa sin abrir su panel.
  if (working) {
    for (let i = 0; i < 2; i++) {
      const t = ((clock * 0.5 + h01(x, y, 811 + i)) % 1)
      ctx.globalAlpha = (1 - t) * 0.22
      ctx.fillStyle = '#C79A6E'
      const rise = tile * (0.06 + t * 0.3)
      const spread = tile * (0.08 + t * 0.1)
      ctx.beginPath()
      ctx.ellipse(
        cx + (h01(x, y, 821 + i) - 0.5) * tile * 0.5, cy - rise,
        spread, spread * 0.7, 0, 0, Math.PI * 2,
      )
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }

  ctx.restore()
}
