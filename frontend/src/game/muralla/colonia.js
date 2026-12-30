/**
 * La colonia que se ve detrás de la muralla: desierto con edificios, los mismos del mapa. Y lo que
 * pasa al cerrar la celda: un anillo de luz sale de la muralla y levanta chispas.
 */
import * as THREE from 'three'
import { modeloEdificio } from './edificios'
import { azar, clamp, lerp } from './geometria'
import { brillo, ico, malla } from './modelos'
import { C, une, varios } from './piezas'

const { PI, sin, hypot } = Math

/** `[x, z, plano]` de cada edificio, detrás de la muralla. */
const EDIFICIOS = [
  [-18.5, -21, 'solar'], [-18.5, -13, 'cochera'], [-18.5, -5, 'piezas'], [-18.5, 3, 'vivienda'],
  [-18.5, 11, 'solar'], [-18.5, 19, 'acopio'], [-27, -21, 'acopio'], [-27, -13, 'vivienda'],
  [-27, -5, 'solar'], [-27, 3, 'perforadora'], [-27, 11, 'depuradora'], [-27, 19, 'piezas'],
]
/** Los edificios del mapa miden una casilla pequeña; aquí, junto a los autómatas, casi el doble. */
const ESCALA = 1.8

export function dibujaColonia(scene, mat) {
  dibujaEdificios(scene, mat, EDIFICIOS)
}

/** Planta edificios del mapa, cada uno en su losa. `sitios`, `[x, z, plano, escala]`. */
export function dibujaEdificios(scene, mat, sitios) {
  malla(scene, une(sitios.map(([x, z, , s = ESCALA]) => C('#8a6242', 3.7 * s, 0.12, 3.7 * s, x, 0.02, z))), mat.VC)
  sitios.forEach(([x, z, plano, s = ESCALA]) => {
    const g = modeloEdificio(plano, mat)
    g.position.set(x, 0.05, z)
    g.scale.setScalar(s)
    scene.add(g)
  })
}

/** Las chispas que levanta el anillo. */
const CHISPAS = 150
/** Lo que tarda cada una en llegar a su sitio. */
const VUELO = 1.4

/**
 * El cierre: devuelve `avanza(t)`, con los segundos desde que se ha ganado. Todo cabe en lo que ya
 * dura el final antes de volver al mapa.
 */
export function crearCierre(scene) {
  const aro = malla(scene, new THREE.RingGeometry(0.93, 1, 64).rotateX(-PI / 2),
    new THREE.MeshBasicMaterial({
      color: '#9ff0e6', transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    }), false)
  aro.position.set(-12, 0.5, 0)
  aro.visible = false
  const R = azar(3)
  const chispas = varios(CHISPAS, () => {
    const x = -11 + R() * 21
    const z = -10 + R() * 19
    // Salen al paso del anillo, desde la muralla de la colonia.
    return { x, z, y: 0.6 + R() * 6, s: 0.06 + R() * 0.09, sale: hypot(x + 12, z) / 18 }
  })
  const nube = new THREE.InstancedMesh(ico(1, 0), brillo('#ffd890', 2.2), CHISPAS)
  nube.visible = false
  nube.frustumCulled = false
  scene.add(nube)
  const m = new THREE.Matrix4()
  return (t) => {
    aro.visible = nube.visible = true
    const r = t * 9 + 0.1
    aro.scale.setScalar(r)
    aro.material.opacity = 0.5 * clamp((34 - r) / 14)
    chispas.forEach((o, i) => {
      const u = clamp((t - o.sale) / VUELO)
      const s = t > o.sale ? o.s : 0
      // En arco, y luego caen despacio.
      const y = lerp(0.8, o.y, u) + sin(u * PI) * 2 - clamp(t - o.sale - VUELO, 0, 3) * 0.12
      nube.setMatrixAt(i, m.makeScale(s, s, s).setPosition(lerp(-12, o.x, u), y, lerp(o.z * 0.6, o.z, u)))
    })
    nube.instanceMatrix.needsUpdate = true
  }
}
