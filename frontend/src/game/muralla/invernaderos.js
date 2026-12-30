/**
 * La colonia del fondo, «Invernaderos»: cúpulas de cristal con el bosque dentro. Y lo que pasa al
 * cerrar la celda: brota un anillo de luz y salen semillas volando.
 */
import * as THREE from 'three'
import { azar, clamp, lerp } from './geometria'
import { brillo, ico, malla } from './modelos'
import { B, T, une, varios } from './piezas'

const { PI, cos, sin, hypot, sqrt } = Math

// Centro y radio de cada cúpula.
const CUPULAS = [[-18, -3, 3.3], [-24.5, 4, 4], [-17.6, 6.5, 2.6], [-26, -9, 3.4], [-18, -12, 2.7]]

export function dibujaColonia(scene, mat) {
  const R = azar(8)
  const g = []
  // El bosque de fuera.
  for (let i = 0; i < 60; i++) {
    const x = -32 + R() * 18.2
    const z = -24 + R() * 44
    const s = 0.5 + R() * 0.65
    if (CUPULAS.some(([a, b, r]) => hypot(x - a, z - b) < r + 0.8)) continue
    g.push(T('#5a3a28', [x, 0, z], [x, 0.9 * s, z], 0.13, 0.09, 5),
      ...varios(3, (k) => B(['#3f8040', '#5a9c46', '#7fb84e'][k], 0.62 * s * (1 - k * 0.2),
        x + (R() - 0.5) * 0.5, (1 + k * 0.42) * s, z + (R() - 0.5) * 0.4, 1, 1, 1, 1)))
  }
  dibujaCupulas(scene, mat, CUPULAS, g)
}

/**
 * Las cúpulas: base, árboles de dentro, armadura y cristal. `cupulas`, `[x, z, radio]` de cada una;
 * `g`, lo opaco que ya haya, para pintarlo todo de una vez.
 */
export function dibujaCupulas(scene, mat, cupulas, g = []) {
  const cristales = []
  for (const [x, z, r] of cupulas) {
    g.push(T('#d8d2c8', [x, 0, z], [x, 0.6, z], r * 1.14, r * 1.08, 24),
      T('#5a9c46', [x, 0.58, z], [x, 0.66, z], r * 0.98, r * 0.98, 24),
      T('#c65f35', [x, r * 0.98, z], [x, r * 1.06 + 0.2, z], 0.4, 0.3, 8))
    // Los árboles de dentro.
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4
      const d = r * 0.24 * sqrt(i)
      const px = x + cos(a) * d
      const pz = z + sin(a) * d
      g.push(T('#5a3a28', [px, 0.6, pz], [px, 1.2, pz], 0.1, 0.07, 5),
        B(['#3f8040', '#7fb84e', '#d9833a'][i % 3], r * 0.2, px, 1.4 + (r - d) * 0.22, pz, 1, 1.1, 1, 1))
    }
    // La armadura: las aristas de la media esfera.
    const forma = new THREE.IcosahedronGeometry(r, 2)
    const aristas = new THREE.EdgesGeometry(forma, 1)
    const v = aristas.attributes.position
    const punto = (i) => [x + v.getX(i), 0.6 + v.getY(i) * 0.92, z + v.getZ(i)]
    for (let i = 0; i < v.count; i += 2) {
      if (v.getY(i) < -0.05 || v.getY(i + 1) < -0.05) continue
      g.push(T('#f4ede0', punto(i), punto(i + 1), 0.045, 0.045, 4))
    }
    forma.dispose()
    aristas.dispose()
    cristales.push(new THREE.SphereGeometry(r * 0.985, 20, 10, 0, PI * 2, 0, PI / 2)
      .scale(1, 0.92, 1).translate(x, 0.6, z))
  }
  malla(scene, une(g), mat.VC)
  malla(scene, une(cristales), new THREE.MeshStandardMaterial({
    color: '#bff0ea', transparent: true, opacity: 0.2, roughness: 0.05, metalness: 0.2,
    depthWrite: false,
  }), false)
}

/** Las semillas que salen volando. */
const SEMILLAS = 150
/** Lo que tarda cada una en llegar a su sitio. */
const VUELO = 1.4

/**
 * El cierre: devuelve `avanza(t)`, con los segundos desde que se ha ganado. Todo cabe en lo que ya
 * dura el final antes de volver al mapa.
 */
export function crearCierre(scene) {
  const aro = malla(scene, new THREE.RingGeometry(0.93, 1, 64).rotateX(-PI / 2),
    new THREE.MeshBasicMaterial({
      color: '#d8ff9a', transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    }), false)
  aro.position.set(-12, 0.5, 0)
  aro.visible = false
  const R = azar(3)
  const semillas = varios(SEMILLAS, () => {
    const x = -11 + R() * 21
    const z = -10 + R() * 19
    // Salen al paso del anillo, desde la muralla de la colonia.
    return { x, z, y: 0.6 + R() * 6, s: 0.06 + R() * 0.09, sale: hypot(x + 12, z) / 18 }
  })
  const nube = new THREE.InstancedMesh(ico(1, 0), brillo('#e6ff8a', 2.2), SEMILLAS)
  nube.visible = false
  nube.frustumCulled = false
  scene.add(nube)
  const m = new THREE.Matrix4()
  return (t) => {
    aro.visible = nube.visible = true
    const r = t * 9 + 0.1
    aro.scale.setScalar(r)
    aro.material.opacity = 0.9 * clamp((34 - r) / 14)
    semillas.forEach((o, i) => {
      const u = clamp((t - o.sale) / VUELO)
      const s = t > o.sale ? o.s : 0
      // En arco, y luego caen despacio.
      const y = lerp(0.8, o.y, u) + sin(u * PI) * 2 - clamp(t - o.sale - VUELO, 0, 3) * 0.12
      nube.setMatrixAt(i, m.makeScale(s, s, s).setPosition(lerp(-12, o.x, u), y, lerp(o.z * 0.6, o.z, u)))
    })
    nube.instanceMatrix.needsUpdate = true
  }
}
