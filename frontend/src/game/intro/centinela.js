/**
 * La sexta escena de la intro: cae el Trípode, el centinela, el último. Solo, en su puesto, va
 * tumbando a los que llegan, uno por disparo. Llegan cada vez más seguidos y ya no da abasto. Le
 * fallan las patas y la torreta sigue girando y disparando hasta que se le va la luz. Después,
 * negro: «Dejaron de transmitir.»
 */
import * as THREE from 'three'
import { cuerpoAutomata } from '../muralla/automatas'
import { moldesDeBicho } from '../muralla/bichos'
import { COLORES } from '../muralla/colores'
import { azar, clamp, lerp } from '../muralla/geometria'
import { LUCES } from '../muralla/luz'
import { SONIDOS } from '../muralla/sonido'
import { entra, quita, senal, suave } from './guion'
import { crearHorda, vida } from './horda'

const { PI, cos, sin, min, max, floor, atan2 } = Math

export const DURA = 19.5
const ANCHA = 5.6
const CERCA = 10.4
const COJEA = 11.2
const CALLA = 13
const APAGON = 14.2
/** Desde aquí, todo negro y la frase. */
const NEGRO = 15.4
const FUNDE = 1.1
/** Cada cuánto dispara, y desde cuándo. */
const CADENCIA = 0.5
const EMPIEZA = 1.6
const BOCA = { largo: 1.72, alto: 2.17 }
const NARANJA = COLORES.raso

function camara(t) {
  if (t < ANCHA) {
    // Da la vuelta a su alrededor, despacio.
    const a = 0.7 + t * 0.09
    return { de: [cos(a) * 8.5, 1.5, sin(a) * 8.5], a: [0, 1.9, 0], fov: 36 }
  }
  if (t < CERCA) {
    const u = (t - ANCHA) / (CERCA - ANCHA)
    return { de: [lerp(-2, 2, u), lerp(10, 8.5, u), 16], a: [0, 0.8, 0], fov: 40 }
  }
  const u = suave(clamp((t - CERCA) / (NEGRO - CERCA)))
  return { de: [lerp(5.2, 6.2, u), lerp(1, 1.5, u), lerp(4.6, 5.6, u)], a: [0, 1.9, 0], fov: 36 }
}

export function rotulos(t) {
  return {
    frase: 'Dejaron de transmitir.',
    seFrase: entra(t, NEGRO + 0.5, DURA - 0.6, 0.7),
    ...senal(t, 'TRÍPODE', 'centinela', [0.8, 4.6], APAGON, NEGRO),
  }
}
// Se abre al empezar; se cierra pronto, y la frase va sobre el negro.
export const negro = (t) => 1 - clamp(min(t / FUNDE, (NEGRO - t) / 0.9))

export function centinela(plato) {
  const { scene, mat, fx, altura } = plato
  const R = azar(71)
  const raiz = new THREE.Group()
  scene.add(raiz)

  const maquina = cuerpoAutomata('raso', mat, 1)
  raiz.add(maquina.b)
  maquina.b.position.set(0, altura(0, 0), 0)
  const cuerpo = maquina.b.children[0]
  const ojo = cuerpo.children[1].material
  const fogonazo = new THREE.PointLight('#ffc070', 0, 14, 1.5)
  fogonazo.position.set(0, 2.6, 0)
  raiz.add(fogonazo)

  // Primero de uno en uno; luego, un chorro.
  const horda = crearHorda(raiz, moldesDeBicho(LUCES.tormenta.bichos), altura, fx)
  const alta = (i, sale) => horda.pon({
    ang: R() * PI * 2, gordo: i % 10 === 6, sale, paso: 6.4 + R(), lejos: 28,
    hasta: i % 6 === 0 ? 1 : 2 + (i % 3) * 0.8, sube: i % 6 === 0 ? 1.1 : 0,
  })
  for (let i = 0; i < 7; i++) alta(i, -2.6 + i * 0.75)
  for (let i = 7; i < 58; i++) alta(i, 2.8 + (i - 7) * 0.13 + R() * 0.1)

  // A quién dispara cada vez: al que tiene más cerca, de los que aún vienen.
  const tiros = []
  for (let t = EMPIEZA; t < CALLA; t += CADENCIA) {
    const blanco = horda.bichos
      .filter((o) => o.cae === Infinity && t > o.sale && horda.distancia(o, t) > o.hasta + 0.3 && horda.distancia(o, t) < 21)
      .sort((a, b) => horda.distancia(a, t) - horda.distancia(b, t))[0]
    if (!blanco) continue
    blanco.cae = t
    tiros.push({ t, ang: blanco.ang, r: horda.distancia(blanco, t) })
  }
  /** Hacia dónde apunta la torreta: va de un blanco al siguiente. */
  function apunta(t) {
    const i = tiros.findIndex((x) => x.t > t)
    const b = tiros[i < 0 ? tiros.length - 1 : i]
    const a = tiros[max(0, (i < 0 ? tiros.length : i) - 1)]
    if (i <= 0) return b.ang
    const u = suave(clamp((t - a.t) / (b.t - a.t) * 1.6))
    const giro = atan2(sin(b.ang - a.ang), cos(b.ang - a.ang))
    return a.ang + giro * u
  }

  const sucesos = [
    ...tiros.map((x) => [x.t, () => {
      const [c, s] = [cos(x.ang), sin(x.ang)]
      for (let k = 0; k < 3; k++) {
        fx.traza([c * BOCA.largo, BOCA.alto, s * BOCA.largo], [c * x.r + (R() - 0.5) * 0.6, 1 + R() * 0.5, s * x.r + (R() - 0.5) * 0.6])
      }
      fx.burst(c * BOCA.largo, BOCA.alto, s * BOCA.largo, 4, ['#ffe08a', '#fff'], 3, { glow: 1, life: 0.15, s: 0.2 })
      fogonazo.intensity = 30
      SONIDOS.rafaga()
      SONIDOS.baja()
    }]),
    [5.4, () => SONIDOS.oleada()],
    [COJEA, () => { SONIDOS.metal(); fx.burst(0.8, 0.6, 0.6, 12, ['#a9b0b9', '#3b3f48', NARANJA], 6) }],
    [APAGON, () => SONIDOS.caida()],
  ].sort((a, b) => a[0] - b[0])
  let antes = -1

  function pinta(t, dt) {
    for (const [t0, lanza] of sucesos) if (antes < t0 && t >= t0) lanza()
    antes = t
    plato.hora(0.3, 0.3)
    plato.polvo(0.14)
    fogonazo.intensity *= 1 - min(1, dt * 14)

    // Le fallan las patas: se vence de un lado. La torreta sigue.
    const cojo = suave(clamp((t - COJEA) / 0.5))
    cuerpo.rotation.set(cojo * 0.2, 0, -cojo * 0.24)
    cuerpo.position.y = -cojo * 0.5
    const queda = vida(t, CALLA - 0.3, APAGON)
    ojo.emissiveIntensity = 1.3 * queda
    maquina.torreta.rotation.set(t >= APAGON ? 0.15 : 0, -apunta(min(t, CALLA)), t >= APAGON ? -0.35 : 0)
    if (t > COJEA && t < APAGON + 1 && floor(t * 3) !== floor((t - dt) * 3)) {
      fx.burst(0.3, 1.4, 0.3, 4, ['#ffe08a', NARANJA], 4, { glow: 1, life: 0.35, s: 0.12 })
      fx.puff(0, 2.4, 0, '#2a2630', 1.4, 1.5, 0.35)
    }

    horda.mueve(t, dt, { x: 0, z: 0 })

    const c = camara(t)
    plato.enfoca(c.de, c.a, c.fov)
  }

  return { dura: DURA, pinta, rotulos, negro, quita: () => quita(scene, raiz) }
}
