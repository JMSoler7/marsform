/**
 * Las reglas de la incursión, sin dibujo (`docs/diseno.md` §19): llevas un Trípode, te siguen hasta
 * dos autómatas; hay que llegar al nido, poner la carga y salir antes de que reviente. Se avanza
 * con `paso(dt)`; lo que hay que enseñar se deja en `sucesos`.
 *
 * `datos` es lo que contesta `incursion/empezar`. Las cifras, sin equilibrar: a ojo.
 */
import { azar } from '../muralla/geometria.js'
import { creaCanon } from './mapa.js'
import { CASTAS, crearPeloton } from './peloton.js'

const { hypot, cos, sin, min, max, PI, abs, sqrt, floor, ceil } = Math

export { CASTAS, YO } from './peloton.js'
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
    t: 0, fase: 'ida', carga: 0, fuera: false, cuenta: 0, fin: null, muertos: 0, temblor: 0,
    recambio: !!C.desvio, oleada: 0, avisado: false, emboscadas: new Set(),
  }
  const mando = { x: 0, z: 0, ax: 10, az: 0, fuego: false, canon: false, salto: false }
  const sellados = new Set(datos.sellados)
  const tuneles = C.tuneles.slice(0, datos.tuneles).map(([x, z], i) => ({
    i, x, z, hp: TUNEL.vida, max: TUNEL.vida, sale: 1, vivos: 0, sellado: sellados.has(i), estallidos: 0,
  }))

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

  const P = crearPeloton({
    automatas: datos.automatas, C, R, rr, S, mando, emite,
    reglas: {
      acaba,
      dano: (n) => (primera ? n * 0.6 : n),
      cura: { yo: 6, otro: 4 },
      alMorir(b) { if (b.tunel) b.tunel.vivos-- },
      alEstallar(x, z, r, mio) {
        for (const t of tuneles) {
          if (t.sellado || hypot(t.x - x, t.z - z) >= r + 1.5) continue
          t.estallidos++
          danaTunel(t, mio ? TUNEL.canonazo : TUNEL.estallido, mio)
        }
      },
      // Los túneles abiertos que cruza el tiro antes de la pared.
      cruzan: (x0, z0, dx, dz, largo) => tuneles.filter((u) => {
        const a = (u.x - x0) * dx + (u.z - z0) * dz
        return !u.sellado && a > 0 && a < largo && abs((u.x - x0) * dz - (u.z - z0) * dx) < 1.3
      }),
      trasTiro(m, quien, cruza) {
        // Con la cadencia salen más balas: cada una le quita menos al túnel.
        const boca = m.yo ? TUNEL.bala / m.prisa : TUNEL.escolta
        if (quien && !quien.d) danaTunel(quien, boca, m.yo)
        // Los que salen no le hacen de escudo al que apuntas.
        else if (m.yo) {
          const u = cruza.find((o) => hypot(o.x - mando.ax, o.z - mando.az) < TUNEL.mira)
          if (u) danaTunel(u, boca * TUNEL.traspasa, true)
        }
      },
      // En la huida corren más: no se les deja atrás del todo.
      velocidad: (b) => (S.fase === 'huida' && b.k < 2 && !primera ? 1.12 : 1),
    },
  })
  const { yo, escolta, despierta } = P
  S.cuenta = C.vuelta / yo.velocidad * CUENTA.margen + (primera ? CUENTA.primera : CUENTA.extra)

  function nace(k, x, z, dormido = false, tunel = null) {
    const b = P.nace(k, x, z, dormido, CASTAS[k].hp * aguante, { tunel })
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
  if (!primera) nace(2, ...C.guardian, true)

  function salen(dt) {
    const vivos = P.bichos.reduce((n, b) => n + (!b.dead && !b.dormido), 0)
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
      // Fuera de la zona la carga se para; lo puesto no se pierde.
      S.fuera = q >= CARGA.cerca
      if (!S.fuera) S.carga = min(1, S.carga + dt / pone)
      // Las sumas de decimales no dan un 1 exacto: sin esto sobraría un paso.
      if (S.carga > 1 - 1e-6) S.carga = 1
      if (S.carga >= 1) {
        S.fase = 'huida'
        emite('puesta', { x: nx, z: nz })
        P.manda()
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
      P.mueve(dt)
      if (!S.fin) salen(dt)
      if (!S.fin) avisa()
      if (!S.fin) mision(dt)
    }
    P.remata(dt)
  }

  return {
    S, canon: C, pista: datos.pista ?? null, yo, escolta, tuneles, mando, sucesos, paso, primera,
    get bichos() { return P.bichos },
    get proyectiles() { return P.proyectiles },
    get orden() { return P.orden },
    /** Los segundos de carga que se enseñan: a 0 solo cuando empieza la huida. */
    get faltan() { return max(0, ceil((1 - S.carga) * pone - 1e-6)) },
    manda: P.manda,
    rendirse() { acaba('retirada') },
    /** Lo que se le manda al servidor. */
    resultado() {
      return {
        ganada: S.fin === 'ganas',
        sellados: tuneles.filter((t) => t.sellado).map((t) => t.i),
        duracion: S.t,
        caidos: P.todos.filter((m) => m.down).map((m) => m.id),
      }
    },
  }
}
