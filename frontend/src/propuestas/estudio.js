/**
 * PROPUESTAS, para elegir y tirar. Enseña una pieza con la luz del juego:
 * `/propuestas.html?tema=tirador&v=A&vista=frente`, o dentro de una partida con `vista=partida`.
 */
import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { M, malla, materiales } from '../game/muralla/modelos'
import { crearEscena } from '../game/muralla/escena'
import { crearPartida } from '../game/muralla/simulacion'
import { juegaPaso } from '../../scripts/muralla-ia.mjs'
import { cuerpoTirador } from './tirador'

const q = new URLSearchParams(location.search)
const v = q.get('v') ?? 'A'
const vista = q.get('vista') ?? 'frente'
const lienzo = document.querySelector('canvas')

/** Por tema: qué se monta, desde dónde se mira (posición y punto) y qué cambia en la partida. */
const TEMAS = {
  tirador: {
    monta(g, mat) {
      const t = cuerpoTirador(v)(2.1, mat)
      t.boca.visible = q.has('fuego')
      g.add(t.g)
    },
    vistas: { frente: [5.2, 4.5, 5.2, 0.3, 2.2, 0], espalda: [-5, 4.8, 4.2, 0, 2.2, 0], cara: [2.1, 3.7, 2.5, -0.6, 2.8, 0] },
    propuesta: () => ({ tirador: cuerpoTirador(v) }),
  },
}
const tema = TEMAS[q.get('tema') ?? 'tirador']

function estudio() {
  const ren = new THREE.WebGLRenderer({ canvas: lienzo, antialias: true })
  ren.setPixelRatio(1)
  ren.setSize(innerWidth, innerHeight, false)
  ren.shadowMap.enabled = true
  ren.toneMapping = THREE.ACESFilmicToneMapping
  ren.toneMappingExposure = 1.12
  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#c9724c')
  scene.fog = new THREE.Fog('#c9724c', 14, 40)
  scene.add(new THREE.HemisphereLight('#ffd2b8', '#7a4a78', 1.9))
  const sol = new THREE.DirectionalLight('#ffd0a0', 3.6)
  sol.position.set(-6, 12, 9)
  sol.castShadow = true
  sol.shadow.mapSize.set(2048, 2048)
  Object.assign(sol.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 40 })
  sol.shadow.normalBias = 0.02
  scene.add(sol)
  malla(scene, new THREE.CircleGeometry(40, 40).rotateX(-Math.PI / 2), M('#a85a3a', { roughness: 0.95 })).castShadow = false
  const g = new THREE.Group()
  scene.add(g)
  tema.monta(g, materiales())
  const c = tema.vistas[vista]
  const cam = new THREE.PerspectiveCamera(32, innerWidth / innerHeight, 0.1, 100)
  cam.position.set(...c.slice(0, 3))
  cam.lookAt(...c.slice(3))
  const comp = new EffectComposer(ren)
  comp.addPass(new RenderPass(scene, cam))
  comp.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.34, 0.5, 0.92))
  comp.addPass(new OutputPass())
  comp.render()
}

async function partida() {
  const caso = await (await fetch('/_caso.json')).json()
  const J = crearPartida(caso)
  const E = crearEscena(lienzo, J, { semilla: caso.semilla, propuesta: tema.propuesta() })
  const t = Number(q.get('t') ?? 12)
  while (J.S.t < t && !J.S.end) {
    juegaPaso(J)
    J.paso(1 / 30)
    J.sucesos.length = 0
  }
  for (let i = 0; i < 6; i++) {
    juegaPaso(J)
    J.paso(1 / 30)
    E.pinta(1 / 30, 0.01)
    J.sucesos.length = 0
  }
}

await (vista === 'partida' ? partida() : estudio())
document.documentElement.dataset.listo = '1'
