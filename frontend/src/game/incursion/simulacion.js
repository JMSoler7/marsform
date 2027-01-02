/**
 * Las reglas de la incursión, sin dibujo (`docs/diseno.md` §19): vas tú a pie, con tus máquinas de
 * escolta; sales por la puerta de la muralla, hay que llegar al nido, romperle la coraza, poner la
 * carga y salir antes de que reviente. Se avanza
 * con `paso(dt)`; lo que hay que enseñar se deja en `sucesos`.
 *
 * `datos` es lo que contesta `incursion/empezar`. Las cifras, sin equilibrar: a ojo.
 */
import { azar } from '../muralla/geometria.js'
import { creaCanon } from './mapa.js'
import { CASTAS, crearPeloton } from './peloton.js'
import { PUERTA } from './mapa.js'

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
// El nido: desde dónde os oye (y se levanta entero), lo que aguanta su coraza y lo que le quitan
// tu cañonazo y tus balas, como a un túnel. Mientras aguanta, no hay dónde poner la carga, y de
// sus grietas salen a defenderlo.
export const NIDO = { oye: 30, vida: 520, primera: 240, canonazo: 130, bala: 2.7, radio: 2.8, defensa: 2.6 }
// Los dormidos os oyen venir, y vosotros ocupáis más: no se pasa entre ellos como si nada.
const OIDO = 17
const ESTORBO = { cerca: 1.35, cada: 0.13, minimo: 0.4 }

export function crearIncursion(datos) {
  const R = azar(datos.semilla ^ 0x1c5)
  const rr = (a, b) => a + R() * (b - a)
  const primera = !!datos.primera
  const nivel = max(1, datos.nivel)
  const C = creaCanon(datos.semilla, { primera, nivel, tuneles: datos.tuneles })
  const [nx, nz] = C.nido
  // Con menos máquinas, menos bichos. Cuentan las que se tienen (`podian`), no las que se llevan.
  const acompanado = [0.65, 0.85, 1, 1.1][min(3, max(datos.podian ?? 0, datos.automatas.length) - 1)]
  const cuantos = (n) => max(1, Math.round(n * acompanado * min(1.6, 1 + 0.1 * (nivel - 1))
    * (primera ? 0.7 : 1)))
  const aguante = min(1.5, 1 + 0.06 * (nivel - 1))
  const pone = primera ? 9 : CARGA.pone

  const sucesos = []
  const emite = (tipo, o) => sucesos.push({ tipo, ...o })
  const S = {
    t: 0, fase: 'ida', carga: 0, fuera: false, cuenta: 0, fin: null, muertos: 0, temblor: 0,
    recambio: !!C.desvio, oleada: 0, avisado: false, emboscadas: new Set(), alerta: false, defensa: 3,
  }
  const mando = { x: 0, z: 0, ax: 10, az: 0, fuego: false, canon: false, salto: false }
  const sellados = new Set(datos.sellados)
  const tuneles = C.tuneles.slice(0, datos.tuneles).map(([x, z], i) => ({
    i, x, z, hp: TUNEL.vida, max: TUNEL.vida, sale: 1, vivos: 0, sellado: sellados.has(i), estallidos: 0,
  }))

  const vidaNido = (primera ? NIDO.primera : NIDO.vida) * aguante
  const coraza = { nido: true, x: nx, z: nz, hp: vidaNido, max: vidaNido, sellado: false, estallidos: 0 }

  function acaba(fin) {
    if (S.fin) return
    S.fin = fin
    emite('fin', { ganada: fin === 'ganas' })
  }
  function danaTunel(t, n, mio) {
    t.hp -= mio ? n : min(n, max(0, t.hp - t.max * TUNEL.tope))
    if (t.hp > 0 || t.sellado) return
    t.sellado = true
    if (t.nido) {
      S.temblor = max(S.temblor, 0.7)
      emite('rota', { x: t.x, z: t.z })
      emite('di', { texto: 'Coraza rota: pon la carga', s: 2.6 })
      return
    }
    emite('sellado', { x: t.x, z: t.z })
    emite('di', { texto: 'Túnel sellado', s: 1.4 })
  }

  const P = crearPeloton({
    automatas: datos.automatas, C, R, rr, S, mando, emite,
    reglas: {
      acaba,
      // Vais uno más y con más sitio: muerden más fuerte.
      dano: (n) => (primera ? n * 0.6 : n * 1.3),
      cura: { yo: 6, otro: 4 },
      alMorir(b) { if (b.tunel) b.tunel.vivos-- },
      alEstallar(x, z, r, mio) {
        for (const t of blancos()) {
          if (t.sellado || hypot(t.x - x, t.z - z) >= r + (t.nido ? NIDO.radio : 1.5)) continue
          t.estallidos++
          danaTunel(t, mio ? TUNEL.canonazo : TUNEL.estallido, mio)
        }
      },
      // Los túneles abiertos que cruza el tiro antes de la pared.
      cruzan: (x0, z0, dx, dz, largo) => blancos().filter((u) => {
        const a = (u.x - x0) * dx + (u.z - z0) * dz
        return !u.sellado && a > 0 && a < largo
          && abs((u.x - x0) * dz - (u.z - z0) * dx) < (u.nido ? NIDO.radio : 1.3)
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
      personaje: true, arma: datos.tirador,
      oye: primera ? 13 : OIDO,
      mordisco: 1.6,
      cuerpo: 1.15,
      estorbo: primera ? null : ESTORBO,
    },
  })
  const { yo, escolta, despierta } = P
  /** Lo que para tus tiros además de los bichos: los túneles y, cuando ya os ha oído, la coraza. */
  function blancos() { return S.alerta ? [...tuneles, coraza] : tuneles }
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

  /**
   * De las grietas del nido salen de uno en uno, no en paquetes (#952): los mismos `n` cada
   * `periodo` segundos, todos los de una tanda por la misma grieta. `espera` guarda lo que falta
   * para el siguiente.
   */
  const grieta = { quedan: 0, en: null }
  function gotea(periodo, n, gordos, espera) {
    if (grieta.quedan <= 0) {
      grieta.quedan = n
      grieta.en = C.grietas[floor(R() * C.grietas.length)]
      emite('sale', { x: grieta.en[0], z: grieta.en[1] })
    }
    grieta.quedan--
    const [x, z] = grieta.en
    nace(R() < gordos ? 1 : 0, x + rr(-2, 2), z + rr(-2, 2))
    espera(periodo / n)
  }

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
        gotea((huye ? 1.2 : 1.7) * flojo, cuantos(huye ? 6 : 7), 0.2, (s) => { S.oleada = s })
      }
    }
    // En la huida, en cada paso hay unos cuantos que salen del suelo por delante.
    if (!huye) return
    C.emboscadas.forEach(([x, z], i) => {
      if (S.emboscadas.has(i) || hypot(x - yo.x, z - yo.z) > 17) return
      S.emboscadas.add(i)
      // No todos a la vez: van brotando en un segundo largo.
      for (let k = 0; k < cuantos(C.enEmboscada); k++) {
        const b = nace(k % 4 === 3 ? 1 : 0, x + rr(-3, 3), z + rr(-3, 3))
        b.stun = k * 0.09
        b.sale = 0.5 + b.stun
      }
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
    // El nido os oye llegar: se levanta entero, y hasta que no le rompáis la coraza no hay carga.
    if (!S.alerta && q < NIDO.oye && C.recto(yo.x, yo.z, nx, nz, 0)) {
      S.alerta = true
      S.temblor = max(S.temblor, 0.8)
      despierta(nx, nz, C.nido[2] + 6)
      emite('alerta', { x: nx, z: nz })
      emite('di', { texto: 'El nido os ha oído. Rómpele la coraza', s: 3.4 })
      emite('oleada')
    }
    // Solo defienden mientras estáis encima: si os retiráis, dejan de salir.
    if (S.alerta && !coraza.sellado && S.fase === 'ida' && q < NIDO.oye + 6) {
      S.defensa -= dt
      const vivos = P.bichos.reduce((n, b) => n + (!b.dead && !b.dormido), 0)
      if (S.defensa <= 0 && vivos < TOPE - 20) {
        gotea(NIDO.defensa * (primera ? 1.8 : 1), cuantos(4), 0.25, (s) => { S.defensa = s })
      }
    }
    if (S.fase === 'ida' && coraza.sellado && q < CARGA.cerca) {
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
        emite('di', { texto: '¡A la puerta!', s: 2.6 })
        emite('oleada')
      }
    }
    if (S.fase === 'huida') {
      const antes = ceil(S.cuenta)
      S.cuenta -= dt
      if (S.cuenta < 10 && ceil(S.cuenta) < antes) emite('pita')
      // Se acaba al entrar por la puerta de la muralla, que se cierra detrás: los bichos se quedan
      // fuera. La cuenta es lo que la puerta espera abierta.
      if (yo.x < C.puerta[0] + 1.5 && abs(yo.z - C.puerta[1]) < PUERTA.hueco + 1.5) acaba('ganas')
      else if (S.cuenta <= 0) {
        S.cuenta = 0
        // La puerta se cierra contigo fuera.
        acaba('revienta')
      }
    }
  }

  // Ganada: entráis por la puerta, tú delante, y los bichos se quedan contra ella.
  const umbral = C.salida[0] + PUERTA.x
  function entra(dt) {
    S.dentro = (S.dentro ?? 0) + dt
    P.todos.forEach((m, i) => {
      if (m.down) return
      const gx = umbral - 7 - (i % 2) * 2.5
      const gz = C.salida[1] + [0, -1.6, 1.6, -3, 3][i % 5]
      // Primero al vano, para no atravesar el muro, y luego adentro.
      const enVano = m.x < umbral + 1.5
      const tx = enVano ? gx : umbral + 1
      const tz = enVano ? gz : C.salida[1] + max(-PUERTA.hueco + 1, min(PUERTA.hueco - 1, m.z - C.salida[1]))
      const l = hypot(tx - m.x, tz - m.z)
      if (l < 0.2) return
      const v = min(l, m.velocidad * 1.15 * dt)
      m.a = Math.atan2(tz - m.z, tx - m.x)
      m.x += ((tx - m.x) / l) * v
      m.z += ((tz - m.z) / l) * v
      m.mv = 1
    })
  }
  const fuera = (b) => { b.x = max(b.x, umbral + 2 + (b.r ?? 0.6)) }

  function paso(dt) {
    S.temblor = max(0, S.temblor - dt * 1.4)
    if (!S.fin) {
      S.t += dt
      P.mueve(dt)
      if (!S.fin) salen(dt)
      if (!S.fin) avisa()
      if (!S.fin) mision(dt)
    }
    if (S.fin === 'ganas') entra(dt)
    P.remata(dt, fuera)
  }

  return {
    S, canon: C, pista: datos.pista ?? null, yo, escolta, tuneles, coraza, mando, sucesos, paso, primera,
    get bichos() { return P.bichos },
    get proyectiles() { return P.proyectiles },
    get orden() { return P.orden },
    /** Los segundos de carga que se enseñan: a 0 solo cuando empieza la huida. */
    get faltan() { return max(0, ceil((1 - S.carga) * pone - 1e-6)) },
    manda: P.manda,
    lanza: P.lanza,
    rendirse() { acaba('retirada') },
    // Para las capturas: un bicho despierto donde se diga.
    bicho: (k, x, z) => nace(k, x, z),
    /** Lo que se le manda al servidor. */
    resultado() {
      return {
        ganada: S.fin === 'ganas',
        sellados: tuneles.filter((t) => t.sellado).map((t) => t.i),
        duracion: S.t,
        caidos: escolta.filter((m) => m.down).map((m) => m.id),
        // Para medir la dificultad: lo cerca que estuvo. El primero de `vida` eres tú.
        detalle: {
          fin: S.fin, fase: S.fase, muertos: S.muertos, carga: Math.round(S.carga * 100) / 100,
          coraza: Math.round(Math.max(0, coraza.hp) / coraza.max * 100) / 100,
          vida: P.todos.map((m) => (m.down ? 0 : Math.round(m.hp / m.max * 100) / 100)),
        },
      }
    },
  }
}
