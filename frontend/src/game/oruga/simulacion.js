/**
 * Las reglas de la oruga, sin dibujo (`docs/diseno.md` §21). Dos fases: la **travesía**, en la que
 * cruza el campo hasta nuestra muralla, y el **asedio**, en el que se planta delante y levanta otra
 * más afuera. **Matar levanta el muro**: la horda del asedio tiene un número, cada bicho muerto,
 * lo mate quien lo mate, sube un trozo, y el último cierra el último hueco. Si la destruyen o caes
 * tú, se pierde. Las torres de la muralla vieja empiezan apagadas, y cada recambio enciende una. Quien manda es el soldado; las máquinas van de escolta. El
 * combate es el de la incursión (`../incursion/peloton.js`). Se avanza con `paso(dt)`; lo que hay
 * que enseñar se deja en `sucesos`.
 *
 * `datos` es lo que contesta `conquista/empezar` de una celda de oruga: las cifras salen de
 * `catalogo/oruga.json`.
 */
import { azar } from '../muralla/geometria.js'
import { ALZA, CASTAS, crearPeloton } from '../incursion/peloton.js'
import { creaTerreno } from '../pilones/terreno.js'
import { creaMapa } from './mapa.js'

const { hypot, cos, sin, min, max, PI, atan2, round, floor } = Math

// Lo que vale la muerte del gigante, en bichos.
const PESO_GIGANTE = 20
// El orden en que las encienden los recambios: primero la del centro.
const ENCIENDE = [1, 0, 2]
// Cuando quedan tan pocos, vienen directos a por la oruga y más deprisa.
const ULTIMOS = 10
const PRISA = 1.5

export function crearConquista(datos) {
  const N = datos.dificultad
  const { reglas: G, descarga: DESCARGA } = datos.reglas
  const M = creaMapa(datos.semilla, N.tramos, N.recorrido)
  const C = creaTerreno(M)
  const R = azar(datos.semilla ^ 0x3c1)
  const rr = (a, b) => a + R() * (b - a)
  const sucesos = []
  const emite = (tipo, o) => sucesos.push({ tipo, ...o })
  const di = (texto, s = 2.2) => emite('di', { texto, s })
  /**
   * `obra`, los tramos levantados; `sube`, lo que le queda de verse subir. `parte`, de 0 a 1, lo
   * hecho de la fase. `ultimos`, si ya solo quedan unos pocos por matar. `descarga`, lo que le
   * falta para volver; `descargas`, cuántas se han lanzado; `mordida`, si ya la han mordido.
   */
  const S = {
    t: 0, fin: null, muertos: 0, temblor: 0, vienen: [], causa: '', fase: 'viaje', parte: 0, obra: 0,
    sube: 0, ultimos: false, descarga: 0, descargas: 0, mordida: false,
  }
  const mando = { x: 0, z: 0, ax: 0, az: 0, fuego: false, canon: false, salto: false }
  /** `fin`: `'ganas'`, `'caes'` o `'retirada'`. */
  function acaba(fin, causa = '') {
    if (S.fin) return
    S.fin = fin
    S.causa = causa
    emite('fin', { ganada: fin === 'ganas' })
  }

  const largos = [0]
  M.ruta.slice(1).forEach(([x, z], i) => largos.push(largos[i] + hypot(x - M.ruta[i][0], z - M.ruta[i][1])))
  const total = largos.at(-1)
  /** El punto de la ruta a `s`, y hacia dónde va. */
  const en = (s) => {
    let i = 1
    while (i < largos.length - 1 && largos[i] < s) i++
    const [a, b] = [M.ruta[i - 1], M.ruta[i]]
    const t = max(0, min(1, (s - largos[i - 1]) / (largos[i] - largos[i - 1])))
    return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, a: atan2(b[1] - a[1], b[0] - a[0]) }
  }
  const oruga = {
    ...en(0), s: 0, cosa: true, down: false, r: 2.5, hp: G.vida * N.cosa, max: G.vida * N.cosa,
    calma: 9, muerden: 0,
  }

  // Mandas tú, el soldado; de la escolta, el Trípode va el primero.
  const i = max(0, datos.automatas.findIndex((a) => a.chasis === 'raso'))
  const automatas = [datos.automatas[i], ...datos.automatas.filter((_, k) => k !== i)]
  const P = crearPeloton({
    automatas, C, R, rr, S, mando, emite,
    reglas: {
      personaje: true, arma: datos.tirador, escolta: 3, salida: M.salida, olvido: 0.15, rodea: true,
      acaba: (f) => acaba(f, 'Has caído'),
      dano: (n) => n * N.dano,
      cura: { yo: 3.5, otro: 3 },
      cosas: () => (oruga.down ? [] : [oruga]),
      alMorir: (b) => levanta(b),
      velocidad: () => (S.ultimos && !S.fin ? PRISA : 1),
      golpea(o, n) {
        if (o.down || S.fin) return
        o.hp -= n * N.dano
        o.calma = 0
        S.mordida = true
        if (o.hp <= 0) cae()
      },
      // A por la oruga, salvo que un autómata le pille de paso.
      elige(b) {
        if (!b.va || b.va.down) return undefined
        return P.todos.find((m) => !m.down && hypot(m.x - b.x, m.z - b.z) < 4) ?? b.va
      },
    },
  })
  const { yo } = P
  const lejos = (a, b) => hypot(a.x - b.x, a.z - b.z)
  const vivos = () => P.bichos.reduce((n, b) => n + (!b.dead && !b.dormido), 0)
  function nace(k, x, z, { va = null, dormido = false, vida = 1, ...extra } = {}) {
    return P.nace(k, x, z, dormido, CASTAS[k].hp * N.vida * vida, { va, ...extra })
  }

  const madrigueras = M.madrigueras.map(([x, z, n], k) => ({ i: k, x, z, n: round(n * N.ritmo), viva: true }))
  for (const o of madrigueras) {
    for (let k = 0; k < o.n; k++) nace(k % 7 === 3 ? 1 : 0, o.x + rr(-3, 3), o.z + rr(-3, 3), { dormido: true, casa: o })
  }
  const recambios = M.recambios.map(([x, z], k) => ({ i: k, x, z, hay: true }))
  const torres = [-15, 0, 15].map((z) => ({ x: M.muralla, z, tiro: 0, encendida: false }))
  const vieja = [M.muralla, -44, M.muralla, 44, 1.1]
  C.maciza([vieja])
  /**
   * Los tramos en el orden en que suben: de la muralla vieja hacia fuera, por los dos lados a la vez.
   * El campo de delante queda abierto hasta el final, y lo último que se cierra es la punta.
   */
  const tramos = Array.from({ length: N.tramos }, (_, k) => {
    const j = k % 2 ? N.tramos - 1 - (k >> 1) : k >> 1
    return { a: M.arco[j], b: M.arco[j + 1], h: 0 }
  })
  let relevo = 4
  let lado = 0
  let gigante = false
  let puestos = 0
  /**
   * La horda del asedio, que se fija al plantarse: `horda`, los que vienen de fuera; `reserva`, los
   * que aún no se han anunciado. `peso` es lo que suman todos (con los que ya estaban en el campo y
   * el gigante) y `hecho`, lo que suman los muertos.
   */
  let horda = 0
  let reserva = 0
  let peso = 0
  let hecho = 0

  /** Un bicho muerto sube su trozo de muro; con el último, está entero. */
  function levanta(b) {
    if (S.fase !== 'asedio' || S.fin) return
    hecho += b.k === 2 ? PESO_GIGANTE : 1
    S.obra = (N.tramos * hecho) / peso
    S.parte = hecho / peso
    S.sube = 0.4
    tramos.forEach((o, k) => { o.h = max(0, min(1, S.obra - k)) })
    while (puestos < floor(S.obra)) {
      puestos++
      C.maciza([vieja, ...tramos.slice(0, puestos).map((o) => [...o.a, ...o.b, 0.8])])
      const o = tramos[puestos - 1]
      emite('tramo', { x: (o.a[0] + o.b[0]) / 2, z: (o.a[1] + o.b[1]) / 2 })
      if (puestos === N.tramos - 2) di('¡Faltan los dos últimos!')
    }
    if (hecho >= peso) acaba('ganas')
  }

  /** Llega a la muralla: se cuenta la horda, y lo que quedaba por el campo viene a por ella. */
  function planta() {
    S.fase = 'asedio'
    S.parte = 0
    S.vienen = []
    relevo = 2.5
    for (const o of madrigueras) o.viva = false
    const quedan = P.bichos.filter((b) => !b.dead)
    for (const b of quedan) {
      if (!b.dormido) continue
      b.dormido = false
      b.stun = rr(0.05, 0.4)
      b.alza = ALZA
      b.va = oruga
    }
    horda = reserva = round(G.horda * N.ritmo)
    peso = quedan.length + horda + (N.gigante ? PESO_GIGANTE : 0)
    emite('planta', { x: oruga.x, z: oruga.z })
    di('¡Asedio!', 3.6)
  }

  function cae() {
    oruga.down = true
    S.temblor = 1
    emite('caida', { x: oruga.x, z: oruga.z })
    emite('estallido', { x: oruga.x, z: oruga.z, r: 7 })
    acaba('caes', S.fase === 'viaje' ? 'La oruga no ha llegado' : 'Han destrozado la oruga')
  }

  /** La descarga: le quita de encima lo que la muerde. La lanza el jugador. */
  function descarga() {
    if (S.fin || S.descarga > 0) return false
    S.descarga = DESCARGA.cada
    S.descargas++
    S.temblor = 0.7
    emite('pulso', { x: oruga.x, z: oruga.z })
    for (const b of [...P.bichos]) {
      const d = lejos(b, oruga)
      if (b.dead || d > DESCARGA.r) continue
      b.dormido = false
      P.hiere(b, DESCARGA.dano * N.vida, ((b.x - oruga.x) / (d || 1)) * 3, ((b.z - oruga.z) / (d || 1)) * 3)
    }
    return true
  }

  /** Un sitio en el campo de fuera, a la vista del minimapa pero no de la cámara. */
  function fuera(a0, a1, q = 27) {
    for (let k = 0; k < 60; k++) {
      const a = rr(a0, a1)
      const p = { x: oruga.x + cos(a) * (q + rr(-3, 3)), z: oruga.z + sin(a) * (q + rr(-3, 3)) }
      if (C.pared(p.x, p.z).d < -2 && p.x > M.muralla + 6 && hypot(p.x - M.muralla, p.z) > M.radio + 3) return p
    }
    return { x: 25, z: rr(-15, 15) }
  }
  /**
   * Una horda que se anuncia con una flecha y empieza a salir de `o` al cabo de `falta` segundos.
   * No sale de golpe: gotea durante `dura` segundos, lo que tarda en llegar la siguiente, para que
   * el campo no se quede vacío entre una y otra (#952).
   */
  function oleada(o, n, { va = oruga, falta = 2.5, gordos = 0.1, tope = Infinity, dura = 5 } = {}) {
    const cuantos = min(tope, max(1, round(n * N.ritmo)))
    S.vienen.push({ x: o.x, z: o.z, n: cuantos, va, falta, gordos, cada: dura / cuantos, gota: 0, fuera: false })
    emite('oleada')
    return cuantos
  }
  function salen(dt) {
    for (const v of S.vienen) {
      v.falta -= dt
      if (v.falta > 0) continue
      if (!v.fuera) {
        v.fuera = true
        emite('sale', { x: v.x, z: v.z })
      }
      // Los que no caben esperan su turno: la horda tiene un número.
      v.gota += dt
      while (v.n > 0 && v.gota >= v.cada && vivos() < 120) {
        v.gota -= v.cada
        v.n--
        nace(R() < v.gordos ? 1 : 0, v.x + rr(-3.5, 3.5), v.z + rr(-3.5, 3.5), { va: v.va })
      }
      // Con el campo lleno no se acumulan para salir luego todos a la vez.
      v.gota = min(v.gota, v.cada * 3)
    }
    S.vienen = S.vienen.filter((v) => v.n > 0)
  }

  function viaje(dt) {
    oruga.s = min(total, oruga.s + G.anda * (oruga.calma < 0.6 ? 0.45 : 1) * dt)
    Object.assign(oruga, en(oruga.s))
    S.parte = oruga.s / total
    if (relevo <= 0) {
      relevo = 7 - S.parte * 2
      for (let k = 0; k < 2; k++) oleada(fuera(k * PI, (k + 1) * PI, 24), 12 + S.parte * 10, { dura: relevo - 1 })
    }
    if (oruga.s >= total) planta()
  }

  function asedio(dt) {
    S.sube = max(0, S.sube - dt)
    for (const o of torres) {
      if (!o.encendida) continue
      o.tiro -= dt
      if (o.tiro > 0) continue
      let b = null
      for (const x of P.bichos) if (!x.dead && lejos(x, o) < 21 && (!b || lejos(x, o) < lejos(b, o))) b = x
      o.tiro = b ? 0.7 : 0.25
      if (!b) continue
      emite('descarga', { de: [o.x, 5.6, o.z], a: [b.x, b.d.s * 1.5, b.z] })
      P.hiere(b, 11 * N.vida, 0.6, 0)
    }
    // Lo que ya ha salido de la horda marca el ritmo y cuándo llega el gigante.
    const salida = 1 - reserva / horda
    if (relevo <= 0 && reserva > 0) {
      // Cada oleada por un lado, y al final por todos.
      relevo = 4.6 - salida * 1.4
      lado = (lado + 1) % 3
      const [a0, a1] = [[-1.4, -0.5], [0.5, 1.4], [-0.45, 0.45]][lado]
      reserva -= oleada(fuera(a0, a1), 21 + salida * 12, { gordos: 0.1 + salida * 0.12, tope: reserva, dura: relevo })
      if (salida > 0.7 && reserva > 0) reserva -= oleada(fuera(-1.4, 1.4), 13, { va: null, tope: reserva, dura: relevo })
    }
    if (N.gigante && !gigante && salida > 0.45) {
      gigante = true
      const p = fuera(-0.6, 0.6)
      nace(2, p.x, p.z, { va: oruga, vida: 0.9 })
      emite('gigante')
      di('¡Un gigante va a por la oruga!')
    }
    S.ultimos = !reserva && !S.vienen.length && (!N.gigante || gigante)
      && P.bichos.reduce((n, b) => n + !b.dead, 0) <= ULTIMOS
  }

  function mision(dt) {
    oruga.calma += dt
    S.descarga = max(0, S.descarga - dt)
    // Quien la acompaña la repara, si nadie la muerde.
    if (oruga.calma > 1.5 && !yo.down && lejos(yo, oruga) < 9) oruga.hp = min(oruga.max, oruga.hp + oruga.max * G.repara * dt)
    oruga.muerden = P.bichos.reduce((n, b) => n + (b.va === oruga && lejos(b, oruga) < 8), 0)
    for (const o of recambios) {
      if (!o.hay || lejos(yo, o) > 2.8) continue
      o.hay = false
      oruga.hp = min(oruga.max, oruga.hp + oruga.max * G.recambio)
      emite('recambio', { x: o.x, z: o.z })
      const torre = ENCIENDE.map((i) => torres[i]).find((t) => !t.encendida)
      if (!torre) continue
      torre.encendida = true
      emite('torre', { x: torre.x, z: torre.z })
      di('Recambio: torre encendida')
    }
    for (const o of madrigueras) {
      if (o.viva && lejos(o, oruga) < 17) {
        // El ruido de la oruga las despierta, y van a por ella.
        o.viva = false
        const dentro = P.bichos.filter((b) => b.casa === o && b.dormido)
        for (const b of dentro) b.va = oruga
        if (dentro.length) di('¡La oruga los ha despertado!')
        P.despierta(o.x, o.z, 7)
      } else if (o.viva && !P.bichos.some((b) => b.casa === o && !b.dead)) {
        o.viva = false
        di('Madriguera limpia')
      }
    }
    relevo -= dt
    if (S.fase === 'viaje') viaje(dt)
    else asedio(dt)
  }

  /** A por qué va cada uno, ya movidos. */
  function reparte() {
    for (const b of P.bichos) {
      // Los últimos no se entretienen.
      if (S.ultimos) {
        b.va = oruga
        continue
      }
      if ((b.uid + floor(S.t * 60)) % 45 || b.dormido) continue
      // Con la oruga rodeada, los que sobran van a por vosotros; y al revés.
      if (b.va && b.k !== 2 && oruga.muerden > 20 && lejos(b, oruga) > 7) b.va = null
      else if (!b.va && R() < 0.15) b.va = oruga.muerden < 16 ? oruga : null
      const meta = b.va ?? yo
      // Se ha quedado al otro lado del muro: lo que tenga a mano.
      if (!C.llega(b.x, b.z, meta.x, meta.z)) b.va = b.va ? null : oruga
    }
  }

  function paso(dt) {
    S.temblor = max(0, S.temblor - dt * 1.4)
    if (!S.fin) {
      S.t += dt
      P.mueve(dt)
      if (!S.fin) salen(dt)
      if (!S.fin) mision(dt)
    }
    P.remata(dt)
    if (!S.fin) reparte()
  }

  di('Escolta', 3)

  return {
    S, M, G, DESCARGA, canon: C, oruga, madrigueras, recambios, torres, tramos, en, total, yo,
    escolta: P.escolta, mando, sucesos, paso, descarga,
    get bichos() { return P.bichos },
    hiere: P.hiere,
    get proyectiles() { return P.proyectiles },
    ordenes: P.ordenes,
    lanza: P.lanza,
    // A quien esté elegido o, sin nadie, a todos.
    elegido: null,
    manda(x, z, k = this.elegido ?? undefined) { P.manda(x, z, k) },
    rendirse() { acaba('retirada') },
    /** Lo que se le manda al servidor. */
    resultado() {
      return {
        ganada: S.fin === 'ganas',
        tramos: floor(S.obra),
        duracion: S.t,
        caidos: P.escolta.filter((m) => m.down).map((m) => m.id),
        // Para medir la dificultad: lo cerca que estuvo. El primero de `vida` eres tú.
        detalle: {
          fin: S.fin, causa: S.causa, fase: S.fase, muertos: S.muertos, vivos: vivos(),
          obra: Math.round(S.obra * 100) / 100, descargas: S.descargas,
          oruga: Math.round(max(0, oruga.hp) / oruga.max * 100) / 100,
          vida: P.todos.map((m) => (m.down ? 0 : Math.round(m.hp / m.max * 100) / 100)),
        },
      }
    },
  }
}
