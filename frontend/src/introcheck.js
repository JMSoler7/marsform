/**
 * La intro, para mirarla sin entrar en el juego:
 *
 *   introcheck.html          entera, y vuelve a empezar al acabar
 *   introcheck.html?e=2      desde la segunda escena
 *   introcheck.html?t=14.5   parada en ese segundo de la escena (`e`, la primera si no se dice)
 *
 * El sonido empieza con el primer clic: el navegador no lo deja antes.
 */
import './index.css'
import { montaIntro } from './game/intro/intro'
import { enciendeSonido } from './game/muralla/sonido'

const raiz = document.querySelector('#intro')
const pide = new URLSearchParams(window.location.search)
const t = pide.get('t')
const desde = Number(pide.get('e') ?? 1) - 1
addEventListener('pointerdown', enciendeSonido)

if (t !== null) {
  window.__intro = montaIntro(raiz, { parada: true, desde })
  // Dentro de un cuadro: lo pintado fuera de uno no llega a la captura.
  requestAnimationFrame(() => {
    window.__intro.ve(Number(t))
    // El navegador sin pantalla no siempre enseña el lienzo de WebGL: se copia a uno normal.
    const lienzo = raiz.querySelector('canvas')
    const copia = document.createElement('canvas')
    copia.width = lienzo.width
    copia.height = lienzo.height
    copia.getContext('2d').drawImage(lienzo, 0, 0)
    copia.style.cssText = 'position:absolute;inset:0;width:100%;height:100%'
    lienzo.after(copia)
    document.title = 'lista'
  })
} else {
  const otra = () => montaIntro(raiz, { alAcabar: otra, desde })
  otra()
}
