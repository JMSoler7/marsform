/**
 * El combate a pie, sin dibujo: tú con el Trípode, los que te siguen y los bichos. Lo usan la
 * incursión (`./simulacion.js`) y el saqueo (`../saqueo/simulacion.js`); cada una pone su mapa, sus
 * reglas propias (túneles, vetas, ruido) y cómo se acaba.
 */
import { ALCANCE } from '../muralla/geometria.js'
import { HABILIDADES, PAPELES } from './papeles.js'

const { hypot, atan2, cos, sin, min, max, PI, sign, abs } = Math

/** Lo que tarda en levantarse uno que despierta (`b.alza` baja de aquí a cero). */
export const ALZA = 0.55
/** Los segundos que se recuerda una pulsación hecha antes de tiempo (#977). */
export const RECUERDA = 0.2

export const CASTAS = [
  { hp: 11, v: 7, s: 0.46, d: 3, r: 0.6 },
  { hp: 30, v: 5, s: 0.7, d: 7, r: 0.95 },
  { hp: 800, v: 3, s: 1.9, d: 34, r: 2.6 },
]
export const YO = {
  vida: 120, cadencia: 0.09, alcance: 27, dano: 5.5, calor: 0.021, enfria: 0.42, bloqueo: 1.3,
  radio: 4.6, golpe: 95, salto: 2.2,
  // A pie (`personaje`): lo que tarda en volver su carga y lo que corre, como un Trípode de serie.
  recarga: 5, velocidad: 8,
}

/**
 * `C` es el mapa (`pared`, `encierra`, `recto`, `rumbo`); `R` y `rr`, el azar de la partida;
 * `mando`, lo que se está apretando. `reglas` es lo propio de cada modo:
 *
 * - `dano(n, sala)`: lo que de verdad quita un golpe de `n` de un bicho de esa sala.
 * - `acaba(fin)`: cuando cae el Trípode (`'caes'`).
 * - `cura`: lo que repara la Remachadora por segundo, `{ yo, otro }`.
 * - y, si hacen falta: `alMorir(b)`, `alEstallar(x, z, r, mio)`, `alDisparar()`, `alCanonear()`,
 *   `velocidad(b)`, `cruzan(x0, z0, dx, dz, largo)` (lo que para una bala además de los bichos) y
 *   `trasTiro(m, quien, cruzados)`.
 * - en la incursión: `oye` (desde dónde os oyen los dormidos), `mordisco` y `cuerpo` (lo que
 *   ocupáis para ellos) y `estorbo` (`{ cerca, cada, minimo }`: lo que te frena cada uno encima).
 * - solo en la conquista a pie (`../pilones/simulacion.js`): `salida` y `escolta` (dónde y cuántos
 *   empiezan), `olvido` (lo deprisa que se pierde lo que llevabas levantando a uno), `cosas()` (lo
 *   que los bichos muerden además de a vosotros), `golpea(o, n)`, `elige(b)` (a por qué va uno) y,
 *   en el mapa, `ve` (la línea de tiro). Un bicho con `coraza` recibe esa parte de cada bala.
 * - solo en la oruga (`../oruga/simulacion.js`): `rodea` (nadie se queda contra un muro).
 * - `personaje`: quien manda eres tú, el soldado, y **todas** las máquinas van de escolta (una más)
 *   y se pueden averiar. Sin él, mandas el Trípode.
 * - `arma`: por cuánto multiplican las mejoras del tirador lo tuyo (`motor.modulos.tirador_a_pie`).
 */
export function crearPeloton({ automatas, C, R, rr, S, mando, emite, reglas }) {
  const arma = { dano: 1, cadencia: 1, calor: 1, enfriado: 1, radio: 1, gigante: 1, ...reglas.arma }
  const hace = (o) => ({
    y: 0, a: 0, hp: o.max, down: false, rev: 0, calma: 9, mv: 0, fire: 0, cd: 0, hab: 3, ...o,
  })
  const [jefe, ...resto] = reglas.personaje ? [null, ...automatas] : automatas
  const de = (a) => ({
    id: a.id, chasis: a.chasis, nombre: a.nombre, nivel: a.nivel,
    // Lo que da el taller: la vida dice la serie; el daño y la recarga, lo suyo.
    serie: a.serie ?? a.vida / (a.chasis === 'zumbador' ? 70 : 100),
    // Las mejoras de sus cocheras.
    mejoras: a.mejoras ?? {}, blindaje: a.blindaje ?? 1, prisa: a.prisa ?? 1,
    doble: a.doble ?? 0, area: a.area ?? 1,
    recarga: a.recarga, velocidad: a.velocidad ?? YO.velocidad,
  })
  // El soldado no es de ningún taller: sin `id` (no se avería) y con cifras propias.
  const suyo = jefe ? de(jefe) : {
    id: null, nivel: 1, serie: 1, mejoras: {}, blindaje: 1, prisa: 1, doble: 0, area: 1,
    recarga: YO.recarga, velocidad: YO.velocidad,
  }
  const yo = hace({
    ...suyo, yo: true, chasis: jefe ? 'raso' : 'infante', nombre: jefe ? 'Trípode' : 'Tú',
    x: reglas.salida?.[0] ?? 0, z: reglas.salida?.[1] ?? 0,
    max: YO.vida * suyo.serie * suyo.blindaje, calor: 0, bloqueo: 0, canon: 0, salto: 0, impulso: 0,
  })
  const escolta = resto.slice(0, (reglas.escolta ?? 2) + (reglas.personaje ? 1 : 0)).map((a, i) => hace({
    ...de(a), x: (reglas.salida?.[0] ?? 0) - (i > 1 ? 5 : 3), z: (reglas.salida?.[1] ?? 0) + [-2.5, 2.5, -1.5, 1.5][i],
    max: (PAPELES[a.chasis]?.vida ?? 90) * de(a).serie * de(a).blindaje,
  }))
  const todos = [yo, ...escolta]
  // Adónde está mandado cada uno de los que te siguen, y la última orden.
  const ordenes = []
  let orden = null
  let bichos = []
  let proyectiles = []
  let barreras = []
  let serie = 0

  /** Un bicho de la casta `k`, con `vida`. `extra`, lo propio de cada modo. */
  function nace(k, x, z, dormido, vida, extra) {
    const d = CASTAS[k]
    const b = {
      uid: ++serie, k, d, x, z, a: rr(-PI, PI), dormido, sp: rr(0.9, 1.12), ph: rr(0, 6),
      hp: vida, hp0: vida, run: false, bite: 0.8, stun: 0, wind: 0, dead: false, fz: 0, lento: 0,
      cebo: null, think: 0, sale: dormido ? 0 : 0.5, meta: [x, z], golpe: 0, alza: 0, ...extra,
    }
    C.encierra(b, d.r * 0.6)
    // Dónde ha salido.
    b.cuna = [b.x, b.z]
    bichos.push(b)
    return b
  }
  function despierta(x, z, r) {
    for (const b of bichos) {
      const q = hypot(b.x - x, b.z - z)
      if (!b.dormido || q >= r) continue
      b.dormido = false
      // No todos a la vez: el ruido corre, y los de más lejos tardan más (#952).
      b.stun = rr(0.05, 0.4) + (q / r) * 0.9
      b.alza = ALZA + b.stun
      if (b.k === 2) {
        emite('di', { texto: '¡Gigante!', s: 1.6 })
        emite('gigante', { x: b.x, z: b.z })
      }
    }
  }
  function muere(b, dx = 0, dz = 0) {
    if (b.dead) return
    b.dead = true
    S.muertos++
    reglas.alMorir?.(b)
    emite('muerte', { uid: b.uid, x: b.x, z: b.z, k: b.k, s: b.d.s, dx, dz, hielo: b.fz > 0 })
  }
  function hiere(b, n, dx, dz) {
    // `blinda` es lo que deja pasar su coraza (la reina de los pilones).
    b.hp -= n * (b.blinda ?? 1)
    b.golpe = 0.1
    if (b.dormido) despierta(b.x, b.z, 7)
    if (b.hp <= 0) muere(b, dx, dz)
  }
  function hiereA(m, n, sala) {
    if (m.cosa) {
      reglas.golpea(m, n)
      return
    }
    if (m.down || S.fin || (m.yo && yo.impulso > 0)) return
    m.hp -= reglas.dano(n, sala)
    m.calma = 0
    if (m.yo) {
      emite('golpe', { n })
      S.temblor = max(S.temblor, 0.2)
    }
    if (m.hp > 0) return
    m.hp = 0
    m.down = true
    m.rev = 0
    emite('caida', { x: m.x, z: m.z })
    if (m.yo) reglas.acaba('caes')
    else emite('di', { texto: `${m.nombre} caída`, s: 2 })
  }
  function estalla(x, z, r, n, mio = false) {
    emite('estallido', { x, z, r })
    S.temblor = max(S.temblor, 0.45)
    for (const b of bichos) {
      if (b.dead) continue
      const q = hypot(b.x - x, b.z - z)
      if (q >= r + b.d.r) continue
      // La barra de vida del gigante distingue así el cañonazo de una bala.
      b.estallidos = (b.estallidos ?? 0) + 1
      hiere(b, n * (q < r * 0.5 ? 1 : 0.65), (b.x - x) / (q || 1), (b.z - z) / (q || 1))
    }
    reglas.alEstallar?.(x, z, r, mio)
    despierta(x, z, 16)
  }

  /** Doble disparo: el tiro salta además al bicho más pegado al primero. */
  function segundoTiro(m, primero, dano) {
    let otro = null
    let q = 5
    for (const b of bichos) {
      if (b === primero || b.dead) continue
      const n = hypot(b.x - primero.x, b.z - primero.z)
      if (n < q) {
        q = n
        otro = b
      }
    }
    if (!otro) return
    const l = hypot(otro.x - primero.x, otro.z - primero.z) || 1
    emite('tiro', {
      de: [primero.x, primero.d.s * 1.6, primero.z], a: [otro.x, otro.d.s * 1.6, otro.z],
      dio: true, yo: false,
    })
    hiere(otro, dano * (otro.coraza ?? 1), (otro.x - primero.x) / l, (otro.z - primero.z) / l)
  }

  /** Un tiro de `m` hacia (dx, dz): da en lo primero que encuentra, o en la pared. */
  function tiro(m, dx, dz, dano) {
    const x0 = m.x + dx * 1.2
    const z0 = m.z + dz * 1.2
    let t = 1
    let quien = null
    while (t < YO.alcance && C.pared(x0 + dx * t, z0 + dz * t).d < 0) t += 0.8
    const cruza = reglas.cruzan?.(x0, z0, dx, dz, t) ?? []
    for (const b of bichos) {
      if (b.dead) continue
      const a = (b.x - x0) * dx + (b.z - z0) * dz
      if (a < 0 || a > t) continue
      if (abs((b.x - x0) * dz - (b.z - z0) * dx) < b.d.r + 0.12) {
        t = a
        quien = b
      }
    }
    for (const u of cruza) {
      const a = (u.x - x0) * dx + (u.z - z0) * dz
      if (a < t) {
        t = a
        quien = u
      }
    }
    const a = [x0 + dx * t, quien?.d ? quien.d.s * 1.6 : 0.7, z0 + dz * t]
    emite('tiro', { de: [x0, 1.5, z0], a, dio: !!quien?.d, yo: !!m.yo })
    if (quien?.d) hiere(quien, dano * (quien.coraza ?? 1) * (m.yo && quien.k === 2 ? arma.gigante : 1), dx, dz)
    if (quien?.d && !m.yo && PAPELES[m.chasis]?.frena) quien.lento = max(quien.lento, PAPELES[m.chasis].frena)
    if (quien?.d && m.doble) segundoTiro(m, quien, dano * m.doble)
    reglas.trasTiro?.(m, quien, cruza)
  }

  function mueveYo(dt) {
    let mx = mando.x
    let mz = mando.z
    const l = hypot(mx, mz)
    if (l > 1) {
      mx /= l
      mz /= l
    }
    yo.salto = max(0, yo.salto - dt)
    yo.canon = max(0, yo.canon - dt)
    // Lo pulsado un instante antes de estar listo sale en cuanto lo está.
    yo.pideSalto = mando.salto ? RECUERDA : max(0, (yo.pideSalto ?? 0) - dt)
    yo.pideCanon = mando.canon ? RECUERDA : max(0, (yo.pideCanon ?? 0) - dt)
    if (yo.pideSalto > 0 && yo.salto <= 0 && l > 0.1) {
      yo.pideSalto = 0
      yo.salto = YO.salto
      yo.impulso = 0.24
      yo.ix = mx
      yo.iz = mz
      emite('impulso', { x: yo.x, z: yo.z })
    }
    mando.salto = false
    if (yo.impulso > 0) {
      yo.impulso -= dt
      mx = yo.ix * 3.1
      mz = yo.iz * 3.1
    }
    // Con `estorbo`, cada bicho que tienes encima te frena: solo el impulso te saca de en medio.
    let paso = 1
    if (reglas.estorbo && yo.impulso <= 0) {
      let encima = 0
      for (const b of bichos) {
        if (!b.dead && !b.dormido && hypot(b.x - yo.x, b.z - yo.z) < b.d.r + reglas.estorbo.cerca) encima += b.k ? 2 : 1
      }
      paso = max(reglas.estorbo.minimo, 1 - encima * reglas.estorbo.cada)
    }
    yo.x += mx * yo.velocidad * paso * dt
    yo.z += mz * yo.velocidad * paso * dt
    yo.mv = min(1, hypot(mx, mz))
    C.encierra(yo, 1.1)
    const dx = mando.ax - yo.x
    const dz = mando.az - yo.z
    const q = hypot(dx, dz) || 1
    yo.a = atan2(dz, dx)
    yo.cd -= dt
    yo.fire = max(0, yo.fire - dt)
    if (yo.bloqueo > 0) {
      yo.bloqueo -= dt
      yo.calor = max(0, yo.bloqueo / YO.bloqueo)
      if (yo.bloqueo <= 0) emite('armalista')
    } else if (mando.fuego) {
      while (yo.cd <= 0) {
        // Con la mejora de cadencia dispara más seguido sin calentarse antes.
        yo.cd += YO.cadencia / yo.prisa / arma.cadencia
        yo.fire = 0.06
        const g = yo.a + rr(-0.035, 0.035)
        tiro(yo, cos(g), sin(g), YO.dano * yo.serie * arma.dano)
        reglas.alDisparar?.()
        yo.calor += (YO.calor / yo.prisa) * arma.calor
        if (yo.calor >= 1) {
          yo.bloqueo = YO.bloqueo
          emite('recalentada')
          break
        }
      }
      despierta(yo.x, yo.z, 13)
    } else yo.calor = max(0, yo.calor - YO.enfria * arma.enfriado * dt)
    if (yo.cd < 0) yo.cd = 0
    if (yo.pideCanon > 0 && yo.canon <= 0) {
      yo.pideCanon = 0
      yo.canon = yo.recarga
      reglas.alCanonear?.()
      const d = min(q, ALCANCE.canonazo)
      let k = 1
      while (k < d && C.pared(yo.x + (dx / q) * k, yo.z + (dz / q) * k).d < -0.3) k += 0.5
      obus(yo, yo.x + (dx / q) * min(k, d), yo.z + (dz / q) * min(k, d))
    }
    mando.canon = false
  }

  function obus(m, x, z) {
    const lejos = hypot(x - m.x, z - m.z)
    proyectiles.push({
      x0: m.x, z0: m.z, x1: x, z1: z, t: 0, dura: 0.25 + lejos * 0.022,
      golpe: YO.golpe * m.serie, radio: YO.radio * m.area * (m.yo ? arma.radio : 1), mio: !!m.yo,
    })
    emite('canonazo', { x: m.x, z: m.z, a: atan2(z - m.z, x - m.x) })
  }

  /** Lanza la habilidad de `escolta[i]` hacia (x, z); sin punto, hacia donde apuntas. */
  function lanza(i, x = mando.ax, z = mando.az) {
    const m = escolta[i]
    if (!m || S.fin) return false
    if (m.down || m.hab > 0) {
      // Pulsada un instante antes de estar lista, sale en cuanto lo está.
      if (!m.down && m.hab < RECUERDA) m.pide = { x, z }
      return false
    }
    const H = HABILIDADES[m.chasis]
    if (!H) return false
    const q = hypot(x - m.x, z - m.z) || 1
    const ux = (x - m.x) / q
    const uz = (z - m.z) / q
    // Hasta donde llega, y sin atravesar la roca.
    let l = 0
    while (l < min(q, H.lejos ?? 0) && C.pared(m.x + ux * l, m.z + uz * l).d < -0.3) l += 0.5
    l = min(l, q)
    const px = m.x + ux * l
    const pz = m.z + uz * l
    const r = (H.radio ?? 0) * m.area
    const juntos = (cx, cz) => bichos.filter((b) => !b.dead && !b.dormido && hypot(b.x - cx, b.z - cz) < r + b.d.r)
    if (m.chasis === 'raso') obus(m, px, pz)
    else if (m.chasis === 'cryo') {
      for (const b of juntos(px, pz)) b.fz = b.k === 2 ? H.gigante : H.dura
      emite('hielo', { x: px, z: pz })
    } else if (m.chasis === 'rodillo') m.embiste = { t: min(H.dura, max(0.12, q / H.corre)), ux, uz, dados: new Set() }
    else if (m.chasis === 'mortero') {
      barreras.push({ x: px, z: pz, r, t: H.dura, late: 0 })
    } else if (m.chasis === 'zumbador') {
      for (const b of juntos(m.x, m.z)) b.cebo = { m, s: H.dura }
      emite('senuelo', { x: m.x, z: m.z })
    } else if (m.chasis === 'remachadora') {
      for (const o of todos) {
        if (hypot(o.x - m.x, o.z - m.z) > r) continue
        if (o.down) {
          Object.assign(o, { down: false, rev: 0, hp: 0 })
          emite('levanta', { x: o.x, z: o.z })
        }
        o.hp = min(o.max, o.hp + o.max * H.arregla)
      }
      for (const o of reglas.cosas?.() ?? []) {
        if (hypot(o.x - m.x, o.z - m.z) < r + (o.r ?? 0)) o.hp = min(o.max, o.hp + o.max * H.cosas)
      }
      emite('arregla', { x: m.x, z: m.z, r })
    }
    m.a = atan2(uz, ux)
    m.hab = m.recarga
    m.pide = null
    return true
  }

  /** El Rodillo embistiendo hasta donde apuntas: arrolla lo que pilla y revienta al llegar. */
  function embiste(m, dt) {
    const H = HABILIDADES.rodillo
    const e = m.embiste
    e.t -= dt
    m.x += e.ux * H.corre * dt
    m.z += e.uz * H.corre * dt
    m.a = atan2(e.uz, e.ux)
    m.mv = 1
    C.encierra(m, 0.9)
    for (const b of bichos) {
      if (b.dead || e.dados.has(b.uid) || hypot(b.x - m.x, b.z - m.z) > H.ancho + b.d.r) continue
      e.dados.add(b.uid)
      hiere(b, H.golpe * m.serie, e.ux, e.uz)
    }
    if (e.t > 0) return
    m.embiste = null
    estalla(m.x, m.z, H.radio * m.area, H.estalla * m.serie)
  }

  /** Las barreras de la Oruga: quien las pisa, va lento. */
  function mueveBarreras(dt) {
    for (const o of barreras) {
      o.t -= dt
      o.late -= dt
      if (o.late <= 0) {
        o.late = 0.9
        emite('barrera', { x: o.x, z: o.z, r: o.r, late: o.pinta })
        o.pinta = true
      }
      for (const b of bichos) if (!b.dead && hypot(b.x - o.x, b.z - o.z) < o.r) b.lento = max(b.lento, 0.3)
    }
    barreras = barreras.filter((o) => o.t > 0)
  }

  function mueveEscolta(m, i, dt) {
    if (m.down) {
      m.embiste = null
      m.pide = null
      if (hypot(m.x - yo.x, m.z - yo.z) < 3.2) m.rev += dt
      else m.rev = max(0, m.rev - dt * (reglas.olvido ?? 1))
      if (m.rev > 2) {
        m.down = false
        m.hp = m.max * 0.5
        m.rev = 0
        emite('levanta', { x: m.x, z: m.z })
      }
      return
    }
    m.fire = max(0, m.fire - dt)
    m.cd -= dt
    m.hab -= dt
    if (m.embiste) {
      embiste(m, dt)
      return
    }
    if (m.pide && m.hab <= 0) lanza(i, m.pide.x, m.pide.z)
    const papel = PAPELES[m.chasis] ?? PAPELES.raso
    // Detrás de ti, uno a cada lado, o donde los hayas mandado.
    // El tercero, que solo lo hay en la conquista a pie, va detrás.
    // El cuarto, que solo lo hay cuando mandas tú a pie, cierra la fila.
    const lado = [-1, 1, 0, 0][i]
    const manda = ordenes[i]
    const atras = lado ? 2.2 : i > 2 ? 6 : 4
    const meta = manda
      ? { x: manda.x + lado * 1.4 * sin(manda.a), z: manda.z + lado * 1.4 * cos(manda.a) }
      : {
        x: yo.x - cos(yo.a) * atras - sin(yo.a) * 2.7 * lado,
        z: yo.z - sin(yo.a) * atras + cos(yo.a) * 2.7 * lado,
      }
    C.encierra(meta, 1)
    const q = hypot(meta.x - m.x, meta.z - m.z)
    m.mv = 0
    if (q > 0.7) {
      const [gx, gz] = C.rumbo(m, meta)
      const l = hypot(gx - m.x, gz - m.z) || 1
      // A su paso (el módulo Motor lo sube), y más deprisa si se queda atrás.
      const v = min(q * 4, m.velocidad * (q > 9 ? 1.5 : 1.08)) * dt
      m.x += ((gx - m.x) / l) * min(v, l)
      m.z += ((gz - m.z) / l) * min(v, l)
      m.mv = 1
      m.a = atan2(gz - m.z, gx - m.x)
    }
    C.encierra(m, 0.9)
    let cerca = null
    let c = papel.alcance + (papel.arrolla ? 0.6 : 0)
    for (const b of bichos) {
      if (b.dead || b.dormido) continue
      const d = hypot(b.x - m.x, b.z - m.z)
      if (d < c) {
        c = d
        cerca = b
      }
    }
    if (cerca) {
      m.a = atan2(cerca.z - m.z, cerca.x - m.x)
      if (m.cd <= 0 && (C.ve ?? C.recto)(m.x, m.z, cerca.x, cerca.z, 0)) {
        m.cd = papel.cada / m.prisa
        m.fire = 0.08
        if (papel.arrolla) {
          emite('arrolla', { x: m.x, z: m.z, r: papel.alcance })
          for (const b of bichos) {
            const d = hypot(b.x - m.x, b.z - m.z)
            if (!b.dead && !b.dormido && d < papel.alcance + b.d.r) {
              hiere(b, papel.dano * m.serie * (b.coraza ?? 1), (b.x - m.x) / (d || 1), (b.z - m.z) / (d || 1))
            }
          }
        } else tiro(m, cos(m.a), sin(m.a), papel.dano * m.serie)
      }
    }
    if (m.chasis === 'remachadora') {
      for (const o of todos) {
        if (o.down || o.hp >= o.max || o.calma <= 1.2 || hypot(o.x - m.x, o.z - m.z) >= 8) continue
        o.hp = min(o.max, o.hp + (o.yo ? reglas.cura.yo : reglas.cura.otro) * dt)
        m.chispa = (m.chispa ?? 0) - dt
        if (o.yo && m.chispa <= 0) {
          m.chispa = 0.35
          emite('repara', { x: o.x, z: o.z })
        }
      }
    }
  }

  function mueveBicho(b, dt) {
    b.golpe = max(0, b.golpe - dt)
    if (b.alza > 0) b.alza -= dt
    if (b.sale > 0) b.sale -= dt
    b.run = false
    if (b.fz > 0) {
      b.fz -= dt
      return
    }
    if (b.lento > 0) b.lento -= dt
    if (b.cebo && ((b.cebo.s -= dt) <= 0 || b.cebo.m.down)) b.cebo = null
    if (b.dormido) {
      // Con `oye`, os oyen venir de lejos, si no hay pared por medio, y se levantan en tropel.
      const r = reglas.oye ?? (b.k === 2 ? 8 : 7.5)
      if (todos.some((m) => !m.down && hypot(m.x - b.x, m.z - b.z) < r
        && (!reglas.oye || C.recto(m.x, m.z, b.x, b.z, 0)))) despierta(b.x, b.z, reglas.oye ? 9 : 5)
      return
    }
    if (b.stun > 0) {
      b.stun -= dt
      return
    }
    let m = b.cebo?.m ?? reglas.elige?.(b) ?? null
    if (!m) {
      let q = Infinity
      for (const o of todos) {
        if (o.down) continue
        const d = hypot(o.x - b.x, o.z - b.z) * (o.yo ? 0.8 : PAPELES[o.chasis]?.tapa ?? 1)
        if (d < q) {
          q = d
          m = o
        }
      }
    }
    if (!m) return
    const q = hypot(m.x - b.x, m.z - b.z)
    if (b.k === 2) {
      if (b.wind > 0) {
        b.wind -= dt
        if (b.wind <= 0) {
          b.bite = 1.3
          emite('pisoton', { x: b.x, z: b.z })
          S.temblor = max(S.temblor, 0.5)
          for (const o of todos.concat(reglas.cosas?.() ?? [])) {
            if (hypot(o.x - b.x, o.z - b.z) < 5.6 + (o.cosa ? o.r : 0)) hiereA(o, b.d.d)
          }
        }
        return
      }
      b.bite -= dt
      if (q < (m.r ? m.r + 3.5 : 4.4) && b.bite <= 0) {
        b.wind = 0.95
        return
      }
    } else if (q < b.d.r + (m.r ? m.r + 0.25 : reglas.mordisco ?? 1.15)) {
      b.a = atan2(m.z - b.z, m.x - b.x)
      b.bite -= dt
      if (b.bite <= 0) {
        b.bite = 0.8
        hiereA(m, b.d.d, b.sala)
        emite('mordisco')
      }
      return
    }
    b.think -= dt
    if (b.think <= 0) {
      b.think = rr(0.2, 0.4)
      b.meta = C.rumbo(b, m)
    }
    // Con el punto de paso encima se va ya a por él. Con `rodea`, solo si no hay pared por medio:
    // si no, se queda empujando contra la punta de un muro.
    const llegado = hypot(b.meta[0] - b.x, b.meta[1] - b.z) < 1
      && (!reglas.rodea || C.recto(b.x, b.z, m.x, m.z, 0))
    const [gx, gz] = llegado ? [m.x, m.z] : b.meta
    const a = atan2(gz - b.z, gx - b.x)
    const giro = atan2(sin(a - b.a), cos(a - b.a))
    b.a += sign(giro) * min(abs(giro), 9 * dt)
    const v = b.d.v * b.sp * (reglas.velocidad?.(b) ?? 1) * (b.lento > 0 ? 0.4 : 1)
    b.x += cos(b.a) * v * dt
    b.z += sin(b.a) * v * dt
    b.run = true
    b.ph += dt * (b.k === 2 ? 5 : 13) * b.sp
  }

  function separa() {
    for (let i = 0; i < bichos.length; i++) {
      const a = bichos[i]
      if (a.dormido) continue
      for (let j = 0; j < bichos.length; j++) {
        const b = bichos[j]
        if (i === j) continue
        const dx = a.x - b.x
        const dz = a.z - b.z
        const m = (a.d.r + b.d.r) * 0.85
        if (abs(dx) > m || abs(dz) > m) continue
        const q = hypot(dx, dz) || 0.01
        if (q < m) {
          const k = ((m - q) / q) * (b.k > a.k ? 0.6 : 0.3)
          a.x += dx * k
          a.z += dz * k
        }
      }
      for (const m of todos.concat(reglas.cosas?.() ?? [])) {
        if (m.down) continue
        const dx = a.x - m.x
        const dz = a.z - m.z
        const q = hypot(dx, dz) || 0.01
        const l = a.d.r + (m.r ?? reglas.cuerpo ?? 0.8)
        if (q < l) {
          a.x += (dx / q) * (l - q)
          a.z += (dz / q) * (l - q)
        }
      }
      C.encierra(a, a.d.r * 0.6)
    }
  }

  return {
    yo, escolta, todos, nace, despierta, hiere, ordenes, lanza,
    get bichos() { return bichos },
    get proyectiles() { return proyectiles },
    get orden() { return orden },
    /** Tu turno y el de quienes te siguen. */
    mueve(dt) {
      for (const m of todos) m.calma += dt
      mueveYo(dt)
      escolta.forEach((m, i) => mueveEscolta(m, i, dt))
      mueveBarreras(dt)
    },
    /** Lo que sigue pasando aunque haya acabado: los obuses y los bichos. */
    remata(dt, siguen) {
      for (const p of proyectiles) {
        p.t += dt / p.dura
        if (p.t >= 1) estalla(p.x1, p.z1, p.radio, p.golpe, p.mio)
      }
      proyectiles = proyectiles.filter((p) => p.t < 1)
      // Ganada, los bichos se quedan quietos, salvo que las reglas los dejen seguir: `siguen(b)`
      // los pone en su sitio después de moverse (la incursión los deja fuera de la puerta).
      if (S.fin !== 'ganas' || siguen) {
        for (const b of bichos) {
          if (b.dead) continue
          mueveBicho(b, dt)
          if (S.fin === 'ganas') siguen(b)
        }
      }
      bichos = bichos.filter((b) => !b.dead)
      separa()
    },
    /** La escolta, o solo el `i`: a un punto, o contigo (sin nada). */
    manda(x, z, i) {
      if (x === undefined) {
        orden = null
        if (i === undefined) ordenes.length = 0
        else ordenes[i] = undefined
        return
      }
      const p = { x, z, a: yo.a }
      C.encierra(p, 1.5)
      orden = p
      escolta.forEach((_, k) => { if (i === undefined || i === k) ordenes[k] = p })
      emite('orden', { x: p.x, z: p.z })
    },
  }
}
