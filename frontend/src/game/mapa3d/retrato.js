/**
 * El retrato de un edificio del mapa, a partir de su misma pieza 3D: acabado y, si se pide, también a
 * línea, como en un plano. Los dos con el mismo encuadre, para poder ponerlos uno sobre otro.
 *
 * Se dibuja una vez, en un lienzo aparte que se suelta al acabar, y se guarda como imagen.
 */
import * as THREE from 'three'
import { crearPiezas } from './piezas'
import { LUCES, ponLuz } from '../muralla/luz'

const ALTO = 640
const MIRADA = new THREE.Vector3(6, 4.6, 9)
const hechos = new Map()

/** Lo que ocupan las partes vistas desde la cámara: `[izquierda, derecha, abajo, arriba]`. */
function encuadre(partes, cam) {
  const caja = new THREE.Box3()
  const p = new THREE.Vector3()
  partes.forEach(({ g }) => {
    const v = g.attributes.position
    for (let i = 0; i < v.count; i++) caja.expandByPoint(p.fromBufferAttribute(v, i).applyMatrix4(cam.matrixWorldInverse))
  })
  const aire = 0.05
  return [caja.min.x - aire, caja.max.x + aire, caja.min.y - aire, caja.max.y + aire]
}

function dibuja(clave, conLinea) {
  const piezas = crearPiezas()
  const partes = piezas.pieza(clave)
  if (!partes) {
    piezas.cierra()
    return null
  }
  const ren = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
  const escena = new THREE.Scene()
  const cam = new THREE.OrthographicCamera()
  cam.position.copy(MIRADA)
  cam.lookAt(0, 0, 0)
  cam.updateMatrixWorld()
  const [izq, der, abajo, arriba] = encuadre(partes, cam)
  // La cámara ve hacia atrás también: la pieza está alrededor del punto al que mira.
  Object.assign(cam, { left: izq, right: der, bottom: abajo, top: arriba, near: 0.1, far: 60 })
  cam.updateProjectionMatrix()
  ren.setPixelRatio(1)
  ren.setSize(Math.round((ALTO * (der - izq)) / (arriba - abajo)), ALTO, false)
  ren.shadowMap.enabled = true
  ren.toneMapping = THREE.ACESFilmicToneMapping

  const hemi = new THREE.HemisphereLight()
  const sol = new THREE.DirectionalLight()
  sol.castShadow = true
  escena.add(hemi, sol, sol.target)
  ponLuz(LUCES.dia, { scene: escena, ren, hemi, sol })
  escena.background = null
  escena.fog = null

  const foto = (grupo) => {
    escena.add(grupo)
    ren.render(escena, cam)
    escena.remove(grupo)
    return ren.domElement.toDataURL('image/png')
  }
  const acabada = new THREE.Group()
  partes.forEach(({ g, m, sombra }) => {
    const malla = new THREE.Mesh(g, m)
    malla.castShadow = malla.receiveShadow = sombra
    acabada.add(malla)
  })
  const fotos = { solido: foto(acabada), linea: null }

  if (conLinea) {
    // La pieza tapa sin pintarse, para que solo se vean los cantos de delante.
    const tapa = new THREE.MeshBasicMaterial({
      colorWrite: false, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2,
    })
    const tinta = new THREE.LineBasicMaterial({ color: '#fff', toneMapped: false })
    const plano = new THREE.Group()
    partes.forEach(({ g }) => {
      const cantos = new THREE.LineSegments(new THREE.EdgesGeometry(g, 28), tinta)
      cantos.renderOrder = 1
      plano.add(new THREE.Mesh(g, tapa), cantos)
    })
    fotos.linea = foto(plano)
    plano.children.forEach((one) => one.isLineSegments && one.geometry.dispose())
    tapa.dispose()
    tinta.dispose()
  }
  piezas.cierra()
  ren.dispose()
  ren.forceContextLoss()
  return fotos
}

/** `{ solido, linea }`, direcciones de imagen de la pieza `clave`, o `null` si no se puede dibujar. */
export function retrata(clave, conLinea = false) {
  const nombre = `${clave} ${conLinea}`
  if (!hechos.has(nombre)) {
    let fotos = null
    try { fotos = dibuja(clave, conLinea) } catch { /* Sin WebGL: quien lo pide pone su icono. */ }
    hechos.set(nombre, fotos)
  }
  return hechos.get(nombre)
}
