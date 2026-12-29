/**
 * Lo que se ve de la carga donde se mira: el anillo del suelo, con su borde de fuera justo hasta
 * donde vale, que se va llenando; y sobre la bomba, los segundos que faltan. El rótulo va en una capa
 * encima del lienzo, como las barras de vida, y no se sale de él: si te vas lejos, se arrima al borde.
 */
import * as THREE from 'three'

const { PI, max, min, floor, round } = Math
const TROZOS = 120
const ANCHO = 0.6
const DESTELLO = 0.8
const LLENO = '#ffe03a'
// El carril por llenar, oscuro, para que lo puesto se distinga de un vistazo.
const FONDO = '#2a0f14'
const FUERA = '#ff3018'
const AIRE = 8

export function crearAnillo(lienzo, scene, { x, z, radio, calma }) {
  // Se pinta por encima de todo: con la horda encima tiene que seguir viéndose.
  const corona = (dentro, orden) => {
    const m = new THREE.Mesh(
      new THREE.RingGeometry(dentro, radio, TROZOS, 1, PI / 2, -PI * 2).rotateX(-PI / 2),
      new THREE.MeshBasicMaterial({
        transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, fog: false,
        toneMapped: false,
      }))
    m.position.set(x, 0.3, z)
    m.renderOrder = orden
    scene.add(m)
    return m
  }
  const fondo = corona(radio - ANCHO, 3)
  const lleno = corona(radio - ANCHO, 4)

  const rotulo = document.createElement('div')
  rotulo.className = 'incursion-carga'
  rotulo.hidden = true
  const cifra = rotulo.appendChild(document.createElement('b'))
  const aviso = rotulo.appendChild(document.createElement('small'))
  aviso.textContent = 'Vuelve a la bomba'
  // Detrás de la capa de las barras, que ya está puesta: ninguna barra le tapa la cifra.
  ;(lienzo.nextElementSibling ?? lienzo).after(rotulo)

  const punto = new THREE.Vector3()
  let destello = 0

  return {
    destella() { destello = DESTELLO },
    /** Un fotograma, con la cámara ya puesta. `bomba`, dónde está en el suelo. */
    pinta(cam, dt, { fase, carga, fuera, faltan, bomba }) {
      destello = max(0, destello - dt)
      const fuego = destello / DESTELLO
      const cargando = fase === 'carga'
      const sale = cargando && fuera
      fondo.visible = fase === 'ida' || cargando
      lleno.visible = cargando || fuego > 0
      fondo.material.color.set(sale ? FUERA : FONDO)
      fondo.material.opacity = sale ? 0.45 : 0.6
      lleno.material.color.set(fuego > 0 ? '#ffffff' : sale ? FUERA : LLENO)
      lleno.material.opacity = fuego > 0 ? fuego : 0.95
      lleno.scale.setScalar(fuego > 0 && !calma ? 1 + (1 - fuego) * 0.35 : 1)
      lleno.geometry.setDrawRange(0, 6 * floor(TROZOS * (fuego > 0 ? 1 : carga)))

      rotulo.hidden = !cargando
      if (!cargando) return
      rotulo.classList.toggle('fuera', fuera)
      aviso.hidden = !fuera
      const texto = `${faltan} s`
      if (cifra.textContent !== texto) cifra.textContent = texto
      cam.updateMatrixWorld()
      punto.set(bomba.x, 2.4, bomba.z).project(cam)
      const w = lienzo.clientWidth
      const h = lienzo.clientHeight
      const px = lienzo.offsetLeft + max(AIRE, min(w - rotulo.offsetWidth - AIRE,
        ((punto.x + 1) / 2) * w - rotulo.offsetWidth / 2))
      const py = lienzo.offsetTop + max(AIRE, min(h - rotulo.offsetHeight - AIRE,
        ((1 - punto.y) / 2) * h - rotulo.offsetHeight))
      rotulo.style.transform = `translate(${round(px)}px, ${round(py)}px)`
    },
    cierra() { rotulo.remove() },
  }
}
