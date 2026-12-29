/** PROTOTIPO. Lo que cada mapa pone de más en la escena: los túneles de «Suelo hueco» y el foco de «Noche cerrada». */
import * as THREE from 'three'
import { PUESTO } from './geometria'
import { brillo, ico, malla, pon, tinta } from './modelos'
import { T, une, varios } from './piezas'
import { SONIDOS } from './sonido'

const { sin, cos, PI, hypot, random: R } = Math
const TIERRA = ['#7a3a28', '#4a231d', '#a8512f']

export function crearExtras({ scene, J, fx, mat, calma }) {
  // ---------- túneles ----------
  const bocas = J.tuneles.map((u) => {
    const g = new THREE.Group()
    g.position.set(u.x, 0, u.z)
    scene.add(g)
    const grieta = malla(g, une(varios(9, (k) => {
      const a = (k / 9) * PI * 2 + (k % 2) * 0.2
      const l = 1.2 + (k % 3) * 0.55
      return T('#160b0c', [cos(a) * 0.2, 0.2, sin(a) * 0.2], [cos(a + 0.15) * l, 0.2, sin(a + 0.15) * l], 0.1, 0.02, 4)
    })), mat.VC, false)
    const aro = fx.discoPlano(fx.aro, true)
    aro.position.set(u.x, 0.3, u.z)
    aro.material.color.set('#ff3018')
    const abierto = malla(g, une(
      T('#0a0506', [0, 0.05, 0], [0, 0.26, 0], u.r * 1.02, u.r * 0.98, 20), pon(tinta(new THREE.CircleGeometry(u.r, 20).rotateX(-PI / 2), '#0a0506'), 0, 0.27, 0),
      varios(13, (k) => {
        const a = (k / 13) * PI * 2
        return pon(tinta(ico(0.62, 0), TIERRA[k % 3]), cos(a) * u.r * 1.12, 0.22, sin(a) * u.r * 1.12, 1, 1.1, 1, 0, a)
      })), mat.VC)
    const brasa = malla(g, new THREE.RingGeometry(u.r * 0.7, u.r * 0.95, 24).rotateX(-PI / 2), brillo('#c8f04a', 1.6), false)
    brasa.position.y = 0.3
    const tapon = malla(g, une(varios(11, (k) => pon(tinta(ico(0.8, 0), TIERRA[k % 3]),
      cos(k * 2.4) * 0.32 * Math.sqrt(k), 0.12 + (k < 4 ? 0.3 : 0), sin(k * 2.4) * 0.32 * Math.sqrt(k), 1, 0.7, 1, k, k)),
    ), mat.VC)
    return { grieta, aro, abierto, brasa, tapon }
  })

  function pintaTuneles(dt) {
    J.tuneles.forEach((u, i) => {
      const v = bocas[i]
      v.grieta.visible = u.avisa > 0 && !u.abierto
      v.aro.visible = v.grieta.visible || (u.abierto && !u.sellado)
      v.aro.scale.setScalar(v.grieta.visible ? 3.4 - (u.avisa % 0.6) * 2 : 2.6)
      v.aro.material.opacity = v.grieta.visible ? 0.9 : 0.35 + sin(J.S.t * 5) * 0.15
      v.abierto.visible = v.brasa.visible = u.abierto && !u.sellado
      v.tapon.visible = u.sellado
      if (dt > 0 && v.grieta.visible && R() < dt * 26) {
        fx.burst(u.x + (R() - 0.5) * 2.4, 0.3, u.z + (R() - 0.5) * 2.4, 3, TIERRA, 3, { up: 6 })
      }
    })
  }

  // ---------- el foco ----------
  let pintaFoco = () => {}
  if (J.mapa?.foco) {
    const { radio, lampara } = J.mapa.foco
    const luz = new THREE.SpotLight('#ffe9c0', 250, 60, Math.atan(radio / 17), 0.35, 1.5)
    scene.add(luz, luz.target)
    const borde = fx.discoPlano(fx.aro, true)
    borde.visible = true
    borde.material.color.set('#ffd88a')
    borde.material.opacity = 0.35
    borde.scale.setScalar(radio / 0.89)
    // El haz, desde lo alto de la torre.
    const haz = malla(scene, new THREE.CylinderGeometry(0.12, 1, 1, 24, 1, true).translate(0, -0.5, 0),
      new THREE.MeshBasicMaterial({
        color: '#ffe0a0', transparent: true, opacity: 0.045, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      }), false)
    haz.renderOrder = 3
    haz.frustumCulled = false
    const de = new THREE.Vector3(PUESTO.x, PUESTO.y + 2.6, PUESTO.z)
    const abajo = new THREE.Vector3(0, -1, 0)
    const d = new THREE.Vector3()
    // Cada autómata, su lámpara.
    const lamparas = J.bots.map(() => {
      const l = new THREE.PointLight('#ffd8a0', 9, lampara * 2.1, 1.5)
      scene.add(l)
      return l
    })
    const p = { x: J.mando.tiro.x, z: J.mando.tiro.z }
    pintaFoco = () => {
      Object.assign(p, J.mando.tiro)
      const gana = J.S.end && J.S.ganada
      luz.position.set(p.x - 3, 17, p.z + 3)
      luz.target.position.set(p.x, 0, p.z)
      borde.position.set(p.x, 0.3, p.z)
      borde.visible = !J.S.end
      d.set(p.x, 0.2, p.z).sub(de)
      haz.position.copy(de)
      haz.scale.set(radio * 0.8, d.length(), radio * 0.8)
      haz.quaternion.setFromUnitVectors(abajo, d.clone().normalize())
      J.bots.forEach((b, i) => {
        lamparas[i].position.set(b.x, b.y + 3.4, b.z)
        lamparas[i].intensity = b.down ? 2 : gana ? 24 : 9
      })
    }
  }

  return {
    pinta(dt) {
      pintaTuneles(dt)
      pintaFoco()
    },
    cuenta(e) {
      if (e.tipo === 'cruje') SONIDOS.rugido()
      if (e.tipo === 'revienta' || e.tipo === 'sellado') {
        SONIDOS.estallido()
        fx.burst(e.x, 0.4, e.z, 50, TIERRA, 9, { up: 14, s: 1.7, g: 28 })
        for (let i = 0; i < 5; i++) fx.puff(e.x + (R() - 0.5) * 4, 0.5, e.z + (R() - 0.5) * 4, '#8a4a34', 3, 0.9, 0.5)
        fx.wave(e.x, e.z, 7, e.tipo === 'sellado' ? '#7ff0e0' : '#ff3018', 0.6)
      }
      if (e.tipo === 'asoma' && !calma) fx.puff(e.x, 0.4, e.z, '#8a4a34', 1.4, 0.5, 0.4)
    },
  }
}
