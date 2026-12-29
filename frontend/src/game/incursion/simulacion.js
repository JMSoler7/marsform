/**
 * Las reglas de la incursión, sin dibujo (`docs/diseno.md` §19): llevas un Trípode, te siguen hasta
 * dos autómatas; hay que llegar al nido, poner la carga y salir antes de que reviente. Se avanza
 * con `paso(dt)`; lo que hay que enseñar se deja en `sucesos`.
 *
 * `datos` es lo que contesta `incursion/empezar`. Las cifras, sin equilibrar: a ojo.
 */
import { ALCANCE, azar } from '../muralla/geometria.js'
import { creaCanon } from './mapa.js'

const { hypot, atan2, cos, sin, min, max, PI, sign, abs, sqrt, floor, ceil } = Math

export const CASTAS = [
  { hp: 11, v: 7, s: 0.46, d: 3, r: 0.6 },
  { hp: 30, v: 5, s: 0.7, d: 7, r: 0.95 },
  { hp: 800, v: 3, s: 1.9, d: 34, r: 2.6 },
]
export const YO = {
  vida: 120, cadencia: 0.09, alcance: 27, dano: 5.5, calor: 0.021, enfria: 0.42, bloqueo: 1.3,
  radio: 4.6, golpe: 95, salto: 2.2,
}
export const CARGA = { pone: 13, cerca: 5.5 }
// Lo que aguanta un túnel y lo que le quitan, sea cual sea el taller: tu cañonazo (dos lo sellan) y
// tus balas (unos 10 s disparando). Si apuntas a `mira` o menos de él, una parte (`traspasa`) le
// llega aunque la pare un bicho. La escolta ayuda poco y nunca lo baja de `tope`: sola no lo sella,
// y un cañonazo tuyo tampoco después de ella. `aviso`, a qué distancia se dice cómo se sella.
export const TUNEL = {
  vida: 260, canonazo: 130, bala: 2.7, mira: 2.5, traspasa: 0.8,
  estallido: 20, escolta: 1, tope: 0.6, aviso: 14,
}
// La cuenta atrás: lo que se tarda andando en volver, con este margen, y unos segundos de más.
export const CUENTA = { margen: 1.7, extra: 3, primera: 14 }
const TOPE = 80

export function crearIncursion(datos) {
  const R = azar(datos.semilla ^ 0x1c5)
  const rr = (a, b) => a + R() * (b - a)
  const primera = !!datos.primera
  const nivel = max(1, datos.nivel)
  const C = creaCanon(datos.semilla, { primera, nivel, tuneles: datos.tuneles })
  const [nx, nz] = C.nido
  // Con menos escolta, menos bichos: entrando solo también se puede.
  const acompanado = [0.65, 0.85, 1][min(2, datos.automatas.length - 1)]
  const cuantos = (n) => max(1, Math.round(n * acompanado * min(1.6, 1 + 0.1 * (nivel - 1))
    * (primera ? 0.7 : 1)))
  const aguante = min(1.5, 1 + 0.06 * (nivel - 1))
  const pone = primera ? 9 : CARGA.pone

  const sucesos = []
  const emite = (tipo, o) => sucesos.push({ tipo, ...o })
  const S = {
    t: 0, fase: 'ida', carga: 0, cuenta: 0, fin: null, muertos: 0, temblor: 0,
    recambio: !!C.desvio, oleada: 0, avisado: false, emboscadas: new Set(),
  }
  const mando = { x: 0, z: 0, ax: 10, az: 0, fuego: false, canon: false, salto: false }
  const hace = (o) => ({
    y: 0, a: 0, hp: o.max, down: false, rev: 0, calma: 9, mv: 0, fire: 0, cd: 0, hab: 3, ...o,
  })
  const [jefe, ...resto] = datos.automatas
  const de = (a) => ({
    id: a.id, chasis: a.chasis, nombre: a.nombre, nivel: a.nivel,
    // Lo que da el taller: la vida dice la serie; el daño y la recarga, lo suyo.
    serie: a.serie ?? a.vida / (a.chasis === 'zumbador' ? 70 : 100),
    // Las mejoras de sus cocheras.
    mejoras: a.mejoras ?? {}, blindaje: a.blindaje ?? 1, prisa: a.prisa ?? 1,
    doble: a.doble ?? 0, area: a.area ?? 1,
    recarga: a.recarga, velocidad: a.velocidad,
  })
  const yo = hace({
    ...de(jefe), yo: true, chasis: 'raso', nombre: 'Trípode', x: 0, z: 0,
    max: YO.vida * de(jefe).serie * de(jefe).blindaje, calor: 0, bloqueo: 0, canon: 0, salto: 0, impulso: 0,
  })
  const escolta = resto.slice(0, 2).map((a, i) => hace({
    ...de(a), x: -3, z: i ? 2.5 : -2.5,
    max: (a.chasis === 'remachadora' ? 110 : 90) * de(a).serie * de(a).blindaje,
  }))
  const todos = [yo, ...escolta]
  S.cuenta = C.vuelta / yo.velocidad * CUENTA.margen + (primera ? CUENTA.primera : CUENTA.extra)
  let orden = null
  const sellados = new Set(datos.sellados)
  const tuneles = C.tuneles.slice(0, datos.tuneles).map(([x, z], i) => ({
    i, x, z, hp: TUNEL.vida, max: TUNEL.vida, sale: 1, vivos: 0, sellado: sellados.has(i), estallidos: 0,
  }))
  let bichos = []
  let proyectiles = []
  let serie = 0

  function nace(k, x, z, dormido = false, tunel = null) {
    const d = CASTAS[k]
    const b = {
      uid: ++serie, k, d, x, z, a: rr(-PI, PI), dormido, tunel, sp: rr(0.9, 1.12), ph: rr(0, 6),
      hp: d.hp * aguante, hp0: d.hp * aguante, run: false, bite: 0.8, stun: 0, wind: 0, dead: false, fz: 0, lento: 0,
      cebo: null, think: 0, sale: tunel || !dormido ? 0.5 : 0, meta: [x, z], golpe: 0,
    }
    C.encierra(b, d.r * 0.6)
    // Dónde ha salido.
    b.cuna = [b.x, b.z]
    bichos.push(b)
    if (tunel) tunel.vivos++
    return b
  }
  // Los que duermen: se puede pasar cerca de alguno sin despertarlo, pero el tiro despierta.
  for (const g of C.grupos) {
    const n = cuantos(g.n)
    const gordos = g.gordos ? cuantos(g.gordos) : 0
    for (let i = 0; i < n + gordos; i++) {
      const a = rr(0, PI * 2)
      const q = g.r * sqrt(R())
      nace(i < n ? 0 : 1, g.x + cos(a) * q, g.z + sin(a) * q, true)
    }
  }
  const gigante = primera ? null : nace(2, ...C.guardian, true)

  function despierta(x, z, r) {
    for (const b of bichos) {
      if (!b.dormido || hypot(b.x - x, b.z - z) >= r) continue
      b.dormido = false
      b.stun = rr(0.05, 0.4)
      if (b === gigante) {
        emite('di', { texto: '¡Gigante!', s: 1.6 })
        emite('gigante', { x: b.x, z: b.z })
      }
    }
  }
  function muere(b, dx = 0, dz = 0) {
    if (b.dead) return
    b.dead = true
    S.muertos++
    if (b.tunel) b.tunel.vivos--
    emite('muerte', { uid: b.uid, x: b.x, z: b.z, k: b.k, s: b.d.s, dx, dz, hielo: b.fz > 0 })
  }
  function hiere(b, n, dx, dz) {
    b.hp -= n
    b.golpe = 0.1
    if (b.dormido) despierta(b.x, b.z, 7)
    if (b.hp <= 0) muere(b, dx, dz)
  }
  function hiereA(m, n) {
    if (m.down || S.fin || (m.yo && yo.impulso > 0)) return
    m.hp -= primera ? n * 0.6 : n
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
    if (m.yo) acaba('caes')
    else emite('di', { texto: `${m.nombre} caída`, s: 2 })
  }
  function acaba(fin) {
    if (S.fin) return
    S.fin = fin
    emite('fin', { ganada: fin === 'ganas' })
  }
  function danaTunel(t, n, mio) {
    t.hp -= mio ? n : min(n, max(0, t.hp - t.max * TUNEL.tope))
    if (t.hp > 0 || t.sellado) return
    t.sellado = true
    emite('sellado', { x: t.x, z: t.z })
    emite('di', { texto: 'Túnel sellado', s: 1.4 })
  }
  function estalla(x, z, r, n, aTunel = TUNEL.estallido) {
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
    for (const t of tuneles) {
      if (t.sellado || hypot(t.x - x, t.z - z) >= r + 1.5) continue
      t.estallidos++
      danaTunel(t, aTunel, aTunel === TUNEL.canonazo)
    }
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
    hiere(otro, dano, (otro.x - primero.x) / l, (otro.z - primero.z) / l)
  }

  /** Un tiro de `m` hacia (dx, dz): da en lo primero que encuentra, o en la pared. */
  function tiro(m, dx, dz, dano) {
    const x0 = m.x + dx * 1.2
    const z0 = m.z + dz * 1.2
    let t = 1
    let quien = null
    while (t < YO.alcance && C.pared(x0 + dx * t, z0 + dz * t).d < 0) t += 0.8
    // Los túneles abiertos que cruza el tiro antes de la pared.
    const cruza = tuneles.filter((u) => {
      const a = (u.x - x0) * dx + (u.z - z0) * dz
      return !u.sellado && a > 0 && a < t && abs((u.x - x0) * dz - (u.z - z0) * dx) < 1.3
    })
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
    if (quien?.d) hiere(quien, dano, dx, dz)
    if (quien?.d && m.doble) segundoTiro(m, quien, dano * m.doble)
    // Con la cadencia salen más balas: cada una le quita menos al túnel.
    const boca = m.yo ? TUNEL.bala / m.prisa : TUNEL.escolta
    if (quien && !quien.d) danaTunel(quien, boca, m.yo)
    // Los que salen no le hacen de escudo al que apuntas.
    else if (m.yo) {
      const u = cruza.find((o) => hypot(o.x - mando.ax, o.z - mando.az) < TUNEL.mira)
      if (u) danaTunel(u, boca * TUNEL.traspasa, true)
    }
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
    if (mando.salto && yo.salto <= 0 && l > 0.1) {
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
    yo.x += mx * yo.velocidad * dt
    yo.z += mz * yo.velocidad * dt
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
        yo.cd += YO.cadencia / yo.prisa
        yo.fire = 0.06
        const g = yo.a + rr(-0.035, 0.035)
        tiro(yo, cos(g), sin(g), YO.dano * yo.serie)
        yo.calor += YO.calor / yo.prisa
        if (yo.calor >= 1) {
          yo.bloqueo = YO.bloqueo
          emite('recalentada')
          break
        }
      }
      despierta(yo.x, yo.z, 13)
    } else yo.calor = max(0, yo.calor - YO.enfria * dt)
    if (yo.cd < 0) yo.cd = 0
    if (mando.canon && yo.canon <= 0) {
      yo.canon = yo.recarga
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
      golpe: YO.golpe * m.serie, radio: YO.radio * m.area,
      aTunel: m.yo ? TUNEL.canonazo : TUNEL.estallido,
    })
    emite('canonazo', { x: m.x, z: m.z, a: atan2(z - m.z, x - m.x) })
  }

  /** La habilidad de quien te sigue, en su versión más simple. `cerca`, el bicho más a mano. */
  function habilidad(m, cerca, c) {
    const juntos = (x, z, r) => bichos.filter((b) => !b.dead && !b.dormido && hypot(b.x - x, b.z - z) < r)
    if (m.hab > 0 || !cerca) return
    if (m.chasis === 'raso' && c > 5) {
      if (juntos(cerca.x, cerca.z, 4).length < 4) return
      obus(m, cerca.x, cerca.z)
    } else if (m.chasis === 'cryo' && c < 9) {
      const grupo = juntos(cerca.x, cerca.z, 5 * m.area)
      if (grupo.length < 4 && cerca.k !== 2) return
      for (const b of grupo) b.fz = b.k === 2 ? 1.2 : 2.6
      emite('hielo', { x: cerca.x, z: cerca.z })
    } else if (m.chasis === 'rodillo' && c < 4) {
      estalla(m.x, m.z, 4 * m.area, 45 * m.serie)
    } else if (m.chasis === 'mortero' && c < 11) {
      for (const b of juntos(cerca.x, cerca.z, 5 * m.area)) b.lento = 5
      emite('barrera', { x: cerca.x, z: cerca.z })
    } else if (m.chasis === 'zumbador' && c < 9) {
      for (const b of juntos(m.x, m.z, 10 * m.area)) b.cebo = { m, s: 4 }
      emite('senuelo', { x: m.x, z: m.z })
    } else return
    m.hab = m.recarga
  }

  function mueveEscolta(m, i, dt) {
    if (m.down) {
      if (hypot(m.x - yo.x, m.z - yo.z) < 3.2) m.rev += dt
      else m.rev = max(0, m.rev - dt)
      if (m.rev > 2) {
        m.down = false
        m.hp = m.max * 0.5
        m.rev = 0
        emite('levanta', { x: m.x, z: m.z })
      }
      return
    }
    // Detrás de ti, uno a cada lado, o donde los hayas mandado.
    const lado = i ? 1 : -1
    const meta = orden
      ? { x: orden.x + lado * 1.4 * sin(orden.a), z: orden.z + lado * 1.4 * cos(orden.a) }
      : {
        x: yo.x - cos(yo.a) * 2.2 - sin(yo.a) * 2.7 * lado,
        z: yo.z - sin(yo.a) * 2.2 + cos(yo.a) * 2.7 * lado,
      }
    C.encierra(meta, 1)
    const q = hypot(meta.x - m.x, meta.z - m.z)
    m.mv = 0
    if (q > 0.7) {
      const [gx, gz] = C.rumbo(m, meta)
      const l = hypot(gx - m.x, gz - m.z) || 1
      const v = min(q * 4, q > 9 ? 12 : 8.6) * dt
      m.x += ((gx - m.x) / l) * min(v, l)
      m.z += ((gz - m.z) / l) * min(v, l)
      m.mv = 1
      m.a = atan2(gz - m.z, gx - m.x)
    }
    C.encierra(m, 0.9)
    m.fire = max(0, m.fire - dt)
    m.cd -= dt
    m.hab -= dt
    let cerca = null
    let c = 13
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
      if (m.cd <= 0 && C.recto(m.x, m.z, cerca.x, cerca.z, 0)) {
        m.cd = (m.chasis === 'raso' ? 0.22 : 0.34) / m.prisa
        m.fire = 0.08
        tiro(m, cos(m.a), sin(m.a), 4 * m.serie)
      }
      habilidad(m, cerca, c)
    }
    if (m.chasis === 'remachadora') {
      for (const o of todos) {
        if (o.down || o.hp >= o.max || o.calma <= 1.2 || hypot(o.x - m.x, o.z - m.z) >= 8) continue
        o.hp = min(o.max, o.hp + (o.yo ? 6 : 4) * dt)
        if (o.yo && m.hab <= 0) {
          m.hab = 0.35
          emite('repara', { x: o.x, z: o.z })
        }
      }
    }
  }

  function mueveBicho(b, dt) {
    b.golpe = max(0, b.golpe - dt)
    if (b.sale > 0) b.sale -= dt
    b.run = false
    if (b.fz > 0) {
      b.fz -= dt
      return
    }
    if (b.lento > 0) b.lento -= dt
    if (b.cebo && ((b.cebo.s -= dt) <= 0 || b.cebo.m.down)) b.cebo = null
    if (b.dormido) {
      const r = b.k === 2 ? 8 : 7.5
      if (todos.some((m) => !m.down && hypot(m.x - b.x, m.z - b.z) < r)) despierta(b.x, b.z, 5)
      return
    }
    if (b.stun > 0) {
      b.stun -= dt
      return
    }
    let m = b.cebo?.m ?? null
    if (!m) {
      let q = Infinity
      for (const o of todos) {
        if (o.down) continue
        const d = hypot(o.x - b.x, o.z - b.z) * (o.yo ? 0.8 : 1)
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
          for (const o of todos) if (hypot(o.x - b.x, o.z - b.z) < 5.6) hiereA(o, b.d.d)
        }
        return
      }
      b.bite -= dt
      if (q < 4.4 && b.bite <= 0) {
        b.wind = 0.95
        return
      }
    } else if (q < b.d.r + 1.15) {
      b.a = atan2(m.z - b.z, m.x - b.x)
      b.bite -= dt
      if (b.bite <= 0) {
        b.bite = 0.8
        hiereA(m, b.d.d)
        emite('mordisco')
      }
      return
    }
    b.think -= dt
    if (b.think <= 0) {
      b.think = rr(0.2, 0.4)
      b.meta = C.rumbo(b, m)
    }
    const [gx, gz] = hypot(b.meta[0] - b.x, b.meta[1] - b.z) < 1 ? [m.x, m.z] : b.meta
    const a = atan2(gz - b.z, gx - b.x)
    const giro = atan2(sin(a - b.a), cos(a - b.a))
    b.a += sign(giro) * min(abs(giro), 9 * dt)
    // En la huida corren más: no se les deja atrás del todo.
    const v = b.d.v * b.sp * (S.fase === 'huida' && b.k < 2 && !primera ? 1.12 : 1)
      * (b.lento > 0 ? 0.4 : 1)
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
      for (const m of todos) {
        if (m.down) continue
        const dx = a.x - m.x
        const dz = a.z - m.z
        const q = hypot(dx, dz) || 0.01
        const l = a.d.r + 0.8
        if (q < l) {
          a.x += (dx / q) * (l - q)
          a.z += (dz / q) * (l - q)
        }
      }
      C.encierra(a, a.d.r * 0.6)
    }
  }

  function salen(dt) {
    const vivos = bichos.reduce((n, b) => n + (!b.dead && !b.dormido), 0)
    const huye = S.fase === 'huida'
    const flojo = primera ? 2 : 1
    for (const t of tuneles) {
      if (t.sellado || hypot(t.x - yo.x, t.z - yo.z) > (huye ? 34 : 21)) continue
      t.sale -= dt
      if (t.sale <= 0 && t.vivos < (huye ? 16 : 14) * acompanado / flojo && vivos < TOPE) {
        t.sale = (huye ? 0.5 : 0.7) * flojo / acompanado
        nace(R() < 0.22 ? 1 : 0, t.x + rr(-0.6, 0.6), t.z + rr(-0.6, 0.6), false, t)
        emite('sale', { x: t.x, z: t.z })
      }
    }
    if (S.fase === 'carga' || (huye && hypot(yo.x - nx, yo.z - nz) < 35)) {
      S.oleada -= dt
      if (S.oleada <= 0 && vivos < TOPE - 8) {
        S.oleada = (huye ? 1.2 : 1.7) * flojo
        const [x, z] = C.grietas[floor(R() * C.grietas.length)]
        for (let i = 0; i < cuantos(huye ? 6 : 7); i++) nace(R() < 0.2 ? 1 : 0, x + rr(-2, 2), z + rr(-2, 2))
        emite('sale', { x, z })
      }
    }
    // En la huida, en cada paso hay unos cuantos que salen del suelo por delante.
    if (!huye) return
    C.emboscadas.forEach(([x, z], i) => {
      if (S.emboscadas.has(i) || hypot(x - yo.x, z - yo.z) > 17) return
      S.emboscadas.add(i)
      for (let k = 0; k < cuantos(C.enEmboscada); k++) nace(k % 4 === 3 ? 1 : 0, x + rr(-3, 3), z + rr(-3, 3))
      emite('brota', { x, z })
    })
  }

  /** Cómo se sella, una sola vez: con el primer túnel abierto que tengas cerca. */
  function avisa() {
    if (S.avisado || !tuneles.some((t) => !t.sellado && hypot(t.x - yo.x, t.z - yo.z) < TUNEL.aviso)) return
    S.avisado = true
    emite('di', { texto: 'Séllalo a cañonazos: dejarán de salir', s: 4 })
  }

  function mision(dt) {
    const q = hypot(yo.x - nx, yo.z - nz)
    if (S.recambio && hypot(yo.x - C.desvio[0], yo.z - C.desvio[1]) < 2.4) {
      S.recambio = false
      yo.max += 50
      yo.hp = yo.max
      for (const m of escolta) if (!m.down) m.hp = m.max
      emite('recambio', { x: C.desvio[0], z: C.desvio[1] })
      emite('di', { texto: '+50 de blindaje', s: 2 })
    }
    if (S.fase === 'ida' && q < CARGA.cerca) {
      S.fase = 'carga'
      despierta(nx, nz, 20)
      emite('di', { texto: 'Aguanta aquí', s: 2.4 })
      emite('oleada')
    }
    if (S.fase === 'carga') {
      if (q < CARGA.cerca) S.carga = min(1, S.carga + dt / pone)
      if (S.carga >= 1) {
        S.fase = 'huida'
        orden = null
        S.oleada = 0.5
        emite('di', { texto: '¡Sal de aquí!', s: 2.6 })
        emite('oleada')
      }
    }
    if (S.fase === 'huida') {
      const antes = ceil(S.cuenta)
      S.cuenta -= dt
      if (S.cuenta < 10 && ceil(S.cuenta) < antes) emite('pita')
      if (hypot(yo.x - C.salida[0], yo.z - C.salida[1]) < 6) acaba('ganas')
      else if (S.cuenta <= 0) {
        S.cuenta = 0
        // La explosión te pilla dentro.
        yo.down = true
        acaba('revienta')
      }
    }
  }

  function paso(dt) {
    S.temblor = max(0, S.temblor - dt * 1.4)
    if (!S.fin) {
      S.t += dt
      for (const m of todos) m.calma += dt
      mueveYo(dt)
      escolta.forEach((m, i) => mueveEscolta(m, i, dt))
      if (!S.fin) salen(dt)
      if (!S.fin) avisa()
      if (!S.fin) mision(dt)
    }
    for (const p of proyectiles) {
      p.t += dt / p.dura
      if (p.t >= 1) estalla(p.x1, p.z1, p.radio, p.golpe, p.aTunel)
    }
    proyectiles = proyectiles.filter((p) => p.t < 1)
    if (S.fin !== 'ganas') for (const b of bichos) if (!b.dead) mueveBicho(b, dt)
    bichos = bichos.filter((b) => !b.dead)
    separa()
  }

  return {
    S, canon: C, pista: datos.pista ?? null, yo, escolta, tuneles, mando, sucesos, paso, primera,
    get bichos() { return bichos },
    get proyectiles() { return proyectiles },
    get orden() { return orden },
    /** La escolta: a un punto, o contigo (sin nada). */
    manda(x, z) {
      if (x === undefined) {
        orden = null
        return
      }
      const p = { x, z, a: yo.a }
      C.encierra(p, 1.5)
      orden = p
      emite('orden', { x: p.x, z: p.z })
    },
    rendirse() { acaba('retirada') },
    /** Lo que se le manda al servidor. */
    resultado() {
      return {
        ganada: S.fin === 'ganas',
        sellados: tuneles.filter((t) => t.sellado).map((t) => t.i),
        duracion: S.t,
        caidos: todos.filter((m) => m.down).map((m) => m.id),
      }
    },
  }
}
