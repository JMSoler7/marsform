/**
 * La intro: la historia de antes de empezar, contada con las piezas de la batalla. Monta el lienzo,
 * las bandas de cine y los letreros dentro de `raiz`, y pasa las escenas una detrás de otra.
 *
 * Seis escenas, una por máquina que cae (Zumbador, Rodillo, Nevera, Remachadora, Oruga y Trípode), y
 * la llegada del soldado. Con three, va en un trozo aparte del build.
 */
import './intro.css'
import { andanada } from './andanada'
import { caida } from './caida'
import { centinela } from './centinela'
import { embestida } from './embestida'
import { llegada } from './llegada'
import { remache } from './remache'
import { ultimoFrio } from './ultimofrio'
import { crearPlato } from './plato'

const PASO = 1 / 30
const ESCENAS = [caida, embestida, ultimoFrio, remache, andanada, centinela, llegada]

/**
 * `alAcabar` se llama al terminar o al saltarla. `parada`: no corre sola; se lleva con `ve(t)`, que
 * es como se sacan las capturas. `desde`: en qué escena empieza (la primera es la 0).
 */
export function montaIntro(raiz, { alAcabar, parada = false, desde = 0 } = {}) {
  raiz.innerHTML = `
    <div class="intro">
      <canvas></canvas>
      <div class="intro-negro"></div>
      <div class="intro-banda intro-banda--alta"></div>
      <div class="intro-banda intro-banda--baja"></div>
      <p class="intro-senal"><b></b><span></span></p>
      <p class="intro-frase"></p>
      <button type="button" class="intro-saltar">Saltar</button>
    </div>`
  const pieza = (c) => raiz.querySelector(c)
  const plato = crearPlato(pieza('canvas'))
  let cual = desde
  let escena = ESCENAS[cual](plato)
  let t = 0
  let cuadro = 0
  let ultimo = 0
  let cerrada = false

  function pinta(dt, sinDibujar) {
    escena.pinta(t, dt)
    plato.pinta(dt, sinDibujar)
    if (sinDibujar) return
    const r = escena.rotulos(t)
    pieza('.intro-frase').textContent = r.frase
    pieza('.intro-frase').style.opacity = r.seFrase
    pieza('.intro-senal b').textContent = r.senal[0]
    pieza('.intro-senal span').textContent = r.senal[1]
    pieza('.intro-senal').style.opacity = r.seSenal
    pieza('.intro-senal').classList.toggle('intro-senal--perdida', r.perdida)
    pieza('.intro-negro').style.opacity = escena.negro(t)
  }

  /** Pasa a la escena siguiente; dice si quedaba alguna. */
  function siguiente() {
    if (cual + 1 >= ESCENAS.length) return false
    escena.quita()
    cual += 1
    escena = ESCENAS[cual](plato)
    t = 0
    return true
  }

  /**
   * Avanza hasta `hasta` segundos desde el principio de la escena en curso, a pasos fijos: sale
   * siempre lo mismo. Si se pasa del final de una escena, sigue en la siguiente.
   */
  function ve(hasta) {
    let falta = hasta - t
    while (falta > 0) {
      if (t >= escena.dura && !siguiente()) return
      t += PASO
      falta -= PASO
      pinta(PASO, falta > 0)
    }
  }

  function cierra() {
    if (cerrada) return
    cerrada = true
    cancelAnimationFrame(cuadro)
    removeEventListener('keydown', tecla)
    plato.cierra()
    raiz.innerHTML = ''
  }
  function acaba() {
    cierra()
    alAcabar?.()
  }
  function tecla(e) {
    if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') acaba()
  }
  function corre(ahora) {
    const dt = Math.min(0.05, (ahora - ultimo) / 1000 || PASO)
    ultimo = ahora
    t += dt
    if (t >= escena.dura && !siguiente()) return acaba()
    pinta(dt)
    cuadro = requestAnimationFrame(corre)
    return undefined
  }

  pieza('.intro-saltar').addEventListener('click', acaba)
  if (parada) pinta(0)
  else {
    addEventListener('keydown', tecla)
    cuadro = requestAnimationFrame(corre)
  }
  return { ve, cierra }
}
