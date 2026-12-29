/**
 * PROTOTIPO, para jugar y decidir. El saqueo, sin dibujo: un campo abierto con seis vetas. Picar y
 * disparar hacen ruido, y el ruido trae hordas. Se llama a la nave desde cualquier sitio y se
 * aguanta hasta que baja; vaciadas todas las vetas, viene sola. Si caes, se pierde casi todo.
 */
import { ALCANCE, azar } from '../game/muralla/geometria.js'
import { creaCampo } from './mapa.js'

const { hypot, atan2, cos, sin, min, max, PI, sign, abs, sqrt, floor } = Math

export const CASTAS = [
  { hp: 11, v: 7, s: 0.46, d: 3, r: 0.6 },
  { hp: 30, v: 5, s: 0.7, d: 7, r: 0.95 },
  { hp: 800, v: 3, s: 1.9, d: 34, r: 2.6 },
]
export const YO = {
  vida: 120, cadencia: 0.09, alcance: 27, dano: 5.5, calor: 0.021, enfria: 0.42, bloqueo: 1.3,
  radio: 4.6, golpe: 95, salto: 2.2,
}
/** Lo que vale cada veta, en monedas. */
export const VETAS = [60, 110, 190, 320, 520, 850]
export const PICA = { cerca: 3.6, tarda: [4, 5, 6, 7, 8, 9] }
export const NAVE = { tarda: 10, sola: 6, espera: 16, cerca: 3 }
/** Lo que se salva de la bodega si caes, y lo que se suma por vaciar el campo entero. */
export const SALVA = 0.2
export const PLENO = 0.25
/** Lo que sube el ruido, de 0 a 1: por segundo picando o disparando, por cañonazo y porque sí. */
export const RUIDO = { pica: 0.045, dispara: 0.034, canon: 0.035, solo: 0.012 }
/** Los segundos de aviso antes de que llegue la horda. */
export const AVISO = 4
// Lo que crece por veta vaciada lo que aguantan y lo que muerden.
const DURO = { vida: 0.3, dano: 0.42 }
export const TIPOS = {
  tranquilo: { nombre: 'Tranquilo', bichos: 0.8, gordos: 0.8, ruido: 0.85, gigantes: [], paga: 0.8 },
  enjambre: { nombre: 'Enjambre', bichos: 1.5, gordos: 0.4, ruido: 1, gigantes: [], paga: 1.2 },
  blindados: { nombre: 'Blindados', bichos: 0.75, gordos: 2.6, ruido: 1, gigantes: [], paga: 1.25 },
  alerta: { nombre: 'Alerta', bichos: 0.8, gordos: 1, ruido: 1.5, gigantes: [], paga: 1.3 },
  guarida: { nombre: 'Guarida', bichos: 0.8, gordos: 1, ruido: 1, gigantes: [3, 5], paga: 1.4 },
}
const TOPE = 80

export function crearSaqueo(datos) {
  const tipo = TIPOS[datos.tipo]
  const R = azar(datos.semilla ^ 0x1c5)
  const rr = (a, b) => a + R() * (b - a)
  const nivel = max(1, datos.nivel)
  const C = creaCampo(datos.semilla)
  // Con menos escolta, menos bichos: entrando solo también se puede.
  const acompanado = [0.65, 0.85, 1][min(2, datos.automatas.length - 1)]
  const cuantos = (n) => max(1, Math.round(n * acompanado * min(1.6, 1 + 0.07 * (nivel - 1))))
  // Cuanto más adentro, más duros.
  const aguante = (sala) => (1 + 0.09 * (nivel - 1)) * (1 + DURO.vida * sala)
  const paga = tipo.paga * (1 + 0.22 * (nivel - 1))

  const sucesos = []
  const emite = (tipo, o) => sucesos.push({ tipo, ...o })
  const S = {
    t: 0, fin: null, muertos: 0, temblor: 0, vacias: 0, monedas: 0, material: 0,
    nave: null, oleada: 0, ruido: 0, hordas: 0, viene: null, picando: null, pleno: false,
  }
  const vetas = C.vetas.map(([x, z], i) => ({
    i, x, z, valor: Math.round(VETAS[i] * paga), pica: 0, vacia: false,
  }))
  let sueltas = []
  const mando = { x: 0, z: 0, ax: 10, az: 0, fuego: false, canon: false, salto: false, nave: false }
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
  let orden = null
  let bichos = []
  let proyectiles = []
  let serie = 0

  function nace(k, x, z, dormido = false, sala = S.vacias) {
    const d = CASTAS[k]
    const vida = d.hp * aguante(k === 2 ? 0 : sala)
    const b = {
      uid: ++serie, k, d, x, z, a: rr(-PI, PI), dormido, sp: rr(0.9, 1.12), ph: rr(0, 6),
      hp: vida, hp0: vida, sala, run: false, bite: 0.8, stun: 0, wind: 0, dead: false, fz: 0, lento: 0,
      cebo: null, think: 0, sale: dormido ? 0 : 0.5, meta: [x, z], golpe: 0,
    }
    C.encierra(b, d.r * 0.6)
    bichos.push(b)
    b.suelto = !dormido
    return b
  }
  // Los que duermen junto a cada veta: más, y más gordos, cuanto más vale.
  vetas.forEach((v) => {
    const n = cuantos((7 + v.i * 7) * tipo.bichos)
    const gordos = Math.round(v.i * 1.6 * tipo.gordos)
    for (let i = 0; i < n + gordos; i++) {
      const a = rr(0, PI * 2)
      const q = 2.5 + 6 * sqrt(R())
      nace(i < n ? 0 : 1, v.x + cos(a) * q, v.z + sin(a) * q, true, v.i)
    }
    if (tipo.gigantes.includes(v.i)) nace(2, v.x + 5, v.z - 3, true, v.i)
  })

  function despierta(x, z, r) {
    for (const b of bichos) {
      if (!b.dormido || hypot(b.x - x, b.z - z) >= r) continue
      b.dormido = false
      b.stun = rr(0.05, 0.4)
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
    // Los de las hordas sueltan poco: que no salga a cuenta quedarse a criarlos.
    if (b.k || R() < (b.suelto ? 0.12 : 0.4)) {
      const vale = [2, 6, 110][b.k] * (1 + 0.2 * b.sala) * paga * (b.suelto && b.k < 2 ? 0.5 : 1)
      for (let i = 0; i < [1, 2, 12][b.k]; i++) {
        const a = rr(0, PI * 2)
        const o = { x: b.x + cos(a) * rr(0.3, 1.6 + b.k), z: b.z + sin(a) * rr(0.3, 1.6 + b.k), v: vale / [1, 2, 12][b.k], t: 0 }
        C.encierra(o, 0.6)
        sueltas.push(o)
      }
    }
    emite('muerte', { uid: b.uid, x: b.x, z: b.z, k: b.k, s: b.d.s, dx, dz, hielo: b.fz > 0 })
  }
  function hiere(b, n, dx, dz) {
    b.hp -= n
    b.golpe = 0.1
    if (b.dormido) despierta(b.x, b.z, 7)
    if (b.hp <= 0) muere(b, dx, dz)
  }
  function hiereA(m, n, sala = 0) {
    if (m.down || S.fin || (m.yo && yo.impulso > 0)) return
    m.hp -= n * (1 + 0.07 * (nivel - 1)) * (1 + DURO.dano * sala)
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
    if (fin !== 'ganas') {
      S.perdido = Math.round(S.monedas * (1 - SALVA))
      S.monedas *= SALVA
      S.material *= SALVA
    }
    emite('fin', { ganada: fin === 'ganas' })
  }
  function estalla(x, z, r, n) {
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
    despierta(x, z, 16)
  }

  /** Un tiro de `m` hacia (dx, dz): da en lo primero que encuentra, o en la pared. */
  function tiro(m, dx, dz, dano) {
    const x0 = m.x + dx * 1.2
    const z0 = m.z + dz * 1.2
    let t = 1
    let quien = null
    while (t < YO.alcance && C.pared(x0 + dx * t, z0 + dz * t).d < 0) t += 0.8
    for (const b of bichos) {
      if (b.dead) continue
      const a = (b.x - x0) * dx + (b.z - z0) * dz
      if (a < 0 || a > t) continue
      if (abs((b.x - x0) * dz - (b.z - z0) * dx) < b.d.r + 0.12) {
        t = a
        quien = b
      }
    }
    const a = [x0 + dx * t, quien?.d ? quien.d.s * 1.6 : 0.7, z0 + dz * t]
    emite('tiro', { de: [x0, 1.5, z0], a, dio: !!quien?.d, yo: !!m.yo })
    if (quien?.d) hiere(quien, dano, dx, dz)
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
        S.ruido += (RUIDO.dispara * YO.cadencia / yo.prisa) * tipo.ruido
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
      S.ruido += RUIDO.canon * tipo.ruido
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
        o.hp = min(o.max, o.hp + (o.yo ? 3.5 : 3) * dt)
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
    const [gx, gz] = hypot(b.meta[0] - b.x, b.meta[1] - b.z) < 1 ? [m.x, m.z] : b.meta
    const a = atan2(gz - b.z, gx - b.x)
    const giro = atan2(sin(a - b.a), cos(a - b.a))
    b.a += sign(giro) * min(abs(giro), 9 * dt)
    const v = b.d.v * b.sp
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

  /** De dónde viene la próxima: fuera de la vista, dentro del cráter y sin repetir el lado. */
  let ultimo = rr(0, PI * 2)
  function deDonde() {
    for (let i = 0; i < 40; i++) {
      const a = ultimo + PI + rr(-1.7, 1.7)
      const o = { x: yo.x + cos(a) * 27, z: yo.z + sin(a) * 27, a }
      if (C.pared(o.x, o.z).d > -2) continue
      ultimo = a
      return o
    }
    const o = { x: yo.x * 0.2, z: yo.z * 0.2 }
    return { ...o, a: atan2(o.z - yo.z, o.x - yo.x) }
  }
  const vivos = () => bichos.reduce((n, b) => n + (!b.dead && !b.dormido), 0)
  function horda(o, n, gordos) {
    for (let i = 0; i < n; i++) nace(R() < gordos ? 1 : 0, o.x + rr(-3.5, 3.5), o.z + rr(-3.5, 3.5))
    emite('sale', { x: o.x, z: o.z })
  }

  function salen(dt) {
    if (S.viene) {
      S.viene.falta -= dt
      if (S.viene.falta <= 0) {
        const o = S.viene
        S.viene = null
        if (vivos() < TOPE - 15) {
          // Las grandes se parten en dos lados, y la flecha enseña los dos.
          if (o.otro) {
            horda(o, o.n >> 1, o.gordos)
            horda(o.otro, o.n >> 1, o.gordos)
          } else horda(o, o.n, o.gordos)
        }
      }
    }
    const avisa = (n, gordos, falta) => {
      const o = deDonde()
      S.viene = { ...o, n, gordos, falta, otro: S.vacias >= 3 ? deDonde() : null }
      emite('oleada')
    }
    if (S.nave) {
      // Con la nave en camino no hay barra que valga: llegan seguidas, y también se avisa de dónde.
      S.oleada -= dt
      if (S.oleada <= 0 && !S.viene) {
        S.oleada = 3.4
        avisa(cuantos((6 + S.vacias * 3.6) * (0.6 + tipo.bichos * 0.4)), 0.1 + S.vacias * 0.04, 1.5)
      }
      return
    }
    // Hasta la primera veta no hay prisa.
    if (S.vacias || S.picando) S.ruido += RUIDO.solo * dt
    if (S.ruido < 1 || S.viene) {
      S.ruido = min(1, S.ruido)
      return
    }
    S.ruido = 0
    S.hordas++
    avisa(cuantos((8 + S.hordas * 2.5 + S.vacias * 4) * (0.4 + tipo.bichos * 0.6)), min(0.5, (0.08 + S.vacias * 0.05) * tipo.gordos), AVISO)
  }

  function llama(falta, texto) {
    const p = C.pista(yo.x, yo.z)
    S.nave = { ...p, falta, tarda: falta, espera: NAVE.espera }
    S.oleada = 1
    emite('llama', p)
    emite('di', { texto, s: 2.6 })
  }

  function saqueo(dt) {
    S.picando = null
    for (const v of vetas) {
      if (v.vacia || hypot(v.x - yo.x, v.z - yo.z) > PICA.cerca) continue
      if (!v.pica) despierta(v.x, v.z, 11)
      S.picando = v
      S.ruido += RUIDO.pica * dt * tipo.ruido
      const antes = floor(v.pica * 8)
      v.pica = min(1, v.pica + dt / PICA.tarda[v.i])
      // Lo picado ya va a la bodega, a trozos.
      if (floor(v.pica * 8) > antes) {
        const trozo = v.valor / 8
        if (datos.recurso === 'monedas') S.monedas += trozo
        else {
          S.monedas += trozo * 0.35
          S.material += trozo / 11
        }
        emite('trozo', { x: v.x, z: v.z })
      }
      if (v.pica < 1) continue
      v.vacia = true
      S.vacias++
      emite('vacia', { x: v.x, z: v.z, i: v.i })
      if (S.vacias < vetas.length) continue
      S.pleno = true
      emite('pleno')
      if (!S.nave) llama(NAVE.sola, 'Campo vacío: la nave viene a por ti')
    }

    for (const o of sueltas) {
      o.t += dt
      const q = hypot(o.x - yo.x, o.z - yo.z)
      if (q < 6 && o.t > 0.25) {
        const v = min(q, (9 + (6 - q) * 5) * dt)
        o.x += ((yo.x - o.x) / (q || 1)) * v
        o.z += ((yo.z - o.z) / (q || 1)) * v
      }
      if (q < 1.3) {
        o.fuera = true
        S.monedas += o.v
        emite('moneda', { x: o.x, z: o.z })
      }
    }
    sueltas = sueltas.filter((o) => !o.fuera)

    const n = S.nave
    if (mando.nave && !n) {
      llama(NAVE.tarda, 'Aguanta: la nave baja aquí')
      despierta(yo.x, yo.z, 14)
    }
    mando.nave = false
    if (n) {
      if (n.falta > 0) {
        n.falta -= dt
        if (n.falta <= 0) {
          emite('aterriza', { x: n.x, z: n.z })
          emite('di', { texto: '¡Sube a la nave!', s: 2 })
          // El chorro barre lo que haya debajo.
          for (const b of bichos) if (!b.dead && hypot(b.x - n.x, b.z - n.z) < 5) hiere(b, 60, (b.x - n.x) / 5, (b.z - n.z) / 5)
        }
      } else {
        n.espera -= dt
        if (hypot(yo.x - n.x, yo.z - n.z) < NAVE.cerca) {
          if (S.pleno) {
            S.extra = S.monedas * PLENO
            S.monedas += S.extra
            S.material *= 1 + PLENO
          }
          acaba('ganas')
        }
        else if (n.espera <= 0) {
          S.nave = null
          emite('di', { texto: 'La nave se ha ido', s: 2 })
        }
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
      if (!S.fin) saqueo(dt)
    }
    for (const p of proyectiles) {
      p.t += dt / p.dura
      if (p.t >= 1) estalla(p.x1, p.z1, p.radio, p.golpe)
    }
    proyectiles = proyectiles.filter((p) => p.t < 1)
    if (S.fin !== 'ganas') for (const b of bichos) if (!b.dead) mueveBicho(b, dt)
    bichos = bichos.filter((b) => !b.dead)
    separa()
  }

  return {
    S, canon: C, pista: { hielo: 'hielo', metales: 'deposito' }[datos.recurso] ?? null, recurso: datos.recurso,
    yo, escolta, vetas, mando, sucesos, paso, tipo, nivel,
    get bichos() { return bichos },
    get sueltas() { return sueltas },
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
  }
}
