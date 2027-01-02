/**
 * La cuarta escena de la intro: cae la Remachadora, la que cuida. Ha levantado un muro alrededor de
 * la antena que habla con casa y está poniendo la última plancha. Los bichos saltan el muro por
 * todas partes; ella los mira, y sigue remachando.
 */
import * as THREE from 'three'
import { A, D, Z } from '../muralla/acero'
import { cuerpoAutomata } from '../muralla/automatas'
import { moldesDeBicho } from '../muralla/bichos'
import { COLORES } from '../muralla/colores'
import { azar, clamp, lerp } from '../muralla/geometria'
import { LUCES } from '../muralla/luz'
import { brillo, malla } from '../muralla/modelos'
import { B, C, luces, T, une } from '../muralla/piezas'
import { SONIDOS } from '../muralla/sonido'
import { pista, quita, senal, suave } from './guion'
import { crearHorda, vida } from './horda'

const { PI, cos, sin, min, floor } = Math

export const DURA = 13.5
const ANCHA = 3.9
const LLEGAN = 6.6
const APAGON = 8.6
const CAE_ANTENA = 9.6
const FUNDE = 1.1
/** El muro: un corro de planchas; la que mira a +x es la que falta. */
const RADIO = 5.4
const PLANCHAS = 11
const ALTO = 2.5
const ELLA = { x: RADIO - 1.9, z: 0 }
const MORADO = COLORES.remachadora

// Los mira, a un lado y a otro, y vuelve a lo suyo.
const mira = pista([[4.3, 0], [4.8, 1.3], [5.3, 1.3], [5.8, -1.1], [6.1, -1.1], [6.6, 0]])

function camara(t) {
  if (t < ANCHA) {
    const u = t / ANCHA
    return { de: [lerp(1.6, 2, u), 1.5, lerp(3.2, 2.7, u)], a: [ELLA.x + 0.6, 1.25, 0], fov: 36 }
  }
  const u = suave(clamp((t - ANCHA) / (DURA - ANCHA)))
  return { de: [lerp(-8, -10, u), lerp(8.5, 7, u), lerp(10, 12, u)], a: [0.6, 0.6, 0], fov: 40 }
}

export function rotulos(t) {
  return { frase: '', seFrase: 0, ...senal(t, 'REMACHADORA', 'obra', [0.8, 3.6], APAGON, DURA - 1.4) }
}
export const negro = (t) => 1 - clamp(min(t / FUNDE, (DURA - t) / FUNDE))

export function remache(plato) {
  const { scene, mat, fx, altura } = plato
  const R = azar(47)
  const raiz = new THREE.Group()
  scene.add(raiz)

  // El muro, con su luz azul; y la última plancha, que va subiendo.
  const plancha = (a, alto) => {
    const ancho = 2 * RADIO * sin(PI / PLANCHAS) + 0.1
    const g = une(C(Z, 0.45, alto, ancho, 0, alto / 2, 0, 0, 0, 0, 0.05), C(A, 0.6, 0.22, ancho, 0, alto, 0), C(D, 0.5, 0.3, 0.5, 0, 0.15, ancho / 2 - 0.1))
    return g.rotateY(-a).translate(cos(a) * RADIO, 0, sin(a) * RADIO)
  }
  const angulos = Array.from({ length: PLANCHAS - 1 }, (_, i) => ((i + 1) * PI * 2) / PLANCHAS)
  malla(raiz, une(angulos.map((a) => plancha(a, ALTO))), mat.VC)
  malla(raiz, luces(angulos.map((a) => C('#fff', 0.5, 0.07, 2.6, 0, ALTO * 0.62, 0).rotateY(-a).translate(cos(a) * RADIO, 0, sin(a) * RADIO))), brillo('#58e6ff', 1.6), false)
  const ultima = malla(raiz, plancha(0, ALTO), mat.VC)

  // La antena: lo que transmite. Su luz es la de todas.
  const antena = new THREE.Group()
  antena.position.set(-0.8, 0, 0)
  raiz.add(antena)
  malla(antena, une(T(Z, [0, 0, 0], [0, 0.4, 0], 0.7, 0.5, 8), T(A, [0, 0.4, 0], [0, 6.2, 0], 0.1, 0.05, 6), T(A, [0, 4.6, 0], [0.5, 5, 0], 0.1, 0.7, 12), C(Z, 0.9, 0.05, 0.05, 0, 5.6, 0), C(Z, 0.6, 0.05, 0.05, 0, 5.9, 0)), mat.METAL)
  const baliza = malla(antena, B('#fff', 0.16, 0, 6.3, 0, 1, 1, 1, 1), brillo('#ff5a3c', 3), false)

  const maquina = cuerpoAutomata('remachadora', mat, 1)
  raiz.add(maquina.b)
  maquina.b.position.set(ELLA.x, altura(ELLA.x, 0), 0)
  const cuerpo = maquina.b.children[0]
  const ojo = cuerpo.children[1].material
  const soplete = new THREE.PointLight('#ffb060', 0, 9, 1.5)
  soplete.position.set(ELLA.x + 1.6, 1.3, 0)
  raiz.add(soplete)

  // Saltan el muro por todas partes menos por donde ella trabaja.
  const horda = crearHorda(raiz, moldesDeBicho(LUCES.noche.bichos), altura, fx)
  for (let i = 0; i < 30; i++) {
    const ang = 0.7 + (i / 30) * (PI * 2 - 1.4) + (R() - 0.5) * 0.15
    horda.pon({
      ang, gordo: i % 9 === 4, sale: 2.2 + R() * 2.6, hasta: i < 5 ? 0.9 : 1.9 + (i % 3) * 0.8, sube: i < 5 ? 0.9 : 0,
      seVa: 9.6 + i * 0.03, paso: 6.4 + R(), salto: { r: RADIO, alto: ALTO + 0.5 },
    })
  }

  const CHISPAS = ['#ffe08a', '#fff', MORADO]
  const sucesos = [
    [4.3, () => SONIDOS.oleada()],
    [LLEGAN, () => { SONIDOS.mordisco(); SONIDOS.metal() }],
    [APAGON, () => SONIDOS.caida()],
    [CAE_ANTENA, () => { SONIDOS.barreracae(); fx.burst(-3.5, 0.4, 2, 24, ['#8a6a66', '#6b5560'], 6, { up: 5 }) }],
  ]
  let antes = -1

  function pinta(t, dt) {
    for (const [t0, lanza] of sucesos) if (antes < t0 && t >= t0) lanza()
    antes = t
    plato.hora(0.55, 0.5)
    plato.polvo(0.12)

    // Ella: remacha mientras le quede luz.
    const queda = vida(t, LLEGAN + 0.4, APAGON)
    const trabaja = queda > 0.5 && !(t > 4.4 && t < 6.5)
    maquina.b.rotation.y = -mira(t)
    maquina.brazo.rotation.z = trabaja ? -0.15 + sin(t * 19) * 0.16 : t >= APAGON ? -0.75 : 0.1
    maquina.punta.scale.setScalar(trabaja ? 1 + (floor(t * 30) % 3) * 0.5 : 0.5)
    maquina.punta.material.emissiveIntensity = trabaja ? 2.4 : 0.3 * queda
    soplete.intensity = trabaja ? 5 + (floor(t * 30) % 3) * 3 : 0
    ojo.emissiveIntensity = 1.3 * queda
    cuerpo.rotation.x = suave(clamp((t - LLEGAN) / 1.5)) * 0.14
    if (trabaja && floor(t * 11) !== floor((t - dt) * 11)) {
      fx.burst(ELLA.x + 1.65, 1.35, 0, 5, CHISPAS, 4, { glow: 1, life: 0.4, s: 0.12 })
    }
    // La plancha sube con cada remache; no llega arriba.
    ultima.scale.y = 0.25 + 0.5 * clamp(t / LLEGAN)

    // La antena parpadea hasta que la tumban.
    const tumba = suave(clamp((t - CAE_ANTENA) / 0.7))
    antena.rotation.x = tumba * 1.45
    baliza.material.emissiveIntensity = t < CAE_ANTENA && floor(t * 1.6) % 2 === 0 ? 3.5 : 0

    horda.mueve(t, dt, { x: ELLA.x - 1, z: 0 })

    const c = camara(t)
    plato.enfoca(c.de, c.a, c.fov)
  }

  return { dura: DURA, pinta, rotulos, negro, quita: () => quita(scene, raiz) }
}
