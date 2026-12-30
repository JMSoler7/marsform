/**
 * El dibujo del saqueo. Lo común con la incursión está en `../incursion/escenario.js`: aquí, las
 * vetas, las monedas sueltas y la nave.
 */
import * as THREE from 'three'
import { brillo, ico, malla, pon, tinta } from '../muralla/modelos'
import { C, luces, T, une, varios } from '../muralla/piezas'
import { crearEscenario } from '../incursion/escenario'
import { NAVE } from './simulacion'

const { PI, cos, sin, min, max, abs, hypot } = Math
const BANDAS = ['#a9582f', '#8a4229', '#c0693c', '#7a3524', '#b5623a', '#6b2f24']
// El color de las vetas según lo que dan (cristal y luz) y, con material, el de las paredes.
const VETA = {
  monedas: ['#ffd45a', '#ff9a10'],
  hielo: ['#cdf1ff', '#4fb8e8'],
  metales: ['#e58a5a', '#d8401a'],
  minerales: ['#b9f2a0', '#4fae3a'],
}
const TENIDAS = { hielo: ['#a9dcea', 0.75], metales: ['#e0a63a', 0.6], minerales: ['#8fbf6a', 0.55] }

export function crearEscena(lienzo, J) {
  const campo = J.canon
  const E = crearEscenario(lienzo, J)
  const { scene, mat, fx, rr, disco, polvo } = E
  const lados = [-campo.radio, campo.radio]
  const [cv, ev] = VETA[J.recurso] ?? VETA.monedas

  E.suelo({
    xs: lados,
    zs: lados,
    tenida: TENIDAS[J.recurso],
    sombra: (x, z) => min(0.6, max(0, hypot(x, z) - 14) / 50),
  })
  if (J.recurso !== 'monedas') E.cristales(cv, ev, 0.6, 0.2)

  // Donde baja la nave, solo cuando viene.
  const baliza = disco('#7df0ff', NAVE.cerca / 0.89)

  // Las vetas: un macizo de cristal, que se queda en piedra al vaciarse.
  const vetas = J.vetas.map(({ x, z, i }) => {
    const llena = new THREE.Group()
    const seca = new THREE.Group()
    scene.add(llena, seca)
    const puntas = varios(9 + i, (k) => {
      const a = (k / (9 + i)) * PI * 2 + rr(-0.2, 0.2)
      const q = k % 3 ? rr(0.7, 1.3) : rr(0, 0.5)
      const alto = (k % 3 ? rr(1, 1.8) : rr(2.2, 3)) * (1 + i * 0.09)
      return [x + cos(a) * q, z + sin(a) * q, a, alto]
    }).filter((o) => o.length === 4)
    // Con el origen en la veta, para que los cristales encojan hacia su centro mientras se pica.
    const cristal = malla(llena, une(puntas.map(([px, pz, a, h]) => T('#fff', [px, 0, pz],
      [px + cos(a) * h * 0.35, h, pz + sin(a) * h * 0.35], 0.42, 0.04, 6))).translate(-x, 0, -z),
    new THREE.MeshStandardMaterial({
      color: cv, emissive: ev, emissiveIntensity: 0.8, roughness: 0.2, metalness: 0.2, flatShading: true,
    }))
    cristal.position.set(x, 0, z)
    const base = () => une(varios(11, (k) => pon(tinta(ico(rr(0.4, 0.75), 0), BANDAS[k % 6]),
      x + cos(k * 0.57) * 1.7, 0.15, z + sin(k * 0.57) * 1.7, 1, 0.7, 1, rr(0, 3), rr(0, 3))))
    malla(llena, base(), mat.VC)
    malla(seca, base(), mat.VC)
    malla(seca, une(puntas.map(([px, pz, a]) => T('#4a3a3c', [px, 0, pz],
      [px + cos(a) * 0.2, 0.45, pz + sin(a) * 0.2], 0.42, 0.3, 6))), mat.VC)
    const aro = disco(ev, 3.6 / 0.89)
    aro.position.set(x, 0.25, z)
    return { llena, seca, aro, cristal }
  })

  const nave = new THREE.Group()
  scene.add(nave)
  malla(nave, une(
    C('#cfd6dc', 4.4, 1.3, 2.2, -0.2, 1.7, 0), C('#e8edf0', 1.5, 1, 1.8, 2.6, 1.55, 0),
    C('#aeb7be', 0.9, 0.7, 1.4, 3.6, 1.45, 0), C('#e0a33a', 4.45, 0.22, 2.25, -0.2, 2, 0),
    C('#5a636c', 2.6, 0.5, 1.2, -0.6, 2.5, 0), C('#aeb7be', 1.3, 0.25, 6.2, -0.8, 2.1, 0),
    C('#e0a33a', 0.35, 0.28, 6.25, -0.2, 2.1, 0),
    varios(2, (k) => T('#5a636c', [-2, 1.7, k ? 3 : -3], [0.7, 1.7, k ? 3 : -3], 0.55, 0.45, 10)),
    varios(2, (k) => C('#cfd6dc', 1.1, 1.3, 0.18, -2.1, 2.9, k ? 0.8 : -0.8)),
    varios(4, (k) => C('#3a4148', 0.2, 1.1, 0.2, k < 2 ? 1.6 : -1.7, 0.5, k % 2 ? 1 : -1)),
  ), mat.VC)
  malla(nave, luces(C('#fff', 0.8, 0.35, 1.3, 3.1, 2.05, 0)), brillo('#7df0ff', 2.4), false)
  const fuegos = malla(nave, une(varios(2, (k) => T('#fff', [-0.8, 1.4, k ? 3 : -3],
    [-0.8, -0.1, k ? 3 : -3], 0.45, 0.05, 8))), brillo('#7dd8ff', 3.5), false)
  const luzNave = new THREE.PointLight('#8fe0ff', 0, 26, 1.4)
  scene.add(luzNave)
  nave.visible = false
  // Desde que despega contigo dentro, lo que lleva subiendo.
  let sube = null

  // Las monedas sueltas.
  const TOPE_M = 260
  const sueltas = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.3),
    new THREE.MeshStandardMaterial({
      color: '#ffd45a', emissive: '#ff9a10', emissiveIntensity: 1.1, roughness: 0.3, flatShading: true,
    }), TOPE_M)
  sueltas.frustumCulled = false
  sueltas.count = 0
  scene.add(sueltas)
  const O = new THREE.Object3D()

  const propios = {
    trozo({ x, z }) { fx.burst(x, 1.6, z, 7, [cv, ev, '#ffffff'], 7, { glow: 1, up: 6, life: 0.6 }) },
    vacia({ x, z }) {
      fx.wave(x, z, 6, cv, 0.6)
      fx.burst(x, 1.2, z, 40, [cv, ev, '#ffffff'], 11, { glow: 1, up: 8, life: 0.8 })
    },
    moneda({ x, z }) { fx.burst(x, 1, z, 2, ['#ffd45a'], 3, { glow: 1, life: 0.25, s: 0.6 }) },
    llama({ x, z }) { fx.wave(x, z, 9, '#7df0ff', 0.8) },
    aterriza({ x, z }) {
      fx.wave(x, z, 8, '#d8a080', 0.7)
      polvo(x, z, 14, 4, '#c98a62', 3, 1.2, 0.6)
    },
    fin({ ganada }) {
      if (!ganada) return
      sube = 0.001
      E.sinAutomatas = true
    },
  }

  function pinta(dt, real) {
    E.pinta(dt, real, propios, () => {
      const { S } = J
      J.vetas.forEach((q, i) => {
        const v = vetas[i]
        v.llena.visible = !q.vacia
        v.seca.visible = q.vacia
        const ancho = 1 - q.pica * 0.65
        v.cristal.scale.set(ancho, 1 - q.pica * 0.75, ancho)
        v.aro.visible = !q.vacia
        v.aro.rotation.y = S.t * 0.5
        // La que se pica: aro cian y opaco. Sumando luz al suelo claro no se distinguía de los demás.
        const aqui = S.picando === q
        v.aro.material.blending = aqui ? THREE.NormalBlending : THREE.AdditiveBlending
        v.aro.material.color.set(aqui ? '#3ff0ff' : ev)
        v.aro.material.opacity = aqui ? 0.85 : 0.45
      })
      const n = S.nave
      baliza.visible = !!n
      if (n) baliza.position.set(n.x, 0.25, n.z)
      baliza.rotation.y = -S.t * 2
      nave.visible = !!n && (n.falta < 3 || sube !== null)
      if (nave.visible) {
        if (sube !== null) sube += dt
        const alto = sube !== null ? 0.2 + sube * sube * 9 : 0.2 + max(0, n.falta) ** 2 * 2.6
        nave.position.set(n.x + (sube ?? 0) ** 2 * 4, alto, n.z)
        fuegos.visible = alto > 0.3 || S.t % 0.2 > 0.1
        if (dt > 0 && alto < 9 && alto > 0.25 && Math.random() < dt * 30) {
          polvo(n.x, n.z, 1, 3.5, '#c98a62', 2.4, 0.8, 0.5)
        }
      }
      luzNave.intensity = nave.visible ? 60 : 0
      luzNave.position.set(nave.position.x, nave.position.y + 1, nave.position.z)
      sueltas.count = min(TOPE_M, J.sueltas.length)
      for (let i = 0; i < sueltas.count; i++) {
        const o = J.sueltas[i]
        O.position.set(o.x, 0.55 + abs(sin(o.t * 4)) * 0.25 + max(0, 0.3 - o.t) * 4, o.z)
        O.rotation.set(0, o.t * 4, 0)
        O.scale.setScalar(min(2, 0.8 + o.v / 30))
        O.updateMatrix()
        sueltas.setMatrixAt(i, O.matrix)
      }
      sueltas.instanceMatrix.needsUpdate = true
    })
  }

  return { pinta, mide: E.mide, apunta: E.apunta, cierra: E.cierra }
}
