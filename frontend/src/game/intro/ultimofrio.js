/**
 * La tercera escena de la intro: cae la Nevera, la prudente. En plena tormenta, recula sin dar la
 * espalda y congela a los que se acercan, una oleada cada vez. Cada disparo la deja con menos frío,
 * y la luz se le va apagando. Al cuarto ya no sale nada: se queda quieta entre sus estatuas de hielo
 * y se le echan encima.
 *
 * La Nevera y la cámara salen del instante `t`; los bichos llevan su propia cuenta, paso a paso.
 */
import * as THREE from 'three'
import { cuerpoAutomata } from '../muralla/automatas'
import { animaBicho, cuerpoBicho, moldesDeBicho, visteBicho } from '../muralla/bichos'
import { azar, clamp, lerp } from '../muralla/geometria'
import { SONIDOS } from '../muralla/sonido'
import { pista, quita, senal, suave } from './guion'

const { PI, cos, sin, min, max, floor, abs } = Math

export const DURA = 22.5
// Las oleadas: por dónde vienen, cuántos son y cuándo les dispara. A la última ya no le queda frío.
const OLAS = [
  { por: [0], n: 5, tiro: 5.7 },
  { por: [0.95], n: 6, tiro: 8.7 },
  { por: [-0.95], n: 7, tiro: 11.2 },
  { por: [0.6, -0.45, 1.6, -2.45, PI - 0.5, PI + 0.4], n: 18, tiro: 13.8, vacia: true },
]
const VACIA = OLAS[3].tiro
// Los cortes: sola, por encima del hombro, desde arriba, de cerca y lo que queda.
const HOMBRO = 4.6
const ARRIBA = 7.4
const CERCA = 12.4
const ENCIMA = 15.2
const APAGON = 18.4
const FUNDE = 1.2
/** De dónde salen, entre el polvo. */
const LEJOS = 30
const HIELO = '#5fd0ff'

// ---------- la Nevera ----------
// Recula despacio, y cada disparo la echa un poco atrás.
const avance = pista([[0, 3], [4.6, 0]])
// Hacia dónde apunta: barre mientras espera, y se vuelve hacia cada oleada.
const mira = pista([
  [0, 0.3], [1.6, -0.35], [3.2, 0.25], [4.6, 0], [7.6, 0], [8.3, 0.95], [10.1, 0.95], [10.8, -0.95],
  [12.5, -0.95], [13.3, 0],
  // No sale nada: mira a un lado, al otro, y se queda.
  [14.05, 0], [14.3, 0.5], [14.6, -0.45], [14.95, 0],
])
/** El frío que le queda tras cada disparo: es lo que luce. */
const frio = (t) => [1.5, 1.05, 0.65, 0.3][OLAS.filter((o) => t >= o.tiro && !o.vacia).length]

function nevera(t) {
  const culatazo = OLAS.reduce((s, o) => s + max(0, 1 - abs(t - o.tiro - 0.1) / 0.25) * (o.vacia ? 0.06 : 0.3), 0)
  const ang = mira(t)
  return { x: avance(t) - cos(ang) * culatazo, z: -sin(ang) * culatazo, ang, aplastada: suave(clamp((t - ENCIMA) / 1.6)) }
}

// ---------- la cámara ----------
function camara(t) {
  if (t < HOMBRO) {
    const u = t / HOMBRO
    return { de: [lerp(10.5, 9, u), 1.3, lerp(6, 7, u)], a: [avance(t) - 0.5, 1.3, 0], fov: 36 }
  }
  if (t < ARRIBA) return { de: [-5.2, 2.7, 2.3], a: [5, 1, -0.2], fov: 40 }
  if (t < CERCA) {
    const u = (t - ARRIBA) / (CERCA - ARRIBA)
    return { de: [lerp(-3, 1, u), lerp(7.5, 6.5, u), lerp(11.5, 12.5, u)], a: [1.5, 0.6, 0], fov: 40 }
  }
  if (t < ENCIMA) {
    // De cerca y de frente: la boquilla, que ya no echa nada.
    const u = (t - CERCA) / (ENCIMA - CERCA)
    return { de: [lerp(4.2, 3.7, u), lerp(1, 0.85, u), lerp(0.35, 0.25, u)], a: [0, 1.15, 0], fov: 40 }
  }
  const u = suave(clamp((t - ENCIMA) / (DURA - ENCIMA)))
  // Por el lado que queda libre: detrás, sus estatuas.
  return { de: [lerp(-1.6, -2.6, u), lerp(1, 2.4, u), lerp(-8.9, -12.5, u)], a: [0.2, lerp(1.1, 0.8, u), 0], fov: 36 }
}

export function rotulos(t) {
  return { frase: '', seFrase: 0, ...senal(t, 'NEVERA', 'contención', [1, 4.4], APAGON, DURA - 1.6) }
}
export const negro = (t) => 1 - clamp(min(t / FUNDE, (DURA - t) / FUNDE))

export function ultimoFrio(plato) {
  const { scene, mat, fx, altura } = plato
  const R = azar(31)
  const raiz = new THREE.Group()
  scene.add(raiz)

  // La Nevera: sus depósitos son lo que luce, y se van gastando.
  const maquina = cuerpoAutomata('cryo', mat, 1)
  raiz.add(maquina.b)
  const cuerpo = maquina.b.children[0]
  const ojo = cuerpo.children[1].material
  const halo = new THREE.PointLight(HIELO, 0, 9, 1.5)
  halo.position.set(0.4, 1.8, 0)
  cuerpo.add(halo)
  const fogonazo = new THREE.PointLight(HIELO, 0, 26, 1.4)
  raiz.add(fogonazo)
  const relleno = new THREE.PointLight('#ffe0c0', 0, 12, 1.4)
    raiz.add(relleno)

  const moldes = moldesDeBicho({ color: '#ffe2b8', fuerza: 0.3, base: 0.03, niebla: 0.35 })
  const bichos = []
  function pon(extra) {
    const gordo = bichos.length % 8 === 5
    const v = cuerpoBicho(gordo ? 1 : 0, gordo ? 0.7 : 0.46, moldes)
    v.g.visible = false
    raiz.add(v.g)
    const o = { v, b: { run: true, stun: 0, wind: 0, bite: 0.8, ph: R() * 6, sp: 1 }, estado: 'corre', paso: (gordo ? 5.4 : 6.6) + R(), y: 0, ...extra }
    bichos.push(o)
    return o
  }
  // Las estatuas de antes: lleva un rato aguantando.
  for (const [ang, r] of [[PI - 0.7, 7], [PI + 0.75, 8.5], [PI - 0.25, 11], [2, 9.5], [-2.7, 10.5]]) {
    const o = pon({ ang, r, giro: R() * 6, estado: 'hielo', sale: -1 })
    visteBicho(o.v, moldes.hielo, moldes)
    animaBicho(o.v, { ...o.b, ph: R() * 6 }, R() * 9, 0.03)
  }
  OLAS.forEach((ola, k) => {
    for (let i = 0; i < ola.n; i++) {
      const ang = ola.por[i % ola.por.length] + (R() - 0.5) * (ola.vacia ? 0.45 : 0.75)
      // Dónde le pilla el disparo; a los de la última, dónde se le agarran.
      const alTiro = ola.vacia ? 8 + R() * 4 : 4.4 + R() * 3.8
      const o = pon({ ang, r: LEJOS, ola: k, alTiro, giro: PI - ang })
      o.sale = ola.tiro - (LEJOS - alTiro) / o.paso
      if (ola.vacia) {
        // Cuatro se le suben encima.
        const arriba = i < 4
        Object.assign(o, { hasta: arriba ? 0.9 : 1.8 + (i % 3) * 0.75, sube: arriba ? 0.95 : 0, seVa: 18.6 + i * 0.07 })
      }
    }
  })

  const BLANCO = ['#dff7ff', '#9fe4ff', '#fff']
  const POLVO = ['#d08a58', '#b06a40', '#e0a070']
  /** El chorro: sale de la boquilla hacia `ang`. Sin frío, un estornudo. */
  function dispara(q, ang, vacia) {
    const [bx, bz] = [q.x + cos(ang) * 1.6, q.z + sin(ang) * 1.6]
    if (vacia) {
      fx.burst(bx, 1.2, bz, 5, BLANCO, 2, { glow: 1, life: 0.35, s: 0.15, dx: cos(ang) * 3, dz: sin(ang) * 3, g: 6 })
      fx.puff(bx, 1.2, bz, '#cfefff', 0.9, 0.7, 0.35)
      SONIDOS.recalentada()
      return
    }
    fx.burst(bx, 1.2, bz, 60, BLANCO, 5, { glow: 1, life: 0.7, s: 0.3, dx: cos(ang) * 13, dz: sin(ang) * 13, up: 1.5, g: 3 })
    for (let i = 1; i <= 7; i++) fx.puff(q.x + cos(ang) * (1 + i * 1.1), 0.9 + (i % 3) * 0.4, q.z + sin(ang) * (1 + i * 1.1) + (i % 2 ? 0.8 : -0.8), BLANCO[i % 3], 1.4 + i * 0.45, 1.3, 0.5)
    fx.wave(q.x + cos(ang) * 6, q.z + sin(ang) * 6, 6, HIELO, 0.6)
    fogonazo.position.set(q.x + cos(ang) * 4, 2.5, q.z + sin(ang) * 4)
    fogonazo.intensity = 160
    SONIDOS.hielo()
  }
  const sucesos = [
    ...OLAS.map((ola) => [ola.tiro, () => dispara(nevera(ola.tiro), mira(ola.tiro), ola.vacia)]),
    [ENCIMA, () => { SONIDOS.mordisco(); SONIDOS.metal() }],
    [16.3, () => SONIDOS.metal()],
    [APAGON, () => SONIDOS.caida()],
  ]
  let antes = -1

  function mueve(o, q, t, dt) {
    const { v, b } = o
    if (o.estado === 'hielo') {
      v.g.visible = true
      v.g.position.set(cos(o.ang) * o.r, altura(cos(o.ang) * o.r, sin(o.ang) * o.r), sin(o.ang) * o.r)
      v.g.rotation.y = o.giro
      return
    }
    v.g.visible = t >= o.sale && o.r < LEJOS + 14
    if (!v.g.visible) return
    const ola = OLAS[o.ola]
    if (o.estado === 'corre') {
      // Los últimos, al ver que no hay hielo, se acercan despacio; y de golpe, todos a la vez.
      const brio = ola.vacia && t >= ola.tiro ? (t < ENCIMA - 0.3 ? 0.42 : 2.2) : 1
      o.r -= o.paso * brio * dt
      b.ph += dt * 13 * brio
      if (!ola.vacia && t >= ola.tiro) {
        // Se queda como iba, a media zancada.
        o.estado = 'hielo'
        animaBicho(v, b, t, dt)
        visteBicho(v, moldes.hielo, moldes)
        return
      }
      if (ola.vacia && o.r <= o.hasta) Object.assign(o, { estado: 'muerde', r: o.hasta })
    } else if (o.estado === 'muerde' && t >= o.seVa) {
      o.estado = 'huye'
    } else if (o.estado === 'huye') {
      o.r += o.paso * dt
      o.y = max(0, o.y - dt * 3)
      b.ph += dt * 13
    }
    const muerde = o.estado === 'muerde'
    if (muerde) o.y = min(o.sube, o.y + dt * 4)
    b.run = !muerde
    b.bite = muerde ? 0.8 - ((t * 1.7 + o.ang) % 1) * 0.8 : 0.8
    const x = (muerde || o.estado === 'huye' ? q.x : 0) + cos(o.ang) * o.r
    const z = sin(o.ang) * o.r
    v.g.position.set(x, altura(x, z) + o.y, z)
    v.g.rotation.y = o.estado === 'huye' ? -o.ang : PI - o.ang
    animaBicho(v, b, t, dt)
  }

  function pinta(t, dt) {
    for (const [t0, lanza] of sucesos) if (antes < t0 && t >= t0) lanza()
    antes = t
    // La tormenta: poca luz y mucho polvo, que corre.
    plato.hora(0.22, 3.4)
    plato.polvo(0.3, 5)
    if (floor(t * 7) !== floor((t - dt) * 7)) {
      const k = floor(t * 7)
      fx.puff(-9 + (k % 9) * 2.4, 0.5 + (k % 3) * 0.5, -6 + (k % 7) * 2, POLVO[k % 3], 3.4, 1.1, 0.22)
    }
    fogonazo.intensity *= 1 - min(1, dt * 4)

    const q = nevera(t)
    maquina.b.position.set(q.x, altura(q.x, q.z), q.z)
    maquina.b.rotation.y = -q.ang
    // Sin frío, agacha la boquilla; con ellos encima, se va hundiendo de lado.
    const rendida = suave(clamp((t - 14.95) / 0.5))
    cuerpo.rotation.set(q.aplastada * 0.16, 0, -rendida * 0.07 - q.aplastada * 0.05)
    cuerpo.position.y = -q.aplastada * 0.12
    // Lo que luce es el frío que le queda. Al final falla y se va.
    const queda = frio(t)
    const vida = clamp((APAGON - t) / (APAGON - VACIA))
    const luce = t >= APAGON ? 0
      : t >= ENCIMA ? (floor(t * 12) % 3 === 0 ? 1.4 : 0.06) * (0.3 + vida)
        : t >= VACIA ? 0.22 + 0.1 * sin(t * 21)
          : queda * (0.9 + 0.1 * sin(t * 4))
    ojo.emissiveIntensity = luce
    halo.intensity = luce * 9
    // De relleno: de frente cuando se queda sin frío, y al final sobre lo que queda.
    relleno.position.set(...(t < ENCIMA ? [4, 2.6, 1.6] : [-1.8, 3.4, -3]))
    relleno.intensity = t >= CERCA ? 14 : 0
    if (t > 16.2 && t < APAGON + 2 && floor(t * 2.3) !== floor((t - dt) * 2.3)) fx.puff(q.x, 1.7, q.z, '#cfefff', 1.5, 1.6, 0.3)

    for (const o of bichos) mueve(o, q, t, dt)

    const c = camara(t)
    plato.enfoca(c.de, c.a, c.fov)
  }

  return { dura: DURA, pinta, rotulos, negro, quita: () => quita(scene, raiz) }
}
