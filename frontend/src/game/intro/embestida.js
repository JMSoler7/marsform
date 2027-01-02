/**
 * La segunda escena de la intro: cae el Rodillo, el bravucón. Va solo, de noche, por su sector;
 * tumba una roca por gusto y el ruido despierta a los que dormían alrededor. No se va: embiste, se
 * lleva por delante a los que puede y se estrella contra el gigante, que lo vuelca de un mazazo.
 *
 * La posición del Rodillo y la cámara salen del instante `t`; los bichos llevan su propia cuenta,
 * paso a paso.
 */
import * as THREE from 'three'
import { cuerpoAutomata } from '../muralla/automatas'
import { animaBicho, cuerpoBicho, duermeBicho, moldesDeBicho, visteBicho } from '../muralla/bichos'
import { chimeneaGeo, ROCA } from '../muralla/canones'
import { COLORES } from '../muralla/colores'
import { azar, clamp, lerp } from '../muralla/geometria'
import { LUCES } from '../muralla/luz'
import { ico, malla, tinta } from '../muralla/modelos'
import { une } from '../muralla/piezas'
import { SONIDOS } from '../muralla/sonido'
import { pista, quita, recta, senal, suave } from './guion'

const { PI, cos, sin, min, max, atan2, hypot, floor, abs } = Math

export const DURA = 25
// Los cortes: llega, despiertan, embiste, choca, cae el mazazo y lo que queda.
const ROCA_CAE = 5.2
const DESPIERTAN = 6
const CARGA = 10
const ANCHA = 12.7
const CHOQUE = 13.6
const MAZAZO = 15.2
const QUEDA = 16.6
const APAGON = 20.6
const FUNDE = 1.2

const PIEDRA = { x: -5.7, z: 0.2, r: 0.95, alto: 4.6 }
const GIGANTE = { x: 14.3, z: 0 }
/** Dónde acaba, volcado. */
const RESTO = { x: 7.4, z: 3.4, giro: 0.5 }
/** Hacia dónde queda la cámara del final, vista desde los restos: por ahí no se pone nadie. */
const CAMARA_FINAL = 2.1
const AMBAR = COLORES.rodillo

// ---------- el Rodillo ----------
const acelera = (u) => u ** 1.7
const avance = pista([
  [0, -27], [4.5, -9.6, recta],
  // Topetazo a la roca, y el rebote.
  [ROCA_CAE, -7.3, acelera], [5.7, -8],
  // Mira alrededor. Recula para coger carrerilla, y embiste.
  [8.9, -8], [9.7, -9.5], [CARGA, -9.5], [CHOQUE, 11.7, acelera], [13.95, 10.8], [MAZAZO, 10.8],
])
const rumbo = pista([[5.8, 0], [6.8, 0.85], [7.7, -0.75], [8.7, 0.1], [9.3, 0], [MAZAZO, 0]])

function rodillo(t) {
  const x = avance(t)
  if (t < MAZAZO) {
    return {
      x, z: 0, y: 0, giro: rumbo(t), vuelco: 0,
      v: (avance(t + 0.02) - x) / 0.02,
      // Se encabrita al coger carrerilla.
      brinca: t > 9 && t < CARGA ? (t - 9) * 0.05 : 0,
    }
  }
  // El mazazo lo levanta y lo tumba de lado.
  const u = clamp((t - MAZAZO) / 0.95)
  return {
    x: lerp(10.8, RESTO.x, u ** 0.8), z: lerp(0, RESTO.z, u ** 0.8), y: sin(u * PI) * 2.1 + suave(u) * 0.48,
    giro: lerp(0, RESTO.giro, u), // Cae con el techo hacia la cámara: se le ve el ojo.
    vuelco: -suave(u) * (PI * 2 + 1.42), v: 0, brinca: 0,
  }
}

// ---------- la cámara ----------
function camara(t) {
  const q = rodillo(t)
  if (t < 5.9) {
    // A su lado, a ras de suelo: va a lo suyo.
    return { de: [q.x + 6.5, 1, 8.4], a: [q.x + 1.4, 1.25, 0], fov: 36 }
  }
  if (t < CARGA) {
    // Por encima de su hombro: la oscuridad se llena de ojos.
    const u = (t - 5.9) / (CARGA - 5.9)
    return { de: [lerp(-14.8, -13.6, u), lerp(3.3, 2.7, u), lerp(3.4, 1.8, u)], a: [0, 0.9, -0.6], fov: 40 }
  }
  if (t < ANCHA) {
    // Por delante de él, que se nos viene encima.
    const k = 0.06
    return { de: [q.x + 9 + sin(t * 27) * k, 1.5 + cos(t * 33) * k, 3.7], a: [q.x, 1.1, 0], fov: 38 }
  }
  if (t < QUEDA) {
    // De lado: él entra por la izquierda y el gigante lo espera.
    const golpe = max(max(0, 1 - abs(t - CHOQUE - 0.15) / 0.3), max(0, 1 - abs(t - MAZAZO - 0.2) / 0.5)) * 0.35
    return { de: [6.5 + sin(t * 29) * golpe, 1.2 + cos(t * 37) * golpe, 15.5], a: [10.6 + sin(t * 23) * golpe, 2.4, 0.6], fov: 42 }
  }
  // Pegada al suelo, junto a lo que queda.
  const u = suave(clamp((t - QUEDA) / (DURA - QUEDA)))
  return { de: [lerp(4.6, 3.2, u), lerp(0.7, 1.5, u), lerp(8.2, 10.4, u)], a: [lerp(7.5, 7.2, u), lerp(0.9, 0.7, u), 3.2], fov: 34 }
}

export function rotulos(t) {
  return { frase: '', seFrase: 0, ...senal(t, 'RODILLO', 'ariete', [1.2, 5.4], APAGON, DURA - 1.6) }
}
export const negro = (t) => 1 - clamp(min(t / FUNDE, (DURA - t) / FUNDE))

export function embestida(plato) {
  const { scene, mat, fx, altura } = plato
  const R = azar(23)
  const raiz = new THREE.Group()
  scene.add(raiz)

  // La roca que tumba, y los cascotes en que se queda.
  const piedra = malla(raiz, chimeneaGeo(0, 0, PIEDRA.r, PIEDRA.alto), mat.VC)
  piedra.position.set(PIEDRA.x, altura(PIEDRA.x, PIEDRA.z) - 0.1, PIEDRA.z)
  const cascotes = malla(raiz, une(Array.from({ length: 9 }, (_, i) => tinta(
    ico(0.35 + R() * 0.45, 0).scale(1, 0.7, 1).rotateY(R() * 6)
      .translate(PIEDRA.x + 0.4 + R() * 3.2, 0.2, PIEDRA.z + (R() - 0.5) * 3.4), ROCA[i % ROCA.length]))), mat.VC)
  cascotes.visible = false

  // El Rodillo: su visor es su ojo, y lleva un faro.
  const maquina = cuerpoAutomata('rodillo', mat, 1)
  raiz.add(maquina.b)
  const cuerpo = maquina.b.children[0]
  const ojo = cuerpo.children[1].material
  const faro = new THREE.SpotLight('#ffd9a0', 0, 38, 0.5, 0.7, 1.8)
  faro.position.set(0.9, 1.3, 0)
  faro.target.position.set(9, 0.4, 0)
  cuerpo.add(faro, faro.target)
  const relleno = new THREE.PointLight('#9fb8ff', 0, 11, 1.4)
  relleno.position.set(RESTO.x - 1.6, 3.2, RESTO.z + 2.4)
  raiz.add(relleno)
  let vuelta = 0
  let giraba = 0

  // Los bichos: duermen alrededor, y los del camino son los que salen por los aires.
  const moldes = moldesDeBicho(LUCES.noche.bichos)
  const bichos = []
  const pon = (k, s, x, z, extra = {}) => {
    const v = cuerpoBicho(k, s, moldes)
    raiz.add(v.g)
    const o = {
      v, k, x, z, y: 0, giro: R() * PI * 2, estado: 'duerme',
      despierta: DESPIERTAN + hypot(x + 8, z) * 0.1 + R() * 0.4,
      b: { run: false, stun: 1, wind: 0, bite: 0.8, ph: R() * 6, sp: 1 },
      corro: R() * PI * 2, paso: (k ? 5.2 : 7) + R() * 1.4, ...extra,
    }
    bichos.push(o)
    return o
  }
  for (let i = 0; i < 11; i++) pon(0, 0.46, -3.5 + i * 1.25 + R() * 0.5, (R() - 0.5) * 2.8)
  for (let i = 0; bichos.length < 46 && i < 900; i++) {
    const a = R() * PI * 2
    const d = 5 + R() * 15
    const x = -4 + cos(a) * d
    const z = sin(a) * d * 0.8
    // Ni por donde ha venido, ni por donde pasan las cámaras, ni encima de la roca o del gigante, ni
    // amontonados.
    if ((x < -7 && abs(z) < 3) || (x < -1 && z > 1.5) || (x > -3 && z > 1.9 && z < 6) || hypot(x - PIEDRA.x, z - PIEDRA.z) < 2.2 || hypot(x - GIGANTE.x, z) < 4.5
      || bichos.some((o) => hypot(o.x - x, o.z - z) < 1.7)) continue
    const gordo = bichos.length % 9 === 0
    pon(gordo ? 1 : 0, gordo ? 0.7 : 0.46, x, z)
  }
  // Cada uno, su sitio alrededor de lo que queda: nunca entre los restos y la cámara.
  bichos.forEach((o, i) => {
    o.sitio = CAMARA_FINAL + PI - 1.15 + (i % 12) * 0.21
    o.lejos = 2.9 + (i % 3) * 1.25 + (o.k ? 0.8 : 0)
  })
  const gigante = pon(2, 2.15, GIGANTE.x, GIGANTE.z, { giro: PI, despierta: 10.8 })
  bichos.pop()
  for (const o of [...bichos, gigante]) visteBicho(o.v, moldes.dormido, moldes)

  const POLVO = ['#8a6a66', '#6b5560', '#a88670']
  const CHISPAS = ['#ffe08a', '#fff', AMBAR]
  const sucesos = [
    [ROCA_CAE, () => {
      fx.burst(PIEDRA.x, 2.2, PIEDRA.z, 46, ROCA, 7, { up: 6 })
      for (let i = 0; i < 6; i++) fx.puff(PIEDRA.x + i * 0.5, 0.6 + (i % 3), PIEDRA.z + (i % 2 ? 1 : -1), POLVO[i % 3], 3, 1.5, 0.55)
      SONIDOS.romper()
      SONIDOS.estallido()
    }],
    [DESPIERTAN + 0.5, () => SONIDOS.oleada()],
    [CARGA, () => SONIDOS.embestida()],
    [ANCHA, () => SONIDOS.rugido()],
    [CHOQUE, () => {
      fx.burst(12.6, 1.4, 0, 30, CHISPAS, 9, { glow: 1, life: 0.7, s: 0.4 })
      fx.burst(12.6, 1.2, 0, 14, ['#a9b0b9', '#3b3f48', AMBAR], 8)
      fx.wave(12.6, 0, 5, '#ffd0a0', 0.4)
      fx.boomLight(12.6, 0, '#ffc080', 50)
      SONIDOS.metal()
      SONIDOS.estallido()
    }],
    [MAZAZO, () => {
      fx.burst(11, 1, 0, 50, POLVO, 10, { up: 9 })
      fx.burst(11, 1.3, 0, 30, CHISPAS, 10, { glow: 1, life: 0.8, s: 0.4 })
      fx.burst(11, 1.3, 0, 18, ['#a9b0b9', '#3b3f48', AMBAR], 9)
      for (let i = 0; i < 8; i++) fx.puff(11 + cos(i) * 1.8, 0.6 + (i % 3) * 0.5, sin(i) * 1.8, POLVO[i % 3], 3.4, 1.6, 0.6)
      fx.wave(11, 0, 8, '#ffd0a0', 0.55)
      fx.boomLight(11, 0, '#ffc080', 70)
      SONIDOS.estallido()
      SONIDOS.metal()
    }],
    [MAZAZO + 0.95, () => {
      fx.burst(RESTO.x, 0.5, RESTO.z, 30, POLVO, 6, { up: 5 })
      for (let i = 0; i < 5; i++) fx.puff(RESTO.x + cos(i * 1.3) * 1.4, 0.6, RESTO.z + sin(i * 1.3) * 1.4, POLVO[i % 3], 2.8, 1.4, 0.55)
      SONIDOS.metal()
    }],
    [APAGON, () => SONIDOS.caida()],
  ]
  let antes = -1

  /** Uno de la horda, un paso. `q` es el Rodillo. */
  function mueve(o, q, t, dt) {
    const { v, b } = o
    const sueno = 1 - clamp((t - o.despierta) / 0.9)
    if (o.estado === 'duerme' && sueno <= 0) o.estado = 'alerta'
    if (sueno < 0.55) visteBicho(v, moldes.normal, moldes)
    const a = atan2(q.z - o.z, q.x - o.x)
    const lejos = hypot(q.x - o.x, q.z - o.z)

    if (o.estado === 'vuela') {
      o.x += o.vx * dt
      o.z += o.vz * dt
      o.y += o.vy * dt
      o.vy -= 20 * dt
      v.g.rotation.x += o.voltea * dt
      v.g.rotation.z += o.voltea * 0.6 * dt
      if (o.y <= 0 && o.vy < 0) {
        // Cae panza arriba, y ahí se queda.
        Object.assign(o, { estado: 'muerto', y: 0.25 })
        v.g.rotation.set(PI * 0.95, o.giro, 0.2)
        fx.burst(o.x, 0.3, o.z, 6, POLVO, 3, { up: 3 })
      }
    } else if (o.estado !== 'muerto' && o.estado !== 'duerme') {
      // Al que pilla de frente, por los aires.
      const morro = hypot(q.x + 1.5 - o.x, q.z - o.z)
      if (t >= CARGA && t < CHOQUE && q.v > 3 && morro < 1.5) {
        Object.assign(o, {
          estado: 'vuela', vx: q.v * (0.35 + R() * 0.4), vy: 6 + R() * 6,
          vz: (o.z >= 0 ? 1 : -1) * (2 + R() * 5), voltea: (R() - 0.5) * 18,
        })
        fx.burst(o.x, 1, o.z, 10, ['#728f16', '#3f5409', '#8c3418'], 6, { gota: 1 })
        SONIDOS.aplasta()
      } else {
        // Hasta que embiste, le miran; después, a por él.
        let dx = 0
        let dz = 0
        const fin = t >= MAZAZO + 0.9
        if (t > o.seVa) {
          dx = 1
          dz = sin(o.corro) * 0.5
        } else if (t >= CARGA + 0.25) {
          const ang = fin ? o.sitio : PI + 0.25 + (o.corro / (PI * 2)) * (PI - 0.5)
          const r = fin ? o.lejos : 2.3 + (o.k ? 0.8 : 0)
          dx = (fin ? RESTO.x : q.x) + cos(ang) * r - o.x
          dz = (fin ? RESTO.z : q.z) + sin(ang) * r - o.z
        }
        const falta = hypot(dx, dz)
        b.run = falta > 0.35
        if (b.run) {
          o.x += (dx / falta) * o.paso * dt
          o.z += (dz / falta) * o.paso * dt
          o.giro = -atan2(dz, dx)
          b.ph += dt * 13
        } else {
          o.giro = -a
        }
        // Al lado, muerde.
        const muerde = !b.run && t >= CARGA && lejos < 6
        b.stun = muerde ? 0 : 1
        b.bite = muerde ? 0.8 - ((t * 1.7 + o.corro) % 1) * 0.8 : 0.8
      }
    }
    v.g.visible = o.x < 60
    v.g.position.set(o.x, altura(o.x, o.z) + o.y, o.z)
    if (o.estado === 'vuela' || o.estado === 'muerto') return
    v.g.rotation.set(0, o.giro, 0)
    animaBicho(v, b, t, dt)
    if (sueno > 0) duermeBicho(v, b, t, sueno)
  }
  bichos.forEach((o, i) => { o.seVa = 19 + (i % 10) * 0.22 })

  function pinta(t, dt) {
    for (const [t0, lanza] of sucesos) if (antes < t0 && t >= t0) lanza()
    antes = t
    plato.hora(0.8, 1.9)
    plato.polvo(0.1 + max(0, 1 - abs(t - MAZAZO - 0.6)) * 0.25)

    // La roca.
    const cae = clamp((t - ROCA_CAE) / 0.32)
    piedra.scale.set(1 + cae * 0.3, 1 - cae * 0.97, 1 + cae * 0.3)
    piedra.visible = cae < 1
    piedra.rotation.z = -cae * 0.25
    cascotes.visible = cae >= 1

    // El Rodillo.
    const q = rodillo(t)
    const caido = t >= MAZAZO
    maquina.b.position.set(q.x, altura(q.x, q.z) + q.y, q.z)
    maquina.b.rotation.y = q.giro
    cuerpo.rotation.set(q.vuelco, 0, q.brinca * sin(t * 40))
    cuerpo.position.set(caido ? 0 : sin(t * 52) * q.brinca * 0.4, 0, 0)
    // El rodillo gira con lo que anda; al coger carrerilla, en vacío; volcado, se va parando.
    giraba = caido ? giraba * (1 - min(1, dt * 0.75)) : t > 9 && t < CARGA ? 16 : q.v / 0.6
    vuelta -= giraba * dt
    maquina.rodillo.rotation.z = vuelta
    if (!caido && abs(q.v) > 2 && floor(t * 9) !== floor((t - dt) * 9)) {
      fx.puff(q.x - 1.2, 0.4, q.z + (floor(t * 9) % 2 ? 0.7 : -0.7), POLVO[floor(t * 9) % 3], 1.6 + abs(q.v) * 0.12, 1.1, 0.3)
    }
    if (t > 9 && t < CARGA && floor(t * 14) !== floor((t - dt) * 14)) {
      fx.burst(q.x + 1.3, 0.3, q.z, 4, CHISPAS, 5, { glow: 1, life: 0.3, s: 0.15 })
    }
    // El ojo: tranquilo; late deprisa con el susto; a tope al embestir; y al final falla y se va.
    const vida = clamp((APAGON - t) / (APAGON - MAZAZO))
    const mira = t < DESPIERTAN ? 1.2
      : t < 9 ? 1.6 + sin(t * 16) * 1.1
        : t < MAZAZO ? 3.4
          : t >= APAGON ? 0
            : t > APAGON - 1.7 ? (floor(t * 11) % 3 === 0 ? 2.6 : 0.1) * (0.35 + vida)
              : 1 + 0.8 * sin(t * 5)
    ojo.emissiveIntensity = mira
    faro.intensity = caido ? (t < APAGON && floor(t * 13) % 4 === 0 ? 40 * vida : 0) : 90 + mira * 20
    // De relleno: en el choque, para que se le vea contra el gigante; al final, sobre lo que queda.
    relleno.position.set(...(t < QUEDA ? [9.5, 5, 6.5] : [RESTO.x - 1.6, 3.2, RESTO.z + 2.4]))
    relleno.distance = t < QUEDA ? 22 : 11
    relleno.intensity = t >= QUEDA ? 16 : t >= ANCHA ? 90 : 0
    if (caido && t < APAGON - 0.5 && t > MAZAZO + 1 && floor(t * 2.7) !== floor((t - dt) * 2.7)) {
      fx.burst(RESTO.x + 0.4, 1.1, RESTO.z + 0.2, 5, CHISPAS, 4, { glow: 1, life: 0.4, s: 0.12 })
      fx.puff(RESTO.x, 1.4, RESTO.z, '#2a2630', 1.6, 1.8, 0.4)
    }

    // La horda.
    for (const o of bichos) mueve(o, q, t, dt)

    // El gigante: se levanta, aguanta el topetazo, alza las mazas y las deja caer. Luego se va.
    const g = gigante
    const sueno = 1 - clamp((t - g.despierta) / 1.3)
    if (sueno < 0.6) visteBicho(g.v, moldes.normal, moldes)
    const empujon = max(0, 1 - abs(t - CHOQUE - 0.12) / 0.35) * 0.7
    g.b.wind = t >= 14.1 && t < MAZAZO ? max(0.001, MAZAZO - t) : 0
    const seVa = clamp((t - 16.9) / 1.6)
    g.b.run = t > 18.5
    if (g.b.run) {
      g.x += 2.6 * dt
      g.b.ph += dt * 7
    }
    // Hasta el corte no se le ve: nadie mira hacia allí.
    g.v.g.visible = t >= ANCHA
    g.v.g.position.set(g.x + empujon, altura(g.x, g.z), g.z)
    g.v.g.rotation.y = PI * (1 - suave(seVa))
    animaBicho(g.v, g.b, t, dt)
    if (sueno > 0) duermeBicho(g.v, g.b, t, sueno)

    const c = camara(t)
    plato.enfoca(c.de, c.a, c.fov)
  }

  return { dura: DURA, pinta, rotulos, negro, quita: () => quita(scene, raiz) }
}
