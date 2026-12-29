/** PROTOTIPO. Lo que pasa entre saqueo y saqueo: las mejoras, los precios y qué cañones se ofrecen. */
import { azar } from '../game/muralla/geometria.js'
import { TIPOS } from './simulacion.js'

export const MEJORAS = {
  dano: { nombre: 'Ametralladora', da: (n) => `Daño +${n * 15} %`, coste: 260, material: 'metales', max: 8 },
  vida: { nombre: 'Blindaje', da: (n) => `Vida +${n * 18} %`, coste: 240, material: 'metales', max: 8 },
  canon: { nombre: 'Cañonazo', da: (n) => `Recarga −${Math.round((1 - 0.9 ** n) * 100)} %, área +${n * 8} %`, coste: 280, material: 'hielo', max: 6 },
  escolta: { nombre: 'Escolta', da: (n) => `Vida y daño +${n * 18} %`, coste: 240, material: 'hielo', max: 8 },
}
export const RECURSOS = { monedas: 'Monedas', metales: 'Metales', hielo: 'Hielo' }
export const nueva = () => ({ monedas: 0, metales: 0, hielo: 0, mejoras: { dano: 0, vida: 0, canon: 0, escolta: 0 }, viajes: 0, record: 0, semilla: 1 + Math.floor(Math.random() * 1e6) })

export function precio(k, n) {
  const m = MEJORAS[k]
  return { monedas: Math.round((m.coste * 1.6 ** n) / 10) * 10, [m.material]: n ? Math.round(6 * 1.5 ** (n - 1)) : 0, de: m.material }
}
/** El nivel de los cañones: sube con lo que llevas mejorado, más despacio que tú. */
export const nivelDe = (g) => 1 + Math.floor(Object.values(g.mejoras).reduce((a, b) => a + b, 0) / 2.5)

/** Tres cañones, uno de cada cosa, y nunca dos del mismo tipo. */
export function ofertas(g) {
  const R = azar(g.semilla * 31 + g.viajes * 977)
  const tipos = Object.keys(TIPOS).map((k) => [R(), k]).sort((a, b) => a[0] - b[0]).map((o) => o[1])
  if (!g.viajes) { tipos.splice(tipos.indexOf('tranquilo'), 1); tipos.unshift('tranquilo') }
  return ['monedas', 'metales', 'hielo'].map((recurso, i) => ({ recurso, tipo: tipos[i], semilla: 1 + Math.floor(R() * 1e6), nivel: nivelDe(g) }))
}
export function datosDe(g, o) {
  const { dano, vida, canon, escolta } = g.mejoras
  return {
    ...o,
    automatas: [
      { id: 0, chasis: 'raso', nombre: 'Trípode', nivel: 1 + dano, serie: 1 + 0.15 * dano, blindaje: (1 + 0.18 * vida) / (1 + 0.15 * dano), recarga: 5 * 0.9 ** canon, area: 1 + 0.08 * canon, velocidad: 8, vida: 100 },
      { id: 1, chasis: 'cryo', nombre: 'Nevera', nivel: 1 + escolta, serie: 1 + 0.18 * escolta, recarga: 7, velocidad: 8, vida: 100 },
      { id: 2, chasis: 'remachadora', nombre: 'Remachadora', nivel: 1 + escolta, serie: 1 + 0.18 * escolta, recarga: 7, velocidad: 8, vida: 100 },
    ],
  }
}
