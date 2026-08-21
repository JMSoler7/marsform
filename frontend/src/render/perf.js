/**
 * El presupuesto de fotograma, medido.
 *
 * Toda la optimización del mapa se apoya en una idea: **el coste por fotograma es un
 * presupuesto, no una consecuencia.** Un mapa que dibuja «todos los bichos que hay» se pone
 * más lento cuanto mejor va la partida, que es exactamente al revés de lo que tiene que pasar.
 * Así que se mide lo que cuesta cada capa, y la capa de bichos se recorta sola para caber.
 *
 * Dos piezas, y las dos hacen falta:
 *
 * - **La medida.** `span()` cronometra un tramo del dibujo y guarda una media móvil. Sin esto
 *   se afina a ciegas: se cambia un número, parece que va mejor, y no hay forma de saber si es
 *   verdad o es que la ventana estaba más pequeña.
 * - **La reacción.** `budgetScale()` devuelve un factor de 0,25 a 1 según lo que esté costando
 *   la capa de bichos. Si el navegador es lento, o la pestaña está en un portátil con la
 *   batería baja, o alguien ha abierto el mapa a pantalla completa con la colonia entera a la
 *   vista, hay menos bichos y sigue a sesenta.
 *
 * La superposición se enciende con `?perf` en la URL o con la tecla `p`. No es una herramienta
 * de usuario: es la única forma honesta de decir «esto va a 60» en vez de «esto parece que va
 * bien en mi máquina».
 */

/** A cuántos milisegundos por fotograma se quiere la capa de bichos. */
const BUG_TARGET_MS = 4.5
/**
 * Por encima de cuántos milisegundos de fotograma se considera que la máquina no llega.
 *
 * Dieciocho son unos cincuenta y cinco fotogramas por segundo: el punto en el que el paneo deja
 * de sentirse continuo. Quien lo consulta es la marea, que es una capa de puro adorno y la
 * primera que tiene que caer — recortar bichos por un problema de relleno de pantalla no arregla
 * nada y encima empobrece el mapa.
 */
const FRAME_LIMIT_MS = 18
/** Cuánto se puede recortar el presupuesto de bichos como máximo. */
const MIN_SCALE = 0.25

let enabled = false
try {
  enabled = new URLSearchParams(window.location.search).has('perf')
} catch { /* sin window, da igual */ }

/** Medias móviles por tramo: `{ ms, peak }`. */
const spans = new Map()
/** Contadores del último fotograma, que los pone quien dibuja. */
let counters = {}
let frameMs = 0
let fps = 0
let scale = 1

const ema = (prev, next, k = 0.12) => (prev == null ? next : prev + (next - prev) * k)

export function togglePerf() {
  enabled = !enabled
  return enabled
}

/**
 * Cronometra un tramo del dibujo. Devuelve la función que lo cierra.
 *
 * Se mide **siempre**, no solo con la superposición encendida, porque de la medida de la capa
 * de bichos depende el presupuesto. Dos `performance.now()` por capa y por fotograma es un
 * coste que no se nota; un mapa que se atasca, sí.
 */
export function span(name) {
  const started = performance.now()
  return () => {
    const took = performance.now() - started
    const prev = spans.get(name)
    spans.set(name, {
      ms: ema(prev?.ms, took),
      peak: Math.max(prev?.peak ?? 0, took),
    })
    return took
  }
}

/** Lo que dura el fotograma completo, y de paso el ajuste del presupuesto. */
export function frame(totalMs, dtSeconds) {
  frameMs = ema(frameMs || null, totalMs)
  if (dtSeconds > 0) fps = ema(fps || null, 1 / dtSeconds, 0.08)

  // El presupuesto sigue a la capa de bichos y no al fotograma entero: si lo que va lento es
  // el terreno o la niebla, quitar bichos no lo arregla y solo empobrece el mapa.
  const bugs = spans.get('bichos')?.ms
  if (bugs != null) {
    if (bugs > BUG_TARGET_MS) scale = Math.max(MIN_SCALE, scale - 0.04)
    else if (bugs < BUG_TARGET_MS * 0.6) scale = Math.min(1, scale + 0.02)
  }
}

/** El factor por el que multiplicar un presupuesto de sprites. */
export function budgetScale() {
  return scale
}

/** Si el fotograma va largo. Lo miran las capas que se pueden dejar de dibujar sin más. */
export function frameOverBudget() {
  return frameMs > FRAME_LIMIT_MS
}

/** Lo que quiera contar quien dibuja: sprites pintados, celdas, parches. */
export function count(next) {
  counters = next
}

/**
 * La superposición. En píxeles de pantalla, así que se llama con la transformación ya
 * restaurada y al final de todo.
 */
export function drawPerfOverlay(ctx, w, h) {
  if (!enabled) return
  const lines = [
    `${fps.toFixed(0)} fps · fotograma ${frameMs.toFixed(1)} ms`,
    ...[...spans.entries()].map(([name, s]) => `${name} ${s.ms.toFixed(2)} ms (max ${s.peak.toFixed(1)})`),
    ...Object.entries(counters).map(([name, value]) => `${name} ${value}`),
    `presupuesto ×${scale.toFixed(2)}`,
  ]

  // Abajo a la izquierda, que es la única esquina del mapa que la interfaz DOM no tapa: la barra
  // de recursos se come el borde de arriba y el panel lateral, la derecha entera.
  const pad = 8
  const lh = 14
  const boxW = 232
  const boxH = pad * 2 + lines.length * lh
  const x = 12
  const y = h - boxH - 12

  ctx.save()
  ctx.fillStyle = 'rgba(12,8,6,.82)'
  ctx.fillRect(x, y, boxW, boxH)
  ctx.strokeStyle = 'rgba(224,163,58,.5)'
  ctx.lineWidth = 1
  ctx.strokeRect(x + 0.5, y + 0.5, boxW - 1, boxH - 1)
  ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace'
  ctx.textBaseline = 'top'
  lines.forEach((line, i) => {
    ctx.fillStyle = i === 0 ? '#E0A33A' : '#D8C4A0'
    ctx.fillText(line, x + pad, y + pad + i * lh)
  })
  ctx.restore()
}
