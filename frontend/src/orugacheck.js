/**
 * Los diseños de la oruga, para mirarlos: `orugacheck.html?diseno=convoy` (o `fortaleza`,
 * `tuneladora`, `clasica`). A la izquierda, de viaje; a la derecha, plantada, con las patas y la
 * torre del haz. El muñeco es del tamaño del soldado. `&vista=atras|arriba` cambia la cámara.
 */
import * as THREE from 'three'
import { cuerpoOruga } from './game/oruga/modelos'
import { B, C, luces, une } from './game/muralla/piezas'

const pide = new URLSearchParams(window.location.search)
const lienzo = document.querySelector('canvas')
const ren = new THREE.WebGLRenderer({ canvas: lienzo, antialias: true })
ren.setSize(window.innerWidth, window.innerHeight, false)
ren.shadowMap.enabled = true
ren.shadowMap.type = THREE.PCFSoftShadowMap
ren.toneMapping = THREE.ACESFilmicToneMapping
const scene = new THREE.Scene()
scene.background = new THREE.Color('#5a2a2c')
scene.fog = new THREE.Fog('#5a2a2c', 40, 90)
scene.add(new THREE.HemisphereLight('#ffd9b0', '#5a3020', 1.5))
const sol = new THREE.DirectionalLight('#fff0d8', 2.6)
sol.position.set(-14, 22, 12)
sol.castShadow = true
sol.shadow.mapSize.set(2048, 2048)
Object.assign(sol.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22 })
scene.add(sol)
const suelo = new THREE.Mesh(new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#b07a58', roughness: 1 }))
suelo.receiveShadow = true
scene.add(suelo)

const VC = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.15, flatShading: true })
const LUZ = new THREE.MeshStandardMaterial({ color: '#fff0c0', emissive: '#fff0c0', emissiveIntensity: 2.2 })
const AVISO = new THREE.MeshStandardMaterial({ color: '#ffb03a', emissive: '#ffb03a', emissiveIntensity: 2 })
const pon = (g, m, padre, sombra = true) => {
  const o = new THREE.Mesh(g, m)
  o.castShadow = o.receiveShadow = sombra
  padre.add(o)
  return o
}
const modelo = cuerpoOruga(pide.get('diseno') ?? 'convoy')
;[[-5.5, false], [5.5, true]].forEach(([z, plantada]) => {
  const g = new THREE.Group()
  g.position.set(0, 0, z)
  scene.add(g)
  pon(modelo.cuerpo, VC, g)
  pon(modelo.luces, LUZ, g, false)
  pon(luces(B('#fff', 0.35, ...modelo.baliza)), AVISO, g, false)
  if (plantada) pon(modelo.patas, VC, g)
})
// El soldado, para la escala.
pon(une(C('#6f7355', 0.7, 1.1, 0.5, 6, 1.25, 0), B('#c9b28a', 0.3, 6, 2.05, 0), C('#3a4148', 0.25, 0.75, 0.3, 6, 0.4, 0.2), C('#3a4148', 0.25, 0.75, 0.3, 6, 0.4, -0.2)), VC, scene)

const cam = new THREE.PerspectiveCamera(34, window.innerWidth / window.innerHeight, 0.5, 300)
const vistas = { delante: [17, 12, 19], atras: [-18, 11, 18], arriba: [3, 30, 16], lado: [1, 6, 26] }
cam.position.set(...(vistas[pide.get('vista')] ?? vistas.delante))
cam.lookAt(0, 2, 0)
ren.render(scene, cam)
document.title = 'listo'
