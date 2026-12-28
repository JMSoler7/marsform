/**
 * PROTOTIPO, para jugar y decidir. Las reglas de la incursión, sin dibujo: llevas un Trípode, te
 * siguen la Nevera y la Remachadora; hay que llegar al nido, poner la carga y salir antes de que
 * reviente. Se avanza con `paso(dt)`; lo que hay que enseñar se deja en `sucesos`.
 */
import { azar } from '../game/muralla/geometria'
import { DESVIO, encierra, GRIETAS, NIDO, NODOS, pared, recto, rumbo, SALIDA, TUNELES } from './mapa'

const { hypot, atan2, cos, sin, min, max, PI, sign } = Math
export const CASTAS = [
  { hp: 11, v: 7, s: 0.46, d: 3, r: 0.6 },
  { hp: 30, v: 5, s: 0.7, d: 7, r: 0.95 },
  { hp: 800, v: 3, s: 1.9, d: 34, r: 2.6 },
]
export const YO = { vida: 120, v: 7.8, dano: 5.5, cadencia: 0.09, alcance: 27, calor: 0.021, enfria: 0.42, bloqueo: 1.3, canon: 4.5, radio: 4.6, golpe: 95, salto: 2.2 }
export const CARGA = { pone: 13, cuenta: 28, cerca: 5.5 }
const TOPE = 80

export function crearIncursion(semilla = 7) {
  const R = azar(semilla)
  const rr = (a, b) => a + R() * (b - a)
  const sucesos = []
  const emite = (tipo, o) => sucesos.push({ tipo, ...o })
  const S = { t: 0, fase: 'ida', carga: 0, cuenta: CARGA.cuenta, fin: null, muertos: 0, sellados: 0, temblor: 0, recambio: true, oleada: 0, emboscadas: new Set() }
  const mando = { x: 0, z: 0, ax: 10, az: 0, fuego: false, canon: false, salto: false }
  const hace = (o) => ({ y: 0, a: 0, hp: o.max, down: false, rev: 0, calma: 9, mv: 0, fire: 0, cd: 0, ...o })
  const yo = hace({ yo: true, chasis: 'raso', nombre: 'Trípode', x: 0, z: 0, max: YO.vida, calor: 0, bloqueo: 0, canon: 0, salto: 0, impulso: 0 })
  const escolta = [
    hace({ chasis: 'cryo', nombre: 'Nevera', x: -3, z: -2.5, max: 90, hab: 4 }),
    hace({ chasis: 'remachadora', nombre: 'Remachadora', x: -3, z: 2.5, max: 110, hab: 0 }),
  ]
  const todos = [yo, ...escolta]
  let orden = null
  const tuneles = TUNELES.map(([x, z]) => ({ x, z, hp: 260, max: 260, sale: 1, vivos: 0, sellado: false }))
  let bichos = []
  let proyectiles = []
  let serie = 0

  function nace(k, x, z, dormido = false, tunel = null) {
    const d = CASTAS[k]
    const b = { id: ++serie, k, d, x, z, a: rr(-PI, PI), hp: d.hp, dormido, tunel, sp: rr(0.9, 1.12), ph: rr(0, 6), run: false, bite: 0.8, stun: 0, wind: 0, dead: 0, rx: 0, fz: 0, think: 0, sale: tunel || !dormido ? 0.5 : 0, meta: [x, z], golpe: 0 }
    encierra(b, d.r * 0.6)
    bichos.push(b)
    if (tunel) tunel.vivos++
    return b
  }
  const grupo = (x, z, r, n, gordos = 0) => { for (let i = 0; i < n + gordos; i++) { const a = rr(0, PI * 2); const q = r * Math.sqrt(R()); nace(i < n ? 0 : 1, x + cos(a) * q, z + sin(a) * q, true) } }
  // Los que duermen: se puede pasar cerca de alguno sin despertarlo, pero el tiro despierta.
  grupo(22, -6, 3.5, 10); grupo(41, -9, 6.5, 20, 4); grupo(57, 4, 3.5, 14, 3); grupo(77, 11, 7.5, 26, 7)
  grupo(94, -2, 3.5, 14, 5); grupo(116, -10, 9, 22, 7); grupo(42, -30, 4, 14, 5)
  const gigante = nace(2, NIDO[0] + 7, NIDO[1] - 3, true)

  function despierta(x, z, r) { for (const b of bichos) if (b.dormido && hypot(b.x - x, b.z - z) < r) { b.dormido = false; b.stun = rr(0.05, 0.4); if (b === gigante) { emite('di', { texto: '¡Gigante!', s: 1.6 }); emite('gigante', { x: b.x, z: b.z }) } } }
  function muere(b, dx = 0, dz = 0) {
    if (b.dead) return
    b.dead = 0.001; b.volteo = R() < 0.6; b.vx = dx * rr(4, 11); b.vz = dz * rr(4, 11)
    S.muertos++
    if (b.tunel) b.tunel.vivos--
    emite('muerte', { x: b.x, z: b.z, k: b.k, dx, dz })
  }
  function hiere(b, n, dx, dz) {
    b.hp -= n; b.golpe = 0.1
    if (b.dormido) despierta(b.x, b.z, 7)
    if (b.hp <= 0) muere(b, dx, dz)
  }
  function hiereA(m, n) {
    if (m.down || S.fin || (m.yo && yo.impulso > 0)) return
    m.hp -= n; m.calma = 0
    if (m.yo) { emite('golpe', { n }); S.temblor = max(S.temblor, 0.2) }
    if (m.hp <= 0) {
      m.hp = 0; m.down = true; m.rev = 0
      emite('caida', { x: m.x, z: m.z, nombre: m.nombre })
      if (m.yo) { S.fin = 'caes'; emite('fin', { ganada: false }) } else emite('di', { texto: `${m.nombre} ha caído: quédate a su lado`, s: 2.4 })
    }
  }
  function estalla(x, z, r, n) {
    emite('estallido', { x, z, r })
    S.temblor = max(S.temblor, 0.45)
    for (const b of bichos) { if (b.dead) continue; const q = hypot(b.x - x, b.z - z); if (q < r + b.d.r) hiere(b, n * (q < r * 0.5 ? 1 : 0.65), (b.x - x) / (q || 1), (b.z - z) / (q || 1)) }
    for (const t of tuneles) if (!t.sellado && hypot(t.x - x, t.z - z) < r + 1.5) danaTunel(t, 70)
    despierta(x, z, 16)
  }
  function danaTunel(t, n) {
    t.hp -= n
    if (t.hp <= 0 && !t.sellado) { t.sellado = true; S.sellados++; emite('sellado', { x: t.x, z: t.z }); emite('di', { texto: 'Túnel sellado', s: 1.4 }) }
  }

  /** Un tiro de `m` hacia (dx, dz): da en lo primero que encuentra, o en la pared. */
  function tiro(m, dx, dz, dano) {
    const x0 = m.x + dx * 1.2; const z0 = m.z + dz * 1.2
    let t = 1; let quien = null
    while (t < YO.alcance && pared(x0 + dx * t, z0 + dz * t).d < 0) t += 0.8
    for (const b of bichos) {
      if (b.dead) continue
      const a = (b.x - x0) * dx + (b.z - z0) * dz
      if (a < 0 || a > t) continue
      if (Math.abs((b.x - x0) * dz - (b.z - z0) * dx) < b.d.r + 0.12) { t = a; quien = b }
    }
    for (const u of tuneles) {
      if (u.sellado) continue
      const a = (u.x - x0) * dx + (u.z - z0) * dz
      if (a > 0 && a < t && Math.abs((u.x - x0) * dz - (u.z - z0) * dx) < 1.3) { t = a; quien = u }
    }
    const a = [x0 + dx * t, quien?.d ? quien.d.s * 1.6 : 0.7, z0 + dz * t]
    emite('tiro', { de: [x0, 1.5, z0], a, dio: !!quien?.d, yo: !!m.yo })
    if (quien?.d) hiere(quien, dano, dx, dz)
    else if (quien) danaTunel(quien, dano * 0.35)
  }

  function mueveYo(dt) {
    let mx = mando.x; let mz = mando.z
    const l = hypot(mx, mz)
    if (l > 1) { mx /= l; mz /= l }
    yo.salto = max(0, yo.salto - dt); yo.canon = max(0, yo.canon - dt)
    if (mando.salto && yo.salto <= 0 && l > 0.1) { yo.salto = YO.salto; yo.impulso = 0.24; yo.ix = mx; yo.iz = mz; emite('impulso', { x: yo.x, z: yo.z }) }
    mando.salto = false
    if (yo.impulso > 0) { yo.impulso -= dt; mx = yo.ix * 3.1; mz = yo.iz * 3.1 }
    yo.x += mx * YO.v * dt; yo.z += mz * YO.v * dt; yo.mv = min(1, hypot(mx, mz))
    encierra(yo, 1.1)
    const dx = mando.ax - yo.x; const dz = mando.az - yo.z; const q = hypot(dx, dz) || 1
    yo.a = atan2(dz, dx)
    yo.cd -= dt; yo.fire = max(0, yo.fire - dt)
    if (yo.bloqueo > 0) { yo.bloqueo -= dt; yo.calor = max(0, yo.bloqueo / YO.bloqueo); if (yo.bloqueo <= 0) emite('armalista') }
    else if (mando.fuego) {
      while (yo.cd <= 0) {
        yo.cd += YO.cadencia; yo.fire = 0.06
        const g = yo.a + rr(-0.035, 0.035)
        tiro(yo, cos(g), sin(g), YO.dano)
        yo.calor += YO.calor
        if (yo.calor >= 1) { yo.bloqueo = YO.bloqueo; emite('recalentada'); break }
      }
      despierta(yo.x, yo.z, 13)
    } else yo.calor = max(0, yo.calor - YO.enfria * dt)
    if (yo.cd < 0) yo.cd = 0
    if (mando.canon && yo.canon <= 0) {
      yo.canon = YO.canon
      const d = min(q, 19); let k = 1
      while (k < d && pared(yo.x + (dx / q) * k, yo.z + (dz / q) * k).d < -0.3) k += 0.5
      proyectiles.push({ x0: yo.x, z0: yo.z, x1: yo.x + (dx / q) * min(k, d), z1: yo.z + (dz / q) * min(k, d), t: 0, dura: 0.25 + min(k, d) * 0.022 })
      emite('canonazo', { x: yo.x, z: yo.z, a: yo.a })
    }
    mando.canon = false
  }

  function mueveEscolta(m, i, dt) {
    if (m.down) {
      if (hypot(m.x - yo.x, m.z - yo.z) < 3.2) m.rev += dt; else m.rev = max(0, m.rev - dt)
      if (m.rev > 2) { m.down = false; m.hp = m.max * 0.5; m.rev = 0; emite('levanta', { x: m.x, z: m.z }) }
      return
    }
    // Detrás de ti, uno a cada lado, o donde los hayas mandado.
    const lado = i ? 1 : -1
    const meta = orden ? { x: orden.x + lado * 1.4 * sin(orden.a), z: orden.z + lado * 1.4 * cos(orden.a) } : { x: yo.x - cos(yo.a) * 2.2 - sin(yo.a) * 2.7 * lado, z: yo.z - sin(yo.a) * 2.2 + cos(yo.a) * 2.7 * lado }
    encierra(meta, 1)
    const q = hypot(meta.x - m.x, meta.z - m.z)
    m.mv = 0
    if (q > 0.7) {
      const [gx, gz] = rumbo(m, meta); const l = hypot(gx - m.x, gz - m.z) || 1
      const v = min(q * 4, q > 9 ? 12 : 8.6) * dt
      m.x += ((gx - m.x) / l) * min(v, l); m.z += ((gz - m.z) / l) * min(v, l); m.mv = 1
      m.a = atan2(gz - m.z, gx - m.x)
    }
    encierra(m, 0.9)
    m.fire = max(0, m.fire - dt); m.cd -= dt; m.hab -= dt
    let cerca = null; let c = 13
    for (const b of bichos) { if (b.dead || b.dormido) continue; const d = hypot(b.x - m.x, b.z - m.z); if (d < c) { c = d; cerca = b } }
    if (cerca) {
      m.a = atan2(cerca.z - m.z, cerca.x - m.x)
      if (m.cd <= 0 && recto(m.x, m.z, cerca.x, cerca.z, 0)) { m.cd = 0.34; m.fire = 0.08; tiro(m, cos(m.a), sin(m.a), 4) }
      if (m.chasis === 'cryo' && m.hab <= 0 && c < 9) {
        const cuantos = bichos.filter((b) => !b.dead && hypot(b.x - cerca.x, b.z - cerca.z) < 5)
        if (cuantos.length >= 4 || cerca.k === 2) { m.hab = 7; for (const b of cuantos) b.fz = b.k === 2 ? 1.2 : 2.6; emite('hielo', { x: cerca.x, z: cerca.z, r: 5 }) }
      }
    }
    if (m.chasis === 'remachadora') {
      for (const o of todos) if (!o.down && o.hp < o.max && o.calma > 1.2 && hypot(o.x - m.x, o.z - m.z) < 8) { o.hp = min(o.max, o.hp + (o.yo ? 6 : 4) * dt); if (o.yo && m.hab <= 0) { m.hab = 0.35; emite('repara', { x: o.x, z: o.z }) } }
    }
  }

  function mueveBicho(b, dt) {
    b.golpe = max(0, b.golpe - dt)
    if (b.dead) { b.dead += dt; b.x += b.vx * dt; b.z += b.vz * dt; b.vx *= 1 - 4 * dt; b.vz *= 1 - 4 * dt; b.rx = b.volteo ? min(PI, b.dead * 7) : 0; encierra(b, 0.3); return }
    if (b.sale > 0) b.sale -= dt
    if (b.fz > 0) { b.fz -= dt; return }
    b.run = false
    if (b.dormido) { if (todos.some((m) => !m.down && hypot(m.x - b.x, m.z - b.z) < (b.k === 2 ? 8 : 7.5))) despierta(b.x, b.z, 5); return }
    if (b.stun > 0) { b.stun -= dt; return }
    let m = null; let q = Infinity
    for (const o of todos) { if (o.down) continue; const d = hypot(o.x - b.x, o.z - b.z) * (o.yo ? 0.8 : 1); if (d < q) { q = d; m = o } }
    if (!m) return
    q = hypot(m.x - b.x, m.z - b.z)
    const alcanza = b.d.r + 1.15
    if (b.k === 2) {
      if (b.wind > 0) {
        b.wind -= dt
        if (b.wind <= 0) { b.bite = 1.3; emite('pisoton', { x: b.x, z: b.z }); S.temblor = max(S.temblor, 0.5); for (const o of todos) if (hypot(o.x - b.x, o.z - b.z) < 5.6) hiereA(o, b.d.d) }
        return
      }
      b.bite -= dt
      if (q < 4.4 && b.bite <= 0) { b.wind = 0.95; emite('avisa', { x: b.x, z: b.z, r: 5.6 }); return }
    } else if (q < alcanza) {
      b.a = atan2(m.z - b.z, m.x - b.x); b.bite -= dt
      if (b.bite <= 0) { b.bite = 0.8; hiereA(m, b.d.d); emite('mordisco') }
      return
    }
    b.think -= dt
    if (b.think <= 0) { b.think = rr(0.2, 0.4); b.meta = rumbo(b, m) }
    const [gx, gz] = hypot(b.meta[0] - b.x, b.meta[1] - b.z) < 1 ? [m.x, m.z] : b.meta
    const a = atan2(gz - b.z, gx - b.x)
    const giro = atan2(sin(a - b.a), cos(a - b.a))
    b.a += sign(giro) * min(Math.abs(giro), 9 * dt)
    // En la huida corren más: no se les deja atrás del todo.
    const v = b.d.v * b.sp * (S.fase === 'huida' && b.k < 2 ? 1.12 : 1)
    b.x += cos(b.a) * v * dt; b.z += sin(b.a) * v * dt
    b.run = true; b.ph += dt * (b.k === 2 ? 5 : 13) * b.sp
  }
  function separa() {
    for (let i = 0; i < bichos.length; i++) {
      const a = bichos[i]
      if (a.dead || a.dormido) continue
      for (let j = 0; j < bichos.length; j++) {
        const b = bichos[j]
        if (i === j || b.dead) continue
        const dx = a.x - b.x; const dz = a.z - b.z; const m = (a.d.r + b.d.r) * 0.85
        if (Math.abs(dx) > m || Math.abs(dz) > m) continue
        const q = hypot(dx, dz) || 0.01
        if (q < m) { const k = ((m - q) / q) * (b.k > a.k ? 0.6 : 0.3); a.x += dx * k; a.z += dz * k }
      }
      for (const m of todos) { if (m.down) continue; const dx = a.x - m.x; const dz = a.z - m.z; const q = hypot(dx, dz) || 0.01; const l = a.d.r + 0.8; if (q < l) { a.x += (dx / q) * (l - q); a.z += (dz / q) * (l - q) } }
      encierra(a, a.d.r * 0.6)
    }
  }

  function salen(dt) {
    const vivos = bichos.reduce((n, b) => n + (!b.dead && !b.dormido), 0)
    const huye = S.fase === 'huida'
    for (const t of tuneles) {
      if (t.sellado || hypot(t.x - yo.x, t.z - yo.z) > (huye ? 34 : 21)) continue
      t.sale -= dt
      if (t.sale <= 0 && t.vivos < (huye ? 16 : 14) && vivos < TOPE) { t.sale = huye ? 0.5 : 0.7; nace(R() < 0.22 ? 1 : 0, t.x + rr(-0.6, 0.6), t.z + rr(-0.6, 0.6), false, t); emite('sale', { x: t.x, z: t.z }) }
    }
    if (S.fase === 'carga' || (huye && yo.x > 84)) {
      S.oleada -= dt
      if (S.oleada <= 0 && vivos < TOPE - 8) {
        S.oleada = huye ? 1.2 : 1.7
        const [x, z] = GRIETAS[Math.floor(R() * 3)]
        for (let i = 0; i < (huye ? 6 : 7); i++) nace(R() < 0.2 ? 1 : 0, x + rr(-2, 2), z + rr(-2, 2))
        emite('sale', { x, z })
      }
    }
    // En la huida, en cada paso hay unos cuantos que salen del suelo por delante.
    if (huye) for (const i of [8, 5, 4, 2]) {
      const [x, z] = NODOS[i]
      if (S.emboscadas.has(i) || hypot(x - yo.x, z - yo.z) > 17) continue
      S.emboscadas.add(i)
      for (let k = 0; k < 13; k++) nace(k > 9 ? 1 : 0, x + rr(-3, 3), z + rr(-3, 3))
      emite('sale', { x, z })
    }
  }

  function mision(dt) {
    const q = hypot(yo.x - NIDO[0], yo.z - NIDO[1])
    if (S.recambio && hypot(yo.x - DESVIO[0], yo.z - DESVIO[1]) < 2.4) {
      S.recambio = false; yo.max += 50; yo.hp = yo.max
      for (const m of escolta) if (!m.down) m.hp = m.max
      emite('recambio', { x: DESVIO[0], z: DESVIO[1] }); emite('di', { texto: 'Blindaje de más: +50 de vida', s: 2.2 })
    }
    if (S.fase === 'ida' && q < CARGA.cerca) { S.fase = 'carga'; despierta(NIDO[0], NIDO[1], 20); emite('di', { texto: 'Poniendo la carga: aguanta aquí', s: 2.4 }); emite('oleada') }
    if (S.fase === 'carga') {
      if (q < CARGA.cerca) S.carga = min(1, S.carga + dt / CARGA.pone)
      if (S.carga >= 1) { S.fase = 'huida'; orden = null; S.oleada = 0.5; emite('di', { texto: '¡Carga puesta! ¡Sal de aquí!', s: 2.6 }); emite('oleada') }
    }
    if (S.fase === 'huida') {
      const antes = Math.ceil(S.cuenta)
      S.cuenta -= dt
      if (S.cuenta < 10 && Math.ceil(S.cuenta) < antes) emite('pita')
      if (hypot(yo.x - SALIDA[0], yo.z - SALIDA[1]) < 6) { S.fin = 'ganas'; emite('fin', { ganada: true }) } else if (S.cuenta <= 0) { S.cuenta = 0; S.fin = 'revienta'; emite('fin', { ganada: false }) }
    }
  }

  function paso(dt) {
    S.temblor = max(0, S.temblor - dt * 1.4)
    if (!S.fin) {
      S.t += dt
      for (const m of todos) m.calma += dt
      mueveYo(dt)
      escolta.forEach((m, i) => mueveEscolta(m, i, dt))
      salen(dt)
      mision(dt)
    }
    for (const p of proyectiles) { p.t += dt / p.dura; if (p.t >= 1) estalla(p.x1, p.z1, YO.radio, YO.golpe) }
    proyectiles = proyectiles.filter((p) => p.t < 1)
    if (S.fin !== 'ganas') for (const b of bichos) mueveBicho(b, dt)
    else for (const b of bichos) if (b.dead) mueveBicho(b, dt)
    separa()
    bichos = bichos.filter((b) => b.dead < 5)
  }

  return {
    S, yo, escolta, tuneles, mando, sucesos, paso,
    get bichos() { return bichos }, get proyectiles() { return proyectiles }, get orden() { return orden },
    /** La escolta: a un punto, o contigo (sin nada). */
    manda(x, z) { if (x === undefined) { orden = null; return } const p = { x, z, a: yo.a }; encierra(p, 1.5); orden = p; emite('orden', { x: p.x, z: p.z }) },
    quedan: () => bichos.reduce((n, b) => n + !b.dead, 0),
  }
}
