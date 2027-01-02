/**
 * «La muralla avanza»: las reglas de una partida (`docs/diseno.md` §18), sin nada de dibujo ni de
 * sonido. Sale del prototipo `docs/prototipos/la-muralla-avanza.html`.
 *
 * Se avanza con `paso(dt)`. Lo que pasa y hay que enseñar se deja en `sucesos`, que quien dibuja
 * vacía en cada fotograma. Con lo que da el servidor al empezar (semilla, dificultad, alturas,
 * autómatas y tirador) la partida no necesita nada más; al terminar, `resultado()` es lo que se le
 * manda.
 */
import { bombonas } from './bombonas'
import { choca, crearCaminos, cruza, salto } from './caminos'
import { ALCANCE, ASPECTO, azar, CAMARA, campo, cerca, clamp, dentro, lerp, P, PUESTO, seVe, tramos, WH } from './geometria'
import { crearMasa } from './masa'
import { piedras } from './piedras'

const { sin, cos, min, max, hypot, atan2, floor, sqrt, PI } = Math

// Las castas: la menuda, la gorda y el gigante. `s` es su tamaño; `peso`, lo que vale su muerte
// al repartir el muro que falta.
export const CASTAS = [
  { hp: 11, v: 6.2, s: 0.46, d: 1.5, peso: 1 },
  { hp: 28, v: 4.4, s: 0.7, d: 3, peso: 2 },
  { hp: 900, v: 2.5, s: 2.15, d: 0, peso: 20, gigante: true },
]

/**
 * El punto débil del gigante: abierto solo mientras levanta las patas para pisar (`levanta`
 * segundos). Está a `alto` del suelo y `delante` de su centro, y mide `radio` en el plano al que se
 * apunta. Las balas del tirador que den ahí quitan el daño entero; con `corta` de daño en una misma
 * levantada, no pisa y se queda `tambaleo` segundos parado. Cifras a ojo.
 */
export const DEBIL = { levanta: 1.8, alto: 2.6, delante: 0.8, radio: 1.1, corta: 100, tambaleo: 2.2 }
/**
 * El cargado (#990): un bicho brillante que cada tanto cruza el campo lejos de las máquinas y se va.
 * Solo lo dañan las balas del tirador y no es de la horda: va aparte de `bugs`, así que ni le
 * apuntan, ni le hacen nada las habilidades, ni cuenta en ningún sitio. Abatido, levanta de golpe
 * `premio` del muro entero (como mucho, la mitad del que queda libre: la horda aún tiene que poder
 * levantar el resto). `primero` y `cada`: entre cuántos segundos sale el primero y los siguientes,
 * desde que se va el anterior; `vida`, por la de los bichos de la celda hasta `dura`; `v`, su
 * velocidad; `s`, su tamaño; `lejos`, a cuánto de las máquinas basta para que un recorrido valga.
 * Cifras a ojo.
 */
export const CARGADO = {
  primero: [8, 22], cada: [14, 38], vida: 200, dura: 1.5, v: 6.5, s: 0.9, premio: 0.1, lejos: 9,
}
/**
 * Las bombonas (#992): dos o tres por celda (`bombonas.js`) que solo revienta el tirador, una vez
 * cada una. Estalla la que está bajo la mira: `blanco` es a cuánto de su cuerpo, de `alto`, hay que
 * apuntar. La explosión quita `dano` a los bichos a menos de `radio` y `hiere` a las máquinas a
 * menos de `alcance`. Cifras a ojo.
 */
export const BOMBONA = { blanco: 0.7, alto: 1.8, radio: 6.5, dano: 150, alcance: 5, hiere: 45 }
/**
 * La horda carga por un lado (#991): durante un rato, `parte` de los que reciben la orden de salir lo
 * hace por ese lado y el resto por los demás; luego pasa a otro. `dura`: entre cuántos segundos está
 * en cada uno. No se anuncia: se ve en la masa que espera. Cifras a ojo.
 */
export const CARGA = { parte: 2 / 3, dura: [12, 26] }
/** Los tres lados de fuera y sus tramos. Por el oeste está la colonia. */
export const LADOS = { norte: [0, 1], este: [2, 3, 4], sur: [5, 6] }
// La altura a la que se apunta: la del plano de `escena.apunta`.
const MIRA = 0.7

/** El punto débil de `b` en la escena, si lo tiene abierto. */
export function puntoDebil(b) {
  if (b.k !== 2 || b.dead || !(b.wind > 0) || b.fz > 0) return null
  return { x: b.x + cos(b.dir) * DEBIL.delante, y: DEBIL.alto, z: b.z + sin(b.dir) * DEBIL.delante }
}

/**
 * Dónde hay que apuntar para dar a lo que está en (x, y, z): donde la línea desde la cámara corta el
 * plano de la mira.
 */
export function enPlano(x, y, z) {
  const [cx, cy, cz] = CAMARA.desde
  const f = (cy - MIRA) / (cy - y)
  return [cx + (x - cx) * f, cz + (z - cz) * f]
}

/** Desde que un tramo asoma del suelo, para: no se cruza andando; a medias, solo saltando. */
export const ASOMA = 0.12
// A cuánto se queda cada casta de un muro y cuánto ocupa junto a una piedra o un poste.
const CUERPOS = CASTAS.map((d) => ({ muro: 0.45 + d.s * 1.1, bulto: d.s * 0.9 }))
const AUTOMATA = { muro: 0, bulto: 0.9 }
// Lo que roe cada bicho por segundo (menudo, gordo); a un tramo por debajo de la mitad, el doble.
const ROE = [0.0025, 0.005]
// Saltar un tramo a medias (menudo y gordo; el gigante no salta). Un muro a medias estorba, pero
// no para (el dueño, 31/12/2026): solo el tramo cerrado bloquea del todo. Cuanto más alto, algo más
// se tarda en cada intento (segundos, la base y lo que añade un tramo entero) y alguna vez más
// falla: `FALLA * h²`, la mitad de las veces como mucho, con el tramo a punto de cerrarse.
const INTENTO = [0.25, 0.6]
const FALLA = 0.5
// Lo que dura el salto (base y lo que añade la altura) y cuánto pasa por encima del muro.
const VUELO = [0.45, 0.25]
const HOLGURA = 1.2

// La horda: qué parte se guarda para las oleadas que suelta cada tramo al cerrarse y cuántos salen
// como mucho por segundo.
const RESERVA = 0.65
const SALEN = 30
// De la cola, cuántos se van juntando ya en el borde para salir: el resto sigue en la masa.
const ASOMAN = 30
// No salen de golpe (#952): la cola se reparte en estos segundos, con un mínimo por segundo, y el
// ritmo cambia poco a poco (en cuántos segundos se acerca al nuevo).
const REPARTE = 4
const GOTEO = 3
const SUAVE = 0.6
// Las que van por tiempo, muy seguidas: en cuántas se reparte la horda entera (y cuántas más por
// anillo) y los segundos entre una y otra.
const OLEADAS = [12, 2]
const CADA = [1.8, 2.6]
// Cuando quedan tan pocos, vienen directos a por los autómatas y más deprisa.
const ULTIMOS = 10
const PRISA = 1.5
// Qué parte de la horda ha salido ya cuando llega el primer gigante, y cuánta más para el último.
const GIGANTE_SALE = [0.45, 0.35]
// Muro que ya no se ve, en metros de tramo: errores de redondeo.
const MIGA = 1e-6
// En pantallas más anchas que la de referencia la masa espera más lejos: mientras no se les ve,
// corren esto de más por cada punto de proporción que sobra, para que el ritmo sea parecido.
const TROTE = 0.35

// Cuánto se desvía como mucho cada bala del tirador de donde se apunta, y con qué fuerza despide
// al que mata (menudo, gordo).
const DISPERSION = 0.45
const DESPIDE = [14, 8]

// Dónde aterriza cada autómata; a partir del quinto, en un corro dentro de la celda.
const SALIDAS = [[4, 1], [7, 4], [7, -3], [0, -8]]
const salida = (i) => SALIDAS[i] ?? [2 + cos(i * 2.4) * 6, sin(i * 2.4) * 5.5]
// La máquina dormida de las celdas con taller (#859): dónde está apagada y con cuánto muro (la media
// de las alturas) se enciende.
const DORMIDA = [-5, 3.5]
export const DESPIERTA = 0.5

export function crearPartida({ semilla, dificultad, alturas, automatas, tirador: arma, dormida }) {
  // La plaga de la celda, si la tiene: qué castas nuevas trae, en qué parte y con qué cifras.
  const { plaga } = dificultad
  const TIPOS = plaga?.castas ?? {}
  const azarPlaga = azar(semilla ^ 0x51ed)
  const R = azar(semilla)
  const rr = (a, b) => a + R() * (b - a)

  const S = {
    t: 0, next: 0.6, gigantes: 0, combo: 0, ct: 0, mejor: 0, muertos: 0, end: 0, ganada: null,
    lenta: 0, temblor: 0,
  }
  const sucesos = []
  const emite = (tipo, datos) => sucesos.push({ tipo, ...datos })
  const di = (texto, s = 1.8) => emite('di', { texto, s })
  const tiembla = (k) => { S.temblor = max(S.temblor, k) }

  const segs = tramos().map((s) => ({
    ...s, h: alturas[s.i] >= 0.99 ? 1 : alturas[s.i], lock: alturas[s.i] >= 0.99, flash: 0,
  }))
  // La máquina del taller va siempre la última. No es de la escuadra: no tiene `id` y no sale en
  // `caidos`.
  const entran = dormida ? [...automatas, { ...dormida, id: null, prestada: true }] : automatas
  const bots = entran.map((a, i) => {
    const [x, z] = a.prestada ? DORMIDA : salida(i)
    return {
      // El nivel del taller solo se ve: sus cifras ya vienen hechas.
      i, id: a.id, prestada: !!a.prestada, dormida: !!a.prestada, chasis: a.chasis, nivel: a.nivel ?? 1, nombre: a.nombre, habilidad: a.habilidad?.key ?? null,
      accion: a.habilidad?.nombre ?? 'Construye',
      // El señuelo: hasta dónde atrae, cuánto dura y lo que le queda.
      radio: (a.habilidad?.radio ?? 0) * (a.area ?? 1), senuelo: 0,
      dura: (a.habilidad?.duracion ?? 0) * (a.habilidad?.key === 'atraer' ? a.area ?? 1 : 1),
      // Las mejoras de sus cocheras: cuáles lleva (se ven), la parte del tiro que se lleva un segundo
      // bicho y cuánto más abarca la habilidad.
      mejoras: a.mejoras ?? {}, doble: a.doble ?? 0, area: a.area ?? 1,
      // La barrera: lo larga y ancha que es y a cuánto deja la marcha de quien la cruza.
      largo: (a.habilidad?.largo ?? 0) * (a.area ?? 1), ancho: (a.habilidad?.ancho ?? 0) * (a.area ?? 1),
      freno: a.habilidad?.freno ?? 1,
      max: a.vida, hp: a.vida, dano: a.dano, disparo: a.disparo, cadencia: a.cadencia ?? 0,
      cd: a.recarga, v: a.velocidad,
      // Lo que tira del muro cuando hay varios repartiéndoselo.
      construir: a.construir,
      // El tramo junto al que está quieto, y el imán de la Remachadora: qué tramo y cuánto queda.
      junto: null, iman: 0, imanQueda: 0,
      x, z, y: 0, a: 0, tx: x, tz: z, c: 0, down: false, rev: 0, stun: 0, dash: 0, fire: 0,
      calm: 9, wk: 0, mv: 0, kick: 0, aim: null,
    }
  })
  let bugs = []
  let shells = []
  // Las barreras plantadas. No son tramos del muro: no cuentan para cerrar la celda.
  let barreras = []
  let serie = 0
  const rocas = piedras(semilla).filter((o) => o.r)
  const caminos = crearCaminos()
  const bombas = bombonas(semilla).map((o) => ({ ...o, estallada: false }))
  // Los tramos y los postes que paran ahora; se rehacen cuando alguno asoma o cae.
  let muros = []
  let redondos = []
  let trazado = -1
  function repasa() {
    const clave = segs.reduce((a, s) => a | (s.h >= ASOMA ? 1 << s.i : 0), 0)
    if (clave === trazado) return
    trazado = clave
    muros = segs.filter((s) => s.h >= ASOMA)
    const postes = P.flatMap(([x, z], i) => {
      const asoma = i === 0 || i === P.length - 1 || segs[i - 1].h >= ASOMA || segs[i].h >= ASOMA
      return asoma ? [{ x, z, r: 0.7 }] : []
    })
    redondos = rocas.concat(postes)
    caminos.pon(clave, muros, redondos)
    for (const b of bugs) b.think = 0
  }
  // La horda: tiene un número fijado al empezar y espera fuera de cámara, en una masa que rodea la
  // celda (`masa.js`). Los gigantes esperan en ella como los demás.
  const total = dificultad.horda ?? 0
  const masa = crearMasa({ semilla, total, gigantes: dificultad.gigantes ?? 0 })
  // Los tramos que faltan por cerrar al empezar: cada uno menos el último suelta una oleada.
  const porCerrar = segs.filter((s) => !s.lock).length
  const guardados = porCerrar > 1 ? Math.round(total * RESERVA) : 0
  let reserva = guardados
  let sueltos = total - guardados
  const soltaron = new Set()
  // Los que ya han recibido la orden de salir: sus sitios en la masa, en el orden en que saldrán.
  let saliendo = []
  // El lado por el que carga la horda y cuándo cambia. Su azar, aparte.
  const azarLado = azar(semilla ^ 0x1ad0)
  let lado = null
  let cambia = 0
  let goteo = 0
  // Cuántos salen ahora por segundo, y a cuántos va.
  let ritmo = 0
  let meta = 0
  // Lo que apunta el jugador, el autómata elegido y si lo está llevando. `tiro` es adonde apunta
  // el arma; `fuego`, el gatillo apretado; `pulso`, un clic tan corto que no llega a un paso.
  const mando = {
    x: 4, z: 0, sel: 0, sujeta: false, tiro: { x: 12, z: 0 }, fuego: false, pulso: false,
  }
  // El tirador (`docs/diseno.md` §18): no construye y los bichos no le alcanzan. Sus cifras, `arma`,
  // las manda el servidor. Su azar va aparte: disparar no cambia cómo sale la horda.
  const tirador = arma ? { ...PUESTO, a: 0, calor: 0, bloqueada: false, fire: 0 } : null
  const desvio = azar(semilla ^ 0x7172)
  // El cargado: el que está cruzando y cuándo sale el siguiente. Su azar, también aparte.
  const azarCargado = azar(semilla ^ 0xca59)
  const entre = ([a, b]) => a + azarCargado() * (b - a)
  let cargado = null
  let proximo = entre(CARGADO.primero)

  const prog = () => segs.reduce((a, s) => a + s.h, 0) / segs.length

  // Con una brigada corta el gigante aguanta y pega menos (`motor/muralla.dificultad`).
  const gigante = dificultad.gigante ?? 1

  function bicho(k, x, z) {
    const d = CASTAS[k]
    const hp = d.hp * dificultad.vida_bichos * (k === 2 ? gigante : 1)
    const b = {
      uid: ++serie, k, d, x, z, ox: x, oz: z, wp: null, y: 0, vx: 0, vy: 0, vz: 0, hp, hp0: hp,
      dir: atan2(-z, -x), fz: 0, fly: false, stun: 0, think: 0, bite: R(), ph: R() * 9,
      off: rr(-0.7, 0.7), dead: 0, hurt: 0, slam: 2.5, wind: 0, hitBy: null,
      sp: rr(0.85, 1.15), seg: null, prey: null, cebo: null, slow: 0, rx: 0, rz: 0, run: 0,
      // El muro que ha roído o tumbado, en metros de tramo: vuelve al matarlo.
      botin: 0,
      // El salto que está dando, y lo que le queda para el siguiente intento.
      salta: null, intento: null,
    }
    bugs.push(b)
    return b
  }

  function golpea(b, d, dx = 0, dz = 0, f = 0, up = 7, rafaga = false) {
    if (b.dead) return
    const hielo = b.fz > 0
    if (hielo) {
      d *= 3
      emite('astillas', { x: b.x, y: 1.2 * b.d.s + 0.4, z: b.z, dx, dz, grande: b.k === 2 })
    }
    b.hp -= d
    b.hurt = 0.09
    if (b.k === 2) {
      if (f) {
        b.x += dx * f * 0.16
        b.z += dz * f * 0.16
        // Aquí mismo: el golpe no lo mete en una piedra ni al otro lado del muro.
        choca(b, CUERPOS[b.k], muros, redondos)
        if (hielo) b.fz = 0
      }
    } else if (f && b.vuela) {
      b.x += dx * f * 0.12
      b.z += dz * f * 0.12
      b.stun = 0.4
    } else if (f) {
      // A media altura, el golpe le corta el salto.
      b.salta = null
      b.fly = true
      b.vx = dx * f
      b.vz = dz * f
      b.vy = up * rr(0.8, 1.2)
      b.hitBy = new Set([b])
    }
    if (b.hp <= 0) mata(b, hielo, rafaga, dx, dz)
  }

  function mata(b, hielo, rafaga, dx, dz) {
    b.dead = hielo ? 9 : 0.001
    // Al que muere saltando no se le deja colgado: cae.
    if (b.salta) {
      b.salta = null
      b.fly = true
      b.vx = b.vy = b.vz = 0
    }
    S.muertos++
    // Los que caen por la ráfaga no hacen combo: es cosa de las habilidades.
    if (!rafaga) {
      S.combo++
      S.ct = 1.5
      S.mejor = max(S.mejor, S.combo)
    }
    // `dx`, `dz`: hacia dónde iba el golpe, para el dibujo.
    emite('muerte', { uid: b.uid, x: b.x, y: b.y + b.d.s * 1.2 + 0.3, z: b.z, k: b.k, s: b.d.s, hielo, dx, dz })
    // Helado no estalla.
    if (b.tipo === 'reventon' && !hielo) mechas.push({ x: b.x, z: b.z, t: TIPOS.reventon.mecha })
    levanta(b)
    if (b.k === 2) {
      tiembla(1.6)
      S.lenta = 1
      di('¡Gigante abatido!', 2.4)
    } else if (!rafaga && (S.combo === 4 || S.combo === 8 || S.combo === 14)) {
      S.lenta = 0.45
      tiembla(0.6)
    }
  }

  // El muro (`docs/diseno.md` §18): solo sube matando. Se mide en metros de tramo terminado.
  const falta = (s) => (s.lock ? 0 : (1 - s.h) * s.len)

  /** Los gigantes que aún no han salido. */
  const porSalir = () => masa.gigantes.length

  /**
   * Lo que levanta la muerte de `b`: su parte, según su peso, del muro que nadie lleva encima, más
   * lo que él había roído. El último se lleva todo lo que falta: muro y horda acaban a la vez.
   */
  function levanta(b) {
    if (S.end) return
    let otros = masa.esperan.length * CASTAS[0].peso + porSalir() * CASTAS[2].peso
    let roido = 0
    for (const o of bugs) {
      if (o.dead) continue
      otros += o.d.peso
      roido += o.botin
    }
    const todo = segs.reduce((a, s) => a + falta(s), 0)
    const libre = max(0, todo - roido - b.botin)
    reparte(otros ? b.botin + (libre * b.d.peso) / (otros + b.d.peso) : todo, b)
    b.botin = 0
  }

  /**
   * Adónde va el material ahora, con lo que tira cada tramo: al que atraiga una Remachadora; si no,
   * a los que tengan un autómata quieto al lado, según su `construir`; si no, al más avanzado.
   */
  function destinos() {
    const abiertos = segs.filter((s) => falta(s) > 0)
    const van = new Map()
    const tira = (s, k, bot) => {
      if (!abiertos.includes(s)) return
      const d = van.get(s)
      if (d) d.k += k
      else van.set(s, { k, bot })
    }
    for (const o of bots) if (o.imanQueda > 0) tira(segs[o.iman], o.construir, o)
    if (!van.size) for (const o of bots) if (!o.down && o.junto) tira(o.junto, o.construir, o)
    if (!van.size && abiertos.length) {
      tira(abiertos.reduce((a, s) => (s.h > a.h ? s : a)), 1, null)
    }
    return van
  }

  /** Reparte `obra` entre los destinos; lo que sobra de un tramo al llenarse pasa a otro. */
  function reparte(obra, b) {
    let resto = obra
    for (let vuelta = 0; resto > MIGA && vuelta <= segs.length; vuelta++) {
      const van = destinos()
      let suma = 0
      for (const d of van.values()) suma += d.k
      if (!suma) break
      let sobra = 0
      for (const [s, { k, bot }] of van) {
        const toca = (resto * k) / suma
        const mete = min(toca, falta(s))
        sobra += toca - mete
        s.h += mete / s.len
        if (falta(s) <= MIGA) s.h = 1
        s.flash = max(s.flash, 0.12)
        const [x, z] = bot ? cerca(s, bot.x, bot.z) : [s.mx, s.mz]
        emite('material', { de: [b.x, b.y + b.d.s, b.z], a: [x, s.h * WH, z], seg: s.i, gordo: b.cargado })
      }
      resto = sobra
    }
  }

  /**
   * Por dónde cruza: por la derecha de la celda de arriba abajo, o entrando por la derecha y saliendo
   * por arriba o por abajo, en un sentido o en el otro. Los extremos quedan fuera de lo que ve la
   * cámara. Entre los que pasan lejos de las máquinas, uno al azar; si ninguno, el que más.
   */
  function recorrido() {
    const v = masa.vista
    const borde = (z) => 4 + lerp(v.hwN, v.hwS, clamp((z - v.zN) / (v.zS - v.zN))) + 1.5
    const arriba = v.zN - 1.5
    const abajo = v.zS + 1.5
    const lado = entre([14, 18])
    const codo = (z, fin) => {
      const x = entre([-8, -3])
      return [[borde(z), z], [x, z], [x, fin]]
    }
    const rutas = [[[lado, arriba], [lado, abajo]], codo(entre([-15, -12.5]), arriba), codo(entre([12, 13]), abajo)]
    const opciones = rutas.map((puntos) => {
      if (azarCargado() < 0.5) puntos.reverse()
      const patas = puntos.slice(1).map((q, i) => {
        const a = puntos[i]
        const len = hypot(q[0] - a[0], q[1] - a[1])
        return { a, len, dx: (q[0] - a[0]) / len, dz: (q[1] - a[1]) / len }
      })
      const hueco = min(...bots.flatMap((o) => patas.map((p) => cerca(p, o.x, o.z)[2])))
      return { patas, hueco }
    })
    const valen = opciones.filter((o) => o.hueco >= CARGADO.lejos)
    const u = azarCargado()
    return valen.length ? valen[floor(u * valen.length)].patas
      : opciones.reduce((a, o) => (o.hueco > a.hueco ? o : a)).patas
  }

  /** Lo pone donde le toca según lo que lleva andado. Devuelve si aún no ha acabado. */
  function coloca(c) {
    let resto = c.andado
    const p = c.patas.find((o) => {
      if (resto <= o.len) return true
      resto -= o.len
      return false
    })
    if (!p) return false
    c.x = p.a[0] + p.dx * resto
    c.z = p.a[1] + p.dz * resto
    c.dir = atan2(p.dz, p.dx)
    // Las piedras las salta.
    c.y = rocas.reduce((y, r) => max(y, clamp((r.r + 1.8 - hypot(c.x - r.x, c.z - r.z)) / 1.8) * r.r * 1.6), 0)
    return true
  }

  /** Sale, cruza y, si nadie lo para, se va. Sin tirador no aparece. */
  function cruzaElCargado(dt) {
    if (!tirador) return
    if (!cargado) {
      if (S.end || S.t < proximo) return
      const hp = CARGADO.vida * min(dificultad.vida_bichos, CARGADO.dura)
      cargado = {
        uid: ++serie, cargado: true, barra: true, d: { s: CARGADO.s }, hp, hp0: hp, patas: recorrido(),
        andado: 0, x: 0, y: 0, z: 0, dir: 0, ph: 0, sp: 1, run: 1, stun: 0, wind: 0, bite: 0.8, hurt: 0,
      }
      coloca(cargado)
      emite('cargado')
      return
    }
    cargado.andado += CARGADO.v * dt
    cargado.ph += dt * 17
    cargado.hurt -= dt
    if (coloca(cargado)) return
    cargado.huido = true
    seVa()
  }

  function seVa() {
    cargado = null
    proximo = S.t + entre(CARGADO.cada)
  }

  /** Una bala al cargado. Abatido, sube de golpe un buen trozo de muro. */
  function daAlCargado() {
    const c = cargado
    c.hp -= arma.dano
    c.hurt = 0.09
    if (c.hp > 0) return
    emite('cargadocae', { x: c.x, y: c.y + c.d.s, z: c.z })
    tiembla(0.8)
    S.lenta = 0.45
    const libre = segs.reduce((a, s) => a + falta(s), 0)
      - bugs.reduce((a, b) => a + (b.dead ? 0 : b.botin), 0)
    const largo = segs.reduce((a, s) => a + s.len, 0)
    reparte(min(CARGADO.premio * largo, max(0, libre) / 2), c)
    seVa()
  }

  function estalla(x, z, r, d, f) {
    tiembla(0.7)
    emite('estallido', { x, z, r })
    for (const b of bugs) {
      const q = hypot(b.x - x, b.z - z) || 0.1
      if (q < r + b.d.s) {
        // La barra de vida del gigante distingue así el cañonazo de una bala.
        b.estallidos = (b.estallidos ?? 0) + 1
        golpea(b, d * (1 - (q / r) * 0.4), (b.x - x) / q, (b.z - z) / q, f * (1.2 - (q / r) * 0.5), 9)
      }
    }
  }

  /** La bombona que queda bajo la mira, apuntando a cualquier punto de su cuerpo. */
  function enBombona(x, z) {
    return bombas.find((o) => {
      if (o.estallada) return false
      const a = enPlano(o.x, 0, o.z)
      const b = enPlano(o.x, BOMBONA.alto, o.z)
      const len = hypot(b[0] - a[0], b[1] - a[1])
      const cuerpo = { a, len, dx: (b[0] - a[0]) / len, dz: (b[1] - a[1]) / len }
      return cerca(cuerpo, x, z)[2] <= BOMBONA.blanco
    })
  }

  /** Arrasa a los bichos de alrededor y hiere a las máquinas cercanas. */
  function revientaBombona(o) {
    o.estallada = true
    tiembla(1.4)
    emite('bombona', { x: o.x, z: o.z, r: BOMBONA.radio })
    for (const b of bugs) {
      const q = hypot(b.x - o.x, b.z - o.z) || 0.1
      if (q < BOMBONA.radio + b.d.s) {
        b.estallidos = (b.estallidos ?? 0) + 1
        golpea(b, BOMBONA.dano, (b.x - o.x) / q, (b.z - o.z) / q, 16, 10)
      }
    }
    for (const bot of bots) {
      if (!bot.down && hypot(bot.x - o.x, bot.z - o.z) < BOMBONA.alcance) hiere(bot, BOMBONA.hiere)
    }
  }

  /** La habilidad del autómata elegido, hacia donde se apunta. */
  function habilidad(b = bots[mando.sel]) {
    if (!b || !b.habilidad || S.end || b.down || b.dormida || b.stun > 0 || b.c > 0) return
    let dx = mando.x - b.x
    let dz = mando.z - b.z
    const q = hypot(dx, dz) || 0.1
    dx /= q
    dz /= q
    b.a = atan2(dz, dx)
    if (b.habilidad === 'canonazo' || b.habilidad === 'congelar') {
      const hielo = b.habilidad === 'congelar'
      const L = min(q, ALCANCE[b.habilidad])
      shells.push({
        uid: ++serie, hielo, dano: b.dano, x: b.x, z: b.z, tx: b.x + dx * L, tz: b.z + dz * L,
        r: (hielo ? 4 : 3.3) * b.area,
        cx: b.x, cy: 1.6, cz: b.z, t: 0,
        // El obús vuela más tenso: a su alcance de 20 no puede tardar tanto que ya no haya nadie.
        d: 0.22 + L * (hielo ? 0.025 : 0.018),
      })
      b.kick = 1
      emite('lanza', { x: b.x + dx * 1.8, z: b.z + dz * 1.8, bot: b.i })
    } else if (b.habilidad === 'embestir') {
      b.dash = 0.36
      b.dx = dx
      b.dz = dz
      b.hitS = new Set()
      emite('embiste')
      tiembla(0.25)
    } else if (b.habilidad === 'atraer') {
      const s = segs.filter((o) => !o.lock).map((o) => [o, cerca(o, b.x, b.z)[2]])
        .sort((a, c) => a[1] - c[1])[0]
      if (!s || s[1] > 4.5) {
        di('Sin hueco', 1.2)
        return
      }
      const g = s[0]
      const n = cerca(g, b.x, b.z)
      b.a = atan2(n[1] - b.z, n[0] - b.x)
      // Antes del golpe: lo que caiga con él ya va a su tramo.
      b.iman = g.i
      b.imanQueda = b.dura
      g.flash = 1
      b.stun = 1
      tiembla(0.45)
      emite('remache', { seg: g.i })
      for (const o of bugs) {
        const m = cerca(g, o.x, o.z)
        if (m[2] < 1.8) {
          const l = m[2] || 0.1
          golpea(o, b.dano, (o.x - m[0]) / l, (o.z - m[1]) / l, 11, 8)
        }
      }
    } else if (b.habilidad === 'barrera') {
      // Atravesada a la línea de tiro, con el centro donde se apunta.
      const L = min(q, 12)
      const ux = cos(b.a)
      const uz = sin(b.a)
      const x = b.x + ux * L
      const z = b.z + uz * L
      const o = {
        uid: ++serie, x, z, a: [x + uz * b.largo / 2, z - ux * b.largo / 2], dx: -uz, dz: ux,
        len: b.largo, ancho: b.ancho, freno: b.freno, queda: b.dura,
      }
      barreras.push(o)
      b.kick = 1
      emite('barrera', { x, z, bot: b.i })
    } else if (b.habilidad === 'senuelo') {
      b.senuelo = b.dura
      emite('senuelo', { bot: b.i })
    }
    b.c = b.cd
  }

  function hiere(o, d) {
    if (S.end || o.dormida) return
    o.hp -= d
    o.calm = 0
    emite('herido', { x: o.x, z: o.z })
    if (o.hp <= 0) {
      o.hp = 0
      o.down = true
      o.rev = 0
      o.senuelo = 0
      tiembla(0.6)
      emite('caido', { bot: o.i })
      di(`${o.nombre}: avería`, 2.4)
    }
  }

  /** Da la orden de salir a los de cada `[lado, cuántos]`, mezclados en esa proporción. */
  function ordena(grupos, delante) {
    const orden = grupos
      .flatMap(([de, n]) => masa.desprende(n, de).map((o, i, trozo) => [o, (i + 0.5) / trozo.length]))
      .sort((a, c) => a[1] - c[1])
      .map(([o]) => o)
    saliendo = delante ? orden.concat(saliendo) : saliendo.concat(orden)
    meta = min(SALEN, max(GOTEO, saliendo.length / REPARTE))
  }

  /** Reparte `n`: la mayor parte por el lado cargado y el resto entre los lados `otros`. */
  function reparto(n, otros) {
    const mas = otros.length ? Math.round(n * CARGA.parte) : n
    return [[lado, mas], ...otros.map(
      (de, i) => [de, floor((n - mas) / otros.length) + (i < (n - mas) % otros.length ? 1 : 0)])]
  }

  /** Los lados en los que queda algún hueco. */
  const conHueco = () => Object.keys(LADOS).filter((l) => LADOS[l].some((i) => !segs[i].lock))
  const demas = () => conHueco().filter((l) => l !== lado)

  /**
   * Pasa la carga a otro lado cuando se le acaba el rato, o antes si en el suyo no queda hueco. Los
   * que aún esperaban para salir se reparten de nuevo: si no, el cambio llegaría con la cola.
   */
  function carga() {
    const con = conHueco()
    if (!con.length || (con.includes(lado) && S.t < cambia)) return
    const otros = demas()
    const [a, b] = CARGA.dura
    cambia = S.t + a + azarLado() * (b - a)
    if (!otros.length) return
    lado = otros[floor(azarLado() * otros.length)]
    masa.carga(lado)
    const pendientes = saliendo.length
    masa.devuelve(saliendo)
    saliendo = []
    if (pendientes) ordena(reparto(pendientes, demas()))
  }

  /** Un tramo recién cerrado suelta una oleada contra los huecos que quedan, cada vez mayor. */
  function oleada(seg) {
    const abiertos = segs.filter((s) => !s.lock)
    if (soltaron.has(seg.i) || !abiertos.length) return
    soltaron.add(seg.i)
    // Con un solo hueco sale todo lo guardado: es el momento más fuerte.
    const suma = ((porCerrar - 1) * porCerrar * (2 * porCerrar - 1)) / 6
    const n = abiertos.length === 1 ? reserva
      : min(reserva, Math.round((guardados * soltaron.size ** 2) / suma))
    if (!n) return
    reserva -= n
    // Si con este se ha cerrado el lado cargado, la carga ya va a otro.
    carga()
    ordena(reparto(n, demas()), true)
    emite('oleada', { n })
  }

  /** Si en ese sitio cabe un cuerpo de ese tamaño sin estar metido en una piedra. */
  const libre = (o, bulto) => rocas.every((r) => hypot(o.x - r.x, o.z - r.z) >= r.r + bulto)

  /** El que espera en `o` echa a andar desde donde está. */
  function entra(o, k) {
    masa.saca(o)
    const b = bicho(k, o.x, o.z)
    // Viene de fuera de cámara: ver `TROTE`.
    b.lejos = true
    return b
  }

  /**
   * Sale el primero de la cola con sitio: ni en una piedra ni encima de otro, que lo apartaría de
   * golpe. Si no lo tiene nadie, ni queda relevo en la masa, los que esperan en una piedra se corren.
   */
  function sale(dt) {
    const cabe = (o) => libre(o, CUERPOS[1].bulto)
      && bugs.every((b) => b.dead || hypot(o.x - b.x, o.z - b.z) >= 1)
    let i = saliendo.findIndex(cabe)
    if (i < 0) {
      // Nadie de la cola tiene sitio: sale en su lugar otro de la masa, el más cercano a donde iba,
      // para que salga por el mismo lado.
      const cerca = (o) => Math.abs(o.u - saliendo[0].destino)
      const otro = saliendo.length ? masa.esperan.reduce(
        (m, o) => (o.orden === null && (!m || cerca(o) < cerca(m)) && cabe(o) ? o : m), null) : null
      if (!otro) {
        for (const o of saliendo) if (!libre(o, CUERPOS[1].bulto)) masa.aparta(o, dt)
        return false
      }
      otro.orden = saliendo[0].orden
      otro.destino = saliendo[0].destino
      otro.cerca = true
      saliendo[0].orden = null
      saliendo[0] = otro
      i = 0
    }
    const [o] = saliendo.splice(i, 1)
    const tipo = plaga ? sortea() : null
    if (tipo) viste(entra(o, tipo === 'alado' ? 0 : 1), tipo)
    else entra(o, R() < 0.12 + min(0.2, S.t * 0.004) ? 1 : 0)
    return true
  }

  /** Qué casta nueva le toca al que sale, si le toca alguna. */
  function sortea() {
    let u = azarPlaga()
    for (const [tipo, t] of Object.entries(TIPOS)) {
      u -= t.parte
      if (u >= 0) continue
      if (!t.vivos) return tipo
      const hay = bugs.reduce((a, b) => a + (!b.dead && b.tipo === tipo), 0)
      return hay < t.vivos ? tipo : null
    }
    return null
  }
  function viste(b, tipo) {
    const t = TIPOS[tipo]
    Object.assign(b, { tipo, talla: t.talla, hp: b.hp * t.vida, hp0: b.hp * t.vida })
    if (tipo === 'alado') Object.assign(b, { vuela: true, y: t.vuelo })
    if (tipo === 'reventon') b.sp *= t.paso
    if (tipo === 'escupidor') Object.assign(b, { puesto: rr(...t.lejos), escupe: rr(1, 2.5), carga: 0 })
    return b
  }
  /** Dónde se ve en el plano al que se apunta: el que vuela no está encima de su sombra. */
  function aparente(b) {
    if (b.y < 0.4) return [b.x, b.z]
    return enPlano(b.x, b.y + b.d.s * 1.1, b.z)
  }

  // Los reventones que van a estallar y el ácido en el aire.
  let mechas = []
  let globos = []
  function revienta({ x, z }) {
    const t = TIPOS.reventon
    tiembla(0.5)
    emite('reventon', { x, z, r: t.r })
    for (const o of bugs) {
      const q = hypot(o.x - x, o.z - z) || 0.1
      if (q < t.r + o.d.s) golpea(o, t.dano * (o.k === 2 ? 2 : 1), (o.x - x) / q, (o.z - z) / q, 12, 8)
    }
    for (const o of bots) if (!o.down && hypot(o.x - x, o.z - z) < t.r * 0.85) hiere(o, t.hiere)
  }
  function alado(b, dt, vivos) {
    const t = TIPOS.alado
    // Helado, cae y se rompe.
    if (b.fz > 0) {
      golpea(b, b.hp0)
      return
    }
    let p = null
    let q = Infinity
    for (const o of vivos) {
      const n = hypot(o.x - b.x, o.z - b.z)
      if (n < q) {
        q = n
        p = o
      }
    }
    b.prey = p
    const encima = p && q < 1.5
    b.y = lerp(b.y, encima ? 1.5 : t.vuelo + sin(S.t * 3 + b.ph) * 0.35, min(1, dt * 4))
    if (b.stun > 0) {
      b.stun -= dt
      return
    }
    // Sin nadie en pie, o acabada la partida, se va.
    const gx = p && !S.end ? p.x : b.x * 3
    const gz = p && !S.end ? p.z : b.z * 3
    const l = hypot(gx - b.x, gz - b.z) || 0.1
    if (encima && !S.end) {
      b.bite -= dt
      if (b.bite <= 0) {
        b.bite = 0.9
        hiere(p, t.muerde)
        emite('mordisco')
      }
    } else {
      // De lado a lado, para que no sea un tiro fijo.
      const s = sin(S.t * 2.3 + b.ph) * 0.55
      const v = t.v * dificultad.velocidad_bichos * b.sp * (b.slow > 0 ? 0.45 : 1)
      b.x += ((gx - b.x) / l - ((gz - b.z) / l) * s) * v * dt
      b.z += ((gz - b.z) / l + ((gx - b.x) / l) * s) * v * dt
      b.run = 1
    }
    const a = atan2(gz - b.z, gx - b.x)
    b.dir += atan2(sin(a - b.dir), cos(a - b.dir)) * min(1, dt * 8)
    b.ph += dt * 17
  }
  function escupidor(b, dt) {
    const t = TIPOS.escupidor
    if (b.stun > 0) b.stun -= dt
    if (b.fz > 0 || b.stun > 0) {
      b.carga = 0
      return
    }
    const l = hypot(b.x, b.z) || 1
    if (l > b.puesto) {
      const v = b.d.v * dificultad.velocidad_bichos * b.sp * (b.slow > 0 ? 0.45 : 1)
      b.x -= (b.x / l) * v * dt
      b.z -= (b.z / l) * v * dt
      b.run = 1
      b.dir = atan2(-b.z, -b.x)
      b.ph += dt * 17
      choca(b, CUERPOS[b.k], muros, redondos)
      return
    }
    // En su puesto, mira al tirador y escupe.
    b.dir = atan2(PUESTO.z - b.z, PUESTO.x - b.x)
    b.ph += dt * 1.5
    b.escupe -= dt
    b.carga = b.escupe < t.carga ? 1 - max(0, b.escupe) / t.carga : 0
    if (b.escupe > 0) return
    b.escupe = t.cada
    b.carga = 0
    globos.push({ uid: ++serie, de: [b.x, b.d.s * 2.2, b.z], x: b.x, y: 2, z: b.z, t: 0 })
    emite('escupe', { x: b.x, z: b.z })
  }
  function vuelan(dt) {
    mechas = mechas.filter((o) => {
      o.t -= dt
      if (o.t > 0) return true
      revienta(o)
      return false
    })
    globos = globos.filter((o) => {
      o.t += dt / TIPOS.escupidor.vuelo
      const t = min(1, o.t)
      o.x = lerp(o.de[0], PUESTO.x, t)
      o.z = lerp(o.de[2], PUESTO.z, t)
      o.y = lerp(o.de[1], PUESTO.y, t) + sin(t * PI) * 7
      if (t < 1) return true
      emite('acido', { x: PUESTO.x, y: PUESTO.y, z: PUESTO.z })
      if (tirador && !S.end) {
        tirador.calor = min(1, tirador.calor + TIPOS.escupidor.calor)
        if (tirador.calor >= 1 && !tirador.bloqueada) {
          tirador.bloqueada = true
          emite('recalentada')
        }
      }
      return false
    })
  }

  /** El gigante cuyo punto débil abierto queda bajo (x, z), y el punto. */
  function enElDebil(x, z) {
    let mejor = null
    let q = DEBIL.radio
    for (const b of bugs) {
      const p = !S.end && puntoDebil(b)
      if (!p) continue
      const [px, pz] = enPlano(p.x, p.y, p.z)
      const n = hypot(px - x, pz - z)
      if (n <= q) {
        q = n
        mejor = { b, p }
      }
    }
    return mejor
  }

  /** Una bala en el punto débil: daño entero y, si ya lleva bastante, se le corta el pisotón. */
  function acierta({ b, p }) {
    golpea(b, arma.dano, 0, 0, 0, 0, true)
    b.picado += arma.dano
    emite('debil', { x: p.x, y: p.y, z: p.z })
    if (b.dead || b.picado < DEBIL.corta) return
    b.wind = 0
    b.tambaleo = DEBIL.tambaleo
    b.slam = rr(2.4, 3.2)
    tiembla(0.8)
    emite('tambaleo', { x: b.x, z: b.z })
  }

  /**
   * Una bala: al punto débil, si cae en él, aunque haya otros delante; si no, a la bombona que esté
   * bajo la mira; si no, al que esté más cerca de donde cae, si hay alguno a su alcance.
   */
  function bala() {
    S.disparado = true
    const g = desvio() * PI * 2
    const r = sqrt(desvio()) * DISPERSION
    const x = mando.tiro.x + cos(g) * r
    const z = mando.tiro.z + sin(g) * r
    const debil = enElDebil(x, z)
    if (debil) {
      acierta(debil)
      emite('tiro', { a: [debil.p.x, debil.p.y, debil.p.z], dio: true, debil: true })
      return
    }
    // Manda la mira, sin la dispersión: disparar a un bicho de al lado no la revienta.
    const bombona = enBombona(mando.tiro.x, mando.tiro.z)
    if (bombona) {
      emite('tiro', { a: [bombona.x, BOMBONA.alto / 2, bombona.z], dio: true })
      revientaBombona(bombona)
      return
    }
    let o = null
    let q = arma.radio
    for (const b of bugs) {
      if (b.dead) continue
      const [bx, bz] = aparente(b)
      const n = hypot(bx - x, bz - z) - b.d.s * 0.9
      if (n < q) {
        q = n
        o = b
      }
    }
    if (cargado) {
      const [bx, bz] = aparente(cargado)
      if (hypot(bx - x, bz - z) - cargado.d.s * 0.9 < q) o = cargado
    }
    const a = o ? [o.x, o.y + o.d.s * 1.1, o.z] : [x, 0.1, z]
    if (o && o === cargado) daAlCargado()
    else if (o) {
      const l = hypot(o.x - tirador.x, o.z - tirador.z) || 1
      const dx = (o.x - tirador.x) / l
      const dz = (o.z - tirador.z) / l
      golpea(o, arma.dano * (o.k === 2 ? arma.gigante : 1), dx, dz, 0, 0, true)
      if (o.k < 2) {
        // El que cae sale despedido (el helado se hace añicos); al que aguanta, lo empuja.
        if (o.dead && o.dead < 1) {
          o.fly = true
          o.vx = dx * DESPIDE[o.k]
          o.vz = dz * DESPIDE[o.k]
          o.vy = 6
        } else if (!o.dead && !o.fly && !o.salta && !o.vuela && o.fz <= 0) {
          o.x += dx * 0.35
          o.z += dz * 0.35
          choca(o, CUERPOS[o.k], muros, redondos)
        }
      }
    }
    emite('tiro', { a, dio: !!o })
  }

  /** El arma: dispara en ráfaga con el gatillo apretado, se calienta y, al tope, se bloquea. */
  function dispara(dt) {
    const T = tirador
    const quiere = (mando.fuego || mando.pulso) && !S.end
    mando.pulso = false
    T.a = atan2(mando.tiro.z - T.z, mando.tiro.x - T.x)
    // Sin arrastrar más de un paso de deuda, como los cañones.
    T.fire = max(-dt, T.fire - dt)
    if (T.bloqueada || !quiere) {
      T.calor = max(0, T.calor - arma.enfriado * dt)
      if (T.bloqueada && T.calor <= arma.vuelve) {
        T.bloqueada = false
        emite('armalista')
      }
      return
    }
    while (T.fire <= 0 && !T.bloqueada) {
      T.fire += 1 / arma.cadencia
      T.calor = min(1, T.calor + arma.calor)
      bala()
      if (T.calor >= 1) {
        T.bloqueada = true
        emite('recalentada')
      }
    }
  }

  function llegada(dt) {
    S.next -= dt
    if (S.next <= 0 && sueltos + reserva > 0) {
      // Gastados los sueltos, tira de lo guardado: mientras quede horda no dejan de venir, aunque no
      // se cierre ningún tramo.
      const tanda = total / (OLEADAS[0] + OLEADAS[1] * dificultad.anillo)
      const n = min(sueltos || reserva, max(3, Math.round(tanda * rr(0.75, 1.25))))
      if (sueltos) sueltos -= n
      else reserva -= n
      // Por el lado cargado y por uno de los demás.
      const otros = demas()
      ordena(reparto(n, otros.length ? [otros[floor(R() * otros.length)]] : []))
      S.next = rr(...CADA)
    }
    // Los próximos en salir se adelantan.
    for (let i = 0; i < min(ASOMAN, saliendo.length); i++) saliendo[i].cerca = true
    // Salen en goteo, sin pasar del tope de vivos.
    ritmo += (meta - ritmo) * min(1, dt / SUAVE)
    goteo = min(1, goteo + dt * ritmo)
    if (goteo >= 1 && saliendo.length
      && bugs.reduce((a, b) => a + (b.dead || b.k === 2 ? 0 : 1), 0) < dificultad.tope
      && sale(dt)) goteo--
    // Los gigantes salen repartidos según sale la horda, suba o no el muro: con la última ya están
    // todos.
    const cuantos = dificultad.gigantes
    const [primero, mas] = GIGANTE_SALE
    const umbral = primero + (cuantos > 1 ? (S.gigantes * mas) / (cuantos - 1) : 0)
    const salida = total ? (total - masa.esperan.length) / total : 1
    if (S.gigantes < cuantos && salida >= umbral) {
      const g = masa.gigantes[0]
      if (!libre(g, CUERPOS[2].bulto)) {
        masa.aparta(g, dt)
        return
      }
      S.gigantes++
      entra(g, 2)
      tiembla(1)
      emite('gigante')
      di('¡Viene el gigante!', 2.4)
    }
  }

  function autómata(b, dt, vivos) {
    // Apagada: ni se mueve, ni dispara, ni construye.
    if (b.dormida) return
    b.c = max(0, b.c - dt)
    b.senuelo = max(0, b.senuelo - dt)
    b.imanQueda = max(0, b.imanQueda - dt)
    b.stun = max(0, b.stun - dt)
    b.calm += dt
    b.kick = max(0, b.kick - dt * 5)
    b.wk = 0
    b.junto = null
    let mv = 0
    if (b.down) {
      const h = vivos.find((o) => o !== b && hypot(o.x - b.x, o.z - b.z) < 2.8)
      b.rev = h ? b.rev + dt / 2.2 : max(0, b.rev - dt * 0.3)
      b.reparan = !!h
      if (b.rev >= 1) {
        b.down = false
        b.hp = b.max * 0.55
        b.rev = 0
        emite('enpie', { bot: b.i })
        di(`${b.nombre} en pie`)
      }
      b.mv = 0
      return
    }
    if (b.calm > 4) b.hp = min(b.max, b.hp + dt * 7)
    if (b.i === mando.sel && mando.sujeta && !S.end) {
      b.tx = mando.x
      b.tz = mando.z
    }
    if (b.dash > 0) {
      b.dash -= dt
      b.x += b.dx * 34 * dt
      b.z += b.dz * 34 * dt
      mv = 3
      b.tx = b.x
      b.tz = b.z
      for (const o of bugs) {
        if (b.hitS.has(o) || hypot(o.x - b.x - b.dx, o.z - b.z - b.dz) >= 1.7 * b.area + o.d.s * 0.9) continue
        b.hitS.add(o)
        const s = (o.x - b.x) * -b.dz + (o.z - b.z) * b.dx
        const l = clamp(s * 0.45, -0.7, 0.7)
        golpea(o, o.k === 2 ? b.dano * (62 / 30) : b.dano, b.dx - b.dz * l, b.dz + b.dx * l, rr(15, 21), 9)
        tiembla(0.4)
        if (o.k === 2) b.dash = 0
        emite('choque')
      }
    } else if (b.stun <= 0) {
      // Si le mandan encima de una piedra, se queda al borde.
      for (const o of rocas) {
        const lim = o.r + AUTOMATA.bulto
        const l = hypot(b.tx - o.x, b.tz - o.z)
        if (l < lim) {
          b.tx = o.x + (l ? (b.tx - o.x) / l : 1) * lim
          b.tz = o.z + (l ? (b.tz - o.z) / l : 0) * lim
        }
      }
      const dx = b.tx - b.x
      const dz = b.tz - b.z
      const q = hypot(dx, dz)
      if (q > 0.25) {
        const v = min(b.v, q * 7)
        b.x += (dx / q) * v * dt
        b.z += (dz / q) * v * dt
        const a = atan2(dz, dx)
        b.a += atan2(sin(a - b.a), cos(a - b.a)) * min(1, dt * 13)
        mv = v / b.v
        if (b.habilidad === 'embestir' && v > 4) {
          for (const o of bugs) {
            if (!o.fly && o.k < 2
              && hypot(o.x - b.x - dx / q, o.z - b.z - dz / q) < 1.25 + o.d.s * 0.6) {
              golpea(o, b.dano * 0.3, dx / q, dz / q, 8, 4)
            }
          }
        }
      }
    }
    b.x = clamp(b.x, -10.8, 24)
    b.z = clamp(b.z, -15, 15)
    for (const o of vivos) {
      if (o === b) continue
      const q = hypot(b.x - o.x, b.z - o.z) || 0.1
      if (q < 1.8 && b.dash <= 0) {
        b.x += ((b.x - o.x) / q) * dt * 4
        b.z += ((b.z - o.z) / q) * dt * 4
      }
    }
    // Las piedras paran: se resbala por el lado que lleva a donde va.
    const antes = [b.x, b.z]
    const roca = choca(b, AUTOMATA, [], rocas)
    if (roca && b.dash <= 0 && hypot(b.tx - antes[0], b.tz - antes[1]) > 0.5) {
      const [nx, nz] = roca
      const lado = (b.tz - b.z) * nx - (b.tx - b.x) * nz < 0 ? -1 : 1
      b.x -= nz * lado * b.v * dt * 0.7
      b.z += nx * lado * b.v * dt * 0.7
      choca(b, AUTOMATA, [], rocas)
    }
    // Saltan el muro.
    const w = segs.reduce(
      (m, s) => max(m, (1 - clamp((cerca(s, b.x, b.z)[2] - 0.5) / 1.3)) * (s.h >= ASOMA ? s.h : 0)), 0)
    b.y = lerp(b.y, w * (WH + 0.3) * (mv > 0.2 || w > 0.8 ? 1 : 0), min(1, dt * 14))
    // Parado junto a un tramo, el material de los que caen va a él.
    if (b.stun <= 0 && b.dash <= 0 && mv < 0.5) {
      let q = 3.1
      for (const s of segs) {
        if (s.lock) continue
        const n = cerca(s, b.x, b.z)[2]
        if (n < q) {
          q = n
          b.junto = s
        }
      }
      if (b.junto) {
        b.wk = 1
        const n = cerca(b.junto, b.x, b.z)
        if (mv < 0.1) b.a += sin(atan2(n[1] - b.z, n[0] - b.x) - b.a) * dt * 6
      }
    }
    // El que tiene cañón dispara solo.
    if (b.disparo > 0 && b.cadencia > 0 && b.stun <= 0) {
      // Sin arrastrar más de un paso de deuda: la cadencia sale exacta y sin ráfagas de golpe.
      b.fire = max(-dt, b.fire - dt)
      let o = null
      let q = 10
      for (const e of bugs) {
        if (e.dead || e.fly || e.vuela) continue
        const n = hypot(e.x - b.x, e.z - b.z)
        if (n < q) {
          q = n
          o = e
        }
      }
      if (o) {
        b.aim = atan2(o.z - b.z, o.x - b.x)
        if (b.fire <= 0) {
          b.fire += 1 / b.cadencia
          b.kick = 0.3
          golpea(o, b.disparo, (o.x - b.x) / (q || 1), (o.z - b.z) / (q || 1), 0, 0, true)
          const de = [b.x + cos(b.aim) * 1.75, b.y + 2.17, b.z + sin(b.aim) * 1.75]
          emite('disparo', { de, a: [o.x, o.d.s * 1.1, o.z] })
          if (b.doble) segundoTiro(b, o, de)
        }
      } else b.aim = b.a
    }
    if (b.habilidad === 'congelar') {
      for (const o of bugs) if (hypot(o.x - b.x, o.z - b.z) < 4.6) o.slow = 0.12
    }
    b.mv = mv
  }

  /** Doble disparo: el tiro alcanza además al bicho más pegado al primero. */
  function segundoTiro(b, primero, de) {
    let o = null
    let q = 5
    for (const e of bugs) {
      if (e === primero || e.dead || e.fly || e.vuela) continue
      const n = hypot(e.x - primero.x, e.z - primero.z)
      if (n < q) {
        q = n
        o = e
      }
    }
    if (!o) return
    const l = hypot(o.x - b.x, o.z - b.z) || 1
    golpea(o, b.disparo * b.doble, (o.x - b.x) / l, (o.z - b.z) / l, 0, 0, true)
    emite('disparo', { de: [de[0], de[1] + 0.36, de[2]], a: [o.x, o.d.s * 1.1, o.z] })
  }

  function disparos(dt) {
    shells = shells.filter((s) => {
      s.t += dt / s.d
      const t = min(1, s.t)
      s.cx = lerp(s.x, s.tx, t)
      s.cz = lerp(s.z, s.tz, t)
      s.cy = 1.6 + sin(t * PI) * 3.6 - t * 1.3
      if (t < 1) return true
      if (!s.hielo) estalla(s.cx, s.cz, s.r, s.dano, 15)
      else {
        emite('hielo', { x: s.cx, z: s.cz })
        let n = 0
        for (const b of bugs) {
          if (hypot(b.x - s.cx, b.z - s.cz) < s.r + b.d.s * 0.6) {
            b.fz = b.k === 2 ? 1.9 : 3.6
            b.wind = 0
            n++
          }
        }
        if (n > 3) di(`¡${n} congelados!`, 1.2)
      }
      return false
    })
  }

  function caducan(dt) {
    barreras = barreras.filter((o) => {
      o.queda -= dt
      if (o.queda > 0) return true
      emite('barreracae', { x: o.x, z: o.z, barrera: o })
      return false
    })
  }

  /** A cuánto se queda la marcha de un bicho: 1 si no lo frena ninguna barrera. */
  const freno = (b) => barreras.reduce(
    (f, o) => (cerca(o, b.x, b.z)[2] < o.ancho / 2 + b.d.s * 0.5 ? min(f, o.freno) : f), 1)

  function pisoton(b, vivos) {
    b.slam = rr(2.4, 3.2)
    tiembla(1.2)
    emite('pisoton', { x: b.sx, z: b.sz })
    for (const o of vivos) {
      const n = hypot(o.x - b.sx, o.z - b.sz) || 0.1
      if (n < 4) {
        hiere(o, 42 * gigante)
        o.x += ((o.x - b.sx) / n) * 3
        o.z += ((o.z - b.sz) / n) * 3
        o.tx = o.x
        o.tz = o.z
      }
    }
    for (const s of segs) {
      if (cerca(s, b.sx, b.sz)[2] < 3.2 && s.h > 0.05) {
        const antes = s.h
        s.h = max(0, s.h - 0.24 * gigante)
        b.botin += (antes - s.h) * s.len
        s.lock = false
        emite('tramoroto', { seg: s.i })
      }
    }
  }

  /** Un punto de la celda al otro lado de un hueco. */
  const porDentro = (s) => [s.mx * 0.65, s.mz * 0.65]

  /** Delante de un tramo, por fuera; cada bicho, a su altura. */
  const porFuera = (s, b) => {
    const k = b.off * s.len * 0.4
    const l = CUERPOS[b.k].muro + 0.6
    return [s.mx + s.dx * k + s.dz * l, s.mz + s.dz * k - s.dx * l]
  }

  /** El que va por el aire no salva el muro ni las piedras: rebota. */
  function rebota(b) {
    const n = choca(b, CUERPOS[b.k], muros, redondos)
    if (!n) return
    const v = b.vx * n[0] + b.vz * n[1]
    if (v < 0) {
      b.vx -= n[0] * v * 1.5
      b.vz -= n[1] * v * 1.5
    }
  }

  /** El que toca un tramo a medias empujando contra él: de vez en cuando prueba a saltarlo. */
  function intenta(b, s, dt) {
    const espera = INTENTO[0] + INTENTO[1] * s.h
    b.intento = (b.intento ?? espera) - dt
    if (b.intento > 0) return
    b.intento = espera
    if (R() < FALLA * s.h * s.h) return
    const a = salto(b.x, b.z, CUERPOS[b.k], s, muros, redondos)
    if (!a) return
    b.salta = { s, de: [b.x, b.z], a, t: 0, dur: VUELO[0] + VUELO[1] * s.h, alto: s.h * WH + HOLGURA }
    b.intento = null
    emite('salta', { x: b.x, z: b.z })
  }

  /** Un paso del salto: sube, pasa por encima y cae al otro lado. */
  function vuela(b, dt) {
    const j = b.salta
    const t = min(1, j.t + dt / j.dur)
    const x = lerp(j.de[0], j.a[0], t)
    const z = lerp(j.de[1], j.a[1], t)
    // Si el tramo se cierra antes de que pase, vuelve por donde venía.
    if (j.s.h >= 1 && cruza(j.s, b.x, b.z, x, z)) {
      b.salta = { ...j, de: j.a, a: j.de, t: 1 - j.t }
      return
    }
    j.t = t
    b.dir = atan2(j.a[1] - j.de[1], j.a[0] - j.de[0])
    b.x = b.ox = x
    b.z = b.oz = z
    b.y = sin(t * PI) * j.alto
    b.run = 1
    b.ph += dt * 17
    if (t < 1) return
    b.salta = null
    b.y = 0
    b.stun = 0.25
    b.think = 0
    b.wp = null
    choca(b, CUERPOS[b.k], muros, redondos)
    emite('aterriza', { x: b.x, z: b.z })
  }

  function bichos(dt, vivos) {
    repasa()
    const vacios = segs.filter((s) => s.h < ASOMA)
    const sueltos = segs.filter((s) => !s.lock)
    const senuelos = vivos.filter((o) => o.senuelo > 0 && !o.down)
    const ultimos = !masa.esperan.length && !porSalir()
      && bugs.reduce((a, b) => a + (b.dead ? 0 : 1), 0) <= ULTIMOS
    for (const b of bugs) {
      const d = b.d
      const grande = b.k === 2
      b.hurt -= dt
      b.slow = max(0, b.slow - dt)
      b.run = 0
      if (b.dead) {
        b.dead += dt
        if (b.fly) {
          b.vy -= 30 * dt
          b.x += b.vx * dt
          b.y = max(0, b.y + b.vy * dt)
          b.z += b.vz * dt
          b.rx += dt * 9
          rebota(b)
          if (b.y === 0 && b.vy < 0) b.fly = false
        }
        continue
      }
      if (b.fz > 0) b.fz -= dt
      if (b.fly) {
        b.vy -= 30 * dt
        b.x += b.vx * dt
        b.y += b.vy * dt
        b.z += b.vz * dt
        b.rx += dt * 11
        b.rz += dt * 6
        rebota(b)
        for (const o of bugs) {
          if (!o.vuela && !o.dead && !o.fly && !b.hitBy.has(o) && b.y < 2.4
            && hypot(o.x - b.x, o.z - b.z) < (o.d.s + d.s) * 1.25) {
            b.hitBy.add(o)
            const v = hypot(b.vx, b.vz) || 1
            golpea(o, 16, b.vx / v, b.vz / v, v * 0.75, 6)
            b.vx *= 0.75
            b.vz *= 0.75
            emite('aplasta')
          }
        }
        if (b.y <= 0) {
          b.y = 0
          b.fly = false
          b.stun = 0.7
          b.rx = 0
          b.rz = 0
          emite('aterriza', { x: b.x, z: b.z })
          golpea(b, 8)
        }
        continue
      }
      if (b.salta) {
        vuela(b, dt)
        continue
      }
      if (b.vuela) {
        alado(b, dt, vivos)
        continue
      }
      if (b.tipo === 'escupidor' && !ultimos && !S.end) {
        escupidor(b, dt)
        continue
      }
      // Hacia dónde empuja, si va andando.
      let rumbo = null
      // El señuelo manda sobre lo que el bicho tuviera entre manos; al acabar, vuelve a ello.
      let cebo = null
      let lejos = Infinity
      for (const o of senuelos) {
        const n = hypot(o.x - b.x, o.z - b.z)
        if (!o.down && n < o.radio && n < lejos) {
          lejos = n
          cebo = o
        }
      }
      // Sin él, elige de nuevo al momento.
      if (b.cebo && !cebo) b.think = 0
      b.cebo = cebo
      if (b.stun > 0) b.stun -= dt
      else if (b.fz <= 0) {
        b.think -= dt
        const inn = dentro(b.x, b.z)
        const cuerpo = CUERPOS[b.k]
        const alcance = d.s * 2.1 + 0.7
        const pensado = b.think <= 0
        if (pensado) {
          b.think = rr(0.4, 0.8)
          b.prey = null
          let q = ultimos ? Infinity : inn ? 30 : grande ? 5 : 7
          for (const o of vivos) {
            const n = hypot(o.x - b.x, o.z - b.z)
            if (n < q && (ultimos || inn || !dentro(o.x, o.z) || grande || n < 4)) {
              q = n
              b.prey = o
            }
          }
          // Al que está al otro lado del muro y pide un gran rodeo se le deja; los últimos, solo si
          // no hay por dónde llegar.
          if (b.prey && q > alcance) {
            const anda = caminos.distancia(cuerpo, b.x, b.z, b.prey.x, b.prey.z)
            if (ultimos ? anda === Infinity : anda > q * 2.5 + 6) b.prey = null
          }
          // Con un hueco, al que antes se llega; sin ninguno, al tramo más bajo.
          let coste = Infinity
          b.seg = null
          for (const s of vacios.length ? vacios : sueltos) {
            const [x, z] = vacios.length ? porDentro(s) : porFuera(s, b)
            const n = caminos.distancia(cuerpo, b.x, b.z, x, z) + (vacios.length ? 0 : s.h * 60)
            if (!b.seg || n < coste) {
              coste = n
              b.seg = s
            }
          }
        }
        let gx = 0
        let gz = 0
        let rodea = false
        if (S.end > 0) {
          gx = b.x * 3
          gz = b.z * 3
        } else if (cebo || (b.prey && !b.prey.down)) {
          gx = (cebo ?? b.prey).x
          gz = (cebo ?? b.prey).z
          rodea = true
        } else if (b.seg && !inn) {
          const s = b.seg
          if (s.h < ASOMA) {
            ;[gx, gz] = porDentro(s)
            rodea = true
          } else {
            [gx, gz] = porFuera(s, b)
            // Ya delante, se echa encima a roerlo.
            if (hypot(gx - b.x, gz - b.z) < 2) {
              gx = s.mx + s.dx * b.off * s.len * 0.4
              gz = s.mz + s.dz * b.off * s.len * 0.4
              b.wp = null
            } else rodea = true
          }
        }
        if (!rodea) b.wp = null
        else if (pensado || (b.wp && hypot(b.wp[0] - b.x, b.wp[1] - b.z) < 0.5)) {
          b.wp = caminos.libre(cuerpo, b.x, b.z, gx, gz) ? null
            : caminos.siguiente(cuerpo, b.x, b.z, gx, gz)
        }
        const [hx, hz] = b.wp ?? [gx, gz]
        let dx = hx - b.x
        let dz = hz - b.z
        const q = hypot(dx, dz) || 0.1
        // A quien persigue se mide en línea recta, no hasta el siguiente punto del camino.
        const hasta = hypot(gx - b.x, gz - b.z)
        dx /= q
        dz /= q
        if (S.end) b.run = 1
        else if (grande) {
          b.slam -= dt
          if (b.tambaleo > 0) b.tambaleo -= dt
          else if (b.wind > 0) {
            b.wind -= dt
            if (b.wind <= 0) pisoton(b, vivos)
          } else {
            // Con un señuelo a la vista no hay otro blanco.
            const o = cebo ? [cebo.x, cebo.z, lejos]
              : vivos.map((v) => [v.x, v.z, hypot(v.x - b.x, v.z - b.z)])
                .concat(segs.filter((s) => s.h >= ASOMA).map((s) => {
                  const n = cerca(s, b.x, b.z)
                  return [n[0], n[1], n[2] + 0.5]
                }))
                .sort((p, r) => p[2] - r[2])[0]
            if (b.slam <= 0 && o && o[2] < 6.2) {
              b.wind = b.levanta = DEBIL.levanta
              b.picado = 0
              b.sx = o[0]
              b.sz = o[1]
              b.dir = atan2(o[1] - b.z, o[0] - b.x)
              emite('rugido')
            } else b.run = 1
          }
        } else {
          const p = cebo ?? b.prey
          if (b.tipo === 'reventon' && p && !p.down && hasta < alcance + 0.9) {
            b.hincha = (b.hincha ?? 0) + dt / TIPOS.reventon.hincha
            if (b.hincha >= 1) golpea(b, b.hp + 1)
          } else if (p && !p.down && hasta < alcance + 0.4) {
            b.bite -= dt
            if (b.bite <= 0) {
              b.bite = 0.8
              hiere(p, d.d)
              emite('mordisco')
            }
          } else b.run = 1
        }
        if (b.run) {
          rumbo = [dx, dz]
          // El frío y la barrera no se suman: manda el que más frene.
          const marcha = S.end ? 1 : min(b.slow > 0 ? 0.45 : 1, freno(b))
          if (b.lejos && seVe(masa.vista, b.x, b.z)) b.lejos = false
          const trote = b.lejos ? 1 + TROTE * max(0, masa.vista.aspecto - ASPECTO) : 1
          const v = d.v * dificultad.velocidad_bichos * b.sp * marcha * (ultimos && !S.end ? PRISA : trote)
          b.x += dx * v * dt
          b.z += dz * v * dt
        }
        if (b.wind <= 0 && !(b.tambaleo > 0)) {
          const a = atan2(dz, dx)
          b.dir += atan2(sin(a - b.dir), cos(a - b.dir)) * min(1, dt * 8)
        }
      }
      // No se amontonan.
      for (const o of bugs) {
        if (o === b || o.dead || o.fly || o.salta || o.vuela) continue
        const rx = b.x - o.x
        const rz = b.z - o.z
        const m = (d.s + o.d.s) * 1.15
        const q = rx * rx + rz * rz
        if (q < m * m && q > 0.001) {
          const l = sqrt(q)
          const f = ((m - l) / l) * (grande ? 0.04 : 0.3)
          b.x += rx * f
          b.z += rz * f
        }
      }
      // El muro y las piedras los paran; los tramos sin cerrar que tocan, los roen y prueban a
      // saltarlos.
      b.x = max(b.x, -10.9 + (grande ? 2 : 0))
      choca(b, CUERPOS[b.k], muros, redondos)
      if (b.k < 2 && b.fz <= 0 && b.stun <= 0 && !b.cebo && !S.end) {
        for (const s of muros) {
          if (s.lock) continue
          const n = cerca(s, b.x, b.z)
          if (n[2] > CUERPOS[b.k].muro + 0.1) continue
          const antes = s.h
          s.h = max(0.02, s.h - dt * ROE[b.k] * (s.h < 0.5 ? 2 : 1))
          b.botin += (antes - s.h) * s.len
          if (R() < dt * 4) emite('roe', { x: n[0], z: n[1] })
          // Solo quien quiere pasar al otro lado, no el que va bordeando el muro.
          if (rumbo && s.h < 1 && rumbo[0] * (n[0] - b.x) + rumbo[1] * (n[1] - b.z) > 0.5 * n[2]) {
            intenta(b, s, dt)
          }
          break
        }
      }
      if (b.fz <= 0) b.ph += dt * (b.run ? (grande ? 7 : 17) : 1.5)
    }
    bugs = bugs.filter((b) => !(b.dead > 1.7 || (S.end && hypot(b.x, b.z) > 42)))
  }

  function acaba(ganada) {
    S.end = 0.01
    S.ganada = ganada
    S.duracion = S.t
    mando.sujeta = false
    mando.fuego = false
  }

  /** El autómata elegido va adonde se apunta. */
  function manda() {
    const b = bots[mando.sel]
    if (!b || b.down || b.dormida || S.end) return
    b.tx = mando.x
    b.tz = mando.z
  }

  /** La máquina dormida se enciende, y ya no se apaga. */
  function despierta() {
    const b = bots.find((o) => o.dormida)
    if (!b) return
    b.dormida = false
    emite('despierta', { bot: b.i })
    di(`${b.nombre} se enciende`, 2.6)
    // Si despierta al empezar, el aviso de la plaga espera su turno.
    if (!S.dicho) S.plagaDesde = S.t + 2.6
    tiembla(0.5)
  }

  function paso(dt) {
    S.t += dt
    const vivos = bots.filter((b) => !b.down && !b.dormida)
    if (!S.end) carga()
    // Antes de que salga nadie: el que sale lo hace desde donde está en este paso.
    masa.paso(dt)
    if (!S.end) llegada(dt)
    for (const b of bots) autómata(b, dt, vivos)
    cruzaElCargado(dt)
    if (tirador) dispara(dt)
    disparos(dt)
    caducan(dt)
    bichos(dt, vivos)
    vuelan(dt)
    if (plaga && !S.dicho && S.t > (S.plagaDesde ?? 0.4)) {
      S.dicho = true
      di(plaga.aviso, 3.6)
    }
    // El muro.
    for (const s of segs) {
      // El último hueco lo cierras tú: sin haber disparado nunca, se queda a punto (#975).
      if (!s.lock && s.h >= 1 && !S.end && tirador && !S.disparado && segs.every((q) => q === s || q.lock)) {
        if (S.t > (S.pideTiro ?? 0)) {
          S.pideTiro = S.t + 6
          di('¡Dispara! El último hueco lo cierras tú', 3)
        }
      } else if (!s.lock && s.h >= 1 && !S.end) {
        s.lock = true
        s.h = 1
        s.flash = 1
        tiembla(0.35)
        emite('cerrado', { seg: s.i })
        oleada(s)
        if (segs.filter((q) => !q.lock).length === 1) di('¡Queda un hueco!', 2.5)
      }
      s.flash = max(0, s.flash - dt * 1.6)
    }
    S.ct -= dt
    if (S.ct <= 0) S.combo = 0
    if (!S.end && segs.every((s) => s.lock)) {
      acaba(true)
      S.lenta = 1.2
      tiembla(1)
      emite('ganada')
      di('¡Cerrado!', 3)
    }
    if (!S.end && prog() >= DESPIERTA) despierta()
    if (!S.end && bots.every((b) => b.down || b.dormida)) {
      acaba(false)
      S.causa = 'Os han comido'
      di(S.causa, 3)
    }
    // La partida no puede durar más de lo que admite el servidor.
    if (!S.end && S.t > dificultad.duracion_maxima - 10) {
      acaba(false)
      S.causa = 'Se ha acabado el tiempo'
      di(S.causa, 3)
    }
    if (S.end) S.end += dt
  }

  /** Lo que se le manda al servidor cuando `S.end` deja de ser cero. */
  function resultado() {
    return {
      ganada: S.ganada,
      alturas: segs.map((s) => {
        if (S.ganada || s.lock) return 1
        return Math.round(clamp(s.h, 0, 0.98) * 1000) / 1000
      }),
      duracion: Math.round((S.duracion ?? S.t) * 100) / 100,
      caidos: bots.filter((b) => b.down && !b.prestada).map((b) => b.id),
      // Para medir la dificultad (no cambia nada de la partida): lo cerca que estuvo.
      detalle: {
        muro: Math.round(segs.reduce((a, s) => a + (s.lock ? 1 : clamp(s.h, 0, 1)), 0) / segs.length * 1000) / 1000,
        muertos: S.muertos,
        restan: bugs.reduce((a, b) => a + (b.dead ? 0 : 1), 0) + masa.esperan.length + porSalir(),
        horda: total,
        vida: bots.filter((b) => !b.prestada).map((b) => (b.down ? 0 : Math.round(b.hp / b.max * 100) / 100)),
        rendida: !!S.rendida,
      },
    }
  }

  return {
    S, segs, bots, mando, sucesos, dificultad, tirador, aparente,
    /** Las bombonas de la celda: `{ x, z, estallada }`. */
    bombonas: bombas,
    get globos() { return globos },
    /** El lado por el que carga ahora la horda: `norte`, `este` o `sur`. */
    get carga() { return lado },
    /** El bicho brillante que está cruzando, o `null`. No está en `bugs`. */
    get cargado() { return cargado },
    castas: CASTAS,
    get bugs() { return bugs },
    get shells() { return shells },
    get barreras() { return barreras },
    /** Los que quedan por matar: a la vista, esperando fuera y gigantes por salir. */
    get restan() {
      return bugs.reduce((a, b) => a + (b.dead ? 0 : 1), 0) + masa.esperan.length + porSalir()
    },
    /** Cuántos son (sin gigantes) y cuántos quedan esperando fuera. */
    get horda() { return { total, quedan: masa.esperan.length } },
    /** Los sitios de los que esperan: `{ x, z, gigante }`. */
    get masa() { return masa },
    /** Lo que ve la cámara, para que la masa espere más allá (`geometria.campo`). */
    encuadra: (aspecto, fov) => masa.encuadra(campo(aspecto, fov)),
    paso,
    habilidad,
    manda,
    prog,
    resultado,
    elige: (i) => { if (bots[i] && !bots[i].dormida) mando.sel = i },
    rendirse: () => { if (!S.end) { S.rendida = true; S.causa = 'Te has retirado'; acaba(false) } },
    // Para la escena del principio: unos bichos ya en camino.
    bicho,
    // Para probar las castas: una de la plaga, y un golpe.
    casta: (tipo, x, z) => viste(bicho(tipo === 'alado' ? 0 : 1, x, z), tipo),
    golpea,
  }
}
