/**
 * La quinta escena de la intro: cae la Oruga, la terca. De noche, detrás de su barrera, dispara el
 * obús a lo oscuro. Cada estallido enseña lo que viene, cada vez más cerca. El último lo tira casi
 * encima de sí misma. No se mueve del sitio.
 */
import * as THREE from 'three'
import { cuerpoAutomata } from '../muralla/automatas'
import { moldesDeBicho } from '../muralla/bichos'
import { azar, clamp, lerp } from '../muralla/geometria'
import { barreraGeo, malla } from '../muralla/modelos'
import { SONIDOS } from '../muralla/sonido'
import { quita, senal, suave } from './guion'
import { crearHorda, vida } from './horda'

const { PI, cos, sin, min, max, abs, floor } = Math

export const DURA = 13
// Los tres disparos: cuándo sale, y a qué distancia cae, un segundo después.
const TIROS = [[1.8, 19], [4.3, 12], [6.6, 5.6]]
const VUELO = 0.95
const LADO = 4.5
const LLEGAN = 8.1
const FINAL = 7.9
const APAGON = 9.8
const FUNDE = 1.1
const BARRERA = 3.6

function camara(t) {
  if (t < LADO) {
    const u = t / LADO
    return { de: [lerp(-5.5, -4.6, u), lerp(2.5, 2.2, u), lerp(3.4, 2.8, u)], a: [9, 1, -0.4], fov: 40 }
  }
  if (t < FINAL) {
    const k = max(0, 1 - abs(t - TIROS[2][0] - VUELO - 0.15) / 0.5) * 0.3
    return { de: [2 + sin(t * 29) * k, 5.5 + cos(t * 33) * k, 13], a: [4.5, 0.6, 0], fov: 40 }
  }
  const u = suave(clamp((t - FINAL) / (DURA - FINAL)))
  return { de: [lerp(-3.2, -4.4, u), lerp(1.1, 2, u), lerp(7, 9, u)], a: [0.3, 1, 0], fov: 36 }
}

export function rotulos(t) {
  return { frase: '', seFrase: 0, ...senal(t, 'ORUGA', 'artillería', [0.8, 4], APAGON, DURA - 1.4) }
}
export const negro = (t) => 1 - clamp(min(t / FUNDE, (DURA - t) / FUNDE))

export function andanada(plato) {
  const { scene, mat, fx, altura } = plato
  const R = azar(59)
  const raiz = new THREE.Group()
  scene.add(raiz)

  const maquina = cuerpoAutomata('mortero', mat, 1)
  raiz.add(maquina.b)
  maquina.b.position.set(0, altura(0, 0), 0)
  const cuerpo = maquina.b.children[0]
  const ojo = cuerpo.children[1].material
  const barrera = malla(raiz, barreraGeo(9).rotateY(PI / 2), mat.METAL)
  barrera.position.set(BARRERA, altura(BARRERA, 0), 0)
  // El estallido alumbra el campo un momento: es cuando se les ve.
  const estallido = new THREE.PointLight('#ffb070', 0, 60, 1.1)
  raiz.add(estallido)
  const relleno = new THREE.PointLight('#9fb8ff', 0, 11, 1.4)
  relleno.position.set(-1.8, 3.2, 3)
  raiz.add(relleno)

  // Vienen andando, sin prisa, por delante y por los lados. De noche solo se les ven los ojos.
  const horda = crearHorda(raiz, moldesDeBicho(), altura, fx)
  for (let i = 0; i < 44; i++) {
    const ang = (R() - 0.5) * 2.6 + (i % 7 === 0 ? PI : 0)
    const paso = 3.6 + R() * 0.8
    const lejos = 26 + R() * 14
    const o = horda.pon({
      ang, gordo: i % 8 === 3, lejos, paso, sale: 0, hasta: i < 5 ? 0.9 : 1.8 + (i % 3) * 0.8, sube: i < 5 ? 0.9 : 0,
      seVa: 10 + i * 0.03,
    })
    // Hasta el final no se le echan encima: el que llegaría antes, sale de más lejos.
    o.lejos = o.r = max(lejos, o.hasta + (LLEGAN + R() * 0.9) * paso)
    // A los que pilla un estallido, ahí se quedan.
    for (const [t0, d] of TIROS) {
      const en = horda.distancia(o, t0 + VUELO)
      if (abs(ang) < 0.5 && abs(en - d) < 2.6 && o.cae === Infinity) o.cae = t0 + VUELO
    }
  }

  const POLVO = ['#8a6a66', '#6b5560', '#a88670']
  const FUEGO = ['#ffe08a', '#ff9a3c', '#fff']
  const sucesos = [
    ...TIROS.flatMap(([t0, d]) => [
      [t0, () => {
        fx.burst(0.6, 2.5, 0, 16, FUEGO, 5, { glow: 1, life: 0.4, s: 0.3, up: 7 })
        fx.puff(0.6, 2.8, 0, '#3a3440', 1.6, 1.2, 0.5)
        fx.boomLight(0.5, 0, '#ffc080', 40)
        SONIDOS.barrera()
      }],
      [t0 + VUELO, () => {
        fx.burst(d, 0.8, 0, 60, FUEGO, 11, { glow: 1, life: 0.8, s: 0.4 })
        fx.burst(d, 0.6, 0, 40, POLVO, 9, { up: 9 })
        for (let i = 0; i < 7; i++) fx.puff(d + cos(i) * 1.8, 0.8 + (i % 3) * 0.6, sin(i) * 1.8, i % 2 ? '#3a3440' : POLVO[i % 3], 3.6, 1.8, 0.6)
        fx.wave(d, 0, 8, '#ffd0a0', 0.5)
        estallido.position.set(d - 1, 5, 0)
        estallido.intensity = 320
        SONIDOS.estallido()
      }],
    ]),
    [LLEGAN, () => { SONIDOS.barreracae(); SONIDOS.mordisco() }],
    [APAGON, () => SONIDOS.caida()],
  ]
  let antes = -1

  function pinta(t, dt) {
    for (const [t0, lanza] of sucesos) if (antes < t0 && t >= t0) lanza()
    antes = t
    plato.hora(1, 2.4)
    plato.polvo(0.08)
    estallido.intensity *= 1 - min(1, dt * 2.6)

    // El culatazo de cada disparo, y cómo se hunde al final.
    const culatazo = TIROS.reduce((s, [t0]) => s + max(0, 1 - abs(t - t0 - 0.1) / 0.3), 0)
    cuerpo.position.x = -culatazo * 0.35
    cuerpo.rotation.set(suave(clamp((t - LLEGAN) / 1.5)) * 0.13, 0, culatazo * 0.06)
    const queda = vida(t, LLEGAN + 0.3, APAGON)
    ojo.emissiveIntensity = (1.2 + culatazo * 3) * queda
    relleno.intensity = t >= FINAL ? 15 : 0
    if (t > LLEGAN + 0.6 && t < APAGON + 1.5 && floor(t * 2.3) !== floor((t - dt) * 2.3)) fx.puff(0, 2.2, 0, '#2a2630', 1.5, 1.6, 0.4)
    // La barrera cae cuando llegan.
    barrera.rotation.z = suave(clamp((t - LLEGAN + 0.5) / 0.6)) * 1.35

    horda.mueve(t, dt, { x: 0, z: 0 })

    const c = camara(t)
    plato.enfoca(c.de, c.a, c.fov)
  }

  return { dura: DURA, pinta, rotulos, negro, quita: () => quita(scene, raiz) }
}
