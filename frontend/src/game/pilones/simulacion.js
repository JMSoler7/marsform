/**
 * Las reglas de la conquista a pie, sin dibujo (`docs/diseno.md` §21): vas tú a pie, el soldado, y te
 * sigue tu escuadra; hay que encender todos los pilones de alrededor del nido y aguantar sin que
 * caiga ninguno; con el cerco cerrado, queda acabar con los bichos que sigan vivos. El combate es el de la incursión (`../incursion/peloton.js`). Se avanza con
 * `paso(dt)`; lo que hay que enseñar se deja en `sucesos`.
 *
 * `datos` es lo que contesta `conquista/empezar` de una celda de nido: las cifras salen de
 * `catalogo/pilones.json`.
 */
import { azar } from '../muralla/geometria.js'
import { CASTAS, crearPeloton } from '../incursion/peloton.js'
import { creaMapa } from './mapas.js'
import { creaTerreno } from './terreno.js'

const { hypot, cos, sin, min, max, PI, round, floor } = Math

export function crearConquista(datos) {
  const N = datos.dificultad
  const { reglas: G, pilon: PILON, respira: RESPIRA } = datos.reglas
  const M = creaMapa(datos.semilla, N.forma)
  const C = creaTerreno(M)
  const R = azar(datos.semilla ^ 0x3c1)
  const rr = (a, b) => a + R() * (b - a)
  const uno = (l) => l[floor(R() * l.length)]
  const sucesos = []
  const emite = (tipo, o) => sucesos.push({ tipo, ...o })
  const di = (texto, s = 2.2) => emite('di', { texto, s })
  const S = { t: 0, fin: null, muertos: 0, temblor: 0, vienen: [], encendiendo: null, queda: null, causa: '' }
  const mando = { x: 0, z: 0, ax: 0, az: 0, fuego: false, canon: false, salto: false }
  /** `fin`: `'ganas'`, `'caes'` o `'retirada'`. */
  function acaba(fin, causa = '') {
    if (S.fin) return
    S.fin = fin
    S.causa = causa
    emite('fin', { ganada: fin === 'ganas' })
  }
  // Un nido que tarda en cerrarse se enfurece: una partida perdida no se arrastra.
  const tope = N.paciencia
  const rabia = () => 1 + (max(0, S.t - tope) / 40) ** 2

  // Mandas tú, el soldado; de la escolta, el Trípode va el primero.
  const i = max(0, datos.automatas.findIndex((a) => a.chasis === 'raso'))
  const automatas = [datos.automatas[i], ...datos.automatas.filter((_, k) => k !== i)]
  const pilones = M.pilones.map(([x, z], k) => ({
    i: k, x, z, r: 1.5, cosa: true, down: true, carga: 0, base: 0, hp: 0, max: PILON.vida * N.cosa,
    calma: 9, tiro: 0, muerden: 0, muros: 0,
  }))

  const P = crearPeloton({
    automatas, C, R, rr, S, mando, emite,
    reglas: {
      personaje: true, escolta: 3, salida: M.salida, olvido: 0.15,
      acaba: (f) => acaba(f, 'Has caído'),
      dano: (n) => n * N.dano * rabia(),
      cura: { yo: 3.5, otro: 3 },
      cosas: () => pilones.filter((p) => !p.down),
      golpea(p, n) {
        // Con el cerco cerrado, el muro ya es firme: no lo tumban.
        if (p.down || S.fin || nido.cerrado) return
        // Cada muro que sale de un pilón lo protege: encendidos seguidos, aguantan más.
        p.hp -= n * N.dano * rabia() * [1, 0.62, 0.36][p.muros]
        p.calma = 0
        if (p.hp <= 0) cae(p)
      },
      // A por lo suyo, salvo que un autómata le pille de paso.
      elige(b) {
        if (!b.va || b.va.down) return undefined
        return P.todos.find((m) => !m.down && hypot(m.x - b.x, m.z - b.z) < 4) ?? b.va
      },
    },
  })
  const { yo } = P
  const lejos = (a, b) => hypot(a.x - b.x, a.z - b.z)
  const vivos = () => P.bichos.reduce((n, b) => n + (!b.dead), 0)
  const nido = { ...M.nido, aire: 0, oleada: true, patrulla: G.patrulla, cerrado: false, aguanta: 0, sale: 0, despierto: false }
  const punta = (o) => (typeof o === 'number' ? [pilones[o].x, pilones[o].z] : o)
  const muros = M.muros.map(([a, b]) => ({
    a: punta(a), b: punta(b), de: [a, b].filter((o) => typeof o === 'number').map((o) => pilones[o]), h: 0,
  }))
  // Nuestra muralla es maciza: nadie la cruza.
  C.maciza([[M.muralla, -16, M.muralla, 16, 1.1]])
  let trazado = ''
  let avisado = false
  const encendidos = () => pilones.filter((p) => !p.down)

  function cae(p) {
    Object.assign(p, { down: true, carga: PILON.queda, base: PILON.queda, hp: 0 })
    nido.aguanta = 0
    nido.cerrado = false
    S.temblor = 0.6
    emite('apagado', { x: p.x, z: p.z })
    di('¡Pilón apagado!')
  }
  /** Quién le toca: un pilón encendido con sitio alrededor, o vosotros. */
  function objetivo() {
    const l = encendidos().filter((p) => p.muerden < 11)
    return l.length && R() < 0.62 ? uno(l) : null
  }
  function pare(n, extra = {}) {
    const caben = min(round(n), G.tope - vivos())
    for (let k = 0; k < caben; k++) {
      const a = rr(0, PI * 2)
      const casta = extra.blindado || R() < G.gordos ? 1 : 0
      const vida = CASTAS[casta].hp * N.vida * (extra.blindado ? 1.3 : 1)
      P.nace(casta, nido.x + cos(a) * (nido.r + 1.2), nido.z + sin(a) * (nido.r + 1.2), false, vida, {
        va: objetivo(), ...(extra.blindado ? { coraza: 0.45 } : {}), ...extra,
      })
    }
    emite('sale', { x: nido.x, z: nido.z })
  }

  function nidoVive(dt) {
    if (nido.cerrado) return
    if (!nido.despierto) {
      // Duerme hasta que te acercas o empiezas a encender.
      if (S.t < 8 && !P.todos.some((m) => lejos(m, nido) < 19) && !pilones.some((p) => p.carga > 0)) return
      nido.despierto = true
      S.temblor = 0.5
      di('Despiertan')
      pare(8 * N.ritmo)
    }
    // Oleada y calma, por turnos.
    nido.aire += dt
    const oleada = nido.aire % (RESPIRA.sube + RESPIRA.baja) < RESPIRA.sube
    if (oleada !== nido.oleada) {
      nido.oleada = oleada
      if (oleada) emite('oleada')
    }
    const n = encendidos().length
    nido.patrulla -= dt
    if (nido.patrulla <= 0 && n) {
      nido.patrulla = G.patrulla
      const p = encendidos().sort((a, b) => a.hp - b.hp)[0]
      pare(1 + round((n + 1) * 0.6 * N.ritmo), { blindado: true, va: p })
      di('Blindados: a cañonazos', 2.6)
    }
    const furia = n === pilones.length ? 1.25 : 1
    // Cuanto más encerrado, más salen. Y sin encender nada tampoco se está quieto.
    nido.sale += dt * (G.ritmo + G.sube * n + min(1.2, S.t / 90) + max(0, S.t - tope) / 25)
      * furia * N.ritmo * (oleada ? RESPIRA.fuerte : RESPIRA.flojo)
    if (nido.sale >= 5) {
      nido.sale -= 5
      pare(5)
    }
  }

  function mision(dt) {
    if (!avisado && S.t > tope) {
      avisado = true
      S.temblor = 0.8
      di('¡Se enfurecen! Un minuto', 3.4)
    }
    // Sin cerrar, no se alarga más: os echan.
    S.queda = S.t > tope && !nido.cerrado ? tope + 60 - S.t : null
    if (S.queda !== null && S.queda <= 0 && encendidos().length < pilones.length) {
      acaba('caes', 'Os han echado')
      return
    }
    S.encendiendo = null
    for (const p of pilones) p.muerden = 0
    for (const b of P.bichos) if (b.va) b.va.muerden++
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
        p.carga = max(p.base, p.carga - dt / 14)
        continue
      }
      // El zumbido los atrae.
      if (!p.carga) pare(4 * N.ritmo, { va: null })
      S.encendiendo = p
      p.carga = min(1, p.carga + dt / G.tarda)
      // Las sumas de decimales no dan un 1 exacto.
      if (p.carga < 1 - 1e-6) continue
      Object.assign(p, { down: false, carga: 1, hp: p.max, calma: 9 })
      emite('encendido', { x: p.x, z: p.z })
      const n = encendidos().length
      const faltan = pilones.length - n
      di(faltan ? `Encendido: ${faltan === 1 ? 'falta 1' : `faltan ${faltan}`}` : '¡Que no caiga ninguno!', 2.4)
      // El nido contesta.
      if (faltan) pare((4 + n * 2) * N.ritmo, { va: p })
    }
    if (nido.cerrado) {
      limpia(dt)
      return
    }
    nidoVive(dt)
    // Los tramos entre dos encendidos suben; si se apaga uno, caen.
    for (const m of muros) m.h = max(0, min(1, m.h + (m.de.every((p) => !p.down) ? dt / 1.5 : -dt * 2)))
    const enPie = muros.filter((m) => m.h > 0.5)
    for (const p of pilones) p.muros = min(2, enPie.reduce((n, m) => n + m.de.includes(p), 0))
    const clave = enPie.map((m) => muros.indexOf(m)).join()
    if (clave !== trazado) {
      trazado = clave
      C.amuralla(enPie.map((m) => [...m.a, ...m.b]))
    }
    if (encendidos().length < pilones.length) return
    nido.aguanta += dt
    if (nido.aguanta < G.aguanta) return
    nido.cerrado = true
    emite('cerrado', { x: nido.x, z: nido.z })
    // Lo cercado ya es colonia: los vuestros que se hayan quedado fuera entran, y a los bichos de
    // fuera los fríe el muro. Queda acabar con los de dentro.
    const cerco = [[M.muralla, -13], ...pilones.map((p) => [p.x, p.z]), [M.muralla, 13]]
    const dentro = (o, margen = 0) => {
      let si = false
      for (let i = 0, j = cerco.length - 1; i < cerco.length; j = i++) {
        const [ax, az] = cerco[i]
        const [bx, bz] = cerco[j]
        if ((az > o.z) !== (bz > o.z) && o.x < ((bx - ax) * (o.z - az)) / (bz - az) + ax) si = !si
      }
      if (!si || !margen) return si
      // Ni pegado al muro de luz.
      return cerco.every(([ax, az], i) => {
        const [bx, bz] = cerco[(i + 1) % cerco.length]
        const t = max(0, min(1, ((o.x - ax) * (bx - ax) + (o.z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)))
        return i === cerco.length - 1 || hypot(o.x - ax - (bx - ax) * t, o.z - az - (bz - az) * t) > margen
      })
    }
    for (const m of P.todos) {
      if (dentro(m, 2)) continue
      // Hacia el nido, que queda dentro, lo justo.
      const l = hypot(nido.x - m.x, nido.z - m.z) || 1
      for (let k = 0; k < 80 && !dentro(m, 2); k++) {
        m.x += ((nido.x - m.x) / l) * 0.5
        m.z += ((nido.z - m.z) / l) * 0.5
      }
      emite('impulso', { x: m.x, z: m.z })
    }
    for (const b of P.bichos) {
      b.va = null
      if (!b.dead && !dentro(b)) P.hiere(b, 1e6, 0, 0)
    }
    if (vivos()) di('Encerrado: acaba con los que quedan', 3)
    else {
      di('Encerrado', 2.4)
      acaba('ganas')
    }
  }

  /**
   * Con el cerco cerrado: se gana al caer el último bicho. Todos van a por vosotros, y si alguno se
   * queda donde no se le alcanza, a los `LIMPIA` segundos los que queden huyen: no se alarga.
   */
  const LIMPIA = 50
  function limpia(dt) {
    nido.limpia = (nido.limpia ?? 0) + dt
    S.quedan = vivos()
    for (const b of P.bichos) b.va = null
    if (S.quedan && nido.limpia < LIMPIA) return
    for (const b of P.bichos) if (!b.dead) P.hiere(b, 1e6, 0, 0)
    di('Celda limpia', 2.4)
    acaba('ganas')
  }

  /** Lo que hacen los bichos con los muros y los pilones, ya movidos. */
  function reparte() {
    for (const b of P.bichos) {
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
        b.va = encendidos().sort((u, v) => lejos(u, b) - lejos(v, b))[0] ?? null
      }
      b.px = b.x
      b.pz = b.z
      if (b.va) for (const p of pilones) if (!p.down && p !== b.va && lejos(p, b) < p.r + b.d.r + 0.7) b.va = p
      if ((b.uid + floor(S.t * 60)) % 45) continue
      // De cuando en cuando se lo piensa: si no hay sitio o no se llega, a otra cosa.
      if (b.va && (b.va.down || (b.va.muerden > 14 && lejos(b, b.va) > 5))) b.va = null
      if (!b.va) {
        if (R() < 0.12) b.va = objetivo()
        if (C.llega(b.x, b.z, yo.x, yo.z)) continue
      } else if (C.llega(b.x, b.z, b.va.x, b.va.z)) continue
      b.va = encendidos().filter((p) => C.llega(b.x, b.z, p.x, p.z)).sort((u, v) => lejos(u, b) - lejos(v, b))[0] ?? null
    }
  }

  function paso(dt) {
    S.temblor = max(0, S.temblor - dt * 1.4)
    if (!S.fin) {
      S.t += dt
      P.mueve(dt)
      if (!S.fin) mision(dt)
    }
    P.remata(dt)
    if (!S.fin) reparte()
  }

  di('Enciende un pilón', 3)

  return {
    S, M, G, PILON, canon: C, nido, pilones, muros, yo, escolta: P.escolta, mando, sucesos, paso,
    get bichos() { return P.bichos },
    get proyectiles() { return P.proyectiles },
    ordenes: P.ordenes,
    // A quien esté elegido o, sin nadie, a todos.
    elegido: null,
    manda(x, z, k = this.elegido ?? undefined) { P.manda(x, z, k) },
    rendirse() { acaba('retirada') },
    /** Lo que se le manda al servidor. */
    resultado() {
      return {
        ganada: S.fin === 'ganas',
        pilones: encendidos().length,
        duracion: S.t,
        caidos: P.escolta.filter((m) => m.down).map((m) => m.id),
        // Para medir la dificultad: lo cerca que estuvo. El primero de `vida` eres tú.
        detalle: {
          fin: S.fin, causa: S.causa, muertos: S.muertos, vivos: vivos(), total: pilones.length,
          vida: P.todos.map((m) => (m.down ? 0 : Math.round(m.hp / m.max * 100) / 100)),
        },
      }
    },
  }
}
