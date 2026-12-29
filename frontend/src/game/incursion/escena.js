/**
 * El dibujo de la incursión. Lo común con el saqueo está en `./escenario.js`: aquí solo está lo
 * propio, el cañón, el nido, los túneles y la pista de la zona (hielo, vetas o huellas).
 */
import * as THREE from 'three'
import { brillo, ico, malla, pon, tinta } from '../muralla/modelos'
import { B, C, luces, T, une, varios } from '../muralla/piezas'
import { crearAnillo } from './anillo'
import { crearEscenario } from './escenario'
import { CARGA } from './simulacion'

const { PI, cos, sin, min, max, hypot, floor } = Math
const BANDAS = ['#a9582f', '#8a4229', '#c0693c', '#7a3524', '#b5623a', '#6b2f24']
// Con hielo o con vetas, las paredes cambian de color en una de cada dos franjas.
const TENIDAS = { hielo: ['#a9dcea', 0.75], deposito: ['#e0a63a', 0.6] }

export function crearEscena(lienzo, J) {
  const canon = J.canon
  // Los túneles abiertos llevan la misma barra que el gigante.
  const bocas = J.tuneles.map((u) => ({
    uid: `tunel-${u.i}`, barra: true, x: u.x, z: u.z, d: { s: 1 }, hp0: u.max,
    get hp() { return u.hp },
    get dead() { return u.sellado },
    get estallidos() { return u.estallidos },
  }))
  // Aquí el gigante está metido en faena cuando despierta; el túnel, cuando lo tienes cerca.
  const entrado = (b) => (b.barra ? hypot(b.x - J.yo.x, b.z - J.yo.z) < 18 : !b.dormido)
  const E = crearEscenario(lienzo, J, { entrado, bocas })
  const { scene, mat, fx, rr, R, calma, disco, estallido, polvo } = E
  const xs = canon.nodos.map((n) => n[0])
  const zs = canon.nodos.map((n) => n[1])

  E.suelo({
    xs,
    zs,
    tenida: TENIDAS[J.pista],
    sombra: (x, z) => max(0, 1 - hypot(x - canon.nido[0], z - canon.nido[1]) / 24),
  })
  function pintaPista() {
    if (J.pista === 'hielo' || J.pista === 'deposito') {
      const hielo = J.pista === 'hielo'
      E.cristales(hielo ? '#cdf1ff' : '#ffc24a', hielo ? '#4fb8e8' : '#ff9a10', hielo ? 0.55 : 0.75,
        hielo ? 0.1 : 0.5)
    } else if (J.pista === 'gigante') {
      // Huellas de tres dedos, del nido hacia la salida, a un lado y a otro.
      const huellas = []
      const ruta = canon.camino.map((i) => canon.nodos[i])
      let paso = 0
      for (let i = 1; i < ruta.length; i++) {
        const [ax, az] = ruta[i - 1]
        const [bx, bz] = ruta[i]
        const largo = hypot(bx - ax, bz - az)
        const g = Math.atan2(az - bz, ax - bx)
        for (let q = 3; q < largo; q += 5.5) {
          const lado = paso++ % 2 ? 1.4 : -1.4
          const x = ax + ((bx - ax) * q) / largo - sin(g) * lado
          const z = az + ((bz - az) * q) / largo + cos(g) * lado
          const pieza = (d, giro, r, estira) => pon(
            new THREE.CircleGeometry(r, 10).rotateX(-PI / 2),
            x + cos(g + giro) * d, 0.2, z + sin(g + giro) * d, estira, 1, 1, 0, -(g + giro))
          huellas.push(pieza(0, 0, 0.95, 1.15))
          for (const giro of [-0.7, 0, 0.7]) huellas.push(pieza(1.6, giro, 0.34, 2))
        }
      }
      malla(scene, une(huellas),
        new THREE.MeshBasicMaterial({ color: '#2a0f14', transparent: true, opacity: 0.75 }), false)
    }
  }

  pintaPista()
  // La salida: el portón y una baliza.
  malla(scene, une(C('#8f959e', 0.8, 5, 1.2, -5.5, 2.5, -5), C('#8f959e', 0.8, 5, 1.2, -5.5, 2.5, 5),
    C('#6c727b', 1, 1, 11, -5.5, 5.2, 0), C('#e0a33a', 1.06, 0.35, 11.05, -5.5, 4.75, 0)), mat.METAL)
  malla(scene, luces(C('#fff', 0.2, 0.3, 8.6, -4.95, 5.2, 0)), brillo('#7df0ff', 2.6), false)
  const baliza = disco('#7df0ff', 6)
  baliza.position.set(canon.salida[0], 0.25, canon.salida[1])

  // El nido: el núcleo, los huevos y las costillas. Todo bajo: hay que quedarse justo aquí.
  const [nx, nz] = canon.nido
  const costillas = varios(9, (i) => {
    const a = (i / 9) * PI * 2
    const en = (r, y) => [nx + cos(a) * r, y, nz + sin(a) * r]
    return i === 4 || i === 5 ? [] : [
      T('#3a1c30', en(4.2, 0), en(3.7, 1.6), 0.42, 0.3, 6),
      T('#4a2440', en(3.7, 1.6), en(2.4, 2.4), 0.3, 0.05, 6),
    ]
  })
  const huevos = varios(34, () => {
    const a = rr(0, 6.3)
    const q = rr(6.5, 9.5)
    return B(['#c98a5a', '#a86a48', '#d9a06a'][floor(R() * 3)], rr(0.4, 0.75), nx + cos(a) * q, 0.4,
      nz + sin(a) * q, 0.85, 1.25, 0.85, 1)
  })
  // Con material propio: desde la carga se vuelven translúcidos, para que no tapen a nadie.
  const restos = mat.METAL.clone()
  malla(scene, une(costillas, huevos), restos)
  const nucleo = malla(scene, ico(1.7, 2), new THREE.MeshStandardMaterial({
    color: '#4a1a2c', emissive: '#c8f04a', emissiveIntensity: 0.3, roughness: 0.25, flatShading: true,
  }))
  nucleo.position.set(nx, 0.6, nz)
  const luzNido = new THREE.PointLight('#c8f04a', 16, 18, 1.5)
  luzNido.position.set(nx, 3, nz)
  scene.add(luzNido)
  /** De 0 (macizo) a 1 (translúcido). */
  let velo = 0
  function vela(sube, dt) {
    velo = max(0, min(1, velo + (sube ? dt : -dt) * 3))
    for (const [m, hasta] of [[restos, 0.35], [nucleo.material, 0.3]]) {
      const ve = velo > 0
      if (m.transparent !== ve) {
        m.transparent = ve
        m.depthWrite = !ve
        m.needsUpdate = true
      }
      m.opacity = 1 - velo * (1 - hasta)
    }
  }
  const anillo = crearAnillo(lienzo, scene, { x: nx, z: nz, radio: CARGA.cerca, calma })
  const bomba = new THREE.Group()
  bomba.position.set(nx - 3.1, 0, nz + 1.2)
  scene.add(bomba)
  malla(bomba, une(C('#d9a13a', 1.2, 0.8, 0.9, 0, 0.45, 0), C('#23252a', 1.25, 0.2, 0.95, 0, 0.45, 0),
    T('#4b4e57', [0.3, 0.8, 0], [0.3, 1.6, 0], 0.05, 0.03, 6)), mat.METAL)
  const piloto = malla(bomba, new THREE.SphereGeometry(0.16, 10, 8), brillo('#ff3018', 4), false)
  piloto.position.set(0.3, 1.65, 0)
  malla(scene, une(canon.grietas.map(([x, z]) => [
    T('#160b0c', [x, 0, z], [x, 0.18, z], 2.4, 2.2, 16),
    varios(12, (k) => {
      const a = (k / 12) * PI * 2
      return pon(tinta(ico(0.7, 0), ['#4a2440', '#6b2f24'][k % 2]), x + cos(a) * 2.5, 0.2,
        z + sin(a) * 2.5, 1, 0.9, 1, 0, a)
    }),
  ])), mat.VC)

  // Los túneles: abiertos y sellados.
  const tuneles = J.tuneles.map(({ x, z }) => {
    const abierto = new THREE.Group()
    const cerrado = new THREE.Group()
    scene.add(abierto, cerrado)
    malla(abierto, une(
      T('#160b0c', [x, 0.05, z], [x, 0.3, z], 1.7, 1.6, 16),
      varios(13, (k) => {
        const a = (k / 13) * PI * 2
        return pon(tinta(ico(0.68, 0), BANDAS[k % 3]), x + cos(a) * 1.95, 0.25, z + sin(a) * 1.95,
          1, 1.2, 1, 0, a)
      }),
      varios(5, (k) => T('#33292a', [x + cos(k * 1.3) * 1.5, 0.2, z + sin(k * 1.3) * 1.5],
        [x + cos(k * 1.3), 2.2, z + sin(k * 1.3)], 0.17, 0.02, 5))), mat.VC)
    const luz = malla(abierto, new THREE.CircleGeometry(1.2, 24).rotateX(-PI / 2),
      brillo('#ff5a1e', 0.9), false)
    luz.position.set(x, 0.33, z)
    malla(cerrado, une(varios(16, () => {
      const a = rr(0, 6.3)
      const q = rr(0, 2)
      return pon(tinta(ico(rr(0.5, 1), 0), ['#6b3a28', '#4a2a22', '#8a4229'][floor(R() * 3)]),
        x + cos(a) * q, 0.3, z + sin(a) * q, 1, 0.8, 1, rr(0, 3), rr(0, 3))
    })), mat.VC)
    return { abierto, cerrado, luz }
  })
  // El recambio del desvío.
  let recambio = null
  if (canon.desvio) {
    recambio = new THREE.Group()
    recambio.position.set(canon.desvio[0], 0, canon.desvio[1])
    scene.add(recambio)
    malla(recambio, une(C('#4f7f86', 1.6, 1, 1.1, 0, 0.6, 0), C('#d9a13a', 1.65, 0.22, 1.15, 0, 0.65, 0),
      C('#e8e1d4', 0.6, 0.6, 0.6, 0.1, 1.4, 0)), mat.METAL)
    malla(recambio, luces(C('#fff', 0.14, 0.5, 0.62, 0.1, 1.4, 0), C('#fff', 0.5, 0.14, 0.62, 0.1, 1.4, 0)),
      brillo('#6ff0b4', 2.5), false)
  }

  // La cadena de explosiones del final: lo que lleva y cuándo fue la última.
  let final = 0
  let ultimo = 0
  const propios = {
    sellado({ x, z }) { polvo(x, z, 10, 2.5, '#a06a4a', 3, 1.4, 0.7) },
    // Una emboscada no es un túnel: el suelo se raja, salta a pedazos y la grieta se queda.
    brota({ x, z }) {
      // Una raja larga y quebrada, con sus ramales: ni redonda ni con borde de piedras.
      const eje = rr(0, PI)
      const raja = (desde, rumbo, tramos, ancho) => {
        let [px, pz] = desde
        return varios(tramos, (k) => {
          const [qx, qz] = [px, pz]
          const a = rumbo + (k % 2 ? 0.55 : -0.55) + rr(-0.2, 0.2)
          px += cos(a) * rr(1, 1.5)
          pz += sin(a) * rr(1, 1.5)
          const g = ancho * (1 - k / tramos)
          return T('#160b0c', [qx, 0.17, qz], [px, 0.17, pz], g, max(0.03, g - ancho / tramos), 4)
        })
      }
      malla(scene, une([0, PI].map((media) => [
        raja([x, z], eje + media, 5, 0.55),
        raja([x + cos(eje + media) * 2, z + sin(eje + media) * 2], eje + media + 1.1, 2, 0.22),
      ])), mat.VC)
      fx.wave(x, z, 5.5, '#d9ab80', 0.35)
      fx.burst(x, 0.3, z, 30, ['#4a231d', '#b07a58', '#2e1428'], 7, { up: 13, s: 1.5 })
      J.S.temblor = max(J.S.temblor, 0.3)
    },
    puesta({ x, z }) {
      anillo.destella()
      fx.wave(x, z, CARGA.cerca * 1.6, '#fff0c0', 0.7)
      fx.boomLight(x, z, '#ffd070', calma ? 40 : 200)
    },
    recambio({ x, z }) { fx.wave(x, z, 5, '#6ff0b4', 0.7) },
    fin({ ganada }) { if (ganada) final = 0.001 },
  }

  const marcaCarga = (dt) => anillo.pinta(E.cam, dt, {
    fase: J.S.fin ? 'fin' : J.S.fase, carga: J.S.carga, fuera: J.S.fuera, faltan: J.faltan,
    bomba: bomba.position,
  })
  function pinta(dt, real) {
    E.pinta(dt, real, propios, () => {
      const { S, yo } = J
      if (S.fin === 'ganas' || S.fin === 'revienta') {
        // Revienta de dentro afuera, hasta el portón.
        final += dt
        if (final < 3 && final - ultimo > 0.14) {
          ultimo = final
          const q = S.fin === 'ganas' ? 12 + (1 - final / 3) * 20 : 14 * Math.random()
          estallido((S.fin === 'ganas' ? 0 : yo.x) + q, yo.z + rr(-7, 7), 6)
        }
      }
      J.tuneles.forEach((u, i) => {
        const v = tuneles[i]
        v.abierto.visible = !u.sellado
        v.cerrado.visible = u.sellado
        v.luz.material.emissiveIntensity = 0.7 + sin(S.t * 3 + i) * 0.25
      })
      const late = calma ? 1 : 1 + sin(S.t * (S.fase === 'ida' ? 2 : 6)) * 0.05
      nucleo.scale.set(late, late * 0.7, late)
      nucleo.material.emissiveIntensity = 0.16 + (late - 1) * 1.2
      luzNido.intensity = 16 * late
      vela(S.fase !== 'ida', dt)
      // Y a los autómatas se les ve aunque se les eche la horda encima.
      E.transparenta(S.fase !== 'ida')
      bomba.visible = S.fase !== 'ida'
      piloto.visible = S.fase === 'huida' ? S.cuenta % 0.5 > 0.25 : (S.carga * 13) % 1 > 0.5
      baliza.rotation.y = -S.t * 0.5
      baliza.material.opacity = S.fase === 'huida' ? 1 : 0.35
      if (recambio) {
        recambio.visible = S.recambio
        recambio.rotation.y = S.t * 0.6
      }
    })
    marcaCarga(dt)
  }

  return {
    pinta,
    /** El cañón entero visto desde arriba, para las capturas. */
    entera: () => E.entera(xs, zs),
    mide() {
      E.mide()
      marcaCarga(0)
    },
    apunta: E.apunta,
    cierra() {
      anillo.cierra()
      E.cierra()
    },
  }
}
