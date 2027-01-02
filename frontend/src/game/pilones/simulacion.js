/**
 * Las reglas de la conquista a pie, sin dibujo (`docs/diseno.md` §21): vas tú a pie, el soldado, y te
 * sigue tu escuadra; hay que encender todos los pilones de alrededor del nido y aguantar sin que
 * caiga ninguno; cada pilón trae un contraataque al encenderse y, con el cerco cerrado, sale la reina: se gana al matarla. El combate es el de la incursión (`../incursion/peloton.js`). Se avanza con
 * `paso(dt)`; lo que hay que enseñar se deja en `sucesos`.
 *
 * `datos` es lo que contesta `conquista/empezar` de una celda de nido: las cifras salen de
 * `catalogo/pilones.json`.
 */
import { azar } from '../muralla/geometria.js'
import { CASTAS, crearPeloton } from '../incursion/peloton.js'
import { creaMapa } from './mapas.js'
import { creaTerreno } from './terreno.js'

const { hypot, cos, sin, min, max, PI, round, floor, sqrt } = Math

/** La reina, con la dificultad en normal: `N.vida` sube su vida y `N.dano`, su ácido. */
const REINA = {
  vida: 2200, radio: 3.3, anda: 3.4, pisoton: 40, acido: 46, cada: 4.2,
  // La coraza deja pasar poco; estrellada, los sacos quedan al aire.
  cerrada: 0.15, abierta: 2.2, aturdida: 4.5,
  // La embestida: avisa, fija el rumbo al final del aviso y corre hasta algo más allá de ti.
  amago: 1.1, fija: 0.35, corre: 19, pasa: 8,
  // Los charcos que deja el ácido: cuánto duran y lo que queman cada segundo.
  charco: 22, quema: 22,
}

const CARTEL = {
  blindados: 'Blindados', tunel: '¡Un túnel bajo los pies!', estampida: '¡Estampida!', gigante: '¡Un gigante!',
}
// Los turnos de la reina: nunca más de dos sin embestir.
const BAILES = [
  ['embiste', 'escupe', 'embiste', 'pare'], ['embiste', 'pare', 'embiste', 'escupe'],
  ['escupe', 'embiste', 'pare', 'embiste'], ['embiste', 'embiste', 'escupe', 'pare'],
  ['pare', 'embiste', 'escupe', 'embiste'],
]

/** Los contraataques de esta celda, barajados (#971). El gigante nunca es el primero. */
export function barajaContra(R) {
  const l = ['blindados', 'tunel', 'estampida', 'gigante', 'tunel']
  for (let i = l.length - 1; i > 0; i--) {
    const j = floor(R() * (i + 1))
    ;[l[i], l[j]] = [l[j], l[i]]
  }
  if (l[0] === 'gigante') l.push(l.shift())
  return l
}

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
  const S = { t: 0, fin: null, muertos: 0, temblor: 0, vienen: [], encendiendo: null, queda: null, causa: '', golpes: 0, cartel: null, reina: null, amago: null }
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
  const rabia = () => (S.cerrado ? 1 : 1 + (max(0, S.t - tope) / 40) ** 2)

  // Mandas tú, el soldado; de la escolta, el Trípode va el primero.
  const i = max(0, datos.automatas.findIndex((a) => a.chasis === 'raso'))
  const automatas = [datos.automatas[i], ...datos.automatas.filter((_, k) => k !== i)]
  const pilones = M.pilones.map(([x, z], k) => ({
    i: k, x, z, r: 1.5, cosa: true, down: true, carga: 0, base: 0, hp: 0, max: PILON.vida * N.cosa,
    calma: 9, tiro: 0, muerden: 0, muros: 0,
  }))

  // Lo que trae el contraataque y la reina: los túneles abiertos y el ácido en el aire.
  const agujeros = []
  const escupitajos = []
  const charcos = []

  const P = crearPeloton({
    automatas, C, R, rr, S, mando, emite,
    reglas: {
      personaje: true, arma: datos.tirador, escolta: 3, salida: M.salida, olvido: 0.15,
      acaba: (f) => acaba(f, 'Has caído'),
      dano: (n) => n * N.dano * rabia(),
      cura: { yo: 3.5, otro: 3 },
      cosas: () => pilones.filter((p) => !p.down),
      // Un cañonazo sobre un túnel lo derrumba.
      alEstallar(x, z, r) {
        for (const h of agujeros) {
          if (h.vida > 0 && hypot(h.x - x, h.z - z) < r + 1) {
            h.vida = 0
            di('Túnel derrumbado', 1.6)
          }
        }
      },
      velocidad: (b) => (b.rapido ? 1.45 : 1),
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

  /** El contraataque de cada pilón que se enciende por primera vez: cada vez otra cosa. */
  const CONTRA = barajaContra(azar(datos.semilla ^ 0x2b7))
  function contraataca(p) {
    const n = S.golpes++
    const que = CONTRA[n % CONTRA.length]
    const texto = que === 'tunel' && agujeros.length ? '¡Otro túnel!' : CARTEL[que]
    S.cartel = { t: 2.6, texto }
    S.temblor = 0.7
    if (que === 'blindados') pare((3 + n) * sqrt(N.ritmo), { blindado: true, va: p })
    else if (que === 'tunel') {
      // Del pilón hacia la guarida, sin salirse de por donde se anda.
      const a = Math.atan2(nido.z - p.z, nido.x - p.x) + rr(-0.5, 0.5)
      const h = { x: p.x + cos(a) * 7, z: p.z + sin(a) * 7, vida: 14, sale: 0, va: p }
      agujeros.push(h)
      emite('estallido', { x: h.x, z: h.z, r: 2.5 })
    } else if (que === 'estampida') {
      const lado = R() < 0.5 ? 1 : -1
      const a = Math.atan2(yo.z - nido.z, yo.x - nido.x) + lado * rr(1, 1.8)
      const caben = min(round(18 * sqrt(N.ritmo)), G.tope - vivos())
      for (let k = 0; k < caben; k++) {
        const q = 24 + (k % 6) * 1.4
        const g = a + ((k % 5) - 2) * 0.07
        P.nace(0, nido.x + cos(g) * q, nido.z + sin(g) * q, false, CASTAS[0].hp * N.vida, { va: null, rapido: true })
      }
    } else {
      P.nace(2, nido.x, nido.z + nido.r + 1, false, CASTAS[2].hp * N.vida * 0.45, { va: p })
      emite('gigante', { x: nido.x, z: nido.z })
    }
  }

  function mueveAgujeros(dt) {
    for (const h of agujeros) {
      if (h.vida <= 0) continue
      h.vida -= dt
      h.sale -= dt
      if (h.sale > 0 || vivos() >= G.tope) continue
      h.sale = 1.6 / 3 / sqrt(N.ritmo)
      P.nace(0, h.x + rr(-1, 1), h.z + rr(-1, 1), false, CASTAS[0].hp * N.vida, { va: h.va.down ? null : h.va })
    }
  }

  // ---------- la reina ----------
  const baile = azar(datos.semilla ^ 0x91d)
  function sacaReina() {
    const b = P.nace(2, nido.x, nido.z, false, REINA.vida * N.vida, { va: null, reina: true })
    b.d = { ...CASTAS[2], s: 2.6, r: REINA.radio, v: REINA.anda, d: REINA.pisoton }
    b.blinda = REINA.cerrada
    S.reina = b
    S.aturdida = 0
    S.turno = 0
    S.acto = 3.5
    S.temblor = 1.4
    S.cartel = { t: 3.5, texto: 'LA REINA DE LA GUARIDA' }
    emite('estallido', { x: nido.x, z: nido.z, r: 9 })
    emite('gigante', { x: nido.x, z: nido.z })
  }

  /** Lo que la reina le quita a uno de los tuyos; si cae tú, se acabó. */
  function quema(m, n) {
    m.hp -= n
    m.calma = 0
    if (m.hp > 0) return
    m.hp = 0
    m.down = true
    m.rev = 0
    emite('caida', { x: m.x, z: m.z })
    if (m.yo) acaba('caes', 'Te ha alcanzado el ácido')
    else di(`${m.nombre} caída`, 2)
  }
  const aSalvo = (m) => m.down || S.fin || (m.yo && yo.impulso > 0)

  /** El ácido cae donde estaba marcado (cada andanada da a cada uno una vez) y se queda. */
  function cae_acido(dt) {
    for (const e of escupitajos) {
      e.t -= dt
      if (e.t > 0) continue
      emite('estallido', { x: e.x, z: e.z, r: e.r })
      if (e.dura) {
        charcos.push({ x: e.x, z: e.z, r: e.r * 0.85, t: REINA.charco })
        if (charcos.length > 16) charcos.shift()
      }
      for (const m of P.todos) {
        if (aSalvo(m) || m.dada === e.andanada || hypot(m.x - e.x, m.z - e.z) > e.r) continue
        m.dada = e.andanada
        if (m.yo) emite('golpe', { n: REINA.acido * N.dano })
        quema(m, REINA.acido * N.dano)
      }
    }
    for (let i = escupitajos.length - 1; i >= 0; i--) if (escupitajos[i].t <= 0) escupitajos.splice(i, 1)
  }

  function mueveCharcos(dt) {
    for (const c of charcos) c.t -= dt
    while (charcos.length && charcos[0].t <= 0) charcos.shift()
    S.escuece = max(0, (S.escuece ?? 0) - dt)
    for (const m of P.todos) {
      if (aSalvo(m) || !charcos.some((c) => hypot(m.x - c.x, m.z - c.z) < c.r)) continue
      // Las máquinas no saben salirse: a ellas les quema menos.
      quema(m, REINA.quema * N.dano * dt * (m.yo ? 1 : 0.35))
      if (m.yo && !S.escuece) {
        S.escuece = 0.5
        emite('golpe', { n: 4 })
      }
    }
  }

  /** Deja a `r` del lado de la guarida, a `radio` de cada muro; dice cuánto se había metido. */
  function separa(r, radio = r.d.r) {
    let metida = 0
    for (const { a: [ax, az], b: [bx, bz], h } of muros) {
      if (h <= 0.5) continue
      const dx = bx - ax
      const dz = bz - az
      const t = max(0, min(1, ((r.x - ax) * dx + (r.z - az) * dz) / (dx * dx + dz * dz)))
      const l = hypot(r.x - ax - dx * t, r.z - az - dz * t)
      // De qué lado del muro cae la guarida, y a qué distancia con signo está ella.
      const n = hypot(dx, dz)
      const lado = (nido.x - ax) * -dz + (nido.z - az) * dx < 0 ? -1 : 1
      const hondo = (((r.x - ax) * -dz + (r.z - az) * dx) / n) * lado
      // Solo cuenta junto al tramo, no en su prolongación.
      if (l >= radio || (hondo < 0 && (t === 0 || t === 1))) continue
      const falta = radio - hondo
      if (falta <= 0) continue
      r.x += (-dz / n) * lado * falta
      r.z += (dx / n) * lado * falta
      metida += falta
    }
    return metida
  }

  /** Se la pega si tiene roca o borde delante del morro, o si va contra un muro. */
  function choca(r, dt) {
    const q = r.d.r * 0.85
    const contra = separa(r) > REINA.corre * dt * 0.3
    return contra || C.pared(r.x + cos(r.a) * q, r.z + sin(r.a) * q).d > 0
  }

  function estrella(r) {
    r.carga = 0
    r.stun = REINA.aturdida
    r.blinda = REINA.abierta
    S.aturdida = REINA.aturdida
    S.acto = REINA.aturdida + 1.2
    S.temblor = 1.3
    emite('estallido', { x: r.x + cos(r.a) * r.d.r, z: r.z + sin(r.a) * r.d.r, r: 4 })
    di('¡Aturdida! ¡Ahora!', 2.2)
  }

  function mueveReina(dt) {
    cae_acido(dt)
    mueveCharcos(dt)
    const r = S.reina
    if (r.dead) return
    if (S.aturdida > 0) {
      S.aturdida -= dt
      r.stun = max(r.stun, S.aturdida)
      r.wind = 0
      if (S.aturdida <= 0) r.blinda = REINA.cerrada
    }
    const a = S.amago
    if (a) {
      a.t -= dt
      // Te sigue hasta casi el final: hay que apartarse tarde.
      if (a.t > REINA.fija) {
        r.a = a.a = Math.atan2(yo.z - r.z, yo.x - r.x)
        a.largo = lejos(yo, r) + REINA.pasa
      }
      r.stun = max(r.stun, a.t)
      r.wind = 0
      if (a.t <= 0) {
        r.carga = a.largo / REINA.corre
        S.amago = null
      }
    }
    if (r.carga > 0) {
      // Embiste en línea recta: se esquiva de lado o con el impulso. Arrolla una vez a cada uno.
      r.carga -= dt
      r.stun = max(r.stun, r.carga)
      r.wind = 0
      r.x += cos(r.a) * REINA.corre * dt
      r.z += sin(r.a) * REINA.corre * dt
      for (const m of P.todos) {
        if (hypot(m.x - r.x, m.z - r.z) < r.d.r + 1 && m.embestida !== S.turno) {
          m.embestida = S.turno
          escupitajos.push({ x: m.x, z: m.z, r: 1.2, t: 0, andanada: `e${S.turno}` })
        }
      }
      if (choca(r, dt)) estrella(r)
    }
    // Herida, se enfurece.
    const prisa = r.hp < r.hp0 * 0.4 ? 1.35 : 1
    S.acto -= dt
    if (S.acto > 0) return
    S.acto = REINA.cada / prisa
    // Cada cuatro turnos, otro orden: siempre embiste dos veces, que es cuando se le puede dar.
    if (S.turno % 4 === 0) S.baile = BAILES[floor(baile() * BAILES.length)]
    const que = S.baile[S.turno++ % 4]
    if (que === 'escupe') {
      di('Ácido: fuera de los círculos', 1.8)
      const andanada = S.turno
      const marca = (x, z, q, t) => escupitajos.push({ x, z, r: q, t, dura: t, andanada })
      for (const m of P.todos) if (!m.down) marca(m.x + rr(-1, 1), m.z + rr(-1, 1), 3.4, 1.3)
      for (let k = 0; k < 3; k++) marca(yo.x + rr(-9, 9), yo.z + rr(-9, 9), 3, 1.6)
    } else if (que === 'pare') {
      di('La reina pare', 1.6)
      for (let k = 0; k < round(8 * sqrt(N.ritmo)); k++) {
        const g = rr(0, PI * 2)
        P.nace(0, r.x + cos(g) * 5, r.z + sin(g) * 5, false, CASTAS[0].hp * N.vida, { va: null })
      }
    } else {
      di('¡Embiste!', 1.4)
      r.a = Math.atan2(yo.z - r.z, yo.x - r.x)
      S.amago = { t: REINA.amago, a: r.a, largo: lejos(yo, r) + REINA.pasa }
    }
  }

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
    if (caben > 1 || (nido.paridos = (nido.paridos ?? 0) + 1) % 5 === 0) emite('sale', { x: nido.x, z: nido.z })
  }

  /**
   * Cuánto respira el nido, de `flojo` a `fuerte`: la misma media que con oleada y calma por
   * turnos, pero subiendo y bajando sin escalón (#952).
   */
  function aliento() {
    const ciclo = RESPIRA.sube + RESPIRA.baja
    const media = (RESPIRA.sube * RESPIRA.fuerte + RESPIRA.baja * RESPIRA.flojo) / ciclo
    const onda = min(media - RESPIRA.flojo, RESPIRA.fuerte - media)
    return media - cos((nido.aire / ciclo) * PI * 2) * onda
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
      * furia * N.ritmo * aliento()
    // De uno en uno: un goteo, no paquetes de cinco.
    while (nido.sale >= 1) {
      nido.sale -= 1
      pare(1)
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
      // El nido contraataca.
      if (!p.estrenado) {
        p.estrenado = true
        contraataca(p)
      }
    }
    if (nido.cerrado) {
      remate(dt)
      return
    }
    nidoVive(dt)
    mueveAgujeros(dt)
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
    S.cerrado = true
    S.queda = null
    for (const h of agujeros) h.vida = 0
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
    // Los menudos arden contra el muro; lo que queda es ella.
    for (const b of P.bichos) if (!b.dead) P.hiere(b, 1e6, 0, 0)
    S.sale = 2.5
    di('Encerrado. Algo sube de la guarida…', 2.6)
  }

  /** Con el cerco cerrado sale la reina, y se gana al matarla. */
  function remate(dt) {
    if (S.sale > 0) {
      S.sale -= dt
      S.temblor = max(S.temblor, 0.5)
      if (S.sale <= 0) sacaReina()
      return
    }
    for (const b of P.bichos) b.va = null
    mueveReina(dt)
    if (!S.reina.dead) return
    for (const b of P.bichos) if (!b.dead) P.hiere(b, 1e6, 0, 0)
    escupitajos.length = 0
    charcos.length = 0
    di('La reina ha caído', 3)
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
      if (S.cartel && (S.cartel.t -= dt) <= 0) S.cartel = null
      if (!S.fin) mision(dt)
    }
    P.remata(dt)
    if (!S.fin) {
      reparte()
      if (S.reina && !S.reina.dead) separa(S.reina)
      // Cerrado el cerco, de ahí no sale nadie: la reina y vosotros.
      if (nido.cerrado) for (const m of P.todos) if (!m.down) separa(m, 0.8)
    }
  }

  di('Enciende un pilón', 3)

  return {
    agujeros, escupitajos, charcos,
    S, M, G, PILON, canon: C, nido, pilones, muros, yo, escolta: P.escolta, mando, sucesos, paso,
    get bichos() { return P.bichos },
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
        pilones: encendidos().length,
        duracion: S.t,
        caidos: P.escolta.filter((m) => m.down).map((m) => m.id),
        // Para medir la dificultad: lo cerca que estuvo. El primero de `vida` eres tú.
        detalle: {
          fin: S.fin, causa: S.causa, reina: S.reina ? max(0, round(S.reina.hp / S.reina.hp0 * 100) / 100) : null, muertos: S.muertos, vivos: vivos(), total: pilones.length,
          vida: P.todos.map((m) => (m.down ? 0 : Math.round(m.hp / m.max * 100) / 100)),
        },
      }
    },
  }
}
