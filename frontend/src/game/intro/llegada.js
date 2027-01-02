/**
 * La última escena de la intro: la llegada. Años después, el Trípode sigue donde cayó, medio
 * enterrado. Baja una nave, que será el Núcleo de la colonia; de ella sale el soldado, llega hasta
 * el Trípode y lo repara. Se le enciende el ojo y se levanta. Empieza el juego.
 */
import * as THREE from 'three'
import { ciudadela, haz } from '../mapa3d/ciudadela'
import { cuerpoAutomata } from '../muralla/automatas'
import { COLORES } from '../muralla/colores'
import { clamp, lerp } from '../muralla/geometria'
import { brillo, malla, textura } from '../muralla/modelos'
import { SONIDOS } from '../muralla/sonido'
import { cuerpoInfante } from '../muralla/tirador'
import { entra, pista, quita, recta, suave } from './guion'

const { PI, cos, sin, min, max, floor, exp } = Math

export const DURA = 31
// Los cortes: baja la nave, el Núcleo, el soldado llega al Trípode, y los dos juntos.
const POSA = 8.2
const NUCLEO = 8.9
const BALIZA = 10.6
const HALLAZGO = 14.5
const REPARA = 17.7
const DESPIERTA = 20.6
const JUNTOS = 23.2
const FUNDE = 1.2
/** Dónde se posa la nave, y lo grande que es al lado de un soldado. */
const NAVE = { x: 52, z: -24, talla: 5 }
/** Lo hundido que está el Trípode. */
const HONDO = 0.7
const NARANJA = COLORES.raso

// La nave baja frenando.
const baja = pista([[2.6, [78, 82, -52]], [POSA, [NAVE.x, 3, NAVE.z], (u) => 1 - (1 - u) ** 2]])
// El soldado: sale de la nave; y, en el corte siguiente, llega hasta el Trípode.
const sale = pista([[NUCLEO, [NAVE.x - 5, NAVE.z + 10]], [HALLAZGO, [NAVE.x - 14, NAVE.z + 17]]], recta)
const llega = pista([[HALLAZGO, [11.5, 1.8]], [17.3, [2.9, 0.9], (u) => 1 - (1 - u) ** 1.6]])

function camara(t) {
  if (t < NUCLEO) {
    // Desde lo que queda del Trípode, mirando al cielo por donde baja.
    const [x, y, z] = baja(max(t, 2.6))
    const u = suave(clamp((t - 3) / 2.6))
    return { de: [-6.5, 1.3, 5.5], a: [lerp(6, x * 0.5, u), lerp(1.6, 2.4 + y * 0.3, u), lerp(-2, z * 0.5, u)], fov: 42 }
  }
  if (t < HALLAZGO) {
    const u = (t - NUCLEO) / (HALLAZGO - NUCLEO)
    return { de: [NAVE.x - lerp(27, 25, u), 1.4, NAVE.z + lerp(20, 18.5, u)], a: [NAVE.x, lerp(9, 11, u), NAVE.z], fov: 40 }
  }
  if (t < JUNTOS) {
    const u = suave((t - HALLAZGO) / (JUNTOS - HALLAZGO))
    return { de: [lerp(-4.6, -3.8, u), lerp(1.1, 1.4, u), lerp(7.4, 6.6, u)], a: [1, lerp(1.2, 1.8, u), 0.2], fov: 36 }
  }
  // Detrás de los dos: al fondo, el Núcleo y su baliza.
  const u = suave(clamp((t - JUNTOS) / (DURA - JUNTOS)))
  return { de: [lerp(-7, -8.5, u), lerp(2.4, 3.4, u), lerp(4.8, 5.8, u)], a: [NAVE.x * 0.5, lerp(2.6, 3.4, u), NAVE.z * 0.5], fov: 38 }
}

export function rotulos(t) {
  const fin = t >= JUNTOS
  return {
    frase: fin ? 'Empieza otra vez.' : 'Años después, te mandan a ti.',
    seFrase: fin ? entra(t, JUNTOS + 1.4, DURA - 1.3) : entra(t, 1.2, 6.4),
    senal: ['TRÍPODE', 'en línea'],
    perdida: false,
    seSenal: entra(t, DESPIERTA + 0.5, JUNTOS + 1, 0.3) * (t < DESPIERTA + 1.3 && floor(t * 9) % 2 ? 0.3 : 1),
  }
}
export const negro = (t) => 1 - clamp(min(t / FUNDE, (DURA - t) / FUNDE))

export function llegada(plato) {
  const { scene, mat, fx, altura } = plato
  const raiz = new THREE.Group()
  scene.add(raiz)

  // El Trípode: roto y hundido; y entero, para cuando despierte.
  const roto = cuerpoAutomata('raso', mat, 1, true)
  const sano = cuerpoAutomata('raso', mat, 1)
  for (const o of [roto, sano]) {
    o.b.rotation.y = 0.45
    raiz.add(o.b)
  }
  sano.b.visible = false
  const cuerpo = sano.b.children[0]
  const ojo = cuerpo.children[1].material
  const soplete = new THREE.PointLight('#bfe8ff', 0, 9, 1.5)
  soplete.position.set(1.2, 1.2, 0.5)
  raiz.add(soplete)

  // La duna que lo tapa, del color del suelo.
  const K = new THREE.Color()
  const duna = new THREE.PlaneGeometry(18, 18, 46, 46).rotateX(-PI / 2)
  const bulto = []
  {
    const p = duna.attributes.position
    const c = new Float32Array(p.count * 3)
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i)
      const z = p.getZ(i)
      bulto.push([altura(x, z) + 0.03, 0.95 * exp(-((x + 0.7) ** 2) / 10 - ((z + 0.5) ** 2) / 4) + 0.35 * exp(-((x + 4) ** 2) / 14 - (z * z) / 7)])
      plato.colorSuelo(x, z, K).toArray(c, i * 3)
    }
    duna.setAttribute('color', new THREE.BufferAttribute(c, 3))
  }
  malla(raiz, duna, plato.matSuelo).castShadow = false
  let subida = -1

  // La nave que baja: de lejos, una luz con su estela.
  const llama = new THREE.Sprite(new THREE.SpriteMaterial({
    map: textura((x) => {
      const g = x.createRadialGradient(64, 64, 2, 64, 64, 62)
      g.addColorStop(0, '#fff')
      g.addColorStop(0.25, '#ffe9c0c0')
      g.addColorStop(1, '#ffb06000')
      x.fillStyle = g
      x.fillRect(0, 0, 128, 128)
    }),
    fog: false, depthWrite: false, blending: THREE.AdditiveBlending, color: new THREE.Color(3, 2.4, 1.6),
  }))
  raiz.add(llama)

  // El Núcleo: la nave, ya posada y fortificada, con su baliza.
  const base = new THREE.Group()
  base.position.set(NAVE.x, altura(NAVE.x, NAVE.z) - 0.2, NAVE.z)
  base.scale.setScalar(NAVE.talla)
  base.rotation.y = -0.9
  raiz.add(base)
  const pieza = ciudadela()
  malla(base, pieza.cuerpo, mat.METAL)
  malla(base, pieza.azul, brillo('#58e6ff', 1.6), false)
  const ventanas = malla(base, pieza.calida, brillo('#ffc070', 0), false)
  const baliza = malla(base, haz(), new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  }), false)

  // El soldado.
  const soldado = cuerpoInfante(mat)
  raiz.add(soldado.b)
  let zancada = 0

  const POLVO = ['#d08a58', '#b06a40', '#e0a070']
  const CHISPAS = ['#fff', '#bfe8ff', '#ffe08a']
  const sucesos = [
    [POSA, () => {
      fx.burst(NAVE.x, 1, NAVE.z, 80, POLVO, 16, { up: 7, s: 2.5, life: 1.6 })
      for (let i = 0; i < 12; i++) fx.puff(NAVE.x + cos(i * 0.52) * 6, 1.5 + (i % 3), NAVE.z + sin(i * 0.52) * 6, POLVO[i % 3], 9, 2.4, 0.6)
      SONIDOS.estallido()
    }],
    [BALIZA, () => SONIDOS.puesta()],
    [DESPIERTA, () => SONIDOS.despierta()],
    [JUNTOS + 1.2, () => SONIDOS.victoria()],
  ]
  let antes = -1

  function pinta(t, dt) {
    for (const [t0, lanza] of sucesos) if (antes < t0 && t >= t0) lanza()
    antes = t
    plato.hora(0, 0)
    plato.polvo(0.16 + max(0, 1 - Math.abs(t - POSA - 0.8) / 1.2) * 0.2)

    // La nave: la llama mientras baja; después, el Núcleo en su sitio.
    const bajando = t >= 2.6 && t < POSA
    llama.visible = bajando
    if (bajando) {
      const [x, y, z] = baja(t)
      llama.position.set(x, y, z)
      llama.scale.setScalar(7 + sin(t * 40) * 1.2)
      if (floor(t * 18) !== floor((t - dt) * 18)) fx.puff(x, y + 2.5, z, '#f4e2d0', 2.6, 1.8, 0.4)
    }
    base.visible = t >= NUCLEO
    const luce = suave(clamp((t - BALIZA) / 1.2))
    ventanas.material.emissiveIntensity = 0.4 + luce * 1.8
    baliza.material.opacity = luce * (0.75 + 0.1 * sin(t * 3))
    if (t >= NUCLEO && t < NUCLEO + 3 && floor(t * 5) !== floor((t - dt) * 5)) {
      const k = floor(t * 5)
      fx.puff(NAVE.x - 8 + (k % 5) * 4, 1 + (k % 3), NAVE.z + 7, POLVO[k % 3], 5, 2, 0.35)
    }

    // El soldado: anda, se para junto al Trípode y lo arregla.
    const anda = (t >= NUCLEO && t < HALLAZGO) || (t >= HALLAZGO && t < 17.3)
    const [sx, sz] = t < HALLAZGO ? sale(max(t, NUCLEO)) : llega(t)
    soldado.b.visible = t >= NUCLEO
    soldado.b.position.set(sx, altura(sx, sz), sz)
    // Primero hacia la cámara; luego, de cara al Trípode; al final, los dos miran al Núcleo.
    const alNucleo = suave(clamp((t - JUNTOS + 1.2) / 1.2))
    soldado.b.rotation.y = t < HALLAZGO ? PI - 0.85 : lerp(PI + 0.1, 0.42, alNucleo)
    zancada += anda ? dt * 7 : 0
    soldado.piernas.forEach((p, i) => { p.rotation.z = anda ? sin(zancada + i * PI) * 0.5 : 0 })
    soldado.b.position.y += anda ? Math.abs(sin(zancada)) * 0.06 : 0
    // Para arreglarlo se agacha sobre él.
    const agachado = suave(clamp((t - 17.3) / 0.5)) * (1 - suave(clamp((t - DESPIERTA + 0.2) / 0.6)))
    soldado.b.rotation.z = -agachado * 0.38
    soldado.b.position.y -= agachado * 0.5

    // El arreglo: chispas, y la luz azul del soplete.
    const arregla = t >= REPARA && t < DESPIERTA - 0.3
    soplete.intensity = arregla ? 7 + (floor(t * 28) % 3) * 4 : 0
    if (arregla && floor(t * 10) !== floor((t - dt) * 10)) fx.burst(1.3, 1.1, 0.5, 5, CHISPAS, 4, { glow: 1, life: 0.4, s: 0.12 })

    // El Trípode: se le enciende el ojo, a tirones, y se levanta sacudiéndose la arena.
    const vivo = t >= DESPIERTA
    const alza = suave(clamp((t - DESPIERTA - 0.7) / 1.7))
    roto.b.visible = !vivo
    sano.b.visible = vivo
    const y0 = altura(0, 0)
    roto.b.position.set(0, y0 - HONDO, 0)
    sano.b.position.set(0, y0 - HONDO * (1 - alza) + (alza > 0 && alza < 1 ? sin(t * 38) * 0.03 : 0), 0)
    ojo.emissiveIntensity = !vivo ? 0 : t < DESPIERTA + 0.8 ? (floor(t * 13) % 3 ? 0.1 : 1.8) : 1.4
    if (alza > 0 && alza < 1 && floor(t * 8) !== floor((t - dt) * 8)) fx.puff(cos(t * 9) * 1.2, 0.5, sin(t * 7) * 1.2, POLVO[floor(t * 8) % 3], 2.2, 1.2, 0.45)
    // Mira al soldado; después, al Núcleo.
    const alSoldado = suave(clamp((t - DESPIERTA - 1.6) / 0.8))
    sano.torreta.rotation.set(0, lerp(1.2, 0.45 - 0.25, alSoldado) + lerp(0, -0.25 - 0.45 + 0.43, alNucleo), 0)
    // La duna se deshace al levantarse.
    const s = 1 - alza * 0.75
    if (s !== subida) {
      subida = s
      const p = duna.attributes.position
      bulto.forEach(([y, alto], i) => p.setY(i, y + alto * s))
      p.needsUpdate = true
      duna.computeVertexNormals()
    }

    const c = camara(t)
    plato.enfoca(c.de, c.a, c.fov)
  }

  return { dura: DURA, pinta, rotulos, negro, quita: () => quita(scene, raiz) }
}
