/**
 * «La muralla avanza»: las reglas de una partida (`docs/diseno.md` §18), sin nada de dibujo ni de
 * sonido. Sale del prototipo `docs/prototipos/la-muralla-avanza.html`.
 *
 * Se avanza con `paso(dt)`. Lo que pasa y hay que enseñar se deja en `sucesos`, que quien dibuja
 * vacía en cada fotograma. Con lo que da el servidor al empezar (semilla, dificultad, alturas y
 * autómatas) la partida no necesita nada más; al terminar, `resultado()` es lo que se le manda.
 */
import { azar, cerca, clamp, dentro, lerp, tramos, WH } from './geometria'

const { sin, cos, min, max, hypot, atan2, floor, sqrt, PI } = Math

// Las castas: la menuda, la gorda y el gigante. `s` es su tamaño.
export const CASTAS = [
  { hp: 20, v: 6.2, s: 0.46, d: 7 },
  { hp: 46, v: 4.4, s: 0.7, d: 13 },
  { hp: 620, v: 2.5, s: 2.15, d: 0, gigante: true },
]

// Dónde aterriza cada autómata; a partir del quinto, en un corro dentro de la celda.
const SALIDAS = [[4, 1], [7, 4], [7, -3], [0, -8]]
const salida = (i) => SALIDAS[i] ?? [2 + cos(i * 2.4) * 6, sin(i * 2.4) * 5.5]

export function crearPartida({ semilla, dificultad, alturas, automatas }) {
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
  const bots = automatas.map((a, i) => {
    const [x, z] = salida(i)
    return {
      i, id: a.id, chasis: a.chasis, nombre: a.nombre, habilidad: a.habilidad?.key ?? null,
      accion: a.habilidad?.nombre ?? 'Construye',
      // El señuelo: hasta dónde atrae, cuánto dura y lo que le queda.
      radio: a.habilidad?.radio ?? 0, dura: a.habilidad?.duracion ?? 0, senuelo: 0,
      // La barrera: lo larga y ancha que es y a cuánto deja la marcha de quien la cruza.
      largo: a.habilidad?.largo ?? 0, ancho: a.habilidad?.ancho ?? 0, freno: a.habilidad?.freno ?? 1,
      max: a.vida, hp: a.vida, dano: a.dano, disparo: a.disparo, cd: a.recarga, v: a.velocidad,
      // Con una brigada corta, cada uno levanta más deprisa (`motor/muralla.dificultad`).
      construir: a.construir * (dificultad.obra ?? 1),
      x, z, y: 0, a: 0, tx: x, tz: z, c: 0, down: false, rev: 0, stun: 0, dash: 0, fire: 0,
      calm: 9, wk: 0, mv: 0, kick: 0, aim: null,
    }
  })
  let bugs = []
  let shells = []
  // Las barreras plantadas. No son tramos del muro: no cuentan para cerrar la celda.
  let barreras = []
  let serie = 0
  // Lo que apunta el jugador, el autómata elegido y si lo está llevando.
  const mando = { x: 4, z: 0, sel: 0, sujeta: false }

  const prog = () => segs.reduce((a, s) => a + s.h, 0) / segs.length

  // Con una brigada corta el gigante aguanta y pega menos (`motor/muralla.dificultad`).
  const gigante = dificultad.gigante ?? 1

  function bicho(k, x, z) {
    const d = CASTAS[k]
    const hp = d.hp * dificultad.vida_bichos * (k === 2 ? gigante : 1)
    const b = {
      uid: ++serie, k, d, x, z, px: x, pz: z, y: 0, vx: 0, vy: 0, vz: 0, hp, hp0: hp,
      dir: atan2(-z, -x), fz: 0, fly: false, stun: 0, think: 0, bite: R(), ph: R() * 9,
      off: rr(-0.7, 0.7), dead: 0, hurt: 0, slam: 2.5, wind: 0, hitBy: null,
      sp: rr(0.85, 1.15), seg: null, prey: null, cebo: null, slow: 0, rx: 0, rz: 0, run: 0, volteo: 0,
    }
    bugs.push(b)
    return b
  }

  function golpea(b, d, dx = 0, dz = 0, f = 0, up = 7) {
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
        if (hielo) b.fz = 0
      }
    } else if (f) {
      b.fly = true
      b.vx = dx * f
      b.vz = dz * f
      b.vy = up * rr(0.8, 1.2)
      b.hitBy = new Set([b])
    }
    if (b.hp <= 0) mata(b, hielo)
  }

  function mata(b, hielo) {
    b.dead = hielo ? 9 : 0.001
    S.muertos++
    S.combo++
    S.ct = 1.5
    S.mejor = max(S.mejor, S.combo)
    emite('muerte', { x: b.x, y: b.d.s * 1.2 + 0.3, z: b.z, k: b.k, s: b.d.s, hielo })
    if (b.k === 2) {
      tiembla(1.6)
      S.lenta = 1
      di('¡Gigante abatido!', 2.4)
    } else if (S.combo === 4 || S.combo === 8 || S.combo === 14) {
      S.lenta = 0.45
      tiembla(0.6)
    }
  }

  function estalla(x, z, r, d, f) {
    tiembla(0.7)
    emite('estallido', { x, z, r })
    for (const b of bugs) {
      const q = hypot(b.x - x, b.z - z) || 0.1
      if (q < r + b.d.s) {
        golpea(b, d * (1 - (q / r) * 0.4), (b.x - x) / q, (b.z - z) / q, f * (1.2 - (q / r) * 0.5), 9)
      }
    }
  }

  /** La habilidad del autómata elegido, hacia donde se apunta. */
  function habilidad(b = bots[mando.sel]) {
    if (!b || !b.habilidad || S.end || b.down || b.stun > 0 || b.c > 0) return
    let dx = mando.x - b.x
    let dz = mando.z - b.z
    const q = hypot(dx, dz) || 0.1
    dx /= q
    dz /= q
    b.a = atan2(dz, dx)
    if (b.habilidad === 'canonazo' || b.habilidad === 'congelar') {
      const hielo = b.habilidad === 'congelar'
      const L = min(q, hielo ? 15 : 12)
      shells.push({
        uid: ++serie, hielo, dano: b.dano, x: b.x, z: b.z, tx: b.x + dx * L, tz: b.z + dz * L,
        cx: b.x, cy: 1.6, cz: b.z, t: 0, d: 0.22 + L * 0.025,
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
    } else if (b.habilidad === 'cerrar') {
      const s = segs.filter((o) => !o.lock).map((o) => [o, cerca(o, b.x, b.z)[2]])
        .sort((a, c) => a[1] - c[1])[0]
      if (!s || s[1] > 4.5) {
        di('Acércala a un hueco', 1.2)
        return
      }
      const g = s[0]
      const n = cerca(g, b.x, b.z)
      b.a = atan2(n[1] - b.z, n[0] - b.x)
      g.h = min(1, g.h + 0.32)
      g.flash = 1
      b.stun = 1.5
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
    if (S.end) return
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
      di(`${o.nombre} ha caído. Acércate a repararlo`, 2.4)
    }
  }

  function llegada(dt) {
    S.next -= dt
    if (S.next <= 0 && bugs.length < dificultad.tope) {
      const n = 1 + floor(R() * (1.6 + S.t * 0.022))
      const a = rr(-1.15, 1.15)
      for (let i = 0; i < n; i++) {
        const A = a + rr(-0.12, 0.12)
        const k = R() < 0.12 + min(0.33, S.t * 0.005) ? 1 : 0
        bicho(k, 3 + cos(A) * 27 + rr(-1.5, 1.5), sin(A) * 27 * 0.78 + rr(-1.5, 1.5))
      }
      S.next = (rr(0.75, 1.3) * (1.25 - min(0.55, S.t * 0.006)) * (0.6 + n * 0.3)) / dificultad.ritmo
    }
    // Los gigantes salen repartidos según sube el muro.
    const total = dificultad.gigantes
    const umbral = 0.58 + (total > 1 ? (S.gigantes * 0.28) / (total - 1) : 0)
    if (S.gigantes < total && prog() > umbral) {
      S.gigantes++
      const a = rr(-0.5, 0.5)
      bicho(2, 3 + cos(a) * 27, sin(a) * 20)
      tiembla(1)
      emite('gigante')
      di('¡Viene el gigante!', 2.4)
    }
  }

  function autómata(b, dt, vivos) {
    b.c = max(0, b.c - dt)
    b.senuelo = max(0, b.senuelo - dt)
    b.stun = max(0, b.stun - dt)
    b.calm += dt
    b.kick = max(0, b.kick - dt * 5)
    b.wk = 0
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
        if (b.hitS.has(o) || hypot(o.x - b.x - b.dx, o.z - b.z - b.dz) >= 1.7 + o.d.s * 0.9) continue
        b.hitS.add(o)
        const s = (o.x - b.x) * -b.dz + (o.z - b.z) * b.dx
        const l = clamp(s * 0.45, -0.7, 0.7)
        golpea(o, o.k === 2 ? b.dano * (62 / 30) : b.dano, b.dx - b.dz * l, b.dz + b.dx * l, rr(15, 21), 9)
        tiembla(0.4)
        if (o.k === 2) b.dash = 0
        emite('choque')
      }
    } else if (b.stun <= 0) {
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
    // Saltan el muro.
    const w = segs.reduce(
      (m, s) => max(m, (1 - clamp((cerca(s, b.x, b.z)[2] - 0.5) / 1.3)) * (s.h > 0.12 ? s.h : 0)), 0)
    b.y = lerp(b.y, w * (WH + 0.3) * (mv > 0.2 || w > 0.8 ? 1 : 0), min(1, dt * 14))
    // Parado junto a un tramo, construye.
    if (b.stun <= 0 && b.dash <= 0 && mv < 0.5) {
      let g = null
      let q = 3.1
      for (const s of segs) {
        if (s.lock) continue
        const n = cerca(s, b.x, b.z)[2]
        if (n < q) {
          q = n
          g = s
        }
      }
      if (g) {
        b.wk = 1
        g.h = min(1, g.h + (dt * b.construir * 7) / g.len)
        const n = cerca(g, b.x, b.z)
        b.obra = { x: n[0], y: g.h * WH + 0.1, z: n[1] }
        if (mv < 0.1) b.a += sin(atan2(n[1] - b.z, n[0] - b.x) - b.a) * dt * 6
      }
    }
    // El que tiene cañón dispara solo.
    if (b.disparo > 0 && b.stun <= 0) {
      b.fire -= dt
      let o = null
      let q = 10
      for (const e of bugs) {
        if (e.dead || e.fly) continue
        const n = hypot(e.x - b.x, e.z - b.z)
        if (n < q) {
          q = n
          o = e
        }
      }
      if (o) {
        b.aim = atan2(o.z - b.z, o.x - b.x)
        if (b.fire <= 0) {
          b.fire = 0.42
          b.kick = 0.6
          golpea(o, b.disparo)
          emite('disparo', {
            de: [b.x + cos(b.aim) * 2, b.y + 1.6, b.z + sin(b.aim) * 2], a: [o.x, o.d.s * 1.1, o.z],
          })
        }
      } else b.aim = b.a
    }
    if (b.habilidad === 'congelar') {
      for (const o of bugs) if (hypot(o.x - b.x, o.z - b.z) < 4.6) o.slow = 0.12
    }
    b.mv = mv
  }

  function disparos(dt) {
    shells = shells.filter((s) => {
      s.t += dt / s.d
      const t = min(1, s.t)
      s.cx = lerp(s.x, s.tx, t)
      s.cz = lerp(s.z, s.tz, t)
      s.cy = 1.6 + sin(t * PI) * 3.6 - t * 1.3
      if (t < 1) return true
      if (!s.hielo) estalla(s.cx, s.cz, 3.3, s.dano, 15)
      else {
        emite('hielo', { x: s.cx, z: s.cz })
        let n = 0
        for (const b of bugs) {
          if (hypot(b.x - s.cx, b.z - s.cz) < 4 + b.d.s * 0.6) {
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
        s.h = max(0, s.h - 0.24 * gigante)
        s.lock = false
        emite('tramoroto', { seg: s.i })
      }
    }
  }

  function bichos(dt, vivos) {
    const abiertos = segs.filter((s) => s.h < 0.5)
    const sueltos = segs.filter((s) => !s.lock)
    const senuelos = vivos.filter((o) => o.senuelo > 0 && !o.down)
    for (const b of bugs) {
      const d = b.d
      const grande = b.k === 2
      b.hurt -= dt
      b.slow = max(0, b.slow - dt)
      b.run = 0
      b.px = b.x
      b.pz = b.z
      if (b.dead) {
        b.dead += dt
        if (b.fly) {
          b.vy -= 30 * dt
          b.x += b.vx * dt
          b.y = max(0, b.y + b.vy * dt)
          b.z += b.vz * dt
          b.rx += dt * 9
          if (b.y === 0 && b.vy < 0) b.fly = false
        } else {
          b.rx = lerp(b.rx, PI, min(1, dt * 7))
          b.volteo = 1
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
        for (const o of bugs) {
          if (!o.dead && !o.fly && !b.hitBy.has(o) && b.y < 2.4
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
        if (b.think <= 0) {
          b.think = rr(0.4, 0.8)
          const L = abiertos.length ? abiertos : sueltos
          const coste = (s) => hypot(s.mx - b.x, s.mz - b.z) + s.h * 8
          b.seg = L.slice().sort((p, q) => coste(p) - coste(q))[0] ?? null
          b.prey = null
          let q = inn ? 30 : grande ? 5 : 7
          for (const o of vivos) {
            const n = hypot(o.x - b.x, o.z - b.z)
            if (n < q && (inn || !dentro(o.x, o.z) || grande || n < 4)) {
              q = n
              b.prey = o
            }
          }
        }
        let gx = 0
        let gz = 0
        if (S.end > 0) {
          gx = b.x * 3
          gz = b.z * 3
        } else if (cebo || (b.prey && !b.prey.down)) {
          gx = (cebo ?? b.prey).x
          gz = (cebo ?? b.prey).z
        } else if (b.seg) {
          const s = b.seg
          const k = b.off * s.len * 0.4
          gx = s.mx + s.dx * k
          gz = s.mz + s.dz * k
          if (hypot(gx - b.x, gz - b.z) < 1.5 && s.h < 0.5) {
            gx = 0
            gz = 0
          }
        }
        let dx = gx - b.x
        let dz = gz - b.z
        const q = hypot(dx, dz) || 0.1
        dx /= q
        dz /= q
        const alcance = d.s * 2.1 + 0.7
        if (S.end) b.run = 1
        else if (grande) {
          b.slam -= dt
          if (b.wind > 0) {
            b.wind -= dt
            if (b.wind <= 0) pisoton(b, vivos)
          } else {
            // Con un señuelo a la vista no hay otro blanco.
            const o = cebo ? [cebo.x, cebo.z, lejos]
              : vivos.map((v) => [v.x, v.z, hypot(v.x - b.x, v.z - b.z)])
                .concat(segs.filter((s) => s.h > 0.3).map((s) => {
                  const n = cerca(s, b.x, b.z)
                  return [n[0], n[1], n[2] + 0.5]
                }))
                .sort((p, r) => p[2] - r[2])[0]
            if (b.slam <= 0 && o && o[2] < 6.2) {
              b.wind = 1.05
              b.sx = o[0]
              b.sz = o[1]
              b.dir = atan2(o[1] - b.z, o[0] - b.x)
              emite('rugido')
            } else b.run = 1
          }
        } else {
          const p = cebo ?? b.prey
          if (p && !p.down && q < alcance + 0.4) {
            b.bite -= dt
            if (b.bite <= 0) {
              b.bite = 0.8
              hiere(p, d.d)
              emite('mordisco')
            }
          } else b.run = 1
        }
        if (b.run) {
          // El frío y la barrera no se suman: manda el que más frene.
          const marcha = S.end ? 1 : min(b.slow > 0 ? 0.45 : 1, freno(b))
          const v = d.v * dificultad.velocidad_bichos * b.sp * marcha
          b.x += dx * v * dt
          b.z += dz * v * dt
        }
        if (b.wind <= 0) {
          const a = atan2(dz, dx)
          b.dir += atan2(sin(a - b.dir), cos(a - b.dir)) * min(1, dt * 8)
        }
      }
      // No se amontonan.
      for (const o of bugs) {
        if (o === b || o.dead || o.fly) continue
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
      // El muro los para, y roen los tramos sin cerrar.
      for (const s of segs) {
        if (s.h < 0.12) continue
        const n = cerca(s, b.x, b.z)
        const lim = 0.45 + d.s * 1.1
        if (n[2] >= lim) continue
        if (s.h >= 0.5) {
          const l = n[2] || 0.1
          b.x = n[0] + ((b.x - n[0]) / l) * lim
          b.z = n[1] + ((b.z - n[1]) / l) * lim
          if (!s.lock && b.k < 2 && b.fz <= 0 && b.stun <= 0 && !b.cebo && !S.end) {
            s.h = max(0.02, s.h - dt * (b.k ? 0.022 : 0.011))
            if (R() < dt * 4) emite('roe', { x: n[0], z: n[1] })
          }
        } else if (b.fz <= 0) {
          b.x -= (b.x - b.px) * s.h
          b.z -= (b.z - b.pz) * s.h
        }
      }
      b.x = max(b.x, -10.9 + (grande ? 2 : 0))
      if (b.fz <= 0) b.ph += dt * (b.run ? (grande ? 7 : 17) : 1.5)
    }
    bugs = bugs.filter((b) => !(b.dead > 1.7 || (S.end && hypot(b.x, b.z) > 42)))
  }

  function acaba(ganada) {
    S.end = 0.01
    S.ganada = ganada
    S.duracion = S.t
    mando.sujeta = false
  }

  function paso(dt) {
    S.t += dt
    const vivos = bots.filter((b) => !b.down)
    if (!S.end) llegada(dt)
    for (const b of bots) autómata(b, dt, vivos)
    disparos(dt)
    caducan(dt)
    bichos(dt, vivos)
    // El muro.
    for (const s of segs) {
      if (!s.lock && s.h >= 0.99 && !S.end) {
        s.lock = true
        s.h = 1
        s.flash = 1
        tiembla(0.35)
        emite('cerrado', { seg: s.i })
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
      for (const b of bugs) {
        if (!b.dead && dentro(b.x, b.z)) golpea(b, 999, 0, 0, 6)
        else {
          b.stun = 0
          b.fz = 0
          b.wind = 0
        }
      }
    }
    if (!S.end && bots.every((b) => b.down)) {
      acaba(false)
      di('Os han comido', 3)
    }
    // La partida no puede durar más de lo que admite el servidor.
    if (!S.end && S.t > dificultad.duracion_maxima - 10) {
      acaba(false)
      di('Se ha hecho de noche', 3)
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
      caidos: bots.filter((b) => b.down).map((b) => b.id),
    }
  }

  return {
    S, segs, bots, mando, sucesos, dificultad,
    get bugs() { return bugs },
    get shells() { return shells },
    get barreras() { return barreras },
    paso,
    habilidad,
    prog,
    resultado,
    elige: (i) => { if (bots[i]) mando.sel = i },
    rendirse: () => { if (!S.end) acaba(false) },
    // Para la escena del principio: unos bichos ya en camino.
    bicho,
  }
}
