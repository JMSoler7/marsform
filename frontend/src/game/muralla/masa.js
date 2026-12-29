/**
 * La horda que espera en «La muralla avanza» (`docs/diseno.md` §18): una masa que rodea la celda por
 * los tres lados de fuera (por el de la colonia no hay nadie), siempre más allá de lo que ve la
 * cámara. Cada bicho tiene su sitio y no es más que eso, una posición que se mueve: sin caminos, sin
 * choques y sin dibujo en 3D. La masa se arremolina, se cierra sobre la celda y se vacía.
 *
 * Un sitio se dice con dos números: `u`, por dónde de la «U» que rodea la celda (0, junto a la
 * colonia por el norte; 1, junto a ella por el sur), y `p`, su fondo en la masa (de 0 a 1).
 */
import { azar, campo, clamp } from './geometria'

const { abs, atan2, ceil, cos, exp, hypot, max, min, PI, sin, sqrt } = Math

// A cuánto de lo que se ve queda el borde de la masa: al empezar y cuando ya se ha cerrado, y en
// cuántos segundos se cierra.
const MARGEN = { final: 1, sobra: 4, plazo: 45 }
// El fondo de la masa: lo que ocupa cada bicho, sus topes y lo que encoge al cerrarse.
const HUECO = 2.4
const FONDO = [2, 10]
const APRIETA = 0.3
// Lo más deprisa que se corre un sitio a lo largo de la masa: al repartirse y al desprenderse.
const REPARTE = 1.5
const DESPRENDE = 6
// Por dónde empieza y acaba la «U», junto a la colonia (que está en x = -12).
const DESDE = -10
// Lo ancho que es el trozo que se desprende, en partes de la «U».
const TROZO = 0.05
const AUREO = (sqrt(5) - 1) / 2
// Cada cuánto se mueve la masa: las veces que se pinta el minimapa. No hace falta más.
const CADA = 1 / 15

/** El borde de la masa: tres lados a `margen` de lo que se ve, con las dos esquinas redondeadas. */
function contorno(vista, margen, radio) {
  const { zN, zS, hwN, hwS } = vista
  const ne = [4 + hwN, zN]
  const se = [4 + hwS, zS]
  const l = hypot(se[0] - ne[0], se[1] - ne[1])
  // La normal del lado este, hacia fuera.
  const este = atan2(-(se[0] - ne[0]) / l, (se[1] - ne[1]) / l)
  const recta = (a, b, n) => ({ largo: hypot(b[0] - a[0], b[1] - a[1]), a, b, n })
  const esquina = (c, n0, n1) => ({ largo: (n1 - n0) * (margen + radio), c, n0, n1 })
  const trozos = [
    recta([DESDE, zN], ne, -PI / 2), esquina(ne, -PI / 2, este), recta(ne, se, este),
    esquina(se, este, PI / 2), recta(se, [DESDE, zS], PI / 2),
  ]
  return { trozos, largo: trozos.reduce((a, t) => a + t.largo, 0), margen }
}

/** Deja en `o.x` y `o.z` el punto de la «U» a `u`, `fuera` unidades más allá de lo que se ve. */
function punto(borde, u, fuera, o = {}) {
  let s = clamp(u) * borde.largo
  let i = 0
  // Con `u` = 1 el redondeo puede dejar algo de más: se queda al final del último.
  for (; i < borde.trozos.length - 1 && s > borde.trozos[i].largo; i++) s -= borde.trozos[i].largo
  const t = borde.trozos[i]
  const k = t.largo ? min(1, s / t.largo) : 0
  const n = t.c ? t.n0 + (t.n1 - t.n0) * k : t.n
  o.x = (t.c ? t.c[0] : t.a[0] + (t.b[0] - t.a[0]) * k) + cos(n) * fuera
  o.z = (t.c ? t.c[1] : t.a[1] + (t.b[1] - t.a[1]) * k) + sin(n) * fuera
  return o
}

export function crearMasa({ semilla, total, gigantes }) {
  const R = azar(semilla ^ 0x6d61)
  let vista = campo()
  let meta = vista
  let t = 0
  let borde
  let fondo = 0
  // Lo que falta por mover.
  let debe = 0

  const sitio = (u, p, gigante) => ({ u, p, fase: R() * 2 * PI, gigante, orden: null, x: 0, z: 0 })
  // Repartidos a lo largo, en orden; el fondo, con la razón áurea, para que no salgan filas.
  let esperan = Array.from(
    { length: total }, (_, i) => sitio((i + 0.5) / total, (i * AUREO) % 1, false))
  // Los gigantes que faltan, en el lado de enfrente.
  const grandes = Array.from(
    { length: gigantes }, (_, i) => sitio(0.5 + (i % 2 ? 0.07 : -0.07) * ceil(i / 2), 0.5, true))

  const margen = () => MARGEN.final + MARGEN.sobra * exp(-t / MARGEN.plazo)
  const fondoDe = (n) => clamp((n * HUECO) / (borde?.largo ?? 150), ...FONDO)
    * (1 - APRIETA * (1 - exp(-t / MARGEN.plazo)))

  /** Coloca un sitio: su remolino, coherente con el de sus vecinos, nunca le deja quieto. */
  function coloca(o) {
    const a = 0.9 * t + o.u * 40 + o.p * 3
    const b = 1.7 * t - o.u * 90 + o.fase * 0.5
    const u = o.u + (1.6 * sin(a) + 0.6 * sin(b)) / borde.largo
    // Nunca por delante del borde: ahí empieza lo que se ve.
    const hondo = max(0, o.p * fondo + 1.1 * cos(a) + 0.5 * cos(b))
    punto(borde, u, borde.margen + hondo, o)
  }

  function rehace() {
    borde = contorno(vista, margen(), fondo / 2)
    for (const o of esperan) coloca(o)
    for (const o of grandes) coloca(o)
  }

  borde = contorno(vista, margen(), 3)
  fondo = fondoDe(total)
  rehace()

  /** Por dónde de la «U» cae la dirección de (x, z) vista desde la celda. */
  function frente(x, z) {
    const angulo = atan2(z, x)
    let mejor = 0.5
    let menos = Infinity
    for (let i = 0; i <= 80; i++) {
      const p = punto(borde, i / 80, borde.margen)
      const d = abs(atan2(p.z, p.x) - angulo)
      if (d < menos) {
        menos = d
        mejor = i / 80
      }
    }
    return mejor
  }

  return {
    /** Los que esperan, sin los gigantes, y los gigantes que faltan. */
    get esperan() { return esperan },
    get gigantes() { return grandes },
    get vista() { return vista },
    /**
     * Lo que ve la cámara (`geometria.campo`). Antes de empezar vale al momento; después la masa se
     * corre poco a poco hasta allí.
     */
    encuadra(nueva) {
      meta = nueva
      if (t) return
      vista = nueva
      rehace()
    },
    /** Lo que ocupa como mucho, para el minimapa. No cambia mientras se juega. */
    limites() {
      const v = meta
      const fuera = MARGEN.final + MARGEN.sobra + clamp((total * HUECO) / 150, ...FONDO) + 2
      return { x1: 4 + v.hwN + fuera, z0: v.zN - fuera, z1: v.zS + fuera }
    },
    paso(pasa) {
      t += pasa
      debe += pasa
      if (debe < CADA) return
      const dt = debe
      debe = 0
      if (vista !== meta) {
        const k = min(1, dt * 2)
        vista = Object.fromEntries(
          Object.entries(vista).map(([c, v]) => [c, v + (meta[c] - v) * k]))
        if (abs(vista.hwN - meta.hwN) < 0.01) vista = meta
      }
      fondo += (fondoDe(esperan.length) - fondo) * min(1, dt)
      const libres = esperan.reduce((a, o) => a + (o.orden === null ? 1 : 0), 0)
      let n = 0
      const hacia = (o, u, v) => {
        const tope = (v * dt) / borde.largo
        o.u += clamp((u - o.u) * min(1, dt * 1.5), -tope, tope)
      }
      for (const o of esperan) {
        if (o.orden === null) {
          // Los que quedan se reparten los huecos, sin cambiar de orden: la masa sigue entera.
          hacia(o, (n++ + 0.5) / libres, REPARTE)
          continue
        }
        // Los que se desprenden se juntan delante de su tramo.
        hacia(o, o.destino, DESPRENDE)
        o.p = max(0, o.p - dt * 0.4)
      }
      rehace()
    },
    /**
     * Desprende `n` de los que esperan sin orden, los más cercanos al lado de la masa que da al
     * tramo `seg`. Devuelve sus sitios.
     */
    desprende(n, seg) {
      const u = frente(seg.mx, seg.mz)
      const lista = esperan.filter((o) => o.orden === null)
        .map((o) => [o, abs(o.u - u) * 6 + o.p * 0.3])
        .sort((a, c) => a[1] - c[1])
        .slice(0, n)
        .map(([o]) => o)
      for (const o of lista) {
        o.orden = seg.i
        o.va = null
        o.destino = clamp(u + (o.fase / (2 * PI) - 0.5) * TROZO)
      }
      return lista
    },
    /** `o` deja de esperar. */
    saca(o) {
      if (o.gigante) grandes.splice(grandes.indexOf(o), 1)
      else esperan = esperan.filter((otro) => otro !== o)
    },
    /**
     * Corre a lo largo de la masa al que no puede salir de donde está; si ya tiene orden de salir,
     * adonde va. El sentido se fija la primera vez, para no ir y venir dentro de una piedra, y solo
     * cambia al llegar a un extremo.
     */
    aparta(o, dt) {
      const clave = o.orden === null ? 'u' : 'destino'
      o.va ??= o[clave] < 0.5 ? 1 : -1
      o[clave] = clamp(o[clave] + (o.va * DESPRENDE * dt) / borde.largo)
      if (o[clave] === 0) o.va = 1
      else if (o[clave] === 1) o.va = -1
    },
  }
}
