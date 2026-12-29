/**
 * PROTOTIPO. Conquistar andando: pilones, oruga y caza. El combate es el de la incursión
 * (`../incursion/peloton.js`); aquí, lo que se persigue en cada una. Sin dibujo.
 */
import { azar } from '../muralla/geometria.js'
import { CASTAS, crearPeloton, YO } from '../incursion/peloton.js'
import { SITIOS } from './mapas.js'
import { creaTerreno } from './terreno.js'

const { hypot, cos, sin, min, max, PI, atan2, abs, round, floor, sign } = Math
export const NIVELES = {
  facil: { vida: 0.75, dano: 0.55, bichos: 0.75, jefe: 0.65 },
  normal: { vida: 1.15, dano: 0.9, bichos: 1, jefe: 1 },
}
export const PILON = { tarda: 4.5, cerca: 4.4, vida: 320, aguanta: 8 }
export const JEFE = { r: 4.4, pata: 1.5, pisa: 7.6 }
const TOPE = 60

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
  const mando = { x: 0, z: 0, ax: M.salida[0] + 10, az: M.salida[1], fuego: false, canon: false, salto: false }
  function acaba(fin, causa = '') {
    if (S.fin) return
    S.fin = fin
    S.causa = causa
    emite('fin', { ganada: fin === 'ganas' })
  }
  const modo = {}
  const cosas = []
  const P = crearPeloton({
    automatas, C, R, rr, S, mando, emite,
    reglas: {
      escolta: 3, salida: M.salida,
      acaba: (f) => acaba(f, 'Tu Trípode ha caído'),
      dano: (n) => n * N.dano, cura: { yo: 3.5, otro: 3 },
      cosas: () => cosas.filter((o) => !o.down),
      golpea(o, n) {
        if (o.down || S.fin) return
        o.hp -= n * N.dano
        o.calma = 0
        if (o.hp <= 0) modo.cae(o)
      },
      // A por lo suyo, salvo que un autómata le pille de paso.
      elige(b) {
        if (!b.va || b.va.down) return undefined
        const cerca = P.todos.find((m) => !m.down && hypot(m.x - b.x, m.z - b.z) < 5)
        return cerca ?? b.va
      },
      blancos: () => modo.blancos?.() ?? [],
      cruzan: (x0, z0, dx, dz, largo) => (modo.duros?.() ?? []).flatMap((o) => {
        const a = (o.x - x0) * dx + (o.z - z0) * dz
        const l = abs((o.x - x0) * dz - (o.z - z0) * dx)
        if (a < 0 || l > o.r) return []
        const t = max(0, a - Math.sqrt(o.r * o.r - l * l))
        return t > largo ? [] : [{ x: x0 + dx * t, z: z0 + dz * t, de: o }]
      }),
      trasTiro(m, quien) { if (quien?.de) modo.da(quien.de, (m.yo ? YO.dano : 4) * m.serie, quien) },
      alEstallar(x, z, r, mio) { modo.estalla?.(x, z, r, mio) },
    },
  })
  const { yo, escolta } = P
  const lejos = (a, b) => hypot(a.x - b.x, a.z - b.z)
  const vivos = () => P.bichos.reduce((n, b) => n + !b.dead, 0)
  const cuantos = (n) => max(1, round(n * N.bichos))
  const nace = (k, x, z, va) => P.nace(k, x, z, false, CASTAS[k].hp * N.vida, { va })
  /** Una horda que se anuncia y sale de `o` al cabo de `falta` segundos. */
  const viene = (o, n, { va = null, falta = 2.5, gordos = 0.12 } = {}) => {
    S.vienen.push({ x: o.x ?? o[0], z: o.z ?? o[1], n: cuantos(n), va, falta, gordos })
    emite('oleada')
  }
  /** Un sitio donde se cabe, fuera de la vista de `o`. */
  function fuera(o, q0 = 23, q1 = 29) {
    for (let i = 0; i < 60; i++) {
      const a = rr(0, PI * 2)
      const q = rr(q0, q1)
      const p = { x: o.x + cos(a) * q, z: o.z + sin(a) * q }
      if (C.pared(p.x, p.z).d < -1.5) return p
    }
    return { x: o.x, z: o.z }
  }
  function salen(dt) {
    for (const v of S.vienen) {
      v.falta -= dt
      if (v.falta > 0) continue
      const n = min(v.n, TOPE - vivos())
      for (let i = 0; i < n; i++) nace(R() < v.gordos ? 1 : 0, v.x + rr(-2.5, 2.5), v.z + rr(-2.5, 2.5), v.va)
      emite('sale', { x: v.x, z: v.z })
    }
    S.vienen = S.vienen.filter((v) => v.falta > 0)
  }

  // ---------- pilones ----------
  if (D.modo === 'pilones') {
    const pilones = M.pilones.map(([x, z], i) => ({
      i, x, z, r: 1.5, cosa: true, down: true, carga: 0, hp: 0, max: PILON.vida, calma: 9, visto: false,
    }))
    cosas.push(...pilones)
    const punta = (o) => (typeof o === 'number' ? [pilones[o].x, pilones[o].z] : o)
    const muros = M.muros.map(([a, b]) => ({
      a: punta(a), b: punta(b), de: [a, b].filter((o) => typeof o === 'number').map((o) => pilones[o]), h: 0,
    }))
    let relevo = 6
    let gigante = false
    let trazado = ''
    Object.assign(modo, { pilones, muros })
    Object.assign(S, { aguanta: 0, encendiendo: null })
    const nidoDe = (p) => M.nidos.map((n) => [n, hypot(n[0] - p.x, n[1] - p.z)]).sort((a, b) => a[1] - b[1])
    modo.cae = (p) => {
      Object.assign(p, { down: true, carga: 0, hp: 0 })
      S.aguanta = 0
      S.temblor = 0.6
      emite('apagado', { x: p.x, z: p.z })
      di('¡Pilón apagado!')
    }
    modo.paso = (dt) => {
      S.encendiendo = null
      const encendidos = pilones.filter((p) => !p.down)
      for (const p of pilones) {
        p.calma += dt
        if (!p.down) {
          // Encendido, se defiende: una descarga al bicho más cercano.
          p.tiro = (p.tiro ?? 0) - dt
          if (p.tiro <= 0) {
            const b = P.bichos.filter((o) => !o.dead && lejos(o, p) < 9).sort((u, v) => lejos(u, p) - lejos(v, p))[0]
            p.tiro = b ? 0.55 : 0.2
            if (b) {
              emite('descarga', { de: [p.x, 5, p.z], a: [b.x, b.d.s * 1.5, b.z] })
              P.hiere(b, nivel === 'facil' ? 14 : 8, (b.x - p.x) / 9, (b.z - p.z) / 9)
            }
          }
          if (p.calma > 3 && P.todos.some((m) => !m.down && lejos(m, p) < 7)) p.hp = min(p.max, p.hp + 14 * dt)
          continue
        }
        if (yo.down || lejos(yo, p) > PILON.cerca) continue
        if (!p.visto) {
          p.visto = true
          const [n] = nidoDe(p)[floor(rr(0, 2))]
          viene(n, 7 + encendidos.length * 2)
        }
        S.encendiendo = p
        p.carga = min(1, p.carga + dt / PILON.tarda)
        if (p.carga < 1) continue
        Object.assign(p, { down: false, hp: p.max, calma: 9 })
        encendidos.push(p)
        emite('encendido', { x: p.x, z: p.z })
        const faltan = pilones.length - encendidos.length
        di(faltan ? `Encendido: ${faltan === 1 ? 'queda 1' : `quedan ${faltan}`}` : '¡Aguanta! Se está cerrando', faltan ? 2 : 3)
        viene(nidoDe(p)[0][0], 9 + encendidos.length * 3, { va: p, falta: 3 })
        if (!faltan) for (const n of M.nidos.slice(0, 3)) viene(n, 11, { va: uno(pilones), falta: 2 })
        if (faltan === 1 && !gigante && nivel !== 'facil') {
          gigante = true
          const [n] = nidoDe(p)[1]
          nace(2, n[0], n[1], p)
          emite('gigante')
          di('¡Gigante!')
        }
      }
      // Los tramos entre dos encendidos suben; si se apaga uno, caen.
      for (const m of muros) m.h = max(0, min(1, m.h + (m.de.every((p) => !p.down) ? dt / 2.5 : -dt * 2)))
      const enPie = muros.filter((m) => m.h > 0.5)
      const clave = enPie.map((m) => muros.indexOf(m)).join()
      if (clave !== trazado) {
        trazado = clave
        C.amuralla(enPie.map((m) => [...m.a, ...m.b]))
      }
      const n = encendidos.length
      relevo -= dt
      if (relevo <= 0 && (n || S.t > 12)) {
        relevo = max(4.6, 9.4 - n * 0.9)
        const va = n && R() < 0.75 ? uno(encendidos) : null
        viene(va ? nidoDe(va)[floor(rr(0, 2))][0] : uno(M.nidos), 5 + n * 1.7 + (n ? 0 : S.t / 5), { va, gordos: 0.08 + n * 0.04 })
      }
      S.parte = (n + pilones.reduce((a, p) => a + (p.down ? p.carga : 0), 0)) / pilones.length
      if (n === pilones.length) {
        S.aguanta += dt
        if (S.aguanta >= PILON.aguanta) acaba('ganas')
      }
    }
    // El muro para a los bichos: el que topa con él roe el pilón que tenga más cerca.
    modo.tras = (dt) => {
      for (const b of P.bichos) {
        const m = b.px !== undefined && b.k < 2 && C.cruza(b.px, b.pz, b.x, b.z)
        if (m) {
          b.x = b.px
          b.z = b.pz
          const [p] = pilones.filter((o) => !o.down).sort((u, v) => lejos(u, b) - lejos(v, b))
          if (p) b.va = p
        }
        b.px = b.x
        b.pz = b.z
        // El que topa con otro pilón, o no tiene por dónde llegar al suyo, muerde el que tiene a mano.
        if (b.va) for (const p of pilones) if (!p.down && p !== b.va && lejos(p, b) < p.r + b.d.r + 0.7) b.va = p
        if ((b.uid + floor(S.t * 60)) % 50) continue
        const meta = b.va && !b.va.down ? b.va : yo
        if (C.llega(b.x, b.z, meta.x, meta.z)) continue
        const [p] = pilones.filter((o) => !o.down && C.llega(b.x, b.z, o.x, o.z)).sort((u, v) => lejos(u, b) - lejos(v, b))
        if (p) b.va = p
      }
    }
  }

  // ---------- la oruga ----------
  if (D.modo === 'oruga') {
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
    const oruga = { ...en(7), s: 7, cosa: true, down: false, r: 2.4, hp: 620, max: 620, calma: 9, anda: false }
    cosas.push(oruga)
    const derrumbes = M.sucesos.filter((e) => e.tipo === 'derrumbe').map((e, i) => {
      const p = en(e.s + 9)
      return { i, ...p, s: e.s + 9, r: 3.4, hp: 100, max: 100, roto: false, cerca: false }
    })
    const recambios = M.recambios.map(([x, z], i) => ({ i, x, z, hay: true }))
    const quedan = M.sucesos.slice()
    let relevo = 5
    let puesto = 0
    modo.tras = () => {
      for (const m of P.todos.concat(P.bichos)) {
        // Los escombros no se pisan.
        for (const o of derrumbes) {
          const q = lejos(m, o)
          if (o.roto || m.k === 2 || q >= o.r + 0.6) continue
          m.x = o.x + ((m.x - o.x) / (q || 1)) * (o.r + 0.6)
          m.z = o.z + ((m.z - o.z) / (q || 1)) * (o.r + 0.6)
        }
      }
    }
    Object.assign(modo, { oruga, derrumbes, recambios, en, total })
    modo.cae = () => {
      oruga.down = true
      emite('caida', { x: oruga.x, z: oruga.z })
      acaba('caes', 'Han destrozado la oruga')
    }
    modo.duros = () => derrumbes.filter((o) => !o.roto)
    modo.da = (o, n) => rompe(o, n * 0.12)
    const rompe = (o, n) => {
      if (o.roto) return
      o.hp -= n
      if (o.hp > 0) return
      o.roto = true
      emite('despejado', { x: o.x, z: o.z })
      di('Paso libre')
    }
    modo.estalla = (x, z, r, mio) => { for (const o of modo.duros()) if (hypot(o.x - x, o.z - z) < r + o.r) rompe(o, mio ? 50.1 : 20) }
    modo.paso = (dt) => {
      oruga.calma += dt
      const freno = derrumbes.find((o) => !o.roto && o.s - oruga.s < 6.5)
      const sola = lejos(yo, oruga) > 14
      oruga.anda = !freno && !sola
      S.parada = freno ? 'derrumbe' : sola ? 'sola' : null
      if (freno && !freno.cerca) {
        freno.cerca = true
        di('¡Derrumbe! Rómpelo a cañonazos', 3)
      }
      if (oruga.anda) Object.assign(oruga, en(oruga.s + 2.1 * dt), { s: oruga.s + 2.1 * dt })
      // El muro que va dejando: nadie lo cruza, ni los tuyos.
      const hasta = floor((oruga.s - 4) / 3)
      if (hasta !== puesto) {
        puesto = hasta
        const l = [en(0)]
        for (let i = 1; i <= hasta; i++) l.push(en(i * 3))
        C.maciza(l.slice(1).map((p, i) => [l[i].x, l[i].z, p.x, p.z, 0.7]))
      }
      if (oruga.calma > 2 && lejos(yo, oruga) < 6) oruga.hp = min(oruga.max, oruga.hp + 9 * dt)
      for (const o of recambios) {
        if (!o.hay || lejos(yo, o) > 2.6) continue
        o.hay = false
        oruga.hp = min(oruga.max, oruga.hp + 220)
        emite('recambio', { x: o.x, z: o.z })
        di('Recambio: oruga reparada')
      }
      while (quedan.length && quedan[0].s < oruga.s) {
        const e = quedan.shift()
        if (e.tipo === 'emboscada') {
          di('¡Emboscada!')
          for (let i = 0; i < 2; i++) viene(fuera(oruga, 15, 21), e.n / 2, { va: oruga, falta: 1.6, gordos: 0.15 })
        } else if (e.tipo === 'gigante') {
          const p = en(min(total, oruga.s + 25))
          nace(2, p.x, p.z, oruga)
          emite('gigante')
          di('¡Un gigante corta el paso!')
        }
      }
      relevo -= dt
      S.parte = oruga.s / total
      if (relevo <= 0) {
        relevo = (freno ? 4 : 6.2) - S.parte * 1.4
        viene(fuera(oruga), 5 + S.parte * 7, { va: R() < 0.7 ? oruga : null, gordos: 0.08 + S.parte * 0.14 })
      }
      if (oruga.s >= total - 1) acaba('ganas')
    }
  }

  // ---------- la caza ----------
  if (D.modo === 'caza') {
    const j = {
      x: M.guarida[0], z: M.guarida[1], a: PI, r: JEFE.r, hp: 5200 * N.jefe, max: 5200 * N.jefe, estado: 'sale', q: 2.6,
      carga: 5, pisa: 3, golpe: 0, dir: PI, choco: 0,
    }
    modo.tras = () => {
      if (j.estado === 'embiste' || j.estado === 'sale' || S.fin) return
      for (const m of P.todos.concat(P.bichos)) {
        const q = lejos(m, j)
        if (q >= 3.4) continue
        m.x = j.x + ((m.x - j.x) / (q || 1)) * 3.4
        m.z = j.z + ((m.z - j.z) / (q || 1)) * 3.4
      }
    }
    const patas = [0.8, -0.8, 2.25, -2.25].map((g, i) => ({ i, g, r: JEFE.pata, hp: 300 * N.jefe, max: 300 * N.jefe, rota: false, golpe: 0 }))
    let relevo = 9
    Object.assign(modo, { jefe: j, patas })
    const pon = () => {
      for (const p of patas) {
        p.x = j.x + cos(j.a + p.g) * 4.9
        p.z = j.z + sin(j.a + p.g) * 4.9
      }
    }
    pon()
    const rotas = () => patas.filter((p) => p.rota).length
    const expuesto = () => j.estado === 'aturdido'
    S.expuesto = false
    modo.duros = () => (j.estado === 'sale' ? [] : [...patas.filter((p) => !p.rota), j])
    // La escolta tira a la tripa cuando se abre y, si no, a las patas.
    modo.blancos = () => (j.estado === 'sale' ? [] : expuesto() ? [j] : patas.filter((p) => !p.rota).slice(0, 1).concat(rotas() === 4 ? [j] : []))
    const aturde = (s, texto) => {
      Object.assign(j, { estado: 'aturdido', q: s })
      emite('aturdido', { x: j.x, z: j.z })
      di(texto, 2.4)
    }
    modo.da = (o, n) => {
      if (S.fin) return
      if (o === j) {
        j.hp -= n * (expuesto() ? 1 : 0.1)
        j.golpe = expuesto() ? 0.08 : 0
        if (!expuesto()) emite('rebota', { x: j.x, z: j.z })
      } else {
        o.hp -= n
        o.golpe = 0.1
        if (o.hp <= 0 && !o.rota) {
          o.rota = true
          j.hp -= j.max * 0.05
          emite('pata', { x: o.x, z: o.z })
          aturde(3.6, '¡Pata rota! Dispara a la tripa')
        }
      }
      if (j.hp <= 0) {
        j.hp = 0
        j.estado = 'muerto'
        S.temblor = 1.2
        emite('muerte', { uid: 'jefe', x: j.x, z: j.z, k: 2, s: 3.4, dx: 0, dz: 0, hielo: false })
        emite('estallido', { x: j.x, z: j.z, r: 9 })
        acaba('ganas')
      }
    }
    modo.estalla = (x, z, r, mio) => {
      const n = YO.golpe * (mio ? yo.serie : 0.6)
      for (const o of modo.duros()) {
        if (hypot(o.x - x, o.z - z) >= r + o.r) continue
        o.estallidos = (o.estallidos ?? 0) + 1
        modo.da(o, n)
      }
    }
    const pega = (r, n, empuja) => {
      for (const m of P.todos) {
        const q = lejos(m, j)
        if (m.down || q > r) continue
        P.hiereA(m, n)
        if (!empuja || (m.yo && yo.impulso > 0)) continue
        m.x += ((m.x - j.x) / (q || 1)) * empuja
        m.z += ((m.z - j.z) / (q || 1)) * empuja
        C.encierra(m, 1)
      }
    }
    modo.paso = (dt) => {
      j.golpe = max(0, j.golpe - dt)
      for (const p of patas) p.golpe = max(0, p.golpe - dt)
      j.q -= dt
      j.carga -= dt
      j.pisa -= dt
      const lento = 1 - rotas() * 0.13
      const q = lejos(yo, j)
      const hacia = atan2(yo.z - j.z, yo.x - j.x)
      const gira = (v) => {
        const g = atan2(sin(hacia - j.a), cos(hacia - j.a))
        j.a += sign(g) * min(abs(g), v * dt)
      }
      j.anda = false
      if (j.estado === 'sale') {
        if (j.q <= 0) {
          j.estado = 'anda'
          emite('gigante')
          S.temblor = 1
          di('Que embista contra una roca', 3.4)
        }
      } else if (j.estado === 'anda') {
        gira(2.2 * lento)
        const [gx, gz] = C.rumbo({ x: j.x, z: j.z }, yo)
        const l = hypot(gx - j.x, gz - j.z) || 1
        if (q > 5.5) {
          j.x += ((gx - j.x) / l) * 4 * lento * dt
          j.z += ((gz - j.z) / l) * 4 * lento * dt
          j.anda = true
        }
        if (j.pisa <= 0 && P.todos.some((m) => !m.down && lejos(m, j) < 7)) Object.assign(j, { estado: 'pisa', q: 0.95 })
        else if (j.carga <= 0 && q > 8) {
          Object.assign(j, { estado: 'apunta', q: 1.25 })
          emite('brama')
          if (!S.avisado) {
            S.avisado = true
            di('¡Embiste! Ponte detrás de una roca', 2)
          }
        }
      } else if (j.estado === 'pisa') {
        if (j.q <= 0) {
          emite('pisoton', { x: j.x, z: j.z })
          S.temblor = 0.7
          pega(JEFE.pisa, 32, 3)
          Object.assign(j, { estado: 'anda', pisa: 3.6 })
        }
      } else if (j.estado === 'apunta') {
        if (j.q > 0.4) gira(5)
        j.dir = j.a
        if (j.q <= 0) {
          Object.assign(j, { estado: 'embiste', q: 1.7, dio: new Set() })
          emite('embiste')
        }
      } else if (j.estado === 'embiste') {
        j.x += cos(j.dir) * 25 * dt
        j.z += sin(j.dir) * 25 * dt
        j.anda = true
        for (const m of P.todos) {
          if (m.down || j.dio.has(m) || lejos(m, j) > j.r + 1) continue
          j.dio.add(m)
          P.hiereA(m, 38)
          const lado = sin(atan2(m.z - j.z, m.x - j.x) - j.dir) < 0 ? -1 : 1
          m.x -= sin(j.dir) * lado * 5
          m.z += cos(j.dir) * lado * 5
          C.encierra(m, 1)
        }
        for (const b of P.bichos) if (lejos(b, j) < j.r) P.hiere(b, 99, cos(j.dir), sin(j.dir))
        const i = C.penas.findIndex(([x, z, r]) => hypot(x - j.x, z - j.z) < r + j.r * 0.75)
        const borde = C.claros.every(([x, z, r]) => hypot(x - j.x, z - j.z) > r - j.r * 0.9)
        if (i >= 0) {
          const [x, z, r] = C.penas[i]
          C.quitaPena(i)
          emite('derrumbado', { x, z, r })
          S.temblor = 1.1
          j.carga = 5.5
          aturde(5.6, '¡Se ha estrellado! A la tripa')
        } else if (borde || j.q <= 0) {
          S.temblor = max(S.temblor, 0.4)
          Object.assign(j, { estado: 'anda', carga: 4.2, pisa: 1.4 })
        }
      } else if (j.estado === 'aturdido' && j.q <= 0) {
        Object.assign(j, { estado: 'anda', carga: min(j.carga, 3), pisa: 1.2 })
        emite('brama')
      }
      if (j.estado !== 'embiste') {
        // Las rocas no se atraviesan andando.
        for (const [x, z, r] of C.penas) {
          const l = hypot(j.x - x, j.z - z) || 0.1
          const lim = r + 2.8
          if (l < lim) {
            j.x = x + ((j.x - x) / l) * lim
            j.z = z + ((j.z - z) / l) * lim
          }
        }
        const p = C.claros.map(([x, z, r]) => [hypot(x - j.x, z - j.z) - r, x, z]).sort((a, b) => a[0] - b[0])[0]
        if (p[0] > -4) {
          const l = hypot(p[1] - j.x, p[2] - j.z) || 1
          j.x += ((p[1] - j.x) / l) * (p[0] + 4)
          j.z += ((p[2] - j.z) / l) * (p[0] + 4)
        }
      }
      pon()
      S.expuesto = expuesto()
      S.parte = 1 - j.hp / j.max
      relevo -= dt
      // Con pocas rocas, el techo suelta más: siempre queda con qué estrellarlo.
      if (C.penas.length < 4) {
        const p = fuera({ x: 0, z: 0 }, 10, 26)
        if (lejos(p, yo) > 8 && lejos(p, j) > 9) {
          C.penas.push([p.x, p.z, 2.4])
          C.quitaPena(C.penas.length)
          emite('cae', { x: p.x, z: p.z, r: 2.4 })
        }
      }
      if (relevo <= 0) {
        relevo = 9
        viene(fuera(yo, 18, 25), 6 + S.parte * 6)
      }
    }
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
    modo.tras?.(dt)
  }
  if (D.modo === 'pilones') di('Ponte junto a un pilón', 3.5)
  if (D.modo === 'oruga') di('No te separes de la oruga', 3.5)

  return {
    S, D, M, canon: C, modo, yo, escolta, mando, sucesos, paso,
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
