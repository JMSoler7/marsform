/**
 * PROTOTIPO. Conquistar andando: encerrar un nido con pilones, o traer la oruga y protegerla mientras
 * levanta el muro. El combate es el de la incursión (`../incursion/peloton.js`). Sin dibujo.
 */
import { azar } from '../muralla/geometria.js'
import { CASTAS, crearPeloton } from '../incursion/peloton.js'
import { SITIOS } from './mapas.js'
import { creaTerreno } from './terreno.js'

const { hypot, cos, sin, min, max, PI, atan2, round, floor } = Math
/** `ritmo`, cuántos vienen; `vida` y `dano`, lo que aguantan y muerden; `cosa`, lo que aguantan los pilones y la oruga. */
export const NIVELES = {
  facil: { ritmo: 0.9, vida: 1.25, dano: 0.3, cosa: 1.9 },
  normal: { ritmo: 1.1, vida: 1.45, dano: 0.5, cosa: 1.5 },
  dificil: { ritmo: 1.25, vida: 1.65, dano: 0.65, cosa: 1.25 },
}
/** `queda`, la carga que conserva al apagarse: volver a encenderlo cuesta la mitad. */
export const PILON = { cerca: 5, vida: 300, alcance: 8, queda: 0.5 }
/** El nido respira: `sube` segundos de oleada y `baja` de calma, y cuánto suelta en cada una. */
export const RESPIRA = { sube: 11, baja: 8, fuerte: 1.5, flojo: 0.25 }
/** La descarga de la oruga: la lanza el jugador y le quita de encima lo que la muerde. */
export const DESCARGA = { cada: 20, r: 9.5, dano: 75 }
export const ORUGA = { vida: 1050, anda: 1.9, tramo: 5, tramos: 10, para: 0.7 }

export function crearConquista({ sitio, nivel = 'normal', semilla, automatas }) {
  const D = SITIOS[sitio]
  const N = NIVELES[nivel]
  const M = D.crea(semilla)
  const C = creaTerreno(M)
  const R = azar(semilla ^ 0x3c1)
  const rr = (a, b) => a + R() * (b - a)
  const uno = (l) => l[floor(R() * l.length)]
  const sucesos = []
  const emite = (tipo, o) => sucesos.push({ tipo, ...o })
  const di = (texto, s = 2.2) => emite('di', { texto, s })
  const S = { t: 0, fin: null, muertos: 0, temblor: 0, vienen: [], parte: 0, elegido: null, causa: '' }
  const mando = { x: 0, z: 0, ax: 0, az: 0, fuego: false, canon: false, salto: false }
  function acaba(fin, causa = '') {
    if (S.fin) return
    S.fin = fin
    S.causa = causa
    emite('fin', { ganada: fin === 'ganas' })
  }
  // Un nido que tarda en cerrarse se enfurece: una partida perdida no se arrastra.
  const tope = (M.nidos?.length > 1 ? 200 : 150) + (nivel === 'facil' ? 60 : 0)
  const rabia = () => (D.modo === 'nido' ? 1 + (max(0, S.t - tope) / 40) ** 2 : 1)
  const modo = {}
  const cosas = []
  const P = crearPeloton({
    automatas, C, R, rr, S, mando, emite,
    reglas: {
      escolta: 3, salida: M.salida,
      acaba: (f) => acaba(f, 'Tu Trípode ha caído'),
      dano: (n) => n * N.dano * rabia(), cura: { yo: 3.5, otro: 3 },
      cosas: () => cosas.filter((o) => !o.down),
      golpea(o, n) {
        if (o.down || S.fin) return
        // Cada muro que sale de un pilón lo protege: encendidos seguidos, aguantan más.
        o.hp -= n * N.dano * rabia() * [1, 0.62, 0.36][o.muros ?? 0]
        o.calma = 0
        if (o.hp <= 0) modo.cae(o)
      },
      // A por lo suyo, salvo que un autómata le pille de paso.
      elige(b) {
        if (!b.va || b.va.down) return undefined
        if (b.jefe) return b.va
        return P.todos.find((m) => !m.down && hypot(m.x - b.x, m.z - b.z) < 4) ?? b.va
      },
      alMorir: (b) => modo.muere?.(b),
    },
  })
  const { yo } = P
  const lejos = (a, b) => hypot(a.x - b.x, a.z - b.z)
  const vivos = () => P.bichos.reduce((n, b) => n + (!b.dead && !b.dormido), 0)
  function nace(k, x, z, { va = null, dormido = false, vida = 1, ...extra } = {}) {
    return P.nace(k, x, z, dormido, CASTAS[k].hp * N.vida * vida, { va, ...extra })
  }
  /** Una horda que se anuncia con una flecha y sale de `o` al cabo de `falta` segundos. */
  function viene(o, n, { va = null, falta = 3, gordos = 0.1, tope = 100 } = {}) {
    S.vienen.push({ x: o.x, z: o.z, n: max(1, round(n * N.ritmo)), va, falta, gordos, tope })
    emite('oleada')
  }
  function salen(dt) {
    for (const v of S.vienen) {
      v.falta -= dt
      if (v.falta > 0) continue
      const n = min(v.n, v.tope - vivos())
      for (let i = 0; i < n; i++) nace(R() < v.gordos ? 1 : 0, v.x + rr(-3.5, 3.5), v.z + rr(-3.5, 3.5), { va: v.va })
      emite('sale', { x: v.x, z: v.z })
    }
    S.vienen = S.vienen.filter((v) => v.falta > 0)
  }

  if (D.modo === 'nido') ponNido()
  else ponOruga()

  // ---------- los nidos ----------
  function ponNido() {
    const G = D.reglas
    const pilones = M.pilones.map(([x, z], i) => ({
      i, x, z, r: 1.5, cosa: true, down: true, carga: 0, hp: 0, max: PILON.vida * N.cosa, calma: 9, tiro: 0, muerden: 0, nido: null,
    }))
    cosas.push(...pilones)
    const nidos = M.nidos.map((o) => ({ ...o, aire: 0, oleada: true, patrulla: G.patrulla, pilones: o.pilones.map((i) => pilones[i]), cerrado: false, aguanta: 0, sale: 0, despierto: false }))
    for (const o of nidos) for (const p of o.pilones) p.nido = o
    const punta = (o) => (typeof o === 'number' ? [pilones[o].x, pilones[o].z] : o)
    const muros = M.muros.map(([a, b]) => ({
      a: punta(a), b: punta(b), de: [a, b].filter((o) => typeof o === 'number').map((o) => pilones[o]), h: 0,
    }))
    let trazado = ''
    let jefe = null
    Object.assign(modo, { pilones, muros, nidos })
    Object.assign(S, { encendiendo: null, jefe: null })
    const encendidos = (o) => o.pilones.filter((p) => !p.down)

    modo.cae = (p) => {
      Object.assign(p, { down: true, carga: PILON.queda, base: PILON.queda, hp: 0 })
      p.nido.aguanta = 0
      S.temblor = 0.6
      emite('apagado', { x: p.x, z: p.z })
      di(p.nido.cerrado ? '¡El nido se ha vuelto a abrir!' : '¡Pilón apagado!')
      p.nido.cerrado = false
    }
    modo.muere = (b) => {
      if (b !== jefe) return
      S.temblor = 1.2
      emite('estallido', { x: b.x, z: b.z, r: 8 })
    }
    /** Quién le toca: un pilón encendido de su nido con sitio alrededor, o vosotros. */
    function objetivo(o) {
      const l = encendidos(o).filter((p) => p.muerden < 11)
      return l.length && R() < 0.62 ? uno(l) : null
    }
    function pare(o, n, extra = {}) {
      const caben = min(n, G.tope - vivos())
      for (let i = 0; i < caben; i++) {
        const a = rr(0, PI * 2)
        const gordo = extra.blindado || R() < G.gordos
        nace(gordo ? 1 : 0, o.x + cos(a) * (o.r + 1.2), o.z + sin(a) * (o.r + 1.2), {
          va: objetivo(o), nido: o, ...(extra.blindado ? { coraza: 0.45, vida: 1.3 } : {}), ...extra,
        })
      }
      emite('sale', { x: o.x, z: o.z })
    }
    function nidoVive(o, dt) {
      if (o.cerrado || S.fin) return
      if (!o.despierto) {
        // Duerme hasta que te acercas o empiezas a encender.
        if ((S.t < 8 || nidos.length > 1) && !P.todos.some((m) => lejos(m, o) < 19) && !o.pilones.some((p) => p.carga > 0)) return
        o.despierto = true
        S.temblor = 0.5
        di('El nido despierta')
        pare(o, 8 * N.ritmo)
      }
      // Oleada y calma, por turnos.
      o.aire += dt
      const oleada = o.aire % (RESPIRA.sube + RESPIRA.baja) < RESPIRA.sube
      if (oleada !== o.oleada) {
        o.oleada = oleada
        if (oleada) emite('oleada')
      }
      const n = encendidos(o).length
      if (G.patrulla) {
        o.patrulla -= dt
        if (o.patrulla <= 0 && n) {
          o.patrulla = G.patrulla
          const p = encendidos(o).sort((a, b) => a.hp - b.hp)[0]
          pare(o, 1 + round((n + 1) * 0.6 * N.ritmo), { blindado: true, va: p })
          di('Blindados: a cañonazos', 2.6)
        }
      }
      const furia = n === o.pilones.length ? 1.25 : 1
      // Cuanto más encerrado, más salen. Y sin encender nada tampoco se está quieto.
      o.sale += dt * (G.ritmo * (nidos.some((x) => x.cerrado) ? 1.2 : 1) + G.sube * n + min(1.2, S.t / 90) + max(0, S.t - tope) / 25) * furia * N.ritmo * (oleada ? RESPIRA.fuerte : RESPIRA.flojo)
      if (o.sale >= 5) {
        o.sale -= 5
        pare(o, 5)
      }
    }
    let avisado = false
    modo.paso = (dt) => {
      if (!avisado && S.t > tope) {
        avisado = true
        S.temblor = 0.8
        di('¡El nido se enfurece! Un minuto para cerrarlo', 3.4)
      }
      // Sin cerrar, no se alarga más: os echan. Con el gigante fuera ya no hay reloj.
      S.queda = S.t > tope && !nidos.every((o) => o.cerrado) ? tope + 60 - S.t : null
      const aguantando = nidos.some((o) => !o.cerrado && encendidos(o).length === o.pilones.length)
      if (S.queda !== null && S.queda <= 0 && !aguantando) {
        acaba('caes', 'El nido os ha echado')
        return
      }
      S.encendiendo = null
      for (const p of pilones) p.muerden = 0
      for (const b of P.bichos) if (b.va?.cosa) b.va.muerden++
      for (const p of pilones) {
        p.calma += dt
        if (!p.down) {
          // Encendido suelta una descarga de vez en cuando: ayuda, pero no se defiende solo.
          p.tiro -= dt
          if (p.tiro <= 0) {
            let b = null
            for (const o of P.bichos) if (!o.dead && lejos(o, p) < PILON.alcance && (!b || lejos(o, p) < lejos(b, p))) b = o
            p.tiro = b ? 1 : 0.2
            if (b) {
              emite('descarga', { de: [p.x, 5, p.z], a: [b.x, b.d.s * 1.5, b.z] })
              P.hiere(b, 12 * N.vida, (b.x - p.x) / 9, (b.z - p.z) / 9)
            }
          }
          // Y repara a quien lo guarda; caído, lo levanta sin que tengas que ir.
          for (const m of P.todos) {
            if (lejos(m, p) > 6) continue
            if (m.down) {
              m.rev += dt * 0.35
              if (m.rev > 1.9) Object.assign(m, { down: false, hp: m.max * 0.5, rev: 0 })
            } else if (!m.yo) m.hp = min(m.max, m.hp + m.max * 0.05 * dt)
          }
          if (p.calma > 3 && P.todos.some((m) => !m.down && lejos(m, p) < 7)) p.hp = min(p.max, p.hp + 16 * dt)
          continue
        }
        if (S.encendiendo || yo.down || lejos(yo, p) > PILON.cerca) {
          p.carga = max(p.base ?? 0, p.carga - dt / 14)
          continue
        }
        if (!p.carga) {
          // El zumbido los atrae.
          P.despierta(p.x, p.z, 22)
          pare(p.nido, 4 * N.ritmo, { va: null })
        }
        S.encendiendo = p
        p.carga = min(1, p.carga + dt / G.tarda)
        if (p.carga < 1) continue
        Object.assign(p, { down: false, hp: p.max, calma: 9 })
        emite('encendido', { x: p.x, z: p.z })
        const n = encendidos(p.nido).length
        const faltan = p.nido.pilones.length - n
        di(faltan ? `Encendido: ${faltan === 1 ? 'falta 1' : `faltan ${faltan}`}` : G.aguanta ? '¡Que no caiga ninguno!' : 'Nido cerrado', 2.4)
        // El nido contesta.
        if (faltan) pare(p.nido, (4 + n * 2) * N.ritmo, { va: p })
      }
      for (const o of nidos) {
        nidoVive(o, dt)
        if (o.cerrado || encendidos(o).length < o.pilones.length) continue
        o.aguanta += dt
        if (o.aguanta < G.aguanta) continue
        o.cerrado = true
        emite('cerrado', { x: o.x, z: o.z })
      }
      // Los tramos entre dos encendidos suben; si se apaga uno, caen.
      for (const m of muros) m.h = max(0, min(1, m.h + (m.de.every((p) => !p.down) ? dt / 1.5 : -dt * 2)))
      const enPie = muros.filter((m) => m.h > 0.5)
      for (const p of pilones) p.muros = min(2, enPie.reduce((n, m) => n + m.de.includes(p), 0))
      const clave = enPie.map((m) => muros.indexOf(m)).join()
      if (clave !== trazado) {
        trazado = clave
        C.amuralla(enPie.map((m) => [...m.a, ...m.b]))
      }
      const luz = pilones.filter((p) => !p.down).length
      S.parte = (luz + pilones.reduce((a, p) => a + (p.down ? p.carga : 0), 0)) / pilones.length
      if (!nidos.every((o) => o.cerrado)) return
      if (!G.jefe) {
        acaba('ganas')
        return
      }
      if (!jefe) {
        const x = 3
        const z = 0
        for (const m of P.todos) {
          const q = lejos(m, { x, z })
          if (q < 6) { m.x = x + ((m.x - x) / (q || 1)) * 6; m.z = z + ((m.z - z) / (q || 1)) * 6; C.encierra(m, 1) }
        }
        jefe = nace(2, x, z, { vida: 3.2, jefe: true, escala: 1.55, va: uno(pilones) })
        jefe.sale = 1.6
        S.jefe = jefe
        S.temblor = 1.2
        emite('gigante')
        emite('derrumbado', { x, z })
        di('¡Va a por los pilones! Túmbalo', 3.2)
      } else if (jefe.dead || jefe.hp <= 0) acaba('ganas')
    }
    modo.tras = () => {
      if (jefe && !jefe.dead) {
        // Va de pilón en pilón: al más cercano que siga encendido.
        if (!jefe.va || jefe.va.down) jefe.va = pilones.filter((p) => !p.down).sort((a, b) => lejos(a, jefe) - lejos(b, jefe))[0] ?? null
      }
      if (jefe?.dead && nidos.every((o) => o.cerrado)) acaba('ganas')
      for (const b of P.bichos) {
        if (b.k === 2) continue
        const muro = b.px !== undefined && C.cruza(b.px, b.pz, b.x, b.z)
        if (muro) {
          // Se desliza por su lado del muro, sin cruzarlo.
          const [ax, az, bx, bz] = muro
          const l = hypot(bx - ax, bz - az)
          const [ux, uz] = [(bx - ax) / l, (bz - az) / l]
          const lado = (b.px - ax) * -uz + (b.pz - az) * ux < 0 ? -1 : 1
          const t = max(0.5, min(l - 0.5, (b.x - ax) * ux + (b.z - az) * uz))
          b.x = ax + ux * t - uz * lado * 0.45
          b.z = az + uz * t + ux * lado * 0.45
          // Topa con el muro: roe el pilón que tenga más cerca.
          b.va = pilones.filter((o) => !o.down).sort((u, v) => lejos(u, b) - lejos(v, b))[0] ?? null
        }
        b.px = b.x
        b.pz = b.z
        if (b.va) for (const p of pilones) if (!p.down && p !== b.va && lejos(p, b) < p.r + b.d.r + 0.7) b.va = p
        if ((b.uid + floor(S.t * 60)) % 45) continue
        // De cuando en cuando se lo piensa: si no hay sitio o no se llega, a otra cosa.
        if (b.va && (b.va.down || (b.va.muerden > 14 && lejos(b, b.va) > 5))) b.va = null
        if (!b.va) {
          if (R() < 0.12 && b.nido) b.va = objetivo(b.nido)
          if (C.llega(b.x, b.z, yo.x, yo.z)) continue
        } else if (C.llega(b.x, b.z, b.va.x, b.va.z)) continue
        b.va = pilones.filter((o) => !o.down && C.llega(b.x, b.z, o.x, o.z)).sort((u, v) => lejos(u, b) - lejos(v, b))[0] ?? null
      }
    }
    di('Enciende un pilón', 3)
  }

  // ---------- la oruga ----------
  function ponOruga() {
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
      ...en(0), s: 0, cosa: true, down: false, r: 2.5, hp: ORUGA.vida * N.cosa, max: ORUGA.vida * N.cosa, calma: 9, muerden: 0,
    }
    cosas.push(oruga)
    const madrigueras = M.madrigueras.map(([x, z, n], i) => ({ i, x, z, n: round(n * N.ritmo), viva: true }))
    for (const o of madrigueras) {
      for (let i = 0; i < o.n; i++) nace(i % 7 === 3 ? 1 : 0, o.x + rr(-3, 3), o.z + rr(-3, 3), { dormido: true, casa: o })
    }
    const recambios = M.recambios.map(([x, z], i) => ({ i, x, z, hay: true }))
    const torres = [-15, 0, 15].map((z) => ({ x: M.muralla, z, tiro: 0 }))
    const vieja = [M.muralla, -44, M.muralla, 44, 1.1]
    C.maciza([vieja])
    let relevo = 4
    let lado = 0
    let gigante = false
    S.descarga = 0
    /** Le quita de encima lo que la muerde. */
    modo.descarga = () => {
      if (S.fin || S.descarga > 0 || oruga.down) return false
      S.descarga = DESCARGA.cada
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
    Object.assign(modo, { oruga, madrigueras, recambios, torres, en, total })
    // `obra`, tramos levantados: los pares por un extremo y los impares por el otro, hasta juntarse en la oruga.
    Object.assign(S, { fase: 'viaje', obra: 0, parada: false })
    /** Los tramos en el orden en que suben: de los extremos del arco hacia la oruga. */
    const tramos = Array.from({ length: ORUGA.tramos }, (_, k) => {
      const i = k % 2 ? ORUGA.tramos - 1 - (k >> 1) : k >> 1
      return { a: M.arco[i], b: M.arco[i + 1], h: 0 }
    })
    modo.tramos = tramos
    modo.cae = () => {
      oruga.down = true
      S.temblor = 1
      emite('caida', { x: oruga.x, z: oruga.z })
      emite('estallido', { x: oruga.x, z: oruga.z, r: 7 })
      acaba('caes', S.fase === 'viaje' ? 'La oruga no ha llegado' : 'Han destrozado la oruga')
    }
    /** Un sitio en el campo de fuera, a la vista del minimapa pero no de la cámara. */
    function fuera(o, a0, a1, q = 27) {
      for (let i = 0; i < 60; i++) {
        const a = rr(a0, a1)
        const p = { x: o.x + cos(a) * (q + rr(-3, 3)), z: o.z + sin(a) * (q + rr(-3, 3)) }
        if (C.pared(p.x, p.z).d < -2 && p.x > M.muralla + 6 && hypot(p.x - M.muralla, p.z) > M.radio + 3) return p
      }
      return { x: 25, z: rr(-15, 15) }
    }
    const va = () => (oruga.muerden < 16 && R() < 0.78 ? oruga : null)
    function horda(o, n, extra) {
      viene(o, n, { va: oruga, tope: 120, ...extra })
    }
    modo.paso = (dt) => {
      oruga.calma += dt
      S.descarga = max(0, S.descarga - dt)
      // Quien la acompaña la repara, si nadie la muerde.
      if (oruga.calma > 1.5 && !yo.down && lejos(yo, oruga) < 9) oruga.hp = min(oruga.max, oruga.hp + oruga.max * 0.008 * dt)
      oruga.muerden = P.bichos.reduce((n, b) => n + (b.va === oruga && lejos(b, oruga) < 8), 0)
      for (const o of recambios) {
        if (!o.hay || lejos(yo, o) > 2.8) continue
        o.hay = false
        oruga.hp = min(oruga.max, oruga.hp + oruga.max * 0.22)
        emite('recambio', { x: o.x, z: o.z })
        di('Recambio: oruga reparada')
      }
      for (const o of madrigueras) {
        if (o.viva && lejos(o, oruga) < 17) {
          // El ruido de la oruga las despierta, y van a por ella.
          o.viva = false
          for (const b of P.bichos) if (b.casa === o && b.dormido) b.va = oruga
          if (P.bichos.some((b) => b.casa === o && b.dormido)) di('¡La oruga los ha despertado!')
          P.despierta(o.x, o.z, 7)
        } else if (o.viva && !P.bichos.some((b) => b.casa === o && !b.dead)) {
          o.viva = false
          di('Madriguera limpia')
        }
      }
      relevo -= dt
      if (S.fase === 'viaje') {
        oruga.s = min(total, oruga.s + ORUGA.anda * (oruga.calma < 0.6 ? 0.45 : 1) * dt)
        Object.assign(oruga, en(oruga.s))
        S.parte = oruga.s / total
        if (relevo <= 0) {
          relevo = 7 - S.parte * 2
          for (let i = 0; i < 2; i++) horda(fuera(oruga, i * PI, (i + 1) * PI, 24), 12 + S.parte * 10, { gordos: 0.1, falta: 2.5 })
        }
        if (oruga.s < total) return
        S.fase = 'asedio'
        S.vienen = []
        relevo = 2.5
        emite('planta', { x: oruga.x, z: oruga.z })
        di('¡Asedio! Protégela hasta cerrar el muro', 3.6)
        return
      }
      // Con los dientes encima no puede construir.
      S.parada = oruga.calma < ORUGA.para
      if (!S.parada) S.obra = min(ORUGA.tramos, S.obra + dt / ORUGA.tramo)
      const puestos = floor(S.obra)
      if (puestos !== modo.puestos) {
        modo.puestos = puestos
        C.maciza([vieja, ...tramos.slice(0, puestos).map((o) => [...o.a, ...o.b, 0.8])])
        if (puestos) {
          const o = tramos[puestos - 1]
          emite('tramo', { x: (o.a[0] + o.b[0]) / 2, z: (o.a[1] + o.b[1]) / 2 })
          if (puestos === ORUGA.tramos - 2) di('¡Faltan los dos últimos!')
        }
      }
      tramos.forEach((o, i) => { o.h = max(0, min(1, S.obra - i)) })
      S.parte = S.obra / ORUGA.tramos
      for (const o of torres) {
        o.tiro -= dt
        if (o.tiro > 0) continue
        let b = null
        for (const x of P.bichos) if (!x.dead && lejos(x, o) < 21 && (!b || lejos(x, o) < lejos(b, o))) b = x
        o.tiro = b ? 0.7 : 0.25
        if (!b) continue
        emite('descarga', { de: [o.x, 5.6, o.z], a: [b.x, b.d.s * 1.5, b.z], bala: true })
        P.hiere(b, 11 * N.vida, 0.6, 0)
      }
      if (relevo <= 0) {
        // Cada oleada por un lado, y al final por todos.
        relevo = 4.6 - S.parte * 1.4
        lado = (lado + 1) % 3
        const [a0, a1] = [[-1.4, -0.5], [0.5, 1.4], [-0.45, 0.45]][lado]
        horda(fuera(oruga, a0, a1), 21 + S.parte * 12, { gordos: 0.1 + S.parte * 0.12, falta: 2.5 })
        if (S.parte > 0.7) horda(fuera(oruga, -1.4, 1.4), 13, { va: null, falta: 2.5 })
      }
      if (!gigante && S.parte > 0.45 && nivel !== 'facil') {
        gigante = true
        const p = fuera(oruga, -0.6, 0.6)
        nace(2, p.x, p.z, { va: oruga, vida: 0.9 })
        emite('gigante')
        di('¡Un gigante va a por la oruga!')
      }
      if (S.obra >= ORUGA.tramos) acaba('ganas')
    }
    modo.tras = () => {
      for (const b of P.bichos) {
        if ((b.uid + floor(S.t * 60)) % 45 || b.dormido) continue
        // Con la oruga rodeada, los que sobran van a por vosotros; y al revés.
        if (b.va && b.k !== 2 && oruga.muerden > 20 && lejos(b, oruga) > 7) b.va = null
        else if (!b.va && R() < 0.15) b.va = va()
        const meta = b.va ?? yo
        // Se ha quedado al otro lado del muro: lo que tenga a mano.
        if (!C.llega(b.x, b.z, meta.x, meta.z)) b.va = b.va ? null : oruga
      }
    }
    di('Hasta la muralla', 3)
  }

  function paso(dt) {
    S.temblor = max(0, S.temblor - dt * 1.4)
    if (!S.fin) {
      S.t += dt
      P.mueve(dt)
      if (!S.fin) salen(dt)
      if (!S.fin) modo.paso(dt)
    }
    P.remata(dt)
    if (!S.fin) modo.tras?.(dt)
  }

  return {
    S, D, M, sitio, canon: C, modo, yo, escolta: P.escolta, mando, sucesos, paso,
    get bichos() { return P.bichos },
    get proyectiles() { return P.proyectiles },
    // La marca de cada orden la pinta la escena, con el color de quien la tiene.
    orden: null,
    ordenes: P.ordenes,
    /** A quien esté elegido (`S.elegido`) o, sin nadie, a todos. */
    manda: (x, z, i = S.elegido ?? undefined) => P.manda(x, z, i),
    resultado: () => ({ fin: S.fin, duracion: S.t }),
  }
}
