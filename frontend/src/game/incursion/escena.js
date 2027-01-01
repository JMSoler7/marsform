/**
 * El dibujo de la incursión. Lo común con el saqueo está en `./escenario.js`: aquí solo está lo
 * propio, el cañón, el nido, los túneles y la pista de la zona (hielo, vetas o huellas).
 */
import * as THREE from 'three'
import { brillo, ico, malla, pon, tinta } from '../muralla/modelos'
import { B, C, luces, T, une, varios } from '../muralla/piezas'
import { crearAnillo } from './anillo'
import { coraza as corazaGeo, fauces, garra, guadana, huevo, NIDO, raiz } from './nido'
import { crearEscenario } from './escenario'
import { CARGA } from './simulacion'
import { PUERTA } from './mapa'
import { azar } from '../muralla/geometria'

const { PI, cos, sin, min, max, hypot, floor, atan2, abs } = Math
const BANDAS = ['#a9582f', '#8a4229', '#c0693c', '#7a3524', '#b5623a', '#6b2f24']
// Con hielo o con vetas, las paredes cambian de color en una de cada dos franjas.
const TENIDAS = { hielo: ['#a9dcea', 0.75], deposito: ['#e0a63a', 0.6] }
// Tres terrenos, según la semilla del nido: roca roja, ceniza y ocre.
const TERRENOS = [
  { bandas: BANDAS, arena: ['#b07a58', '#d9ab80'], cielo: '#5a2a2c' },
  { bandas: ['#6f6470', '#574c5c', '#857a86', '#4a4050', '#7a6e7c', '#3e3444'], arena: ['#8a7780', '#b9a6aa'], cielo: '#3a2c3c' },
  { bandas: ['#c9a05a', '#a8803f', '#d8b672', '#8f6a33', '#bf9650', '#7a5a2c'], arena: ['#bf9866', '#e8cf9c'], cielo: '#6a4a2c' },
]

// Cómo es el nido: el del juego es `fauces` (el dueño, 30/12/2026), con los capullos del osario;
// los otros dos quedan para comparar (`incursioncheck.html?estilo=`). `oscuro`, cuánto se apaga el cañón al acercarse; `niebla`, el color al que tira.
const ESTILOS = {
  colmena: { quitina: ['#2a121e', '#3a1c30', '#1e0d18'], punta: '#4a2440', brillo: '#c8f04a', venas: '#9fc22e', ira: '#ff3a10', oscuro: 0, niebla: '#1a0a14' },
  fauces: { quitina: ['#140a0c', '#22100f', '#0c0607'], punta: '#5a1410', brillo: '#ff2a10', venas: '#b3200c', ira: '#ff2a10', huevos: ['#5a1c14', '#3a120e', '#7a2a1a'], oscuro: 0.6, niebla: '#070304' },
  osario: { quitina: ['#a89e8a', '#968c7a', '#bdb4a0'], punta: '#d8d0be', brillo: '#7fc8e8', venas: '#8fb8c8', ira: '#4a9fd0', huevos: ['#d9d2c0', '#c4baa4', '#ece6d6'], oscuro: 0.7, niebla: '#141a20' },
}

export function crearEscena(lienzo, J, { estilo = 'fauces' } = {}) {
  const EST = ESTILOS[estilo] ?? ESTILOS.fauces
  const canon = J.canon
  // Los túneles abiertos llevan la misma barra que el gigante.
  const conBarra = (u, uid, s) => ({
    uid, barra: true, x: u.x, z: u.z, d: { s }, hp0: u.max, nido: !!u.nido,
    get hp() { return u.hp },
    get dead() { return u.sellado },
    get estallidos() { return u.estallidos },
  })
  const bocas = [...J.tuneles.map((u) => conBarra(u, `tunel-${u.i}`, 1)), conBarra(J.coraza, 'coraza', 2.6)]
  // Aquí el gigante está metido en faena cuando despierta; el túnel, cuando lo tienes cerca.
  const entrado = (b) => (b.nido ? J.S.alerta : b.barra ? hypot(b.x - J.yo.x, b.z - J.yo.z) < 18 : !b.dormido)
  const E = crearEscenario(lienzo, J, { entrado, bocas })
  const { scene, mat, fx, rr, R, calma, disco, estallido, polvo } = E
  const xs = canon.nodos.map((n) => n[0])
  const zs = canon.nodos.map((n) => n[1])
  const terreno = J.primera ? TERRENOS[0] : TERRENOS[floor(azar(J.canon.nodos.length * 7919 + floor(canon.nido[0] * 13))() * 3)]
  scene.background.set(terreno.cielo)
  scene.fog.color.set(terreno.cielo)
  const [nx, nz, nr] = canon.nido
  // Detrás de la muralla el suelo sigue llano: es el patio de la colonia, no más roca.
  const conPatio = (x, z) => {
    const w = canon.pared(x, z)
    if (x > PUERTA.x + 1) return w
    const patio = max(abs(z) - 17, PUERTA.x - 26 - x)
    return patio < w.d ? { d: patio, px: PUERTA.x - 8, pz: 0 } : w
  }

  E.suelo({
    xs,
    zs,
    tenida: TENIDAS[J.pista],
    pared: conPatio,
    bandas: terreno.bandas,
    arena: terreno.arena,
    // Cuanto más cerca del nido, más negro: se nota que se llega.
    sombra: (x, z) => max(0, 1 - hypot(x - nx, z - nz) / (nr + 34)) ** 1.4,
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
  // La salida: la puerta de nuestra muralla, que cierra el cañón de lado a lado, y una baliza.
  {
    const { x, hueco, alto } = PUERTA
    const largo = 15
    const lienzo = (z) => {
      const n = 9
      return [
        C('#9a948a', 1.7, alto, largo, x, alto / 2, z), C('#8d877b', 2.3, 0.6, largo, x, 0.3, z),
        C('#e0a33a', 1.76, 0.18, largo, x, alto - 0.5, z),
        varios(n, (i) => C('#a39d90', 1.7, 0.6, (largo / n) * 0.55, x, alto + 0.3, z - largo / 2 + (largo / n) * (i + 0.5))),
        // Los contrafuertes, por fuera.
        varios(3, (i) => C('#857f74', 0.9, alto * 0.7, 0.9, x + 1.1, alto * 0.35, z - largo / 2 + (largo / 3) * (i + 0.5))),
      ]
    }
    const lado = (s) => [
      lienzo(s * (hueco + 1.2 + largo / 2)),
      // La torre de la puerta, con su foco.
      C('#7d786f', 3, alto + 2.6, 2.4, x, (alto + 2.6) / 2, s * (hueco + 1.2)),
      C('#e0a33a', 3.2, 0.5, 2.6, x, alto + 2.6, s * (hueco + 1.2)),
      C('#5f5b54', 2.4, 0.9, 1.8, x, alto + 3.3, s * (hueco + 1.2)),
      // Erizos y sacos a la entrada.
      varios(2, (i) => [0.6, 2.2, 3.8].map((g) => T('#3a3d44', [x + 6 + i * 4 - cos(g) * 1.1, 0, s * (6 + i * 1.5) - sin(g) * 1.1],
        [x + 6 + i * 4 + cos(g) * 1.1, 1.5, s * (6 + i * 1.5) + sin(g) * 1.1], 0.12, 0.12, 4))),
      varios(5, (i) => B('#8a7a5a', 0.5, x + 3.2 + (i % 3) * 0.95, 0.3 + floor(i / 3) * 0.5, s * (hueco + 2.6), 1.2, 0.6, 0.8, 0)),
    ]
    malla(scene, une(lado(-1), lado(1),
      C('#6c727b', 2.2, 1.3, hueco * 2 + 2.4, x, alto + 0.9, 0), C('#e0a33a', 2.26, 0.3, hueco * 2 + 2.4, x, alto + 0.3, 0),
      // El rastrillo, levantado.
      C('#33363d', 0.5, 1.8, hueco * 2, x, alto - 0.9, 0),
      // La losa de la entrada, con las marcas hacia el cañón.
      C('#77736c', 13, 0.14, hueco * 2 + 3, x + 5, 0.07, 0),
      varios(4, (i) => [-1, 1].map((s) => C('#e0a33a', 1.6, 0.16, 0.3, x + 3 + i * 2.6, 0.08, s * 0.9, 0, s * 0.6)))), mat.METAL)
    malla(scene, luces(C('#fff', 0.2, 0.3, hueco * 2, x + 1.15, alto + 0.9, 0),
      [-1, 1].map((s) => C('#fff', 0.5, 0.5, 0.9, x + 1.3, alto + 3.3, s * (hueco + 1.2)))), brillo('#7df0ff', 2.6), false)
    for (const s of [-1, 1]) {
      const foco = new THREE.SpotLight('#cfefff', 45, 40, 0.5, 0.8, 1.2)
      foco.position.set(x + 1.3, alto + 3.3, s * (hueco + 1.2))
      foco.target.position.set(x + 22, 0, s * 2)
      scene.add(foco, foco.target)
    }
  }
  // Las hojas de la puerta: abiertas hacia fuera, giran sobre su quicio para cerrarse al final.
  const hojas = [-1, 1].map((s) => {
    const { x, hueco, alto } = PUERTA
    const largo = hueco + 0.25
    const quicio = new THREE.Group()
    quicio.position.set(x + 1.1, 0, s * (hueco + 0.2))
    malla(quicio, une(
      C('#4b4e57', largo, alto - 1.2, 0.35, largo / 2, (alto - 1.2) / 2, 0),
      varios(3, (i) => C('#e0a33a', largo, 0.14, 0.4, largo / 2, 0.9 + i * 1.3, 0))), mat.METAL)
    scene.add(quicio)
    return { quicio, s }
  })
  // Cuánto de cerradas, de 0 a 1.
  let cierre = 0
  const baliza = disco('#7df0ff', 3.4)
  baliza.position.set(canon.puerta[0], 0.25, canon.puerta[1])

  // El nido. Por donde se llega queda abierto; por detrás (lejos de la cámara), las espinas altas.
  const llegada = atan2(canon.nodos[canon.camino[1]][1] - nz, canon.nodos[canon.camino[1]][0] - nx)
  const QUITINA = EST.quitina
  const espinas = varios(15, (i) => {
    const a = llegada + 0.55 + (i / 14) * (PI * 2 - 1.1)
    const q = nr - rr(0.6, 2.2)
    const [bx, bz] = [nx + cos(a) * q, nz + sin(a) * q]
    // Las de delante, bajas, para no tapar a nadie.
    const alto = (sin(a) < 0.15 ? rr(8, 12.5) : rr(2.4, 3.6)) * (J.primera ? 0.7 : 1)
    const hacia = (k, y) => [bx - cos(a) * alto * k, y, bz - sin(a) * alto * k]
    return estilo === 'fauces' ? guadana(bx, bz, a, alto) : [
      T(QUITINA[i % 3], [bx, 0, bz], hacia(0.08, alto * 0.45), 0.85, 0.55, 6),
      T(QUITINA[(i + 1) % 3], hacia(0.08, alto * 0.45), hacia(0.27, alto * 0.8), 0.55, 0.3, 6),
      T(EST.punta, hacia(0.27, alto * 0.8), hacia(0.5, alto), 0.3, 0.03, 6),
      // Un espolón a media altura.
      T(QUITINA[0], hacia(0.06, alto * 0.4), [bx + cos(a + 1.3) * 1.6, alto * 0.62, bz + sin(a + 1.3) * 1.6], 0.24, 0.02, 5),
    ]
  })
  const costillas = varios(9, (i) => {
    const a = (i / 9) * PI * 2
    const en = (r, y) => [nx + cos(a) * r, y, nz + sin(a) * r]
    if (i === 4 || i === 5) return []
    // Las garras que sujetan el núcleo.
    if (estilo === 'fauces') return garra(a).map((g) => g.translate(nx, 0, nz))
    return [
      T('#3a1c30', en(4.2, 0), en(3.7, 1.6), 0.42, 0.3, 6),
      T('#4a2440', en(3.7, 1.6), en(2.4, 2.4), 0.3, 0.05, 6),
    ]
  })
  const huevos = varios(J.primera ? 30 : 70, () => {
    const a = rr(0, 6.3)
    const q = rr(6.5, nr - 1.5)
    const color = (EST.huevos ?? ['#c98a5a', '#a86a48', '#d9a06a'])[floor(R() * 3)]
    return estilo === 'fauces' ? huevo(nx + cos(a) * q, nz + sin(a) * q, rr(0.35, 0.7), color)
      : B(color, rr(0.4, 0.85), nx + cos(a) * q, 0.4, nz + sin(a) * q, 0.85, 1.25, 0.85, 1)
  })
  // Los despojos: lo que queda de los que entraron antes.
  const despojos = varios(7, (i) => {
    const a = llegada + rr(-1.2, 1.2)
    const q = rr(nr * 0.5, nr + 10)
    const [x, z] = [nx + cos(a) * q, nz + sin(a) * q]
    if (canon.pared(x, z).d > -1.5) return []
    return i % 2
      ? [C('#5f6670', 1.4, 0.7, 1, x, 0.3, z, 0.3, rr(0, 3), 0.2), T('#3a3d44', [x, 0.3, z], [x + 1.2, 1.3, z + 0.5], 0.1, 0.08, 5),
        C('#e0a33a', 0.5, 0.2, 0.7, x + 0.6, 0.2, z - 0.7, 0, rr(0, 3))]
      : varios(4, (k) => T('#d8cdb8', [x + k * 0.35 - 0.6, 0, z], [x + k * 0.35 - 0.6 + rr(-0.2, 0.2), rr(0.7, 1.3), z + rr(-0.5, 0.5)], 0.07, 0.03, 4))
  })
  malla(scene, une(espinas, despojos), mat.VC)
  // Con material propio: desde la carga se vuelven translúcidos, para que no tapen a nadie.
  const restos = mat.METAL.clone()
  malla(scene, une(costillas, huevos), restos)
  // Las venas: bajan del nido por el camino, y laten hacia él.
  const venas = brillo(EST.venas, 0.4)
  {
    const tiras = []
    const ruta = canon.camino.map((i) => canon.nodos[i])
    let hecho = 0
    for (let i = 0; i < ruta.length - 1 && hecho < nr + 48; i++) {
      const [ax, az] = ruta[i]
      const [bx, bz] = ruta[i + 1]
      const l = hypot(bx - ax, bz - az)
      for (const lado of [-1, 0, 1]) {
        let [px, pz] = [ax, az]
        const n = Math.ceil(l / 2.2)
        for (let k = 1; k <= n && hecho + (k / n) * l < nr + 48; k++) {
          const t = k / n
          const fuera = lado * (1.6 + sin(k * 1.7 + i) * 0.9) + rr(-0.5, 0.5)
          const qx = ax + (bx - ax) * t - ((bz - az) / l) * fuera
          const qz = az + (bz - az) * t + ((bx - ax) / l) * fuera
          const g = max(0.04, 0.17 * (1 - (hecho + t * l) / (nr + 50)))
          if (canon.pared(qx, qz).d < -0.6) tiras.push(T('#fff', [px, 0.12, pz], [qx, 0.12, qz], g, g * 0.85, 4))
          ;[px, pz] = [qx, qz]
        }
      }
      hecho += l
    }
    if (tiras.length) malla(scene, luces(tiras), venas, false)
  }
  const nucleo = malla(scene, ico(1.9, 1), new THREE.MeshStandardMaterial({
    color: '#4a1a2c', emissive: EST.brillo, emissiveIntensity: 0.3, roughness: 0.65, flatShading: true,
  }))
  nucleo.position.set(nx, 0.7, nz)
  // La coraza: placas de quitina sobre el núcleo, que se agrietan y saltan.
  const coraza = new THREE.Group()
  coraza.position.set(nx, 0, nz)
  scene.add(coraza)
  const placas = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.45, metalness: 0.2, flatShading: true, emissive: EST.ira, emissiveIntensity: 0,
  })
  malla(coraza, estilo === 'fauces' ? corazaGeo() : une(varios(11, (i) => {
    const a = (i / 11) * PI * 2 + rr(-0.15, 0.15)
    const alto = i % 2 ? 2.1 : 1.1
    return [
      pon(tinta(ico(1.25, 0), QUITINA[i % 3]), cos(a) * 2.1, alto, sin(a) * 2.1, 0.55, 1.25, 1, 0, -a, i % 2 ? 0.5 : 0.2),
      T(QUITINA[2], [cos(a) * 2.9, 0, sin(a) * 2.9], [cos(a) * 2.5, 2.6 + (i % 3) * 0.5, sin(a) * 2.5], 0.3, 0.02, 5),
    ]
  }), pon(tinta(ico(1.9, 1), QUITINA[0]), 0, 2.7, 0, 1, 0.5, 1)), placas)
  const luzNido = new THREE.PointLight(EST.brillo, 12, 22, 1.5)
  luzNido.position.set(nx, 3.4, nz)
  const luzIra = new THREE.PointLight(EST.ira, 0, 34, 1.4)
  luzIra.position.set(nx, 5, nz)
  scene.add(luzNido, luzIra)
  const detras = (a) => sin(a) < 0.15
  if (estilo === 'fauces') {
    // Un pozo con dos filas de dientes, y costillas que se cierran por encima, por detrás.
    const pozo = new THREE.Mesh(new THREE.CircleGeometry(7.6, 40).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color: '#050203' }))
    pozo.position.set(nx, 0.06, nz)
    const brasa = new THREE.Mesh(new THREE.RingGeometry(3.2, 7.4, 40).rotateX(-PI / 2), brillo('#ff2a10', 0.55))
    brasa.position.set(nx, 0.08, nz)
    brasa.material.transparent = true
    brasa.material.opacity = 0.22
    scene.add(pozo, brasa)
    malla(scene, une(
      fauces(7.6).translate(nx, 0.08, nz),
      // Las raíces salen de la boca por el suelo, sin cruzar la pared.
      varios(11, (i) => {
        const a = (i / 11) * PI * 2 + 0.2
        return canon.pared(nx + cos(a) * 15, nz + sin(a) * 15).d < -1 ? une(raiz(a, 8.3, 7, R)).translate(nx, 0, nz) : []
      }),
      // Las costillas: arcos de la pared de atrás hacia el centro.
      varios(7, (i) => {
        const a = -PI / 2 + (i - 3) * 0.33
        const pt = (k) => [nx + cos(a) * (nr - 1) * (1 - k * 0.72), sin(k * PI * 0.62) * 11, nz + sin(a) * (nr - 1) * (1 - k * 0.72)]
        // Con una vértebra en cada nudo y la raya por dentro.
        return varios(7, (k) => [
          T(QUITINA[k % 3], pt(k / 7), pt((k + 1) / 7), 0.7 - k * 0.08, 0.62 - k * 0.08, 5),
          B(QUITINA[1], 0.82 - k * 0.08, ...pt(k / 7), 1, 1, 1, 1),
          k % 2 ? T(NIDO.raya, pt(k / 7).map((v, j) => v - (j === 1 ? 0.45 : 0)), pt((k + 1) / 7).map((v, j) => v - (j === 1 ? 0.4 : 0)), 0.16, 0.12, 3) : [],
        ])
      })), mat.VC)
  }
  if (estilo !== 'colmena') {
    // Capullos colgados de las espinas de atrás, con lo que queda de los que entraron antes.
    const cap = varios(11, (i) => {
      const a = -PI / 2 + (i - 5) * 0.27
      const q = nr - rr(2.5, 5.5)
      const [x, z] = [nx + cos(a) * q, nz + sin(a) * q]
      const y = rr(3.2, 6.5)
      return [
        T('#e8e1d4', [x, y + 0.9, z], [x + cos(a) * 2.5, y + rr(3, 5), z + sin(a) * 2.5], 0.05, 0.04, 4),
        B('#b9ad98', 0.8, x, y, z, 0.8, 1.7, 0.8, 1),
        // Lo que asoma del capullo.
        i % 3 === 0 ? C('#5f6670', 0.25, 1.1, 0.25, x + 0.3, y - 1.3, z + 0.2, 0.2, 0, 0.3) : T('#d8cdb8', [x, y - 1, z], [x + 0.3, y - 1.9, z + 0.2], 0.08, 0.05, 4),
      ]
    })
    malla(scene, une(cap), mat.VC)
  }
  if (estilo === 'osario') {
    // Telas entre las espinas y montones de huesos.
    const telas = varios(26, () => {
      const [a, b] = [rr(-PI, 0.2), rr(-PI, 0.2)]
      return T('#e8e1d4', [nx + cos(a) * (nr - 2), rr(3, 9), nz + sin(a) * (nr - 2)], [nx + cos(b) * rr(2, nr - 3), rr(1.5, 7), nz + sin(b) * rr(2, nr - 3)], 0.035, 0.035, 3)
    })
    const huesos = varios(26, () => {
      const a = rr(0, 6.3)
      const q = rr(5.5, nr - 2)
      const [x, z] = [nx + cos(a) * q, nz + sin(a) * q]
      return [
        varios(5, () => T('#e4dccb', [x + rr(-0.9, 0.9), 0.1, z + rr(-0.9, 0.9)], [x + rr(-0.9, 0.9), rr(0.15, 0.7), z + rr(-0.9, 0.9)], 0.09, 0.06, 4)),
        B('#f2ecde', 0.32, x, 0.3, z, 1, 0.85, 1.1, 1), B('#141a20', 0.09, x + 0.12, 0.36, z + 0.27), B('#141a20', 0.09, x - 0.12, 0.36, z + 0.27),
      ]
    })
    malla(scene, une(telas, huesos), mat.VC)
  }
  // Cuanto más cerca del nido, menos luz: al final solo alumbráis vosotros y él.
  const focos = []
  scene.traverse((o) => { if (o.isHemisphereLight || o.isDirectionalLight) focos.push([o, o.intensity]) })
  const cielo0 = scene.background.clone()
  const tiniebla = new THREE.Color(EST.niebla)
  const linterna = new THREE.SpotLight('#fff1d8', 0, 30, 0.55, 0.6, 1.2)
  scene.add(linterna, linterna.target)
  function apaga() {
    if (!EST.oscuro) return
    const k = max(0, min(1, 1.25 - hypot(J.yo.x - nx, J.yo.z - nz) / (nr + 40))) * EST.oscuro
    for (const [o, i] of focos) o.intensity = i * (1 - k)
    scene.background.copy(cielo0).lerp(tiniebla, k)
    scene.fog.color.copy(scene.background)
    // Tu linterna: lo único que alumbra de verdad.
    linterna.intensity = k * 110
    linterna.position.set(J.yo.x, 4.5, J.yo.z)
    linterna.target.position.set(J.yo.x + cos(J.yo.a) * 12, 0, J.yo.z + sin(J.yo.a) * 12)
  }
  /** De 0 (macizo) a 1 (translúcido). */
  let velo = 0
  function vela(sube, dt) {
    velo = max(0, min(1, velo + (sube ? dt : -dt) * 3))
    for (const [m, hasta] of [[restos, 0.35], [nucleo.material, 0.3], [placas, 0.4]]) {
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

  // Lo que lleva acabada, y la mecha de la carga: puesta, el nido revienta a los pocos segundos.
  let final = 0
  let mecha = null
  const MECHA = 2.6
  const propios = {
    sellado({ x, z }) { polvo(x, z, 10, 2.5, '#a06a4a', 3, 1.4, 0.7) },
    // El nido os oye: un fogonazo rojo y una onda que cruza la sala.
    alerta({ x, z }) {
      fx.wave(x, z, nr * 1.5, '#ff5a2a', 1.1)
      fx.boomLight(x, z, '#ff3a10', calma ? 40 : 160)
      fx.burst(x, 1.5, z, 40, ['#c8f04a', '#4a2440', '#ff5a2a'], 10, { up: 9, s: 1.3 })
    },
    rota({ x, z }) {
      coraza.visible = false
      fx.wave(x, z, 9, '#c8f04a', 0.6)
      fx.burst(x, 1.6, z, 70, QUITINA.concat('#c8f04a'), 13, { up: 12, s: 2 })
      fx.boomLight(x, z, '#c8f04a', calma ? 40 : 200)
    },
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
      mecha = MECHA
      anillo.destella()
      fx.wave(x, z, CARGA.cerca * 1.6, '#fff0c0', 0.7)
      fx.boomLight(x, z, '#ffd070', calma ? 40 : 200)
    },
    recambio({ x, z }) { fx.wave(x, z, 5, '#6ff0b4', 0.7) },
    fin() { final = 0.001 },
  }

  const marcaCarga = (dt) => anillo.pinta(E.cam, dt, {
    fase: J.S.fin ? 'fin' : J.S.fase, carga: J.S.carga, fuera: J.S.fuera, faltan: J.faltan,
    bomba: bomba.position,
  })
  function pinta(dt, real) {
    E.pinta(dt, real, propios, () => {
      const { S } = J
      // La carga revienta el nido: se queda sin casa, y lo que había dentro sale a por vosotros.
      if (mecha !== null && mecha > 0) {
        mecha -= dt
        if (mecha <= 0) {
          for (let i = 0; i < 7; i++) estallido(nx + rr(-4, 4), nz + rr(-4, 4), 7)
          fx.wave(nx, nz, 16, '#ffb060', 0.9)
          fx.boomLight(nx, nz, '#ff8040', calma ? 60 : 320)
          S.temblor = max(S.temblor, 0.9)
          nucleo.visible = false
          bomba.scale.setScalar(0.001)
        }
      }
      // Entráis y la puerta se cierra detrás; o se cierra contigo fuera.
      if (final) final += dt
      const cierra = S.fin === 'ganas' ? (final - 1.5) / 0.7 : S.fin === 'revienta' ? final / 0.7 : 0
      const ahora = max(0, min(1, cierra))
      if (ahora >= 1 && cierre < 1) {
        S.temblor = max(S.temblor, 0.35)
        fx.wave(PUERTA.x + canon.salida[0] + 1.3, canon.salida[1], 5, '#d9ab80', 0.5)
      }
      cierre = ahora
      for (const { quicio, s } of hojas) quicio.rotation.y = s * cierre * (PI / 2)
      J.tuneles.forEach((u, i) => {
        const v = tuneles[i]
        v.abierto.visible = !u.sellado
        v.cerrado.visible = u.sellado
        v.luz.material.emissiveIntensity = 0.7 + sin(S.t * 3 + i) * 0.25
      })
      const prisa = S.fase !== 'ida' ? 6 : S.alerta ? 4 : 1.6
      const late = calma ? 1 : 1 + sin(S.t * prisa) * (S.alerta ? 0.08 : 0.04)
      const abierto = J.coraza.sellado
      nucleo.scale.set(late, late * (abierto ? 0.9 : 0.7), late)
      nucleo.material.emissiveIntensity = (abierto ? 0.34 : 0.16) + (late - 1) * 2.4
      luzNido.intensity = (abierto ? 20 : 12) * late
      // Las placas se agrietan en rojo según pierden aguante, y tiemblan con cada golpe.
      const rota = 1 - max(0, J.coraza.hp) / J.coraza.max
      placas.emissiveIntensity = rota * 0.9 + (S.alerta ? 0.08 + (late - 1) * 1.5 : 0)
      coraza.scale.setScalar(1 + (late - 1) * 0.4)
      luzIra.intensity = S.alerta && !abierto ? 30 + sin(S.t * 5) * 14 : 0
      venas.emissiveIntensity = calma ? 0.4 : 0.22 + 0.3 * max(0, sin(S.t * prisa * 0.5)) + (S.alerta ? 0.35 : 0)
      apaga()
      vela(S.fase !== 'ida', dt)
      // Y a los autómatas se les ve aunque se les eche la horda encima.
      E.transparenta(S.fase !== 'ida')
      bomba.visible = S.fase !== 'ida'
      coraza.visible = !abierto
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
