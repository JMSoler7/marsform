/**
 * Los túneles de la incursión, sin pintar: en la huida, nada nace junto a uno sellado, y sellar
 * cuesta lo mismo con cualquier taller. Lo llama `tests_incursion.py`.
 */
import assert from 'node:assert/strict'
import { CASTAS, crearIncursion, TUNEL } from '../src/game/incursion/simulacion.js'

const PASO = 1 / 30
const SEMILLAS = 400
const JUNTO = 7
const automata = (mejorado) => ({
  id: 1, chasis: 'raso', nombre: 'raso', nivel: mejorado ? 20 : 1, vida: mejorado ? 500 : 100,
  recarga: mejorado ? 2 : 5, velocidad: 8,
  ...(mejorado ? { area: 1.8, prisa: 1.6, doble: 0.5 } : {}),
})

// ---------- nada nace junto a un túnel sellado ----------
let nacidos = 0
let emboscadas = 0
let cerca = Infinity
for (let semilla = 1; semilla <= SEMILLAS; semilla++) {
  for (const caso of [{ primera: true, nivel: 1, tuneles: 3 }, { nivel: 1, tuneles: 3 },
    { nivel: 4, tuneles: 4 }, { nivel: 10, tuneles: 6 }]) {
    const J = crearIncursion({
      ...caso, semilla: semilla * 7919, sellados: [0, 1, 2, 3, 4, 5], automatas: [automata(false)],
    })
    const C = J.canon
    const donde = `semilla ${semilla}, nivel ${caso.nivel}, ${C.forma}`
    for (const [x, z] of C.emboscadas) {
      for (const t of J.tuneles) {
        assert.ok(Math.hypot(t.x - x, t.z - z) >= 12, `emboscada junto a un túnel: ${donde}`)
      }
    }
    emboscadas += C.emboscadas.length
    // Dos túneles encima uno de otro: del abierto saldrían pegados al sellado.
    for (const a of J.tuneles) {
      for (const b of J.tuneles) {
        assert.ok(a === b || Math.hypot(a.x - b.x, a.z - b.z) >= 8, `túneles juntos: ${donde}`)
      }
    }
    const vistos = new Set(J.bichos.map((b) => b.uid))
    const mira = () => {
      for (const b of J.bichos) {
        if (vistos.has(b.uid)) continue
        vistos.add(b.uid)
        nacidos++
        for (const t of J.tuneles) {
          const q = Math.hypot(t.x - b.cuna[0], t.z - b.cuna[1])
          cerca = Math.min(cerca, q)
          assert.ok(q >= JUNTO, `nace a ${q.toFixed(1)} de un túnel sellado: ${donde}`)
        }
      }
      // Se retiran, para que quepan los siguientes.
      for (const b of J.bichos) b.dead = true
      J.sucesos.length = 0
    }
    // La huida entera, del nido a la salida, a saltos.
    Object.assign(J.S, { fase: 'huida', cuenta: 1e9, oleada: 0 })
    const camino = C.camino.map((i) => C.nodos[i])
    for (let i = 1; i < camino.length; i++) {
      for (let k = 0; k < 6; k++) {
        const x = camino[i - 1][0] + ((camino[i][0] - camino[i - 1][0]) * k) / 6
        const z = camino[i - 1][1] + ((camino[i][1] - camino[i - 1][1]) * k) / 6
        if (Math.hypot(x - C.salida[0], z - C.salida[1]) < 8) continue
        Object.assign(J.yo, { x, z, hp: J.yo.max })
        J.S.oleada = 0
        J.paso(PASO)
        mira()
      }
    }
  }
}
assert.ok(nacidos > 0 && emboscadas > SEMILLAS * 4, 'casi no quedan emboscadas')

// ---------- sellar cuesta siempre lo mismo ----------
/** Una incursión sin bichos, contigo a `lejos` del túnel `i`, hacia dentro del cañón. */
function ante(semilla, nivel, mejorado, i, lejos) {
  const J = crearIncursion({
    semilla, nivel, tuneles: 6, sellados: [], automatas: [automata(mejorado)],
  })
  const t = J.tuneles[i]
  // Un sitio desde el que se ve, sin pared en medio.
  const [x, z] = Array.from({ length: 16 }, (_, k) => [
    t.x + Math.cos((k * Math.PI) / 8) * lejos, t.z + Math.sin((k * Math.PI) / 8) * lejos,
  ]).find(([px, pz]) => J.canon.pared(px, pz).d < -1.2 && J.canon.recto(px, pz, t.x, t.z, 0.1))
  for (const b of J.bichos) b.dead = true
  J.paso(PASO)
  Object.assign(J.yo, { x, z })
  Object.assign(J.mando, { ax: t.x, az: t.z })
  return [J, t]
}

/** Lo que se tarda en sellarlo solo disparando. */
function aTiros(semilla, nivel, mejorado, escudo = false) {
  const [J, t] = ante(semilla, nivel, mejorado, 0, 3.5)
  // Uno que no se muere ni se mueve, entre tú y el túnel.
  const tapa = escudo ? { uid: -1 } : null
  let s = 0
  while (!t.sellado && s < 30) {
    if (tapa) {
      Object.assign(tapa, {
        k: 0, d: CASTAS[0], x: (J.yo.x + t.x) / 2, z: (J.yo.z + t.z) / 2, hp: 1e9, dead: false,
        dormido: false, stun: 9, fz: 0, lento: 0, golpe: 0, sale: 0,
      })
      J.bichos.length = 0
      J.bichos.push(tapa)
    }
    // Aquí solo se mide lo que tarda: los que salen no te tumban.
    J.yo.hp = J.yo.max
    J.mando.fuego = true
    J.paso(PASO)
    J.sucesos.length = 0
    s += PASO
  }
  return s
}

for (let semilla = 1; semilla <= 40; semilla++) {
  for (const nivel of [1, 20]) {
    for (const mejorado of [false, true]) {
      for (let i = 0; i < 6; i++) {
        const [J, t] = ante(semilla * 7919, nivel, mejorado, i, 4)
        for (const sellado of [false, true]) {
          J.yo.canon = 0
          J.mando.canon = true
          for (let k = 0; k < 30; k++) J.paso(PASO)
          assert.equal(t.sellado, sellado,
            `dos cañonazos sellan y uno no: semilla ${semilla}, nivel ${nivel}, túnel ${i}`)
        }
      }
      for (const escudo of [false, true]) {
        const s = aTiros(semilla * 7919, nivel, mejorado, escudo)
        assert.ok(s > 7 && s < 14, `a tiros, unos 10 s: ${s.toFixed(1)}, escudo ${escudo}`)
      }
    }
  }
}
// ---------- la escolta sola no sella ----------
for (let semilla = 1; semilla <= 40; semilla++) {
  const J = crearIncursion({
    semilla: semilla * 7919, nivel: 1, tuneles: 6, sellados: [],
    automatas: ['raso', 'rodillo', 'raso'].map((chasis, id) => ({ ...automata(true), id, chasis })),
  })
  for (const t of J.tuneles) {
    for (let k = 0; k < 150; k++) {
      // Plantados en la boca, sin que tú dispares ni nadie caiga.
      for (const m of [J.yo, ...J.escolta]) Object.assign(m, { hp: m.max, down: false })
      Object.assign(J.yo, { x: t.x, z: t.z })
      J.paso(PASO)
    }
    assert.ok(!t.sellado && t.hp >= t.max * TUNEL.tope - 1e-9, 'la escolta sella sola')
  }
}
console.log(JSON.stringify({ nacidos, emboscadas, cerca: +cerca.toFixed(1) }))
