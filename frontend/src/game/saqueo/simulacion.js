/**
 * Las reglas del saqueo, sin dibujo (`docs/diseno.md` §20): un campo abierto con seis vetas. Picar y
 * disparar hacen ruido, y el ruido trae hordas. Se llama a la nave desde cualquier sitio y se
 * aguanta hasta que baja; vaciadas las seis, viene sola. El combate es el de la incursión
 * (`../incursion/peloton.js`).
 *
 * `datos` es lo que contesta `saqueo/empezar`: cuánto vale cada veta y cuánto se salva lo dice el
 * servidor, que es quien paga. Las demás cifras, sin equilibrar: a ojo.
 */
import { azar } from '../muralla/geometria.js'
import { CASTAS, crearPeloton, YO } from '../incursion/peloton.js'
import { creaCampo } from './mapa.js'

export { CASTAS }

const { hypot, cos, sin, min, max, PI, sqrt, floor } = Math

export const PICA = { cerca: 3.6 }
export const NAVE = { tarda: 10, sola: 6, espera: 16, cerca: 3 }
/** Lo que sube el ruido, de 0 a 1: por segundo picando o disparando, por cañonazo y porque sí. */
export const RUIDO = { pica: 0.045, dispara: 0.034, canon: 0.035, solo: 0.012 }
/** Los segundos de aviso antes de que llegue la horda. */
export const AVISO = 4
// Lo que crece por veta vaciada lo que aguantan y lo que muerden.
const DURO = { vida: 0.3, dano: 0.42 }
// Lo propio de cada campo: cuántos bichos, cuántos gordos, lo que suena y los gigantes.
export const TIPOS = {
  tranquilo: { bichos: 0.8, gordos: 0.8, ruido: 0.85, gigantes: [] },
  enjambre: { bichos: 1.5, gordos: 0.4, ruido: 1, gigantes: [] },
  blindados: { bichos: 0.75, gordos: 2.6, ruido: 1, gigantes: [] },
  alerta: { bichos: 0.8, gordos: 1, ruido: 1.5, gigantes: [] },
  guarida: { bichos: 0.8, gordos: 1, ruido: 1, gigantes: [3, 5] },
}
// Lo que suelta cada casta al morir, sobre lo que valían las vetas en el prototipo (2.050): la
// unidad de este campo sale de lo que valen las suyas.
const SUELTA = [2, 6, 110]
const REFERENCIA = 2050
const TOPE = 80

export function crearSaqueo(datos) {
  const tipo = TIPOS[datos.tipo]
  const R = azar(datos.semilla ^ 0x1c5)
  const rr = (a, b) => a + R() * (b - a)
  const nivel = max(1, datos.nivel)
  const C = creaCampo(datos.semilla)
  // Con menos máquinas, menos bichos. Cuentan las que se tienen (`podian`), no las que se llevan.
  const acompanado = [0.65, 0.85, 1][min(2, max(datos.podian ?? 0, datos.automatas.length) - 1)]
  const cuantos = (n) => max(1, Math.round(n * acompanado * min(1.6, 1 + 0.07 * (nivel - 1))))
  // Cuanto más adentro, más duros.
  const aguante = (sala) => (1 + 0.09 * (nivel - 1)) * (1 + DURO.vida * sala)
  // Las monedas de los bichos: en un campo de material valen en la misma proporción que las vetas.
  const unidad = datos.monedas.reduce((a, b) => a + b, 0) / REFERENCIA

  const sucesos = []
  const emite = (tipo, o) => sucesos.push({ tipo, ...o })
  const S = {
    t: 0, fin: null, muertos: 0, temblor: 0, vacias: 0, monedas: 0, material: 0, soltado: 0,
    nave: null, oleada: 0, ruido: 0, hordas: 0, viene: null, picando: null, pleno: false,
  }
  const vetas = C.vetas.map(([x, z], i) => ({
    i, x, z, valor: datos.monedas[i], trae: datos.material[i], tarda: datos.pica[i], pica: 0,
    vacia: false,
  }))
  let sueltas = []
  const mando = { x: 0, z: 0, ax: 10, az: 0, fuego: false, canon: false, salto: false, nave: false }

  function acaba(fin) {
    if (S.fin) return
    S.fin = fin
    emite('fin', { ganada: fin === 'ganas' })
  }

  /** Al morir sueltan monedas, hasta el tope que paga el servidor. */
  function suelta(b) {
    // Los de las hordas sueltan poco: que no salga a cuenta quedarse a criarlos.
    if (!b.k && R() >= (b.suelto ? 0.12 : 0.4)) return
    const vale = min(datos.bichos - S.soltado,
      SUELTA[b.k] * (1 + 0.2 * b.sala) * unidad * (b.suelto && b.k < 2 ? 0.5 : 1))
    if (vale <= 0) return
    S.soltado += vale
    const n = [1, 2, 12][b.k]
    for (let i = 0; i < n; i++) {
      const a = rr(0, PI * 2)
      const o = { x: b.x + cos(a) * rr(0.3, 1.6 + b.k), z: b.z + sin(a) * rr(0.3, 1.6 + b.k), v: vale / n, t: 0 }
      C.encierra(o, 0.6)
      sueltas.push(o)
    }
  }

  const P = crearPeloton({
    automatas: datos.automatas, C, R, rr, S, mando, emite,
    reglas: {
      acaba,
      dano: (n, sala = 0) => n * (1 + 0.07 * (nivel - 1)) * (1 + DURO.dano * sala),
      cura: { yo: 3.5, otro: 3 },
      alMorir: suelta,
      alDisparar() { S.ruido += (RUIDO.dispara * YO.cadencia / P.yo.prisa) * tipo.ruido },
      alCanonear() { S.ruido += RUIDO.canon * tipo.ruido },
    },
  })
  const { yo, escolta, despierta, hiere } = P

  function nace(k, x, z, dormido = false, sala = S.vacias) {
    const vida = CASTAS[k].hp * aguante(k === 2 ? 0 : sala)
    return P.nace(k, x, z, dormido, vida, { sala, suelto: !dormido })
  }
  // Los que duermen junto a cada veta: más, y más gordos, cuanto más vale.
  vetas.forEach((v) => {
    const n = cuantos((7 + v.i * 7) * tipo.bichos)
    const gordos = Math.round(v.i * 1.6 * tipo.gordos)
    for (let i = 0; i < n + gordos; i++) {
      const a = rr(0, PI * 2)
      const q = 2.5 + 6 * sqrt(R())
      nace(i < n ? 0 : 1, v.x + cos(a) * q, v.z + sin(a) * q, true, v.i)
    }
    if (tipo.gigantes.includes(v.i)) nace(2, v.x + 5, v.z - 3, true, v.i)
  })

  /** De dónde viene la próxima: fuera de la vista, dentro del cráter y sin repetir el lado. */
  let ultimo = rr(0, PI * 2)
  function deDonde() {
    for (let i = 0; i < 40; i++) {
      const a = ultimo + PI + rr(-1.7, 1.7)
      const o = { x: yo.x + cos(a) * 27, z: yo.z + sin(a) * 27, a }
      if (C.pared(o.x, o.z).d > -2) continue
      ultimo = a
      return o
    }
    const o = { x: yo.x * 0.2, z: yo.z * 0.2 }
    return { ...o, a: Math.atan2(o.z - yo.z, o.x - yo.x) }
  }
  const vivos = () => P.bichos.reduce((n, b) => n + (!b.dead && !b.dormido), 0)
  function horda(o, n, gordos) {
    for (let i = 0; i < n; i++) nace(R() < gordos ? 1 : 0, o.x + rr(-3.5, 3.5), o.z + rr(-3.5, 3.5))
    emite('sale', { x: o.x, z: o.z })
  }

  function salen(dt) {
    if (S.viene) {
      S.viene.falta -= dt
      if (S.viene.falta <= 0) {
        const o = S.viene
        S.viene = null
        if (vivos() < TOPE - 15) {
          // Las grandes se parten en dos lados, y la flecha enseña los dos.
          if (o.otro) {
            horda(o, o.n >> 1, o.gordos)
            horda(o.otro, o.n >> 1, o.gordos)
          } else horda(o, o.n, o.gordos)
        }
      }
    }
    const avisa = (n, gordos, falta) => {
      const o = deDonde()
      S.viene = { ...o, n, gordos, falta, otro: S.vacias >= 3 ? deDonde() : null }
      emite('oleada')
    }
    if (S.nave) {
      // Con la nave en camino no hay barra que valga: llegan seguidas, y también se avisa de dónde.
      S.oleada -= dt
      if (S.oleada <= 0 && !S.viene) {
        S.oleada = 3.4
        avisa(cuantos((6 + S.vacias * 3.6) * (0.6 + tipo.bichos * 0.4)), 0.1 + S.vacias * 0.04, 1.5)
      }
      return
    }
    // Hasta la primera veta no hay prisa.
    if (S.vacias || S.picando) S.ruido += RUIDO.solo * dt
    if (S.ruido < 1 || S.viene) {
      S.ruido = min(1, S.ruido)
      return
    }
    S.ruido = 0
    S.hordas++
    avisa(cuantos((8 + S.hordas * 2.5 + S.vacias * 4) * (0.4 + tipo.bichos * 0.6)),
      min(0.5, (0.08 + S.vacias * 0.05) * tipo.gordos), AVISO)
  }

  function llama(falta, texto) {
    const p = C.pista(yo.x, yo.z)
    S.nave = { ...p, falta, tarda: falta, espera: NAVE.espera }
    S.oleada = 1
    emite('llama', p)
    emite('di', { texto, s: 2.6 })
  }

  function saqueo(dt) {
    S.picando = null
    for (const v of vetas) {
      if (v.vacia || hypot(v.x - yo.x, v.z - yo.z) > PICA.cerca) continue
      if (!v.pica) despierta(v.x, v.z, 11)
      S.picando = v
      S.ruido += RUIDO.pica * dt * tipo.ruido
      const antes = floor(v.pica * 8)
      v.pica = min(1, v.pica + dt / v.tarda)
      // Lo picado ya va a la bodega, a octavos.
      const trozos = floor(v.pica * 8) - antes
      if (trozos > 0) {
        S.monedas += (v.valor * trozos) / 8
        S.material += (v.trae * trozos) / 8
        emite('trozo', { x: v.x, z: v.z })
      }
      if (v.pica < 1) continue
      v.vacia = true
      S.vacias++
      emite('vacia', { x: v.x, z: v.z, i: v.i })
      if (S.vacias < vetas.length) {
        if (!S.nave) emite('di', { texto: `Veta vacía: quedan ${vetas.length - S.vacias}`, s: 2 })
        continue
      }
      S.pleno = true
      if (!S.nave) llama(NAVE.sola, 'Campo vacío: la nave viene a por ti')
    }

    for (const o of sueltas) {
      o.t += dt
      const q = hypot(o.x - yo.x, o.z - yo.z)
      if (q < 6 && o.t > 0.25) {
        const v = min(q, (9 + (6 - q) * 5) * dt)
        o.x += ((yo.x - o.x) / (q || 1)) * v
        o.z += ((yo.z - o.z) / (q || 1)) * v
      }
      if (q < 1.3) {
        o.fuera = true
        S.monedas += o.v
        emite('moneda', { x: o.x, z: o.z })
      }
    }
    sueltas = sueltas.filter((o) => !o.fuera)

    const n = S.nave
    if (mando.nave && !n) {
      llama(NAVE.tarda, 'Aguanta: la nave baja aquí')
      despierta(yo.x, yo.z, 14)
    }
    mando.nave = false
    if (!n) return
    if (n.falta > 0) {
      n.falta -= dt
      if (n.falta > 0) return
      emite('aterriza', { x: n.x, z: n.z })
      emite('di', { texto: '¡Sube a la nave!', s: 2 })
      // El chorro barre lo que haya debajo.
      for (const b of P.bichos) {
        if (!b.dead && hypot(b.x - n.x, b.z - n.z) < 5) hiere(b, 60, (b.x - n.x) / 5, (b.z - n.z) / 5)
      }
      return
    }
    n.espera -= dt
    if (hypot(yo.x - n.x, yo.z - n.z) < NAVE.cerca) acaba('ganas')
    else if (n.espera <= 0) {
      S.nave = null
      emite('di', { texto: 'La nave se ha ido', s: 2 })
    }
  }

  function paso(dt) {
    S.temblor = max(0, S.temblor - dt * 1.4)
    if (!S.fin) {
      S.t += dt
      P.mueve(dt)
      if (!S.fin) salen(dt)
      if (!S.fin) saqueo(dt)
    }
    P.remata(dt)
  }

  return {
    S, canon: C, recurso: datos.recurso, yo, escolta, vetas, mando, sucesos, paso, nivel,
    salva: datos.salva,
    get bichos() { return P.bichos },
    get sueltas() { return sueltas },
    get proyectiles() { return P.proyectiles },
    get orden() { return P.orden },
    manda: P.manda,
    lanza: P.lanza,
    /** Lo que se le manda al servidor. A medias (se recargó la página), cuenta como retirada. */
    resultado() {
      return {
        fin: S.fin ?? 'retirada',
        picado: vetas.map((v) => v.pica),
        monedas: S.monedas,
        material: S.material,
        duracion: S.t,
        caidos: P.todos.filter((m) => m.down).map((m) => m.id),
        // Para medir la dificultad: lo cerca que estuvo. El primero de `vida` eres tú.
        detalle: {
          muertos: S.muertos, hordas: S.hordas, vacias: S.vacias,
          vida: P.todos.map((m) => (m.down ? 0 : Math.round(m.hp / m.max * 100) / 100)),
        },
      }
    },
  }
}
