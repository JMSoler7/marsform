/**
 * Las tres luces de la batalla: día claro, noche con focos y tormenta de polvo. Cuál toca en cada
 * celda lo dice `campo.js`. Solo es ambiente.
 */
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { azar, CAMARA } from './geometria'
import { malla } from './modelos'
import { une, varios } from './piezas'

const FOCO = '#ffc070'
// De dónde sale cada foco (las torres de la muralla), y el punto del suelo al que mira.
const FOCOS = [[-11, -9, 7, -6], [-11, 9, 7, 5]]
const ALTO_FOCO = 6.5

/** `bichos` es cuánto hay que resaltarlos para que se lean (`bichos.js`). */
export const LUCES = {
  dia: {
    fondo: '#d98a5a', niebla: [50, 115], hemi: ['#ffe2c8', '#8a4a50', 1.5],
    sol: ['#fff0d0', 3.1, [-18, 34, -10]], expo: 1,
  },
  noche: {
    fondo: '#1a2138', niebla: [45, 105], hemi: ['#7f9ce0', '#3a2a44', 1.6],
    sol: ['#a8c4ff', 1.9, [-20, 28, -18]], expo: 1.1, focos: true,
    bichos: { color: '#8fb4ff', fuerza: 0.25, base: 0.025, niebla: 0.6 },
  },
  tormenta: {
    fondo: '#a8622f', niebla: [32, 80], hemi: ['#ffc080', '#7a4028', 2.1],
    sol: ['#ff9a50', 1.5, [-24, 20, -16]], expo: 1.05, polvo: '#d98a4a',
    bichos: { color: '#ffe2b8', fuerza: 0.3, base: 0.03, niebla: 0.35 },
  },
}

LUCES.frente = {
  fondo: '#e39a62', niebla: [36, 92], hemi: ['#ffdcb8', '#7a4048', 1.5],
  sol: ['#ffe2b0', 2.8, [26, 30, -22]], expo: 1,
}
LUCES.cerrada = {
  fondo: '#04060c', niebla: [44, 100], hemi: ['#5a78c0', '#1a1424', 0.3],
  sol: ['#7f9ce0', 0.22, [-20, 28, -18]], expo: 1.15,
  bichos: { color: '#8fb4ff', fuerza: 0.03, base: 0, niebla: 1, ojos: 0.5 },
}

export function ponLuz(luz, { scene, ren, hemi, sol }) {
  scene.background = new THREE.Color(luz.fondo)
  scene.fog = new THREE.Fog(luz.fondo, ...luz.niebla)
  hemi.color.set(luz.hemi[0])
  hemi.groundColor.set(luz.hemi[1])
  hemi.intensity = luz.hemi[2]
  sol.color.set(luz.sol[0])
  sol.intensity = luz.sol[1]
  sol.position.set(...luz.sol[2])
  ren.toneMappingExposure = luz.expo
}

const velado = (o) => new THREE.MeshBasicMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide, ...o,
})

/** Los dos focos encendidos, con sus haces fundidos en una sola pieza. */
function focos(scene, sinHaces) {
  const haces = FOCOS.map(([x, z, a, b]) => {
    const s = new THREE.SpotLight(FOCO, 1100, 46, 0.46, 0.6, 1.6)
    s.position.set(x, ALTO_FOCO, z)
    s.target.position.set(a, 0, b)
    scene.add(s, s.target)
    const d = new THREE.Vector3(a - x, -ALTO_FOCO, b - z)
    const largo = d.length() * 0.8
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), d.normalize())
    return new THREE.CylinderGeometry(0.2, 3.6, largo, 20, 1, true)
      .translate(0, -largo / 2, 0).applyQuaternion(q).translate(x, ALTO_FOCO, z)
  })
  // A ras de suelo los haces parecen cúpulas: la imagen de la entrada se queda solo con la luz.
  if (sinHaces) return
  const o = malla(scene, mergeGeometries(haces), velado({
    color: FOCO, opacity: 0.055, blending: THREE.AdditiveBlending,
  }), false)
  o.renderOrder = 3
}

/** Vetas de polvo que cruzan entre la cámara y el campo, fundidas en una sola pieza. */
function vetas(scene, color) {
  const R = azar(12)
  const lienzo = document.createElement('canvas')
  lienzo.width = 512
  lienzo.height = 128
  const x = lienzo.getContext('2d')
  for (let i = 0; i < 80; i++) {
    const w = 80 + R() * 200
    const h = 6 + R() * 26
    const g = x.createRadialGradient(0, 0, 0, 0, 0, 1)
    g.addColorStop(0, 'rgba(255,255,255,.13)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    x.save()
    x.translate(R() * 512, 20 + R() * 88)
    x.scale(w / 2, h / 2)
    x.fillStyle = g
    x.fillRect(-1, -1, 2, 2)
    x.restore()
  }
  const [, cy, cz] = CAMARA.desde
  const marco = new THREE.Object3D()
  const planos = varios(7, (i) => {
    marco.position.set(-4 + R() * 24, 2 + R() * 7, -20 + i * 5.5)
    // De frente a la cámara, un poco torcidas.
    marco.lookAt(CAMARA.desde[0] + marco.position.x, cy, cz)
    marco.rotateZ(-0.12)
    marco.updateMatrix()
    return new THREE.PlaneGeometry(46, 9).applyMatrix4(marco.matrix)
  })
  const o = malla(scene, une(planos), velado({
    map: new THREE.CanvasTexture(lienzo), color, opacity: 0.5,
  }), false)
  o.renderOrder = 7
}

/** Lo que cada luz pone en la escena: los focos de noche y el polvo de la tormenta. */
export function dibujaAmbiente(scene, luz) {
  if (luz.focos) focos(scene, luz.sinHaces)
  if (luz.polvo) vetas(scene, luz.polvo)
}
