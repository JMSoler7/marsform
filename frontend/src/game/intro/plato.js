/**
 * El plató de la intro: el desierto visto a ras de suelo, con cielo, sol, polvo y una cámara de cine.
 * Las escenas (`caida.js`) ponen encima lo suyo y mueven la cámara; aquí no se cuenta nada.
 *
 * Todo sale de las piezas de la batalla (`game/muralla`): los mismos colores de suelo y de roca, los
 * mismos efectos y el mismo resplandor.
 */
import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { fbm, ruido } from '../mapa3d/ruido'
import { chimeneaGeo, coloresDeSuelo, ROCA } from '../muralla/canones'
import { crearEfectos } from '../muralla/efectos'
import { azar, clamp, lerp } from '../muralla/geometria'
import { ico, malla, materiales, tinta } from '../muralla/modelos'
import { une } from '../muralla/piezas'

const { PI, cos, sin, min, hypot } = Math

// La tarde, con el sol bajo, y la noche por la que pasa el tiempo cuando corre.
const TARDE = { alto: '#7a4a5c', bajo: '#f0b47c', niebla: '#dc945f', hemi: ['#ffe2c8', '#8a4a50', 1.35], sol: ['#ffe2b0', 3.2] }
const NOCHE = { alto: '#0c1224', bajo: '#27304f', niebla: '#1c2238', hemi: ['#7f9ce0', '#3a2a44', 1.3], sol: ['#a8c4ff', 1.4] }
/** Hasta dónde llega el llano del centro, donde pasa todo, y dónde empiezan las dunas de verdad. */
const LLANO = 16

export function crearPlato(lienzo) {
  const ren = new THREE.WebGLRenderer({ canvas: lienzo, antialias: true, powerPreference: 'high-performance' })
  ren.setPixelRatio(min(devicePixelRatio, 1.5))
  ren.shadowMap.enabled = true
  ren.shadowMap.type = THREE.PCFShadowMap
  ren.toneMapping = THREE.ACESFilmicToneMapping
  const scene = new THREE.Scene()
  scene.fog = new THREE.Fog(TARDE.niebla, 40, 210)
  const cam = new THREE.PerspectiveCamera(38, 1, 0.3, 700)
  scene.add(cam)
  const hemi = new THREE.HemisphereLight()
  const sol = new THREE.DirectionalLight()
  sol.castShadow = true
  sol.shadow.mapSize.set(2048, 2048)
  Object.assign(sol.shadow.camera, { left: -38, right: 38, top: 38, bottom: -38, near: 1, far: 160 })
  sol.shadow.bias = -0.0006
  sol.shadow.normalBias = 0.05
  scene.add(hemi, sol, sol.target)

  const comp = new EffectComposer(ren)
  comp.addPass(new RenderPass(scene, cam))
  // Un píxel inválido, y el resplandor lo extiende en negro: se limpian antes, como en la batalla.
  comp.addPass(new ShaderPass({
    uniforms: { tDiffuse: { value: null } },
    vertexShader: 'varying vec2 u; void main() { u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D tDiffuse; varying vec2 u;
      void main() {
        vec4 c = texture2D(tDiffuse, u);
        bvec3 bien = bvec3(c.r >= 0.0 && c.r < 1e4, c.g >= 0.0 && c.g < 1e4, c.b >= 0.0 && c.b < 1e4);
        gl_FragColor = all(bien) ? c : vec4(0.0, 0.0, 0.0, 1.0);
      }`,
  }))
  comp.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.38, 0.5, 0.9))
  comp.addPass(new OutputPass())

  function mide() {
    const w = lienzo.clientWidth || innerWidth
    const h = lienzo.clientHeight || innerHeight
    ren.setSize(w, h, false)
    comp.setPixelRatio(ren.getPixelRatio())
    comp.setSize(w, h)
    cam.aspect = w / h
    cam.updateProjectionMatrix()
  }
  addEventListener('resize', mide)
  mide()

  // ---------- el cielo ----------
  const cielo = new THREE.Mesh(new THREE.SphereGeometry(500, 24, 14), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { alto: { value: new THREE.Color() }, bajo: { value: new THREE.Color() } },
    vertexShader: 'varying float h; void main() { h = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 alto; uniform vec3 bajo; varying float h;
      void main() { gl_FragColor = vec4(mix(bajo, alto, pow(clamp(h * 1.7 + 0.04, 0.0, 1.0), 0.55)), 1.0); }`,
  }))
  cielo.renderOrder = -2
  scene.add(cielo)
  const redondo = (dentro, fuera) => {
    const c = document.createElement('canvas')
    c.width = c.height = 128
    const x = c.getContext('2d')
    const g = x.createRadialGradient(64, 64, 2, 64, 64, 63)
    dentro.forEach(([en, color]) => g.addColorStop(en, color))
    g.addColorStop(1, fuera)
    x.fillStyle = g
    x.fillRect(0, 0, 128, 128)
    return new THREE.CanvasTexture(c)
  }
  const disco = new THREE.Sprite(new THREE.SpriteMaterial({
    map: redondo([[0, '#fff'], [0.16, '#fff'], [0.24, '#ffe9c0a0'], [0.5, '#ffc08030']], '#ffb06000'),
    fog: false, depthWrite: false, blending: THREE.AdditiveBlending, color: new THREE.Color(2.2, 1.9, 1.5),
  }))
  disco.scale.setScalar(130)
  disco.renderOrder = -1
  scene.add(disco)

  // ---------- el suelo ----------
  /** Llano en el centro y dunas largas alrededor, con rizos pequeños por todas partes. */
  function altura(x, z) {
    const lejos = clamp((hypot(x, z) - LLANO) / 40)
    return (fbm(x * 0.035 + 3, z * 0.035 + 7) - 0.42) * 11 * lejos * lejos
      + (fbm(x * 0.16 + 9, z * 0.16 + 4) - 0.45) * 0.4
  }
  const [tierra, clara, sombra] = coloresDeSuelo(0.55)
  const K = new THREE.Color()
  /** El color del suelo en un punto, en `c`. */
  const colorSuelo = (x, z, c = K) => c.copy(tierra).lerp(clara, clamp(fbm(x * 0.16 + 9, z * 0.16 + 4) * 1.3 - 0.1))
    .lerp(sombra, clamp((fbm(x * 0.5, z * 0.5) - 0.6) * 2.4))
  const GG = new THREE.PlaneGeometry(520, 520, 260, 260).rotateX(-PI / 2)
  {
    const p = GG.attributes.position
    const c = new Float32Array(p.count * 3)
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i)
      const z = p.getZ(i)
      p.setY(i, altura(x, z))
      colorSuelo(x, z).toArray(c, i * 3)
    }
    GG.setAttribute('color', new THREE.BufferAttribute(c, 3))
    GG.computeVertexNormals()
  }
  const matSuelo = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })
  malla(scene, GG, matSuelo).castShadow = false

  // ---------- rocas y mesas ----------
  const mat = materiales()
  {
    const R = azar(41)
    const g = []
    for (let k = 0; k < 70; k++) {
      const a = R() * PI * 2
      const d = 9 + R() * 120
      const x = cos(a) * d
      const z = sin(a) * d
      const s = 0.3 + R() * R() * (d > 30 ? 3.4 : 1)
      const q = ico(1, 1)
      const v = q.attributes.position
      for (let j = 0; j < v.count; j++) {
        const f = 0.62 + 0.6 * ruido(v.getX(j) * 1.7 + k, v.getZ(j) * 1.7 + v.getY(j) * 2.3 + k)
        v.setXYZ(j, v.getX(j) * f, v.getY(j) * f, v.getZ(j) * f)
      }
      g.push(tinta(q.scale(s * (0.8 + R() * 0.7), s * (0.5 + R() * 0.5), s).rotateY(R() * 6)
        .translate(x, altura(x, z) + s * 0.1, z), ROCA[k % ROCA.length]))
    }
    // Las mesas del horizonte: chimeneas anchas, lejos y en ruedo.
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * PI * 2 + R() * 0.3
      const d = 120 + R() * 90
      const x = cos(a) * d
      const z = sin(a) * d
      g.push(chimeneaGeo(x, z, 9 + R() * 16, 10 + R() * 22).translate(0, altura(x, z) - 2, 0))
    }
    malla(scene, une(g), mat.VC)
  }

  // ---------- el polvo ----------
  // Velos que cruzan por delante de la cámara; van con ella.
  const lienzoPolvo = document.createElement('canvas')
  lienzoPolvo.width = 512
  lienzoPolvo.height = 128
  {
    const R = azar(12)
    const x = lienzoPolvo.getContext('2d')
    for (let i = 0; i < 90; i++) {
      const g = x.createRadialGradient(0, 0, 0, 0, 0, 1)
      g.addColorStop(0, 'rgba(255,255,255,.16)')
      g.addColorStop(1, 'rgba(255,255,255,0)')
      // Cada mancha, repetida a un lado y a otro: el velo gira sin costura.
      const cx = R() * 512
      const cy = 40 + R() * 48
      const w = 40 + R() * 110
      const h = 5 + R() * 14
      for (const dx of [-512, 0, 512]) {
        x.save()
        x.translate(cx + dx, cy)
        x.scale(w, h)
        x.fillStyle = g
        x.fillRect(-1, -1, 2, 2)
        x.restore()
      }
    }
  }
  const velos = [9, 17, 28, 44].map((d, i) => {
    const map = new THREE.CanvasTexture(lienzoPolvo)
    map.wrapS = THREE.RepeatWrapping
    map.offset.x = i * 0.27
    const m = new THREE.Mesh(new THREE.PlaneGeometry(d * 3.2, d * 0.62), new THREE.MeshBasicMaterial({
      map, transparent: true, depthWrite: false, depthTest: false, color: '#f0a468', opacity: 0, fog: false,
    }))
    m.position.set(0, -d * 0.06, -d)
    m.renderOrder = 6 + i
    cam.add(m)
    return { m, v: 0.05 + i * 0.018 }
  })
  let viento = 1

  const fx = crearEfectos(scene)

  /** La hora: 0, la tarde; 1, noche cerrada. `giro` mueve el sol por el cielo. */
  const A = new THREE.Color()
  const B = new THREE.Color()
  const mezcla = (a, b, n) => A.set(a).lerp(B.set(b), n)
  const rumbo = new THREE.Vector3()
  const centro = new THREE.Vector3()
  function hora(n = 0, giro = 0) {
    cielo.material.uniforms.alto.value.copy(mezcla(TARDE.alto, NOCHE.alto, n))
    cielo.material.uniforms.bajo.value.copy(mezcla(TARDE.bajo, NOCHE.bajo, n))
    scene.fog.color.copy(mezcla(TARDE.niebla, NOCHE.niebla, n))
    hemi.color.copy(mezcla(TARDE.hemi[0], NOCHE.hemi[0], n))
    hemi.groundColor.copy(mezcla(TARDE.hemi[1], NOCHE.hemi[1], n))
    hemi.intensity = lerp(TARDE.hemi[2], NOCHE.hemi[2], n)
    sol.color.copy(mezcla(TARDE.sol[0], NOCHE.sol[0], n))
    sol.intensity = lerp(TARDE.sol[1], NOCHE.sol[1], n)
    // El sol, bajo y casi de frente: las máquinas se recortan contra el cielo.
    const a = 0.75 + giro
    rumbo.set(cos(a), 0.3 + 0.12 * cos(giro), -sin(a)).normalize()
    disco.material.opacity = 1 - n
    for (const v of velos) v.m.material.color.copy(mezcla('#f0a468', '#5a6488', n))
  }
  hora(0)

  /** Pone la cámara; las sombras y el cielo la siguen. */
  function enfoca([x, y, z], [a, b, c], fov = 38) {
    cam.position.set(x, y, z)
    cam.lookAt(a, b, c)
    if (cam.fov !== fov) {
      cam.fov = fov
      cam.updateProjectionMatrix()
    }
    centro.set(a, 0, c)
    sol.target.position.copy(centro)
    sol.position.copy(centro).addScaledVector(rumbo, 80)
    cielo.position.copy(cam.position)
    disco.position.copy(cam.position).addScaledVector(rumbo, 420)
  }

  /** Cuánto polvo cruza (de 0 a 1) y a qué velocidad. */
  function polvo(k, rapido = 1) {
    velos.forEach((v, i) => { v.m.material.opacity = k * (0.35 + i * 0.1) })
    viento = rapido
  }

  /** `sinDibujar`: solo avanza; es para saltar a un instante sin pintar cada paso. */
  function pinta(dt, sinDibujar = false) {
    for (const v of velos) v.m.material.map.offset.x -= dt * v.v * viento
    fx.avanza(dt)
    if (!sinDibujar) comp.render()
  }

  function cierra() {
    removeEventListener('resize', mide)
    scene.traverse((o) => {
      o.geometry?.dispose()
      for (const m of [o.material].flat()) {
        m?.map?.dispose()
        m?.dispose()
      }
    })
    comp.dispose()
    ren.dispose()
  }

  return { scene, cam, mat, fx, altura, matSuelo, colorSuelo, enfoca, hora, polvo, pinta, cierra }
}
