/**
 * El horno: corre dentro del navegador (ver `hornea.mjs`) y saca de las piezas 3D de la batalla las
 * imágenes que el mapa pinta en 2D: autómatas, muralla, torre, tramos a medias y edificios.
 *
 * Cámara recta, inclinada, con contorno negro donde cambian la profundidad o la orientación. El
 * suelo del mapa es cuadrado y el de la cámara no: lo que corre hacia el fondo se modela
 * `1 / sin(inclinación)` veces más largo, y así encaja en la casilla sin estirar la imagen.
 */
import * as THREE from 'three'
import { COLORES } from '../src/game/muralla/colores'
import { cuerpoAutomata } from '../src/game/muralla/automatas'
import { EDIFICIOS, modeloEdificio } from '../src/game/muralla/edificios'
import { tramos, WH } from '../src/game/muralla/geometria'
import { brillo, M, malla } from '../src/game/muralla/modelos'
import { coronaGeo, muroEntero, torreGeo, tramoGeo } from '../src/game/muralla/muralla'
import { ALTURAS, CELDA, ESCALA_TRAMOS, GIROS } from '../src/render/medidas'

const INCLINACION = Math.atan2(44, 34)
const SENO = Math.sin(INCLINACION)
const COSENO = Math.cos(INCLINACION)
const SOL = new THREE.Vector3(-14, 24, 10).normalize()
/** Cuánto se encoge la muralla del 3D en el mapa: la de la colonia y la de los tramos. */
const GRUESO = 0.62
const GRUESO_TRAMO = 0.5
const PPU_AUTOMATA = 84

const TINTA = `varying vec2 u;uniform sampler2D tC,tN,tD;uniform vec2 px;uniform float g;
void main(){vec4 c=texture2D(tC,u);vec3 n=texture2D(tN,u).xyz;float d=texture2D(tD,u).x;float e=0.,f=0.;
for(int i=0;i<16;i++){float a=float(i)*.3927;vec2 o=vec2(cos(a),sin(a))*px*g;e=max(e,abs(texture2D(tD,u+o).x-d));f=max(f,distance(texture2D(tN,u+o*.6).xyz,n));}
float k=max(smoothstep(.0035,.006,e),smoothstep(.55,.95,f)*.6);
vec3 col=c.a>0.?c.rgb/c.a:vec3(0.);float a=max(c.a,k);
gl_FragColor=linearToOutputTexel(vec4(mix(col,vec3(.011,.007,.005),k),1.));gl_FragColor=vec4(gl_FragColor.rgb*a,a);}`

const material = () => M('#fff', { vertexColors: true, roughness: 0.85, metalness: 0 })
const MAT = { VC: material(), METAL: material() }

function muro(len, k = GRUESO) {
  const g = new THREE.Group()
  const d = muroEntero(len / k)
  malla(g, d.cuerpo, MAT.METAL)
  malla(g, d.luz, brillo('#58e6ff', 1.3), false)
  g.scale.setScalar(k)
  return g
}

function torre() {
  const g = new THREE.Group()
  const d = torreGeo()
  malla(g, d.cuerpo, MAT.METAL)
  malla(g, d.luz, brillo('#58e6ff', 1), false)
  g.scale.setScalar(GRUESO * 1.05)
  return g
}

/** Los cuatro lados de una casilla: la cara buena de la muralla (+z) mira hacia fuera. */
function lados() {
  const hondo = CELDA / SENO
  return Object.entries({ t: [CELDA, Math.PI], b: [CELDA, 0], l: [hondo, -Math.PI / 2], r: [hondo, Math.PI / 2] })
    .map(([lado, [len, giro]]) => {
      const o = muro(len + 0.1)
      o.rotation.y = giro
      return { nombre: `muro-${lado}`, o, aparte: true }
    })
}

/** Los siete tramos de la partida, girados hacia cada lado y a cada altura. */
function mediosMuros() {
  const L = ESCALA_TRAMOS * CELDA
  return GIROS.flatMap((phi, g) => tramos().flatMap((t) => {
    // La dirección y el centro, como se ven en el mapa; y la dirección, en el suelo del horno.
    const vuelta = (x, z) => [x * Math.cos(phi) - z * Math.sin(phi), x * Math.sin(phi) + z * Math.cos(phi)]
    const [sx, sz] = vuelta(t.dx, t.dz)
    const [mx, mz] = vuelta(t.mx, t.mz)
    const wx = sx
    const wz = sz / SENO
    let giro = Math.atan2(-wz, wx)
    if (-wz * mx + wx * (mz / SENO) < 0) giro += Math.PI
    const len = t.len * L * Math.hypot(wx, wz) + 0.3
    return ALTURAS.map((h, n) => {
      let o
      if (h >= 1) {
        o = muro(len, GRUESO_TRAMO)
        malla(o, coronaGeo(len / GRUESO_TRAMO), brillo('#4fd8ca', 1.1), false)
      } else {
        o = new THREE.Group()
        malla(o, tramoGeo('medias', len / GRUESO_TRAMO, h * WH), MAT.METAL)
        o.scale.setScalar(GRUESO_TRAMO)
      }
      o.rotation.y = giro
      return { nombre: `tramo-${g}-${t.i}-${n}`, o, aparte: true }
    })
  }))
}

const automatas = () => Object.keys(COLORES).flatMap((chasis) => [1, 2, 3].map((nivel) => {
  const { b } = cuerpoAutomata(chasis, MAT, nivel)
  b.rotation.y = -0.75
  // La sombra, aparte: el icono no la lleva y así la máquina llena la chapa.
  return { nombre: `${chasis}-${nivel}`, o: b, aparte: true }
}))

const edificios = () => EDIFICIOS.map((clave) => ({
  nombre: `edificio-${clave}`, o: modeloEdificio(clave, MAT), aparte: true,
}))

/** El plató: la luz, el suelo que recoge las sombras y el revelado con tinta. */
function plato() {
  const ren = new THREE.WebGLRenderer({ alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true })
  ren.shadowMap.enabled = true
  ren.shadowMap.type = THREE.PCFSoftShadowMap
  ren.setClearColor(0x000000, 0)

  const scene = new THREE.Scene()
  scene.add(new THREE.HemisphereLight('#fff2e0', '#a07868', 1.9))
  const sol = new THREE.DirectionalLight('#ffe6c4', 1.9)
  sol.position.copy(SOL).multiplyScalar(30)
  sol.castShadow = true
  sol.shadow.mapSize.set(2048, 2048)
  Object.assign(sol.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 60 })
  sol.shadow.normalBias = 0.03
  scene.add(sol)
  const suelo = malla(scene, new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.32 }))
  suelo.castShadow = false

  const normales = new THREE.MeshNormalMaterial({ flatShading: true })
  const pantalla = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const cuadro = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { tC: { value: null }, tN: { value: null }, tD: { value: null }, px: { value: new THREE.Vector2() }, g: { value: 3 } },
    vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: TINTA,
    blending: THREE.NoBlending,
  }))

  /** Pinta lo que haya en la escena dentro de `caja` (en coordenadas de cámara). */
  function foto(caja, ppu, tinta) {
    const w = Math.ceil((caja.max.x - caja.min.x) * ppu)
    const h = Math.ceil((caja.max.y - caja.min.y) * ppu)
    const cam = new THREE.OrthographicCamera(caja.min.x, caja.min.x + w / ppu, caja.min.y + h / ppu, caja.min.y, 1, 120)
    cam.position.set(0, SENO * 50, COSENO * 50)
    cam.lookAt(0, 0, 0)
    ren.setSize(w, h, false)
    const color = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 })
    const forma = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType })
    forma.depthTexture = new THREE.DepthTexture(w, h, THREE.FloatType)
    ren.setRenderTarget(color)
    ren.render(scene, cam)
    ren.setRenderTarget(forma)
    ren.clear()
    if (tinta) {
      scene.overrideMaterial = normales
      suelo.visible = false
      ren.render(scene, cam)
      scene.overrideMaterial = null
      suelo.visible = true
    }
    const u = cuadro.material.uniforms
    u.tC.value = color.texture
    u.tN.value = forma.texture
    u.tD.value = forma.depthTexture
    u.px.value.set(1 / w, 1 / h)
    u.g.value = tinta
    ren.setRenderTarget(null)
    ren.render(cuadro, pantalla)
    const lienzo = document.createElement('canvas')
    lienzo.width = w
    lienzo.height = h
    lienzo.getContext('2d', { willReadFrequently: true }).drawImage(ren.domElement, 0, 0)
    color.dispose()
    forma.dispose()
    // El punto (0, 0, 0) del mundo, en píxeles de la imagen.
    return { lienzo, ax: -caja.min.x * ppu, ay: h + caja.min.y * ppu }
  }

  /** Recorta lo transparente. */
  function recorta({ lienzo, ax, ay }) {
    const { width: w, height: h } = lienzo
    const d = lienzo.getContext('2d').getImageData(0, 0, w, h).data
    let x0 = w, y0 = h, x1 = 0, y1 = 0
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (d[(y * w + x) * 4 + 3] < 4) continue
        x0 = Math.min(x0, x)
        x1 = Math.max(x1, x + 1)
        y0 = Math.min(y0, y)
        y1 = Math.max(y1, y + 1)
      }
    }
    return { lienzo, x: x0, y: y0, w: x1 - x0, h: y1 - y0, ax: ax - x0, ay: ay - y0 }
  }

  /** La caja que ocupan, vistos por la cámara, el objeto y su sombra. */
  function cajaDe(o) {
    o.updateMatrixWorld(true)
    const b = new THREE.Box3().setFromObject(o)
    const caja = new THREE.Box2()
    for (const x of [b.min.x, b.max.x]) {
      for (const y of [b.min.y, b.max.y]) {
        for (const z of [b.min.z, b.max.z]) {
          const s = y / SOL.y
          for (const [px, py, pz] of [[x, y, z], [x - SOL.x * s, 0, z - SOL.z * s]]) {
            caja.expandByPoint(new THREE.Vector2(px, py * COSENO - pz * SENO))
          }
        }
      }
    }
    return caja.expandByScalar(0.25)
  }

  const hechas = []
  const una = ({ nombre, o, aparte }, ppu, tinta) => {
    scene.add(o)
    const caja = cajaDe(o)
    if (aparte) {
      // La muralla lleva la sombra en otra imagen: el mapa pinta todas las sombras antes que
      // ningún muro, y así la de un tramo no cae encima del de al lado.
      const mallas = []
      o.traverse((m) => { if (m.isMesh) mallas.push(m) })
      suelo.visible = false
      hechas.push({ nombre, ...recorta(foto(caja, ppu, tinta)) })
      suelo.visible = true
      // Para la sombra: el objeto la sigue echando, pero él no se pinta.
      const antes = mallas.map((m) => m.material)
      const nada = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })
      mallas.forEach((m) => { m.material = nada })
      hechas.push({ nombre: `${nombre}-sombra`, ...recorta(foto(caja, ppu / 2, 0)) })
      mallas.forEach((m, i) => { m.material = antes[i] })
    } else {
      hechas.push({ nombre, ...recorta(foto(caja, ppu, tinta)) })
    }
    scene.remove(o)
  }
  return { ren, hechas, una }
}

/** Un autómata solo y grande, para los iconos de la app: un lienzo recortado. */
export function retrato(chasis, ppu) {
  const { ren, hechas, una } = plato()
  const { b } = cuerpoAutomata(chasis, MAT, 1)
  b.rotation.y = -0.75
  una({ nombre: chasis, o: b }, ppu, ppu * 0.055)
  ren.dispose()
  const [{ lienzo, x, y, w, h }] = hechas
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  c.getContext('2d').drawImage(lienzo, x, y, w, h, 0, 0, w, h)
  return c
}

export function hornea() {
  const { ren, hechas, una } = plato()
  // `ppu`: píxeles por unidad del mundo. Una casilla (4,6) sale a 384 px, lo que mide al máximo
  // aumento en una pantalla de doble densidad.
  const ppuMuro = 384 / CELDA
  automatas().forEach((p) => una(p, PPU_AUTOMATA, 4.5))
  lados().forEach((p) => una(p, ppuMuro, 3.2))
  una({ nombre: 'torre', o: torre(), aparte: true }, ppuMuro, 3.2)
  mediosMuros().forEach((p) => una(p, ppuMuro, 3.2))
  edificios().forEach((p) => una(p, ppuMuro, 3.2))

  // La hoja: por estantes, de más altas a más bajas.
  const ANCHO = 2048
  const orden = [...hechas].sort((a, b) => b.h - a.h)
  let x = 0, y = 0, fila = 0
  const piezas = {}
  for (const p of orden) {
    if (x + p.w > ANCHO) {
      x = 0
      y += fila + 2
      fila = 0
    }
    p.en = [x, y]
    const sombra = p.nombre.endsWith('-sombra')
    const ppu = (/^(muro|torre|tramo|edificio)/.test(p.nombre) ? ppuMuro : PPU_AUTOMATA) / (sombra ? 2 : 1)
    piezas[p.nombre] = [x, y, p.w, p.h, +p.ax.toFixed(1), +p.ay.toFixed(1), +ppu.toFixed(3)]
    x += p.w + 2
    fila = Math.max(fila, p.h)
  }
  const hoja = document.createElement('canvas')
  hoja.width = ANCHO
  hoja.height = y + fila
  const ctx = hoja.getContext('2d')
  for (const p of orden) ctx.drawImage(p.lienzo, p.x, p.y, p.w, p.h, ...p.en, p.w, p.h)
  ren.dispose()
  return {
    webp: hoja.toDataURL('image/webp', 0.85),
    piezas,
    tamano: [hoja.width, hoja.height],
  }
}
