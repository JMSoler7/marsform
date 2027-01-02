/**
 * Las barras de vida de los gigantes (y, en la incursión, de los túneles), con la piel «Visor», para
 * la muralla y la incursión. No van en
 * la escena 3D sino en una capa encima del lienzo: así miden lo mismo se mire desde donde se mire,
 * no las tapa nada del juego y no salen del lienzo, que empieza debajo de la barra de mandos.
 */
import * as THREE from 'three'

// El tamaño de la barra en la pantalla: el mismo que en `Muralla.css`.
const ANCHO = 120
const ALTO = 12
const AIRE = 4
// Lo que se queda en claro lo perdido antes de bajar, en segundos, y lo deprisa que baja.
const ESPERA = { bala: 0.25, gordo: 0.7 }
const BAJA = 0.6
// Lo mínimo que se ve de un golpe, en píxeles: una bala al gigante no llega a uno.
const MINIMO = 3

const { max, min } = Math
const acota = (v, a, b) => max(a, min(b, v))

/** `calma`: se ha pedido menos movimiento, y la barra no salta. */
export function crearBarras(lienzo, { calma }) {
  const capa = document.createElement('div')
  capa.className = 'muralla-barras'
  capa.setAttribute('aria-hidden', 'true')
  lienzo.after(capa)
  const barras = new Map()
  const punto = new THREE.Vector3()

  function nueva() {
    const el = document.createElement('div')
    el.className = 'muralla-gigante'
    // La estela (lo que acaba de perder), la vida y el fogonazo del golpe gordo.
    const [estela, vida, fogonazo] = ['i', 's', 'b'].map((t) => el.appendChild(document.createElement(t)))
    capa.appendChild(el)
    return { el, estela, vida, fogonazo, queda: 1, antes: 1, espera: 0, golpe: 0 }
  }

  /**
   * Lo que ha cambiado desde el último fotograma. Un golpe es gordo si viene de un estallido (el
   * cañonazo): se sabe por las reglas y no por el daño, que sube con el taller.
   */
  function avanza(o, queda, dt) {
    const perdido = o.queda - queda
    o.queda = queda
    o.golpe = max(0, o.golpe - dt * 3)
    const gordo = (o.bicho.estallidos ?? 0) > o.estallidos
    o.estallidos = o.bicho.estallidos ?? 0
    if (perdido > 0) {
      if (gordo) {
        o.espera = ESPERA.gordo
        o.golpe = 1
      } else if (o.espera <= 0) o.espera = ESPERA.bala
    }
    // Con fuego seguido no se alarga la espera: la estela baja mientras llegan más balas.
    if (o.espera > 0) o.espera -= dt
    else o.antes = max(queda, o.antes - BAJA * dt)
  }

  return {
    /**
     * Un fotograma, con la cámara ya puesta. `bichos`, los de la partida (los gigantes son los de
     * `k` 2, y lo que venga marcado con `barra`); `entrado(b)` dice si ya está metido en faena, aunque
     * nadie le haya dado.
     */
    pinta(cam, bichos, dt, entrado) {
      const hay = new Set()
      for (const b of bichos) {
        if ((b.k !== 2 && !b.barra) || b.dead) continue
        let o = barras.get(b.uid)
        if (!o) {
          if (b.hp >= b.hp0 && !entrado(b)) continue
          o = nueva()
          Object.assign(o, { bicho: b, estallidos: 0 })
          barras.set(b.uid, o)
        }
        hay.add(b.uid)
        Object.assign(o, { x: b.x, y: b.y || 0, z: b.z, s: b.d.s })
        avanza(o, acota(b.hp / b.hp0, 0, 1), dt)
      }
      // El que cae se queda un momento donde estaba, hasta que se vacía.
      for (const [uid, o] of barras) {
        if (hay.has(uid)) continue
        // Al que se ha escapado no se le vacía: se quita sin más.
        if (!o.bicho.huido) {
          avanza(o, 0, dt)
          if (o.antes > 0) continue
        }
        o.el.remove()
        barras.delete(uid)
      }

      const w = lienzo.clientWidth
      const h = lienzo.clientHeight
      Object.assign(capa.style, {
        left: `${lienzo.offsetLeft}px`, top: `${lienzo.offsetTop}px`,
        width: `${w}px`, height: `${h}px`,
      })
      cam.updateMatrixWorld()
      const enPantalla = (x, y, z) => {
        punto.set(x, y, z).project(cam)
        return [((punto.x + 1) / 2) * w, ((1 - punto.y) / 2) * h]
      }
      const ven = []
      for (const o of barras.values()) {
        // Con el cuerpo fuera de la pantalla no hay barra; con medio cuerpo dentro, se arrima.
        const [cx, cy] = enPantalla(o.x, o.y + o.s, o.z)
        const fuera = cx < 0 || cx > w || cy < 0 || cy > h
        o.el.hidden = fuera
        if (fuera) continue
        const [x, y] = enPantalla(o.x, o.y + o.s * 2.6, o.z)
        ven.push({
          o, x: acota(x - ANCHO / 2, AIRE, w - ANCHO - AIRE), y: acota(y - ALTO, AIRE, h - ALTO - AIRE),
        })
      }
      // Que no se tapen: la de más abajo se queda en su sitio y las demás suben; arriba del todo,
      // bajan.
      ven.sort((a, c) => c.y - a.y)
      const puestas = []
      const choca = (x, y) => puestas.find((p) => (
        Math.abs(p.x - x) < ANCHO + AIRE && Math.abs(p.y - y) < ALTO + AIRE))
      for (const v of ven) {
        let { y } = v
        for (let p = choca(v.x, y); p; p = choca(v.x, y)) y = p.y - ALTO - AIRE
        if (y < AIRE) {
          y = v.y
          for (let p = choca(v.x, y); p; p = choca(v.x, y)) y = p.y + ALTO + AIRE
        }
        puestas.push({ x: v.x, y })

        const { el, estela, vida, fogonazo, queda, antes, golpe } = v.o
        const salto = calma ? 1 : 1 + golpe * golpe * 0.3
        el.style.transform = `translate(${Math.round(v.x)}px, ${Math.round(y)}px) scale(${salto})`
        // El hueco de dentro: el ancho menos los bordes.
        const dentro = ANCHO - 4
        const largo = queda * dentro
        const claro = antes > queda ? max(antes * dentro, largo + MINIMO) : largo
        vida.style.width = `${largo}px`
        estela.style.width = `${min(dentro, claro)}px`
        fogonazo.style.opacity = golpe * golpe
      }
    },
    cierra() {
      capa.remove()
      barras.clear()
    },
  }
}
