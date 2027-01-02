/**
 * Lo que hace cada máquina a pie (#970), lo que se recuerda de una tecla (#977) y que los pilones
 * cambian de una celda a otra (#971), en las simulaciones de verdad. Falla si algo no se cumple.
 * Lo lanza `tests_incursion.py`.
 */
import assert from 'node:assert/strict'
import { crearIncursion } from '../src/game/incursion/simulacion.js'
import { RECUERDA } from '../src/game/incursion/peloton.js'
import { creaMapa } from '../src/game/pilones/mapas.js'
import { barajaContra } from '../src/game/pilones/simulacion.js'
import { azar } from '../src/game/muralla/geometria.js'

const PASO = 1 / 60
const maquina = (chasis, id, mas = {}) => ({
  id, chasis, nombre: chasis, nivel: 1, vida: 100, recarga: 5, velocidad: 8, ...mas,
})
const partida = (...escolta) => {
  const J = crearIncursion({
    semilla: 7, nivel: 1, tuneles: 2, sellados: [], primera: true,
    automatas: escolta.map((a, i) => (typeof a === 'string' ? maquina(a, i) : maquina(a.chasis, i, a))),
  })
  J.escolta.forEach((m) => { m.hab = 0 })
  return J
}
const pasa = (J, s) => { for (let t = 0; t < s; t += PASO) { J.paso(PASO); J.sucesos.length = 0 } }
/** Un bicho despierto, que no se muere, a `d` de la máquina. */
const pon = (J, d) => {
  const b = J.bicho(0, J.escolta[0].x + d, J.escolta[0].z)
  return Object.assign(b, { hp: 1e6, hp0: 1e6, dormido: false, sale: 0 })
}

// ---------- la habilidad de cada una ----------
{
  const J = partida('cryo'); const b = pon(J, 6)
  assert.ok(J.lanza(0, b.x, b.z) && b.fz > 1, 'la Nevera no congela')
  assert.ok(!J.lanza(0, b.x, b.z), 'se lanza sin recargar')
}
{
  const J = partida('mortero'); const b = pon(J, 6)
  J.lanza(0, b.x, b.z)
  pasa(J, 0.1)
  assert.ok(b.lento > 0, 'la barrera de la Oruga no frena')
}
{
  const J = partida('rodillo'); const b = pon(J, 5)
  J.lanza(0, b.x, b.z)
  pasa(J, 0.6)
  assert.ok(1e6 - b.hp >= 40, 'el Rodillo no arrolla')
}
{
  const J = partida('zumbador'); const b = pon(J, 6)
  J.lanza(0, b.x, b.z)
  assert.equal(b.cebo?.m, J.escolta[0], 'el Zumbador no atrae')
}
{
  const J = partida('remachadora', 'raso')
  Object.assign(J.escolta[1], { down: true, hp: 0 })
  J.yo.hp = J.yo.max * 0.3
  J.lanza(0)
  assert.ok(!J.escolta[1].down && J.yo.hp > J.yo.max * 0.6, 'la Remachadora no repara')
}
{
  const J = partida('raso'); const b = pon(J, 8)
  J.lanza(0, b.x, b.z)
  pasa(J, 1)
  assert.ok(1e6 - b.hp > 50, 'el Trípode no da el cañonazo')
}
// Sola, la Nevera frena a quien le da.
{
  const J = partida('cryo'); const b = pon(J, 6)
  let lento = 0
  for (let t = 0; t < 1; t += PASO) { J.paso(PASO); lento = Math.max(lento, b.lento) }
  assert.ok(lento > 0, 'las balas de la Nevera no frenan')
}

// ---------- el módulo Motor ----------
const anda = (velocidad) => {
  const J = partida({ chasis: 'cryo', velocidad })
  const [m] = J.escolta
  // Solo, para que no le distraiga nadie.
  J.bichos.forEach((b) => { b.dead = true })
  const x = m.x
  J.manda(m.x + 8, m.z)
  pasa(J, 0.5)
  return m.x - x
}
assert.ok(anda(11) > anda(7.5) * 1.25, 'el módulo Motor no se nota')

// ---------- lo pulsado un instante antes ----------
for (const [falta, sale] of [[RECUERDA * 0.6, true], [RECUERDA * 3, false]]) {
  const J = partida()
  J.yo.canon = falta
  J.mando.canon = true
  let tiros = 0
  for (let t = 0; t < RECUERDA * 5; t += PASO) {
    J.paso(PASO)
    tiros += J.sucesos.filter((e) => e.tipo === 'canonazo').length
    J.sucesos.length = 0
  }
  assert.equal(tiros, sale ? 1 : 0, `el cañonazo pulsado ${falta} s antes`)
}

// ---------- los pilones, distintos en cada celda ----------
const ordenes = new Set(); const cercos = new Set()
for (let s = 1; s <= 40; s++) {
  const orden = barajaContra(azar(s * 7919))
  assert.deepEqual([...orden].sort(), ['blindados', 'estampida', 'gigante', 'tunel', 'tunel'])
  assert.notEqual(orden[0], 'gigante')
  ordenes.add(orden.join())
  for (const forma of [0, 1, 2]) {
    const M = creaMapa(s * 7919, forma)
    cercos.add(M.pilones.flat().map((v) => v.toFixed(1)).join())
    for (const [i, [x, z]] of M.pilones.entries()) {
      assert.ok(Math.hypot(x, z) < 30 && x > M.muralla + 8, 'un pilón fuera de su sitio')
      for (const [px, pz, r] of M.penas) assert.ok(Math.hypot(px - x, pz - z) > r + 3, `el pilón ${i} en un peñasco`)
      // El tramo hasta el siguiente pasa lejos de la guarida.
      const sig = M.pilones[i + 1]
      if (!sig) continue
      const l = Math.hypot(sig[0] - x, sig[1] - z)
      assert.ok(Math.abs(x * sig[1] - z * sig[0]) / l > M.nido.r + 3, 'el muro toca la guarida')
    }
  }
}
assert.ok(ordenes.size > 15 && cercos.size === 120, 'los pilones se repiten')
console.log('Bien.')
