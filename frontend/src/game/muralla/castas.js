/** Lo que las castas de las plagas ponen de más en la escena: sombra, saco, boca y ácido. */
import * as THREE from 'three'
import { brillo } from './modelos'
import { SONIDOS } from './sonido'

const { sin, PI, random: R } = Math
const ACIDO = ['#d6ff3a', '#8fd01a', '#f4ffb0']

export function crearCastas({ scene, J, fx, calma }) {
  // ---------- el ácido ----------
  const gota = new THREE.SphereGeometry(0.42, 8, 6)
  const verde = brillo('#d6ff3a', 2.6)
  const gotas = new Map()

  // La sombra de los que vuelan: sin ella no se sabe a qué altura van.
  const sombra = new THREE.Mesh(new THREE.CircleGeometry(1.1, 12).rotateX(-PI / 2),
    new THREE.MeshBasicMaterial({ color: '#1a0a08', transparent: true, opacity: 0.42, depthWrite: false }))

  const marcaEscupidor = new THREE.Mesh(new THREE.RingGeometry(2.2, 2.9, 24).rotateX(-PI / 2).translate(0, 0.15, 0),
    new THREE.MeshBasicMaterial({ color: '#d070ff', transparent: true, opacity: 0.5, depthWrite: false, fog: false }))

  return {
    /** Lo propio de cada casta, después de animarla. */
    bicho(v, b) {
      if (b.tipo === 'alado') {
        if (!v.sombra) {
          v.sombra = sombra.clone()
          v.g.add(v.sombra)
        }
        v.sombra.position.y = (0.12 - b.y) / v.g.scale.y
      } else if (b.tipo === 'reventon' && v.fuego) {
        const h = b.hincha ?? 0
        v.fuego.scale.setScalar(1 + h * 0.7 + sin(J.S.t * 6 + b.ph) * 0.06)
        v.fuego.material.emissiveIntensity = 0.4 + h * 6 + sin(J.S.t * 6 + b.ph) * 0.12
      } else if (b.tipo === 'escupidor' && v.fuego) {
        if (!v.marca) {
          v.marca = marcaEscupidor.clone()
          v.marca.material = marcaEscupidor.material.clone()
          v.g.add(v.marca)
        }
        v.marca.visible = b.carga !== undefined && !b.run
        v.marca.material.opacity = 0.35 + (b.carga ?? 0) * 0.6
        v.fuego.scale.setScalar(0.6 + (b.carga ?? 0) * 2.2)
        v.fuego.material.emissiveIntensity = 1 + (b.carga ?? 0) * 8
      }
    },
    pinta(dt) {
      const hay = new Set()
      for (const o of J.globos) {
        hay.add(o.uid)
        let m = gotas.get(o.uid)
        if (!m) {
          m = new THREE.Mesh(gota, verde)
          scene.add(m)
          gotas.set(o.uid, m)
        }
        m.position.set(o.x, o.y, o.z)
        if (dt > 0 && !calma && R() < dt * 30) fx.burst(o.x, o.y, o.z, 1, ACIDO, 1, { gota: true, life: 0.4 })
      }
      for (const [uid, m] of gotas) {
        if (hay.has(uid)) continue
        scene.remove(m)
        gotas.delete(uid)
      }
    },
    cuenta(e) {
      switch (e.tipo) {
        case 'reventon':
          SONIDOS.estallido()
          fx.wave(e.x, e.z, e.r, '#b8f02a', 0.5)
          fx.boomLight(e.x, e.z, '#b8f02a', calma ? 40 : 260)
          fx.burst(e.x, 1, e.z, 46, ACIDO, 11, { gota: true, up: 10, life: 0.9, s: 1.5, g: 24 })
          fx.puff(e.x, 1, e.z, '#b8f02a', 3.2, 0.5, 0.35)
          break
        case 'escupe':
          SONIDOS.aplasta()
          fx.burst(e.x, 2, e.z, 6, ACIDO, 4, { gota: true, up: 5, life: 0.4 })
          break
        case 'acido':
          SONIDOS.romper()
          fx.burst(e.x, e.y + 1, e.z, 22, ACIDO, 7, { gota: true, up: 6, life: 0.7, s: 1.2 })
          fx.puff(e.x, e.y + 1.2, e.z, '#d6ff3a', 1.8, 0.6, 0.4)
          break
        default:
      }
    },
  }
}
