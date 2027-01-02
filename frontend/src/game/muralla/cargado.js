/**
 * Cómo se ve el cargado (#990): un bicho de oro encendido, con un aro que late a los pies y un
 * rastro de chispas, que no se parece a ninguna casta ni plaga.
 */
import * as THREE from 'three'
import { animaBicho, cuerpoBicho, visteBicho } from './bichos'
import { SONIDOS } from './sonido'

const { sin, random: R } = Math
const ORO = ['#fff6c0', '#ffd23a', '#ffffff']

export function crearCargado({ scene, J, fx, molde, calma }) {
  const oro = new THREE.MeshStandardMaterial({
    color: '#ffd23a', emissive: '#ffb000', emissiveIntensity: 1.5, roughness: 0.25, flatShading: true,
  })
  const herido = oro.clone()
  herido.emissive.set('#ffffff')
  herido.emissiveIntensity = 2.2
  // `visteBicho` lo necesita para saber cuándo apagar el fuego: aquí no lleva.
  const ropa = { ...molde, normal: oro, herido }
  const v = cuerpoBicho(1, 1, molde)
  v.g.visible = false
  scene.add(v.g)
  const aro = fx.discoPlano(fx.aro, true)
  aro.material.color.set('#ffd23a')
  // La bola de luz que lleva encima: con el resplandor, se ve de lejos.
  const bola = new THREE.Mesh(new THREE.IcosahedronGeometry(0.38, 1),
    new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff2a8').multiplyScalar(3), toneMapped: false }))
  bola.visible = false
  scene.add(bola)

  return {
    pinta(dt) {
      const c = J.cargado
      v.g.visible = aro.visible = bola.visible = !!c
      if (!c) return
      v.g.position.set(c.x, c.y, c.z)
      v.g.rotation.y = -c.dir
      v.g.scale.setScalar(c.d.s)
      visteBicho(v, c.hurt > 0 ? herido : oro, ropa)
      animaBicho(v, c, J.S.t, dt)
      const late = calma ? 0 : sin(J.S.t * 9)
      aro.position.set(c.x, 0.3, c.z)
      aro.scale.setScalar(2.4 + late * 0.35)
      aro.rotation.y = J.S.t * 2
      bola.position.set(c.x, c.y + c.d.s * 3 + late * 0.15, c.z)
      if (dt > 0 && !calma && R() < dt * 30) fx.burst(c.x, c.y + 1.2, c.z, 1, ORO, 2, { glow: 1, life: 0.7 })
    },
    cuenta(e) {
      if (e.tipo === 'cargado') SONIDOS.cargado()
      if (e.tipo !== 'cargadocae') return
      SONIDOS.premio()
      fx.boomLight(e.x, e.z, '#ffd23a', calma ? 60 : 700)
      fx.wave(e.x, e.z, 8, '#ffd23a', 0.7)
      fx.burst(e.x, e.y, e.z, 90, ORO, 11, { glow: 1, life: 0.8 })
    },
  }
}
