/**
 * PROPUESTAS, para elegir y tirar. Temas 12 a 14: el mapa dibujado con las piezas del 3D, visto en
 * diagonal y sin perspectiva. `acabado`: `tinta`, `maqueta` o `plano`.
 */
import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { M, malla, materiales, pon, tinta, ico } from '../game/muralla/modelos'
import { azar } from '../game/muralla/geometria'
import { COLORES } from '../game/muralla/colores'
import { cuerpoAutomata } from './automatas'
import { edificio, FILAS } from './edificios'
import { murallaEntera, pieza, tramo } from './muralla'
import { B, PI, T, une, varios } from './piezas'

/** El contorno: donde cambian de golpe la profundidad o la orientación. */
const TINTA = {
  uniforms: { tDiffuse: { value: null }, tN: { value: null }, tD: { value: null }, px: { value: new THREE.Vector2() }, g: { value: 1.6 } },
  vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `varying vec2 u;uniform sampler2D tDiffuse,tN,tD;uniform vec2 px;uniform float g;
  void main(){vec3 c=texture2D(tDiffuse,u).rgb;vec3 n=texture2D(tN,u).xyz;float d=texture2D(tD,u).x;float e=0.,f=0.;
  for(int i=0;i<8;i++){float a=float(i)*.7854;vec2 o=vec2(cos(a),sin(a))*px*g;e=max(e,abs(texture2D(tD,u+o).x-d));f=max(f,distance(texture2D(tN,u+o*.6).xyz,n));}
  float k=max(smoothstep(.0035,.006,e),smoothstep(.55,.95,f)*.6);gl_FragColor=vec4(mix(c,vec3(.011,.007,.005),k),1.);}`,
}

export function pintaMapa(lienzo, { alto, mira, monta, acabado = 'tinta', fondo = '#8e4a2c', sombra = 26 }) {
  const ren = new THREE.WebGLRenderer({ canvas: lienzo, antialias: true })
  ren.setPixelRatio(2)
  ren.setSize(innerWidth, innerHeight, false)
  ren.shadowMap.enabled = true
  ren.toneMapping = acabado === 'maqueta' ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(fondo)
  scene.add(new THREE.HemisphereLight('#fff2e0', acabado === 'maqueta' ? '#7a4a58' : '#a07868', acabado === 'maqueta' ? 1.7 : 1.9))
  const sol = new THREE.DirectionalLight('#ffe6c4', acabado === 'maqueta' ? 3.4 : 1.9)
  sol.position.set(-14, 24, 10)
  sol.castShadow = true
  sol.shadow.mapSize.set(4096, 4096)
  Object.assign(sol.shadow.camera, { left: -sombra, right: sombra, top: sombra, bottom: -sombra, near: 1, far: 90 })
  sol.shadow.normalBias = 0.03
  scene.add(sol)
  const mat = materiales()
  if (acabado === 'plano') { const t = new THREE.DataTexture(new Uint8Array([120, 235]), 2, 1, THREE.RedFormat); t.needsUpdate = true; mat.METAL = mat.VC = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: t }) }
  else if (acabado === 'tinta') mat.METAL = mat.VC = M('#fff', { vertexColors: true, roughness: 0.85, metalness: 0 })
  monta(scene, mat)
  const a = innerWidth / innerHeight
  const cam = new THREE.OrthographicCamera((-alto * a) / 2, (alto * a) / 2, alto / 2, -alto / 2, 1, 120)
  cam.position.set(mira[0], 44, mira[1] + 34)
  cam.lookAt(mira[0], 0, mira[1])
  const comp = new EffectComposer(ren)
  comp.addPass(new RenderPass(scene, cam))
  if (acabado !== 'maqueta') {
    const w = innerWidth * 2; const h = innerHeight * 2
    const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType }); rt.depthTexture = new THREE.DepthTexture(w, h, THREE.FloatType)
    scene.overrideMaterial = new THREE.MeshNormalMaterial({ flatShading: true })
    const f = scene.background; scene.background = null
    ren.setRenderTarget(rt); ren.render(scene, cam); ren.setRenderTarget(null)
    scene.overrideMaterial = null; scene.background = f
    const p = new ShaderPass(TINTA)
    p.uniforms.tN.value = rt.texture; p.uniforms.tD.value = rt.depthTexture; p.uniforms.px.value.set(1 / w, 1 / h)
    comp.addPass(p)
  }
  comp.addPass(new OutputPass())
  comp.render()
}

const CELDA = 4.6
/** El suelo: regolito con rocas y, dentro del recinto (`dentro(i, j)`), prado. */
function suelo(scene, mat, dentro, n = 9) {
  const R = azar(21)
  const piso = (c, w, h, x, y, z) => { const o = malla(scene, new THREE.PlaneGeometry(w, h).rotateX(-PI / 2), M(c, { roughness: 1, metalness: 0 })); o.position.set(x, y, z); o.castShadow = false }
  piso('#c0693c', 160, 110, 0, 0, 0)
  const g = []; const verde = []
  varios(60, () => { const x = (R() - 0.5) * n * 2 * CELDA; const z = (R() - 0.5) * n * 1.4 * CELDA; if (dentro(Math.round(x / CELDA), Math.round((z - 2.4) / CELDA)) || dentro(Math.round(x / CELDA), Math.round(z / CELDA)) || dentro(Math.round((x + 1.5) / CELDA), Math.round(z / CELDA)) || dentro(Math.round((x - 1.5) / CELDA), Math.round((z + 1) / CELDA))) return; const s = 0.25 + R() * 0.75; g.push(pon(tinta(ico(s, 0), ['#8e4a2c', '#a65c38', '#7a3a28'][Math.floor(R() * 3)]), x, s * 0.25, z, 1.2, 0.8, 1, R(), R() * 6)) })
  varios(26, () => { const x = (R() - 0.5) * n * 2 * CELDA; const z = (R() - 0.5) * n * 1.4 * CELDA; const o = malla(scene, new THREE.CircleGeometry(1 + R() * 2.4, 9).rotateX(-PI / 2).scale(1.5, 1, 0.8), M(R() < 0.5 ? '#b05c34' : '#cc7a4a', { roughness: 1 })); o.position.set(x, 0.01 + R() * 0.01, z); o.castShadow = false })
  for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) if (dentro(i, j)) {
    piso((i + j) % 2 ? '#6b9a4c' : '#64924a', CELDA + 0.02, CELDA + 0.02, i * CELDA, 0.04, j * CELDA)
    varios(9, () => { const x = i * CELDA + (R() - 0.5) * CELDA; const z = j * CELDA + (R() - 0.5) * CELDA; verde.push(T('#86b45c', [x, 0, z], [x + 0.06, 0.28, z], 0.07, 0, 3)) })
  }
  malla(scene, une(g), mat.VC)
  if (verde.length) malla(scene, une(verde), mat.VC, false)
}
/** La muralla alrededor del recinto, con torre en las esquinas. */
function cerco(scene, mat, v, x0, x1, z0, z1) {
  const [a, b, c, d] = [(x0 - 0.5) * CELDA, (x1 + 0.5) * CELDA, (z0 - 0.5) * CELDA, (z1 + 0.5) * CELDA]
  const k = 0.62
  const pon2 = (l, x, z, r) => { const o = murallaEntera(v, l / k, mat); o.scale.setScalar(k); o.position.set(x, 0, z); o.rotation.y = r; scene.add(o) }
  pon2(b - a, (a + b) / 2, c, PI); pon2(b - a, (a + b) / 2, d, 0); pon2(d - c, a, (c + d) / 2, -PI / 2); pon2(d - c, b, (c + d) / 2, PI / 2)
  for (const [x, z] of [[a, c], [b, c], [a, d], [b, d]]) { const o = pieza(v, 'torre', mat); o.scale.setScalar(k * 1.05); o.position.set(x, 0, z); scene.add(o) }
}
const coloca = (scene, o, i, j, r = 0, k = 1) => { o.position.set(i * CELDA, 0.04, j * CELDA); o.rotation.y = r; o.scale.setScalar(k); scene.add(o) }
const ORDEN = ['raso', 'cryo', 'mortero', 'zumbador', 'rodillo', 'remachadora']
const bosque = (scene, mat, L) => malla(scene, une(L.map(([x, z, s]) => [T('#5a3a28', [x, 0, z], [x, 0.8 * s, z], 0.14, 0.1, 5), varios(3, (q) => B(['#3f8040', '#5a9c46', '#7fb84e'][q], 0.62 * s * (1 - q * 0.2), x + (q - 1) * 0.12, (0.95 + q * 0.42) * s, z, 1, 1, 1, 1))])), mat.VC)

export const MAPAS = {
  /** Tema 12. Los autómatas en el mapa: el acabado cambia con la variante. */
  brigada: (v) => ({ alto: 17, mira: [0, 1.2], sombra: 20, acabado: { A: 'tinta', B: 'maqueta', C: 'plano' }[v], monta(scene, mat) {
    const den = (i, j) => Math.abs(i) <= 2 && j >= -1 && j <= 1
    suelo(scene, mat, den); cerco(scene, mat, 'A', -2, 2, -1, 1)
    ;[['raso', -2, -1], ['cochera', -1, -1], ['solar', 0, -1], ['vivienda', 1, -1], ['remachadora', 2, -1]].forEach(([e, i, j]) => coloca(scene, edificio(e, 'A', mat), i, j, 0, 1.05))
    const fam = { A: 'B', B: 'A', C: 'C' }[v]
    ORDEN.forEach((c, i) => {
      const { b } = cuerpoAutomata(fam)(c, mat); const x = -2 + (i % 3) * 1.5 + (i > 2 ? 0.55 : 0); const z = i < 3 ? 0.02 : 0.9
      coloca(scene, b, x, z, -0.75, v === 'C' ? 1.18 : 1)
      if (v === 'C') { const o = malla(scene, new THREE.CircleGeometry(1.75, 32).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color: COLORES[c], toneMapped: false })); o.position.set(x * CELDA, 0.07, z * CELDA); o.castShadow = false }
    })
    const { b } = cuerpoAutomata(fam, 1, true)('raso', mat); coloca(scene, b, 2.1, 0.2, -0.75, 1)
    bosque(scene, mat, [[10.3, 5, 1.1], [9.2, 6, 0.8], [-10.4, 5.4, 1]])
  } }),
  /** Los iconos: retrato con tinta, silueta en chapa y busto de cerca. */
  iconos: (v) => ({ alto: 6.3, mira: [0, 0], acabado: v === 'C' ? 'plano' : 'tinta', fondo: '#2a1e18', monta(scene, mat) {
    ORDEN.forEach((c, i) => {
      const x = (i - 2.5) * 4.6
      const plano = (r, col, y, k = 40) => { const o = malla(scene, new THREE.CircleGeometry(r, k).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color: col, toneMapped: false })); o.castShadow = o.receiveShadow = false; o.position.set(x, y, (y * 34) / 44); o.rotation.x = 0.66; return o }
      const m = v === 'B' ? { VC: new THREE.MeshBasicMaterial({ color: '#1c1410' }), METAL: new THREE.MeshBasicMaterial({ color: '#1c1410' }) } : mat
      if (v === 'A') plano(2.05, '#6d5140', -5)
      if (v === 'B') plano(2.05, COLORES[c], -5)
      if (v === 'C') plano(2.05, new THREE.Color(COLORES[c]).multiplyScalar(0.42), -5, 6)
      const { b } = cuerpoAutomata(v === 'C' ? 'C' : 'B')(c, m)
      b.rotation.y = v === 'B' ? -0.35 : -0.8
      const k = v === 'B' ? 0.92 : v === 'C' ? 1.15 : 1
      b.scale.setScalar(k * (c === 'rodillo' ? 0.86 : 1)); b.position.set(x - (c === 'rodillo' || c === 'remachadora' ? 0.35 : 0), -0.9, 0.2)
      if (v === 'B') b.traverse((o) => { if (o.material?.emissive) o.material = m.METAL })
      scene.add(b)
    })
  } }),
  /** Tema 13. La muralla y sus torres en el mapa, con un muro a medias al lado. */
  cerco: (v) => ({ alto: 21, mira: [1.5, 0.4], sombra: 24, monta(scene, mat) {
    const den = (i, j) => i >= -3 && i <= 1 && j >= -1 && j <= 1
    suelo(scene, mat, den); cerco(scene, mat, v, -3, 1, -1, 1)
    ;[['solar', -2, -1], ['invernadero', -1, -1], ['banco', 0, -1], ['raso', 1, -1], ['vivienda', -2, 0], ['perforadora', -1, 0], ['calefactor', 0, 0], ['puerto', 1, 0], ['huerto_exterior', -1, 1], ['cochera', 0, 1], ['vigia', 1, 1]].forEach(([e, i, j]) => coloca(scene, edificio(e, v === 'C' ? 'C' : v, mat), i, j, 0, 1.05))
    // La celda de al lado, con tramos en cada estado.
    ;[['cerrado', 2.95, -0.72, 0], ['medias', 3.5, 0, PI / 2], ['roido', 2.95, 0.62, 0], ['roto', 2.95, 1.5, 0]].forEach(([e, i, j, r]) => { const o = tramo(v, e, 4.2, mat); o.scale.setScalar(0.95); o.position.set(i * CELDA, 0, j * CELDA); o.rotation.y = r; scene.add(o) })
    bosque(scene, mat, [[-9.8, 5.2, 1], [-11, 4.2, 0.8]])
  } }),
  /** Tema 14. Los 33 edificios, cada familia con su color. */
  edificios: (v) => ({ alto: 25.6, mira: [0, 0.6], sombra: 26, fondo: '#64924a', monta(scene, mat) {
    const o = malla(scene, new THREE.PlaneGeometry(200, 120).rotateX(-PI / 2), M('#6b9a4c', { roughness: 1 })); o.castShadow = false
    FILAS.forEach((f, j) => f.forEach((e, i) => { const b = edificio(e, v, mat); b.position.set((i - (f.length - 1) / 2) * 4, 0, (j - 1.5) * 5.9 + 1.2); scene.add(b) }))
  } }),
  /** Los mismos, en una colonia. */
  barrio: (v) => ({ alto: 20.2, mira: [0, 0.4], sombra: 24, monta(scene, mat) {
    const den = (i, j) => Math.abs(i) <= 3 && Math.abs(j) <= 1
    suelo(scene, mat, den); cerco(scene, mat, { A: 'A', B: 'B', C: 'C' }[v], -3, 3, -1, 1)
    ;['solar', 'solar', 'piezas', 'raso', 'zumbador', 'cochera', 'grua', 'banco', 'almacen', 'refrigerante', 'perforadora', 'acopio', 'calefactor', 'puerto', 'vivienda', 'vivienda', 'invernadero', 'huerto_exterior', 'condensador', 'bunker', 'vigia'].forEach((e, n) => coloca(scene, edificio(e, v, mat), (n % 7) - 3, Math.floor(n / 7) - 1, 0, 1.05))
  } }),
}
