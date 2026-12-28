/** PROTOTIPO. El dibujo de la incursión, con las piezas ya elegidas para la batalla. */
import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { animaBicho, cuerpoBicho, mataBicho, moldesDeBicho, visteBicho } from '../game/muralla/bichos'
import { crearEfectos } from '../game/muralla/efectos'
import { azar } from '../game/muralla/geometria'
import { brillo, ico, malla, materiales, pon, tinta } from '../game/muralla/modelos'
import { cuerpoAutomata } from '../propuestas/automatas'
import { B, C, luces, T, une, varios } from '../propuestas/piezas'
import { CARGA } from './simulacion'
import { DESVIO, GRIETAS, NIDO, pared, SALIDA } from './mapa'

const { PI, cos, sin, min, max, abs, hypot, floor } = Math
const LIMPIA = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: 'varying vec2 u; void main() { u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'uniform sampler2D tDiffuse; varying vec2 u; void main() { vec4 c = texture2D(tDiffuse, u); bvec3 b = bvec3(c.r >= 0.0 && c.r < 1e4, c.g >= 0.0 && c.g < 1e4, c.b >= 0.0 && c.b < 1e4); gl_FragColor = all(b) ? c : vec4(0.0, 0.0, 0.0, 1.0); }',
}
const COLOR = { raso: '#ff8a4c', cryo: '#62cbff', remachadora: '#c58bff' }

export function crearEscena(lienzo, primera) {
  let J = primera
  const calma = matchMedia('(prefers-reduced-motion: reduce)').matches
  const ren = new THREE.WebGLRenderer({ canvas: lienzo, antialias: true, powerPreference: 'high-performance' })
  let nitidez = min(devicePixelRatio, 1.5)
  ren.shadowMap.enabled = true
  ren.shadowMap.type = THREE.PCFShadowMap
  ren.toneMapping = THREE.ACESFilmicToneMapping
  ren.toneMappingExposure = 1.1
  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#5a2a2c')
  scene.fog = new THREE.Fog('#5a2a2c', 36, 74)
  const cam = new THREE.PerspectiveCamera(38, 1, 1, 160)
  scene.add(new THREE.HemisphereLight('#ffc4a0', '#56306a', 1.5))
  const sol = new THREE.DirectionalLight('#ffb070', 3.4)
  sol.castShadow = true
  sol.shadow.mapSize.set(2048, 2048)
  Object.assign(sol.shadow.camera, { left: -32, right: 32, top: 28, bottom: -28, near: 1, far: 90 })
  sol.shadow.bias = -0.0006; sol.shadow.normalBias = 0.05
  scene.add(sol, sol.target)
  const comp = new EffectComposer(ren)
  comp.addPass(new RenderPass(scene, cam)); comp.addPass(new ShaderPass(LIMPIA))
  comp.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.4, 0.5, 0.9)); comp.addPass(new OutputPass())
  function mide() {
    const w = lienzo.clientWidth || innerWidth; const h = lienzo.clientHeight || innerHeight
    ren.setPixelRatio(nitidez); ren.setSize(w, h, false); comp.setPixelRatio(nitidez); comp.setSize(w, h)
    cam.aspect = w / h; cam.fov = w / h < 1.4 ? 50 : 38; cam.updateProjectionMatrix()
  }
  addEventListener('resize', mide); mide()
  const mat = materiales()
  const fx = crearEfectos(scene)
  const R = azar(31); const rr = (a, b) => a + R() * (b - a)

  // ---------- el cañón: el suelo sube en escalones donde empieza la pared ----------
  {
    const g = new THREE.PlaneGeometry(190, 110, 210, 122).rotateX(-PI / 2).translate(62, 0, -8)
    const p = g.attributes.position; const c = new Float32Array(p.count * 3); const K = new THREE.Color()
    const bandas = ['#a9582f', '#8a4229', '#c0693c', '#7a3524', '#b5623a', '#6b2f24']
    const ruido = (x, z) => sin(x * 0.31 + sin(z * 0.23) * 2) * 0.5 + sin(z * 0.37 + x * 0.11) * 0.3 + sin((x - z) * 0.9) * 0.2
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) + rr(-0.25, 0.25); const z = p.getZ(i) + rr(-0.25, 0.25)
      const n = ruido(x, z); const w = pared(x, z); const d = w.d + n * 0.5
      const e = max(0, d) / 2.1; const k = floor(e); const f = min(1, (e - k) * 3.2)
      const alto = d <= 0 ? n * 0.1 : min(9, (k + f) * 2.1) * (z > w.pz + 2 ? 0.55 : 1)
      p.setXYZ(i, x, alto, z)
      if (d <= 0.1) { const nido = max(0, 1 - hypot(x - NIDO[0], z - NIDO[1]) / 24); K.set('#b07a58').lerp(new THREE.Color('#d9ab80'), min(1, max(0, n * 0.6 + 0.4))).lerp(new THREE.Color('#2e1428'), min(0.8, nido * 1.1)) } else K.set(bandas[floor(alto / 1.05) % bandas.length]).multiplyScalar(f < 1 ? 0.5 : 0.72)
      K.toArray(c, i * 3)
    }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3))
    const plana = g.toNonIndexed(); plana.computeVertexNormals()
    malla(scene, plana, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true }))
    const piedras = []
    for (let i = 0; i < 420 && piedras.length < 130; i++) { const x = rr(-12, 140); const z = rr(-46, 34); const d = pared(x, z).d; if (d > -1.3 && d < 0.4) { const s = rr(0.25, 0.9); piedras.push(pon(tinta(ico(s, 0), bandas[i % 6]), x, s * 0.3, z, 1, 0.8, 1, rr(0, 3), rr(0, 3), 0)) } }
    malla(scene, une(piedras), mat.VC)
  }
  // La salida: una baliza y el portón.
  malla(scene, une(C('#8f959e', 0.8, 5, 1.2, -5.5, 2.5, -5), C('#8f959e', 0.8, 5, 1.2, -5.5, 2.5, 5), C('#6c727b', 1, 1, 11, -5.5, 5.2, 0), C('#e0a33a', 1.06, 0.35, 11.05, -5.5, 4.75, 0)), mat.METAL)
  malla(scene, luces(C('#fff', 0.2, 0.3, 8.6, -4.95, 5.2, 0)), brillo('#7df0ff', 2.6), false)
  const baliza = fx.discoPlano(fx.aro, true); baliza.position.set(SALIDA[0], 0.25, SALIDA[1]); baliza.scale.setScalar(6); baliza.material.color.set('#7df0ff'); baliza.visible = true

  // El nido: el núcleo, los huevos y las costillas.
  const nido = new THREE.Group(); scene.add(nido)
  const [nx, nz] = NIDO
  malla(nido, une(varios(9, (i) => { const a = (i / 9) * PI * 2; return [T('#3a1c30', [nx + cos(a) * 4.2, 0, nz + sin(a) * 4.2], [nx + cos(a) * 3.6, 3.2, nz + sin(a) * 3.6], 0.5, 0.36, 6), T('#4a2440', [nx + cos(a) * 3.6, 3.2, nz + sin(a) * 3.6], [nx + cos(a) * 1.5, 5, nz + sin(a) * 1.5], 0.36, 0.06, 6)] }).filter((_, i) => i !== 4 && i !== 5), varios(34, () => { const a = rr(0, 6.3); const q = rr(6.5, 12.5); return B(['#c98a5a', '#a86a48', '#d9a06a'][floor(R() * 3)], rr(0.4, 0.75), nx + cos(a) * q, 0.4, nz + sin(a) * q, 0.85, 1.25, 0.85, 1) })), mat.METAL)
  const nucleo = malla(nido, ico(1.9, 2), new THREE.MeshStandardMaterial({ color: '#4a1a2c', emissive: '#c8f04a', emissiveIntensity: 0.55, roughness: 0.25, flatShading: true }))
  nucleo.position.set(nx, 2, nz)
  const luzNido = new THREE.PointLight('#c8f04a', 34, 24, 1.5); luzNido.position.set(nx, 4, nz); scene.add(luzNido)
  const zona = fx.discoPlano(fx.aro, true); zona.position.set(nx, 0.3, nz); zona.scale.setScalar(CARGA.cerca / 0.89); zona.material.color.set('#8a5a18')
  const bomba = new THREE.Group(); scene.add(bomba); bomba.position.set(nx - 3.1, 0, nz + 1.2)
  malla(bomba, une(C('#d9a13a', 1.2, 0.8, 0.9, 0, 0.45, 0), C('#23252a', 1.25, 0.2, 0.95, 0, 0.45, 0), T('#4b4e57', [0.3, 0.8, 0], [0.3, 1.6, 0], 0.05, 0.03, 6)), mat.METAL)
  const piloto = malla(bomba, new THREE.SphereGeometry(0.16, 10, 8), brillo('#ff3018', 4), false); piloto.position.set(0.3, 1.65, 0)
  malla(scene, une(GRIETAS.map(([x, z]) => [T('#160b0c', [x, 0, z], [x, 0.18, z], 2.4, 2.2, 16), varios(12, (k) => { const a = (k / 12) * PI * 2; return pon(tinta(ico(0.7, 0), ['#4a2440', '#6b2f24'][k % 2]), x + cos(a) * 2.5, 0.2, z + sin(a) * 2.5, 1, 0.9, 1, 0, a) })])), mat.VC)

  // Los túneles: abiertos y sellados.
  const tuneles = J.tuneles.map(({ x, z }) => {
    const abierto = new THREE.Group(); const cerrado = new THREE.Group(); scene.add(abierto, cerrado)
    malla(abierto, une(T('#160b0c', [x, 0.05, z], [x, 0.3, z], 1.7, 1.6, 16), varios(13, (k) => { const a = (k / 13) * PI * 2; return pon(tinta(ico(0.68, 0), ['#a9582f', '#8a4229', '#c0693c'][k % 3]), x + cos(a) * 1.95, 0.25, z + sin(a) * 1.95, 1, 1.2, 1, 0, a) }), varios(5, (k) => T('#33292a', [x + cos(k * 1.3) * 1.5, 0.2, z + sin(k * 1.3) * 1.5], [x + cos(k * 1.3), 2.2, z + sin(k * 1.3)], 0.17, 0.02, 5))), mat.VC)
    const luz = malla(abierto, new THREE.CircleGeometry(1.2, 24).rotateX(-PI / 2), brillo('#ff5a1e', 0.9), false); luz.position.set(x, 0.33, z)
    malla(cerrado, une(varios(16, () => { const a = rr(0, 6.3); const q = rr(0, 2); return pon(tinta(ico(rr(0.5, 1), 0), ['#6b3a28', '#4a2a22', '#8a4229'][floor(R() * 3)]), x + cos(a) * q, 0.3, z + sin(a) * q, 1, 0.8, 1, rr(0, 3), rr(0, 3)) })), mat.VC)
    return { abierto, cerrado, luz }
  })
  // El recambio del desvío.
  const recambio = new THREE.Group(); scene.add(recambio); recambio.position.set(DESVIO[0], 0, DESVIO[1])
  malla(recambio, une(C('#4f7f86', 1.6, 1, 1.1, 0, 0.6, 0), C('#d9a13a', 1.65, 0.22, 1.15, 0, 0.65, 0), C('#e8e1d4', 0.6, 0.6, 0.6, 0.1, 1.4, 0)), mat.METAL)
  malla(recambio, luces(C('#fff', 0.14, 0.5, 0.62, 0.1, 1.4, 0), C('#fff', 0.5, 0.14, 0.62, 0.1, 1.4, 0)), brillo('#6ff0b4', 2.5), false)

  // ---------- los autómatas ----------
  const hazCuerpos = () => [J.yo, ...J.escolta].map((m) => {
    const g = new THREE.Group(); const o = cuerpoAutomata('B')(m.chasis, mat); g.add(o.b)
    if (m.yo) o.b.scale.setScalar(1.12)
    const halo = fx.discoPlano(fx.aro, true); halo.visible = true; halo.material.color.set(m.yo ? '#7df0ff' : COLOR[m.chasis]); scene.add(g)
    return { ...o, g, halo }
  })
  const cuerpos = hazCuerpos()
  const luzBoca = new THREE.PointLight('#ffc060', 0, 13, 1.6); scene.add(luzBoca)
  const marca = fx.discoPlano(fx.aro, true); marca.material.color.set('#e2f6fc')

  // ---------- la sangre que queda ----------
  const forma = (semilla, picos, k) => { const q = azar(semilla); const s = new THREE.Shape(); for (let i = 0; i < picos; i++) { const a = (i / picos) * PI * 2; const r = 1 - k * q(); s[i ? 'lineTo' : 'moveTo'](cos(a) * r, sin(a) * r) } return new THREE.ShapeGeometry(s).rotateX(-PI / 2) }
  const manchas = [['#5d7a0c', 260], ['#a9d11c', 260], ['#c2481f', 120]].map(([c, n], i) => {
    const m = new THREE.InstancedMesh(forma(i + 5, 22, 0.55), new THREE.MeshStandardMaterial({ color: c, roughness: 0.2, transparent: true, opacity: 0.92, depthWrite: false }), n)
    m.frustumCulled = false; m.renderOrder = 2 + i; m.count = 0; scene.add(m); return { m, n, i: 0 }
  })
  const patas = new THREE.InstancedMesh(une(T('#241d1f', [-0.7, 0.1, 0], [0, 0.55, 0], 0.12, 0.1, 5), T('#e0731f', [-0.05, 0.5, 0], [0.05, 0.6, 0], 0.13, 0.13, 5), T('#241d1f', [0, 0.55, 0], [0.8, 0.05, 0.2], 0.1, 0.02, 5)), mat.VC, 170)
  patas.count = 0; patas.frustumCulled = false; scene.add(patas); let pi = 0
  const O = new THREE.Object3D()
  function deja(k, x, z, r) { const q = manchas[k]; const i = q.i++ % q.n; O.position.set(x, 0.14 + k * 0.03 + (i % 9) * 0.002, z); O.rotation.set(0, Math.random() * 6.3, 0); O.scale.set(r, 1, r * (0.7 + Math.random() * 0.5)); O.updateMatrix(); q.m.setMatrixAt(i, O.matrix); q.m.count = min(q.n, q.i); q.m.instanceMatrix.needsUpdate = true }
  function revienta({ x, z, k, dx, dz }) {
    const n = [9, 16, 70][k]; const r = [0.75, 1.15, 3.6][k]; const v = 5 + k * 2
    fx.burst(x, 0.8 + k * 0.4, z, n, ['#a9d11c', '#5d7a0c', '#a9d11c', '#c2481f'], v, { dx: dx * 9, dz: dz * 9, up: 6 + k * 2, life: 0.9, s: 1 + k * 0.35 })
    fx.burst(x, 0.9, z, 3 + k * 3, ['#241d1f', '#e0731f'], v, { dx: dx * 7, dz: dz * 7, life: 1.2, s: 1.7 })
    const X = x + dx * 0.8; const Z = z + dz * 0.8
    deja(0, X, Z, r * 1.3); deja(1, X + dx * 0.2, Z + dz * 0.2, r * 0.85); if (k || Math.random() < 0.3) deja(2, X, Z, r * 0.45)
    for (let i = 0; i < 2 + k; i++) deja(i % 2, X + dx * (1 + i) + (Math.random() - 0.5) * 2.4, Z + dz * (1 + i) + (Math.random() - 0.5) * 2.4, 0.2 + Math.random() * 0.3)
    for (let i = 0; i < 1 + k * 2; i++) { const j = pi++ % 170; O.position.set(X + (Math.random() - 0.5) * 2.6, 0.08, Z + (Math.random() - 0.5) * 2.6); O.rotation.set(0, Math.random() * 6.3, 0); O.scale.setScalar(0.7 + k * 0.45); O.updateMatrix(); patas.setMatrixAt(j, O.matrix); patas.count = min(170, pi); patas.instanceMatrix.needsUpdate = true }
  }

  // ---------- los bichos ----------
  const molde = moldesDeBicho()
  const vivos = new Map(); const libres = [[], [], []]
  const aviso = fx.discoPlano(fx.aro, true); aviso.material.color.set('#ff3018')
  function pintaBichos(dt) {
    const hay = new Set(); aviso.visible = false
    for (const b of J.bichos) {
      if (hypot(b.x - foco.x, b.z - foco.z) > 40) continue
      hay.add(b.id)
      let v = vivos.get(b.id)
      if (!v) { v = libres[b.k].pop() ?? cuerpoBicho(b.k, b.d.s, molde); v.t.rotation.set(0, 0, 0); v.t.position.set(0, 0, 0); v.golpe = 0; v.cargaba = false; scene.add(v.g); vivos.set(b.id, v) }
      v.g.position.set(b.x, b.sale > 0 ? -b.sale * 3 : 0, b.z)
      if (b.dead) { v.g.scale.setScalar(b.d.s * max(0, min(1, (4.8 - b.dead) * 1.5))); mataBicho(v, b); continue }
      visteBicho(v, b.fz > 0 ? molde.hielo : b.golpe > 0 ? molde.herido : molde.normal, molde)
      v.g.scale.setScalar(b.d.s); v.g.rotation.y = -b.a
      if (b.dormido) { v.t.rotation.set(0, 0, 0); v.t.position.y = -0.25 + sin(J.S.t * 1.5 + b.ph) * 0.04 } else if (b.fz <= 0) animaBicho(v, b, J.S.t, dt)
      if (b.k === 2 && b.wind > 0) { aviso.visible = true; aviso.position.set(b.x, 0.35, b.z); aviso.scale.setScalar(5.6 / 0.89) }
    }
    for (const [id, v] of vivos) if (!hay.has(id)) { scene.remove(v.g); libres[v.k].push(v); vivos.delete(id) }
  }
  const obuses = Array.from({ length: 4 }, () => { const o = malla(scene, ico(0.34, 1), brillo('#ffb050', 4)); o.visible = false; return o })

  const foco = new THREE.Vector3(0, 0, 0); let final = 0; let ultimo = 0
  const suceso = {
    tiro(e) { const [x, , z] = e.a; if (e.yo) { fx.bala(e.de, e.a, e.dio); luzBoca.position.fromArray(e.de); luzBoca.intensity = calma ? 0 : 45 } else fx.traza(e.de, e.a); if (e.dio) fx.burst(x, 0.8, z, 1, ['#a9d11c'], 4, { life: 0.4, s: 0.7 }) },
    muerte: revienta,
    estallido({ x, z, r }) { fx.wave(x, z, r * 1.15, '#ff9a40', 0.4); fx.boomLight(x, z, '#ff9040', calma ? 60 : 260); fx.burst(x, 0.6, z, 26, ['#ffb050', '#ff6a20', '#fff0c0'], 12, { glow: 1, life: 0.5 }); fx.burst(x, 0.4, z, 22, ['#7a3a28', '#4a231d'], 9, { up: 11 }); for (let i = 0; i < 7; i++) fx.puff(x + rr(-2, 2), 1 + rr(0, 1.5), z + rr(-2, 2), i % 2 ? '#2a2022' : '#6a4436', 3.4, 1.1, 0.75) },
    sellado({ x, z }) { for (let i = 0; i < 10; i++) fx.puff(x + rr(-2.5, 2.5), 0.8, z + rr(-2.5, 2.5), '#a06a4a', 3, 1.4, 0.7) },
    sale({ x, z }) { for (let i = 0; i < 3; i++) fx.puff(x + rr(-1.5, 1.5), 0.5, z + rr(-1.5, 1.5), '#9a6248', 2, 0.7, 0.55); fx.burst(x, 0.4, z, 5, ['#7a3a28', '#a9582f'], 5) },
    impulso({ x, z }) { fx.wave(x, z, 2.6, '#7df0ff', 0.3); fx.puff(x, 0.5, z, '#d8a080', 2.4, 0.6, 0.6) },
    canonazo({ x, z, a }) { fx.puff(x + cos(a) * 1.6, 1.4, z + sin(a) * 1.6, '#ffd8b0', 1.8, 0.4, 0.8) },
    hielo({ x, z, r }) { fx.wave(x, z, r, '#7fdcff', 0.6); fx.burst(x, 0.6, z, 22, ['#dff4ff', '#9fe0ff'], 8, { glow: 1, life: 0.6 }) },
    repara({ x, z }) { fx.burst(x, 1.4, z, 2, ['#c58bff', '#ffffff'], 3, { glow: 1, life: 0.4 }) },
    pisoton({ x, z }) { fx.wave(x, z, 6, '#ff5a30', 0.45); fx.burst(x, 0.3, z, 24, ['#7a3a28', '#4a231d'], 10, { up: 8 }) },
    caida({ x, z }) { fx.boomLight(x, z, '#ff6030', 120); fx.burst(x, 1, z, 18, ['#ffb050', '#8f959e', '#23252a'], 8) },
    levanta({ x, z }) { fx.wave(x, z, 3, '#6ff0b4', 0.5) },
    recambio({ x, z }) { fx.wave(x, z, 5, '#6ff0b4', 0.7) },
    orden({ x, z }) { fx.wave(x, z, 2.4, '#e2f6fc', 0.4) },
    fin({ ganada }) { if (ganada) final = 0.001 },
  }

  function pinta(dt, alfa = 1) {
    const { S, yo } = J
    for (const e of J.sucesos) suceso[e.tipo]?.(e)
    // La cámara va por delante de ti, hacia donde apuntas.
    const px = yo.x + max(-6, min(6, (J.mando.ax - yo.x) * 0.24)); const pz = yo.z + max(-4, min(4, (J.mando.az - yo.z) * 0.24))
    const k = 1 - Math.exp(-dt * 5); foco.x += (px - foco.x) * k; foco.z += (pz - foco.z) * k
    if (S.fin === 'ganas' || S.fin === 'revienta') {
      // Revienta de dentro afuera, hasta el portón.
      final += dt
      if (final < 3 && final - ultimo > 0.13) { ultimo = final; const q = S.fin === 'ganas' ? 12 + (1 - final / 3) * 20 : 14 * Math.random(); const x = (S.fin === 'ganas' ? 0 : yo.x) + q; const z = yo.z + rr(-7, 7); suceso.estallido({ x, z, r: 6 }) }
    }
    const t = calma ? 0 : S.temblor * 0.8
    cam.position.set(foco.x + rr(-t, t), 26.5, foco.z + 21.5 + rr(-t, t)); cam.lookAt(foco.x + rr(-t, t) * 0.5, 0, foco.z - 0.6)
    sol.target.position.set(foco.x, 0, foco.z); sol.position.set(foco.x - 22, 26, foco.z - 12)
    ;[yo, ...J.escolta].forEach((m, i) => {
      const v = cuerpos[i]
      v.g.position.set(m.x, 0, m.z); v.b.rotation.y = -m.a
      v.b.position.y = m.mv ? abs(sin(S.t * 17 + i)) * 0.09 : sin(S.t * 2.4 + i) * 0.025
      v.b.rotation.z = m.down ? 0.45 : -m.mv * 0.05 + (m.fire > 0 ? 0.05 : 0); v.b.rotation.x = m.down ? 0.3 : 0
      v.halo.position.set(m.x, 0.2, m.z); v.halo.scale.setScalar(m.down ? 3.6 : m.yo ? 2.4 : 1.5); v.halo.material.opacity = m.down ? 0.9 : m.yo ? 1 : 0.3; v.halo.rotation.y = S.t
      if (dt > 0 && m.down && Math.random() < dt * 8) fx.puff(m.x, 1.3, m.z, '#2a2028', 1.4, 1, 0.6)
      if (dt > 0 && m.mv > 0.5 && Math.random() < dt * 12) fx.puff(m.x - cos(m.a), 0.25, m.z - sin(m.a), '#c98a62', 1.1, 0.6, 0.3)
      if (dt > 0 && m.yo && m.bloqueo > 0 && Math.random() < dt * 20) fx.puff(m.x + cos(m.a), 1.7, m.z + sin(m.a), '#e8dcd4', 0.9, 0.8, 0.5)
    })
    luzBoca.intensity *= Math.exp(-dt * 26)
    pintaBichos(dt)
    obuses.forEach((o, i) => { const p = J.proyectiles[i]; o.visible = !!p; if (p) o.position.set(p.x0 + (p.x1 - p.x0) * p.t, 1.4 + sin(p.t * PI) * 2.6 - p.t, p.z0 + (p.z1 - p.z0) * p.t) })
    J.tuneles.forEach((u, i) => { const v = tuneles[i]; v.abierto.visible = !u.sellado; v.cerrado.visible = u.sellado; v.luz.material.emissiveIntensity = 0.7 + sin(S.t * 3 + i) * 0.25 })
    const late = 1 + sin(S.t * (S.fase === 'ida' ? 2 : 6)) * 0.05
    nucleo.scale.setScalar(late); nucleo.material.emissiveIntensity = 0.22 + (late - 1) * 2; luzNido.intensity = 34 * late
    zona.visible = S.fase !== 'huida'; zona.rotation.y = S.t * 0.6; bomba.visible = S.fase !== 'ida'; piloto.visible = S.fase === 'huida' ? S.cuenta % 0.5 > 0.25 : S.carga * 13 % 1 > 0.5
    baliza.rotation.y = -S.t * 0.5; baliza.material.opacity = S.fase === 'huida' ? 1 : 0.35
    recambio.visible = S.recambio; recambio.rotation.y = S.t * 0.6
    marca.visible = !!J.orden; if (J.orden) { marca.position.set(J.orden.x, 0.25, J.orden.z); marca.scale.setScalar(1.8); marca.rotation.y = -S.t }
    fx.avanza(dt * alfa)
    comp.render()
  }

  const rayo = new THREE.Raycaster(); const suelo = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.8); const V = new THREE.Vector3(); const N = new THREE.Vector2()
  return {
    pinta,
    /** Adónde del suelo apunta un punto de la pantalla. */
    apunta(x, y) { const r = lienzo.getBoundingClientRect(); N.set(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2); rayo.setFromCamera(N, cam); return rayo.ray.intersectPlane(suelo, V) ? [V.x, V.z] : null },
    /** Otra partida, con la misma escena. */
    otra(nueva) { J = nueva; final = ultimo = 0; foco.set(0, 0, 0); for (const q of manchas) { q.i = 0; q.m.count = 0 } pi = 0; patas.count = 0 },
    /** Si va lento, menos nitidez y sin sombras. */
    afloja() { if (nitidez > 1) nitidez = 1; else if (ren.shadowMap.enabled) { ren.shadowMap.enabled = false; sol.castShadow = false } else if (nitidez > 0.7) nitidez = 0.7; mide() },
  }
}
