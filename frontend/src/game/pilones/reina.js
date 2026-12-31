/**
 * El cuerpo de la reina de la guarida: un abdomen lleno de sacos de huevos, la coraza, la cabeza
 * con mandíbulas y corona de púas, seis patas y dos guadañas. Mira a +x, como los bichos.
 */
import * as THREE from 'three'
import { brillo, cil, ico, M, malla, pon, tinta } from '../muralla/modelos'
import { une, varios } from '../muralla/piezas'

const { sin, cos, min, PI } = Math
const PIEL = '#3b1220'
const OSCURO = '#1c080f'
const COSTRA = '#6e2430'
const HUESO = '#e8d3a8'

export function creaReina(scene) {
  const g = new THREE.Group()
  g.visible = false
  scene.add(g)
  const chapa = M('#fff', { vertexColors: true, roughness: 0.55, metalness: 0.15 })
  const huevos = brillo('#9be11d', 1.1)
  const ojos = brillo('#ff5a1f', 2.4)
  const cuerpo = new THREE.Group()
  g.add(cuerpo)

  // El abdomen, a la cola: anillos cada vez más pequeños, con púas en el lomo.
  const anillos = [[-3.2, 3, 2.5], [-5.6, 2.8, 2.2], [-7.6, 2.4, 1.7], [-9.2, 1.9, 1.1]]
  malla(cuerpo, une(
    anillos.map(([x, y, r], i) => pon(tinta(ico(r, 1), i % 2 ? COSTRA : PIEL), x, y, 0, 1.1, 0.85, 1)),
    anillos.map(([x, y, r]) => pon(tinta(cil(0, 0.34, 2, 6), HUESO), x, y + r * 0.95, 0, 1, 1, 1, 0, 0.5)),
    // La coraza del pecho.
    pon(tinta(ico(2, 1), PIEL), -0.3, 3.3, 0, 1.25, 0.95, 1.05),
    pon(tinta(ico(1.5, 0), COSTRA), -0.5, 4.3, 0, 1.3, 0.7, 1.1),
    varios(4, (i) => pon(tinta(cil(0, 0.3, 1.6, 6), HUESO), -1.6 + i * 0.7, 4.9, 0, 1, 1, 1, 0, 0.4)),
  ), chapa)
  // Los sacos de huevos, a los costados.
  malla(cuerpo, une(varios(12, (i) => {
    const [x, y, r] = anillos[i % 3]
    const lado = i % 2 ? 1 : -1
    return tinta(pon(ico(0.42 + (i % 3) * 0.14, 1), x + ((i % 4) - 1.5) * 0.5, y - 0.5 + (i % 3) * 0.45, lado * r * 0.86), '#fff')
  })), huevos, false)

  // La cabeza.
  const cabeza = new THREE.Group()
  cabeza.position.set(2.2, 3.4, 0)
  cuerpo.add(cabeza)
  malla(cabeza, une(
    pon(tinta(ico(1.25, 1), OSCURO), 0.3, 0, 0, 1.2, 0.9, 1),
    // La corona.
    varios(7, (i) => {
      const a = (i - 3) * 0.42
      return pon(tinta(cil(0, 0.22, 2.1 - Math.abs(i - 3) * 0.22, 5), HUESO), -0.2, 1.35 * cos(a), 1.5 * sin(a), 1, 1, 1, a, 0, 0.45)
    }),
  ), chapa)
  malla(cabeza, une(varios(6, (i) => tinta(pon(ico(0.16, 0), 1.6 - (i > 3 ? 0.25 : 0), 0.15 + (i > 3 ? 0.35 : 0), (i % 2 ? 1 : -1) * (0.3 + (i > 1 ? 0.3 : 0))), '#fff'))), ojos, false)
  const mandibulas = [-1, 1].map((lado) => {
    const m = new THREE.Group()
    m.position.set(1.1, -0.4, lado * 0.7)
    cabeza.add(m)
    malla(m, une(
      pon(tinta(cil(0.2, 0.34, 1.6, 6), OSCURO), 0.7, 0, lado * 0.25, 1, 1, 1, lado * 0.35, 0, -PI / 2),
      pon(tinta(cil(0, 0.22, 1.5, 6), HUESO), 1.8, -0.1, lado * 0.15, 1, 1, 1, -lado * 0.6, 0, -PI / 2),
    ), chapa)
    return m
  })

  // Las patas: muslo hacia arriba y hacia fuera, caña hasta el suelo.
  const patas = [-1, 1].flatMap((lado) => [1, -1.2, -3.6].map((x, i) => {
    const p = new THREE.Group()
    p.position.set(x, 3, lado * 1.4)
    g.add(p)
    malla(p, une(
      pon(tinta(cil(0.3, 0.42, 3, 6), PIEL), 0, 0.8, lado * 1.3, 1, 1, 1, lado * 0.95, 0),
      pon(tinta(ico(0.46, 0), COSTRA), 0, 1.6, lado * 2.5),
      pon(tinta(cil(0.3, 0.06, 4.9, 6), OSCURO), 0, -0.7, lado * 3.2, 1, 1, 1, -lado * 0.3, 0),
    ), chapa)
    return { p, fase: (i + (lado > 0 ? 0 : 1)) % 2 }
  }))
  // Las guadañas, delante: las levanta para avisar.
  const guadanas = [-1, 1].map((lado) => {
    const p = new THREE.Group()
    p.position.set(1.2, 3.4, lado * 1.5)
    g.add(p)
    malla(p, une(
      pon(tinta(cil(0.28, 0.4, 2.6, 6), PIEL), 1, 0.7, lado * 0.6, 1, 1, 1, lado * 0.35, 0, -0.9),
      pon(tinta(cil(0, 0.34, 3.6, 5), HUESO), 3, 0, lado * 1.1, 1, 0.9, 0.45, 0, 0, -2.3),
    ), chapa)
    return p
  })

  let caida = 0
  let paso = 0
  return {
    /** `b` es la reina de las reglas, o `null` si aún no ha salido. */
    pinta(b, dt, t) {
      g.visible = !!b
      if (!b) return
      if (!b.dead) {
        g.position.set(b.x, 0, b.z)
        g.rotation.y = -b.a
        caida = 0
      } else caida = min(1, caida + dt * 0.7)
      // Muerta, se derrumba de lado.
      g.rotation.x = caida * 0.5
      g.position.y = -caida * 1.8
      paso += dt * (b.carga > 0 ? 16 : b.run ? 7 : 0)
      const amaga = b.stun > 0 && !b.dead ? 1 : 0
      for (const { p, fase } of patas) {
        const s = sin(paso + fase * PI)
        p.rotation.y = b.dead ? 0 : s * 0.22
        p.position.y = 3 + (b.dead ? 0 : Math.max(0, s) * 0.35)
      }
      guadanas.forEach((p, i) => { p.rotation.z = amaga ? 0.9 : b.wind > 0 ? 0.6 : sin(t * 2 + i) * 0.08 })
      mandibulas.forEach((m, i) => { m.rotation.y = (i ? -1 : 1) * (0.1 + (sin(t * 6) + 1) * 0.12) })
      cuerpo.position.y = b.dead ? 0 : sin(t * 2.2) * 0.14
      huevos.emissiveIntensity = b.dead ? 0.15 : 0.9 + sin(t * 4) * 0.5
      // Encaja el golpe con un destello.
      chapa.emissive.set(b.fz > 0 ? '#3aa0ff' : '#ff5030')
      chapa.emissiveIntensity = b.fz > 0 ? 0.5 : b.golpe > 0 ? 0.12 : 0
      ojos.emissiveIntensity = b.dead ? 0 : 2.4
    },
  }
}
