/** PROTOTIPO, para tirar: compara los bichos de «La muralla». Ver `game/muralla/bichosPrototipo.js`. */
import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { cuerpoPrototipo, moldesPrototipo, VARIANTES } from './game/muralla/bichosPrototipo'
import { cuerpoAutomata, cuerpoBicho, malla, materiales, moldesDeBicho, muroGeo } from './game/muralla/modelos'
import { CASTAS } from './game/muralla/simulacion'

const { PI, sin, cos, abs, max, min, floor } = Math
const q = new URLSearchParams(location.search)
const E = {
  variante: q.get('variante') ?? 'D', vista: q.get('vista') ?? 'cerca', accion: q.get('accion') ?? 'corre',
}
const fijo = q.has('t') ? Number(q.get('t')) : null   // un instante fijo, para las capturas
const ORDEN = ['0', ...Object.keys(VARIANTES)]
const nombre = (v) => (v === '0' ? 'Los de ahora' : VARIANTES[v].nombre)

// La misma luz, cámara y brillo que `escena.js`.
const lienzo = document.querySelector('canvas')
const ren = new THREE.WebGLRenderer({ canvas: lienzo, antialias: true })
ren.setPixelRatio(min(devicePixelRatio, 1.5))
ren.shadowMap.enabled = true
ren.shadowMap.type = THREE.PCFShadowMap
ren.toneMapping = THREE.ACESFilmicToneMapping
ren.toneMappingExposure = 1.12
ren.info.autoReset = false
const scene = new THREE.Scene()
scene.background = new THREE.Color('#c9724c')
scene.fog = new THREE.Fog('#c9724c', 46, 105)
scene.add(new THREE.HemisphereLight('#ffd2b8', '#7a4a78', 1.9))
const sol = new THREE.DirectionalLight('#ffd0a0', 3.6)
sol.position.set(-24, 24, -16)
sol.castShadow = true
sol.shadow.mapSize.set(2048, 2048)
Object.assign(sol.shadow.camera, { left: -34, right: 34, top: 28, bottom: -28, near: 1, far: 90 })
sol.shadow.bias = -0.0006
sol.shadow.normalBias = 0.04
scene.add(sol)
const suelo = malla(scene, new THREE.PlaneGeometry(200, 200).rotateX(-PI / 2),
  new THREE.MeshStandardMaterial({ color: '#a5593a', roughness: 0.95 }))
suelo.castShadow = false
const cam = new THREE.PerspectiveCamera(38, 1, 1, 200)
const comp = new EffectComposer(ren)
comp.addPass(new RenderPass(scene, cam))
comp.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.34, 0.5, 0.92))
comp.addPass(new OutputPass())
const mat = materiales()

// Los de ahora, con la animación de `escena.js`.
const viejo = moldesDeBicho()
function actual(k) {
  const v = cuerpoBicho(k, CASTAS[k].s, viejo)
  return {
    g: v.g,
    anima(s, accion, fase) {
      const corre = accion === 'corre' ? 1 : 0
      v.t.position.y = accion === 'muere' ? 1.6 * min(1, fase * 3) : abs(sin(s * 12)) * 0.12 * corre
      v.t.rotation.x = accion === 'muere' ? PI * min(1, fase * 3) : 0
      v.t.rotation.z = accion === 'ataca' && k === 2 ? 0.55 * abs(sin(s * 2)) : 0
      for (const p of v.patas) {
        const f = s * 11 + ((p.f % 2 ^ (p.s > 0)) ? PI : 0)
        p.l.rotation.y = (p.s < 0 ? PI : 0) + (1 - p.f) * 0.5 * p.s + sin(f) * 0.38 * (corre || 0.12)
        p.l.rotation.x = max(0, cos(f)) * -0.35 * (corre || 0.1)
      }
    },
  }
}

let grupo = null
let bichos = []
function monta() {
  if (grupo) scene.remove(grupo)
  grupo = new THREE.Group()
  scene.add(grupo)
  bichos = []
  const m = E.variante === '0' ? null : moldesPrototipo(E.variante, viejo.normal)
  const crea = (k, x, z, giro, tam = 1, fase = 0) => {
    const b = m ? cuerpoPrototipo(k, CASTAS[k].s, m) : actual(k)
    b.g.scale.multiplyScalar(tam)
    b.g.position.set(x, 0, z)
    b.g.rotation.y = giro
    grupo.add(b.g)
    bichos.push({ ...b, x, z, giro, fase })
  }
  if (E.vista === 'cerca') {
    // Los tres al mismo tamaño, para mirar la forma.
    ;[0, 1, 2].forEach((k) => crea(k, (k - 1) * 5.9 - 0.4, 0, -0.6, 1 / CASTAS[k].s))
    cam.fov = 34
    cam.position.set(0, 8, 18.5)
    cam.lookAt(0, 1.1, 0)
  } else {
    // El tamaño y la cámara de la partida.
    const muro = malla(grupo, muroGeo(18), mat.METAL)
    muro.position.set(-7, 0, 0)
    muro.rotation.y = PI / 2
    ;[['raso', -10, -3], ['rodillo', -10, 3]].forEach(([c, x, z]) => {
      const o = cuerpoAutomata(c, mat).b
      o.position.set(x, 0, z)
      grupo.add(o)
    })
    const azar = (i) => abs(sin(i * 127.1) * 43758.5) % 1
    for (let i = 0; i < 40; i++) {
      crea(i % 5 === 0 ? 1 : 0, -4 + (i % 8) * 2.9 + azar(i), -9.5 + floor(i / 8) * 4.3 + azar(i + 50) * 2.4, PI + (azar(i + 9) - 0.5) * 0.7, 1, azar(i + 3) * 9)
    }
    crea(2, 16, -13, PI - 0.3)
    crea(2, 21, 9.5, PI + 0.2, 1, 2)
    cam.fov = 38
    cam.position.set(4, 31, 28)
    cam.lookAt(4, 0, 1.2)
  }
  mide()
  pie()
}
function mide() {
  const w = innerWidth
  const h = innerHeight
  ren.setSize(w, h, false)
  comp.setPixelRatio(ren.getPixelRatio())
  comp.setSize(w, h)
  cam.aspect = w / h
  const base = E.vista === 'cerca' ? 34 : 38
  cam.fov = min(75, w / h < 1.5 ? (base * 1.5) / (w / h) : base)
  cam.updateProjectionMatrix()
}
addEventListener('resize', mide)

function cambia(o) {
  Object.assign(E, o)
  history.replaceState(null, '', '?' + new URLSearchParams(E))
  monta()
}
const pasa = (n) => cambia({ variante: ORDEN[(ORDEN.indexOf(E.variante) + n + ORDEN.length) % ORDEN.length] })
const $ = (id) => document.getElementById(id)
$('antes').onclick = () => pasa(-1)
$('despues').onclick = () => pasa(1)
for (const b of document.querySelectorAll('[data-vista],[data-accion]')) b.onclick = () => cambia({ ...b.dataset })
addEventListener('keydown', (e) => {
  if (e.key === 'ArrowLeft') pasa(-1)
  if (e.key === 'ArrowRight') pasa(1)
})
function pie() {
  $('cual').textContent = `${E.variante} · ${nombre(E.variante)}`
  for (const b of document.querySelectorAll('[data-vista],[data-accion]')) {
    b.setAttribute('aria-pressed', String(b.dataset.vista === E.vista || b.dataset.accion === E.accion))
  }
}

const reloj = new THREE.Clock()
let cuadros = 0
let desde = performance.now()
function pinta() {
  const s = fijo ?? reloj.getElapsedTime()
  for (const b of bichos) {
    if (E.vista === 'cerca' && fijo === null) b.g.rotation.y = b.giro + sin(s * 0.45) * 0.9
    const fase = E.accion === 'muere' ? ((s + b.fase) % 2.4) / 2.4 : 0
    b.anima(s + b.fase, E.accion, fase)
    if (E.vista === 'juego' && E.accion === 'corre') b.g.position.x = b.x - ((s * 2) % 2.9)
  }
  ren.info.reset()
  comp.render()
  cuadros++
  if (performance.now() - desde > 1000) {
    $('datos').textContent = `${cuadros} imágenes/s · ${ren.info.render.calls} dibujos · ${Math.round(ren.info.render.triangles / 1000)} mil triángulos`
    cuadros = 0
    desde = performance.now()
  }
  document.body.dataset.listo = '1'
  requestAnimationFrame(pinta)
}
monta()
pinta()
