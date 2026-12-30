/**
 * El punto débil del gigante y las chispas de su tambaleo. El aro es plano y está a la altura del
 * punto, con el tamaño justo de la zona donde cuenta la bala: apuntando dentro, se acierta. El disco
 * de dentro crece con el daño que lleva; cuando llena el aro, se corta el pisotón.
 */
import * as THREE from 'three'
import { CAMARA } from './geometria'

const { sin, cos, min, max, PI } = Math
const CUANTOS = 4

export function crearDebil(scene) {
  // Por encima de todo, bichos incluidos: es una diana.
  const material = (color, k, opacity = 1) => new THREE.MeshBasicMaterial({
    color: new THREE.Color(color).multiplyScalar(k), transparent: true, opacity, depthTest: false,
    depthWrite: false, fog: false,
  })
  const pieza = (padre, geo, mat, orden) => {
    const m = new THREE.Mesh(geo, mat)
    m.renderOrder = orden
    padre.add(m)
    return m
  }
  const plano = (g) => g.rotateX(-PI / 2)
  const borde = plano(new THREE.RingGeometry(1, 1.22, 40))
  const aro = plano(new THREE.RingGeometry(0.8, 1, 40))
  const disco = plano(new THREE.CircleGeometry(0.8, 32))
  const bola = new THREE.IcosahedronGeometry(0.34, 1)
  const oscuro = material('#06222c', 1, 0.85)
  const claro = material('#59f0ff', 2.2)
  const lleno = material('#59f0ff', 1.1, 0.6)
  const blanco = material('#ffffff', 2.4)

  const dianas = Array.from({ length: CUANTOS }, () => {
    const g = new THREE.Group()
    g.visible = false
    scene.add(g)
    pieza(g, borde, oscuro, 6)
    pieza(g, aro, claro, 7)
    return { g, carga: pieza(g, disco, lleno, 7), bola: pieza(g, bola, blanco, 8) }
  })

  const astro = new THREE.OctahedronGeometry(0.42)
  const amarillo = material('#ffe27a', 2)
  const mareos = Array.from({ length: CUANTOS }, () => {
    const g = new THREE.Group()
    g.visible = false
    scene.add(g)
    const astros = [0, 1, 2].map(() => pieza(g, astro, amarillo, 7))
    return { g, astros }
  })

  let destello = 0
  return {
    /** Se le ha acertado. */
    golpe: () => { destello = 0.12 },
    pinta(J, dt, puntoDebil, { radio, corta }) {
      destello = max(0, destello - dt)
      let d = 0
      let m = 0
      for (const b of J.bugs) {
        if (b.k !== 2 || b.dead || J.S.end) continue
        const p = puntoDebil(b)
        if (p && d < CUANTOS) {
          const o = dianas[d++]
          o.g.visible = true
          o.g.position.set(p.x, p.y, p.z)
          // La zona se mide en el plano de la mira (a 0,7): a esta altura es algo menor.
          o.g.scale.setScalar(radio * ((CAMARA.desde[1] - p.y) / (CAMARA.desde[1] - 0.7)))
          o.carga.scale.setScalar(min(1, (b.picado ?? 0) / corta) || 0.001)
          o.bola.scale.setScalar((destello > 0 ? 1.7 : 1) + sin(J.S.t * 14) * 0.15)
        } else if (b.tambaleo > 0 && m < CUANTOS) {
          const o = mareos[m++]
          o.g.visible = true
          o.g.position.set(b.x, 5.2, b.z)
          o.astros.forEach((a, i) => {
            const g = J.S.t * 6 + (i * PI * 2) / 3
            a.position.set(cos(g) * 1.7, sin(g * 2) * 0.2, sin(g) * 1.7)
            a.rotation.y = g * 2
          })
        }
      }
      for (let i = d; i < CUANTOS; i++) dianas[i].g.visible = false
      for (let i = m; i < CUANTOS; i++) mareos[i].g.visible = false
    },
  }
}
