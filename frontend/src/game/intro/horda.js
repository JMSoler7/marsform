/**
 * Los bichos de las escenas cortas de la intro: cada uno sale de lejos, corre derecho hacia la
 * máquina, se le agarra y, a su hora, se va. Lo que cambia de una escena a otra son los datos.
 */
import { animaBicho, cuerpoBicho } from '../muralla/bichos'

const { PI, cos, sin, min, max } = Math

/**
 * `pon(datos)` añade uno: `ang`, por dónde viene; `sale`, cuándo; `hasta`, a qué distancia se
 * agarra; `sube`, cuánto trepa; `seVa`, cuándo se marcha; `cae`, cuándo lo matan (si lo matan);
 * `lejos`, de dónde sale; `paso`, lo que corre. `salto`, `{ r, alto }`: lo que brinca al cruzar
 * un muro redondo de ese radio, centrado en el origen.
 */
export function crearHorda(raiz, moldes, altura, fx) {
  const bichos = []
  function pon({ gordo = false, lejos = 30, paso = 6.6, sube = 0, seVa = Infinity, cae = Infinity, ...datos }) {
    const v = cuerpoBicho(gordo ? 1 : 0, gordo ? 0.7 : 0.46, moldes)
    v.g.visible = false
    raiz.add(v.g)
    const o = {
      v, b: { run: true, stun: 0, wind: 0, bite: 0.8, ph: datos.ang * 7, sp: 1 },
      estado: 'corre', r: lejos, y: 0, lejos, paso, sube, seVa, cae, ...datos,
    }
    bichos.push(o)
    return o
  }

  /** Dónde estará uno en `t` si nadie lo para: a qué distancia del centro. */
  const distancia = (o, t) => max(o.hasta, o.lejos - max(0, t - o.sale) * o.paso)

  /** Un paso de todos. `centro`, `{ x, z }`, es la máquina. */
  function mueve(t, dt, centro) {
    for (const o of bichos) {
      const { v, b } = o
      if (o.estado === 'muerto') continue
      v.g.visible = t >= o.sale && o.r < o.lejos + 12
      if (!v.g.visible) continue
      if (t >= o.cae && o.estado === 'corre') {
        // Cae de lado, donde estaba.
        o.estado = 'muerto'
        v.g.rotation.x = (o.ang > 0 ? 1 : -1) * 1.45
        v.g.position.y += 0.25
        fx.burst(v.g.position.x, 1, v.g.position.z, 8, ['#728f16', '#3f5409', '#8c3418'], 5, { gota: 1 })
        continue
      }
      if (o.estado === 'corre') {
        o.r -= o.paso * dt
        b.ph += dt * 2 * o.paso
        if (o.r <= o.hasta) Object.assign(o, { estado: 'muerde', r: o.hasta })
      } else if (o.estado === 'muerde' && t >= o.seVa) {
        o.estado = 'huye'
      } else if (o.estado === 'huye') {
        // Se van a la carrera, aunque hayan venido andando.
        o.r += max(o.paso, 6.5) * dt
        o.y = max(0, o.y - dt * 3)
        b.ph += dt * 13
      }
      const muerde = o.estado === 'muerde'
      if (muerde) o.y = min(o.sube, o.y + dt * 4)
      b.run = !muerde
      b.bite = muerde ? 0.8 - ((t * 1.7 + o.ang) % 1) * 0.8 : 0.8
      const x = centro.x + cos(o.ang) * o.r
      const z = centro.z + sin(o.ang) * o.r
      // El muro está donde está, no alrededor de la máquina.
      const brinco = o.salto ? max(0, 1 - Math.abs(Math.hypot(x, z) - o.salto.r) / 1.3) : 0
      v.g.position.set(x, altura(x, z) + o.y + sin(brinco * PI / 2) * (o.salto?.alto ?? 0), z)
      v.g.rotation.set(0, o.estado === 'huye' ? -o.ang : PI - o.ang, 0)
      animaBicho(v, b, t, dt)
    }
  }
  return { bichos, pon, mueve, distancia }
}

/** La luz de una máquina que se apaga: late, falla desde `falla` y se va en `apagon`. De 0 a 1. */
export function vida(t, falla, apagon) {
  if (t >= apagon) return 0
  if (t < falla) return 1
  return (Math.floor(t * 12) % 3 === 0 ? 1 : 0.06) * (0.35 + (apagon - t) / (apagon - falla))
}
