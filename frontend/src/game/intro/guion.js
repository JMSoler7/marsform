/** Lo que comparten los guiones de la intro: valores que pasan por unas claves en el tiempo. */
import { clamp } from '../muralla/geometria'

const { min } = Math

export const suave = (u) => u * u * (3 - 2 * u)
export const recta = (u) => u

/**
 * Un valor (o una terna) que pasa por `claves`, `[t, v]`, frenando en cada una. Una clave puede
 * traer su curva, `[t, v, curva]`, para el tramo que acaba en ella.
 */
export function pista(claves, curva = suave) {
  return (t) => {
    if (t <= claves[0][0]) return claves[0][1]
    for (let i = 0; i < claves.length - 1; i++) {
      const [a, p] = claves[i]
      const [b, q, suya] = claves[i + 1]
      if (t >= b) continue
      const u = (suya ?? curva)((t - a) / (b - a))
      return Array.isArray(p) ? p.map((v, k) => v + (q[k] - v) * u) : p + (q - p) * u
    }
    return claves[claves.length - 1][1]
  }
}

/** Lo que se ve (de 0 a 1) algo que entra en `a` y sale en `b`, fundiendo `f` segundos. */
export const entra = (t, a, b, f = 0.8) => clamp(min((t - a) / f, (b - t) / f))

/** El letrero de la señal de una máquina: su nombre y su oficio, y «sin señal» desde `apagon`. */
export function senal(t, nombre, oficio, [sale, seVa], apagon, fin) {
  const perdida = t >= apagon
  return {
    senal: [nombre, perdida ? 'sin señal' : oficio],
    perdida,
    // Parpadea al perderse.
    seSenal: perdida
      ? entra(t, apagon, fin, 0.25) * (t < apagon + 0.9 && Math.floor(t * 9) % 2 ? 0.25 : 1)
      : entra(t, sale, seVa, 0.4),
  }
}

/** Suelta de la escena lo que colgaba de `raiz`. Los materiales son del plató: se quedan. */
export function quita(scene, raiz) {
  scene.remove(raiz)
  raiz.traverse((o) => o.geometry?.dispose())
}
