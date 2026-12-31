/**
 * Comprueba la máquina dormida de las celdas con taller (#859) sin pintar nada:
 *
 *   node frontend/scripts/muralla-dormida.mjs
 *
 * - por debajo de la mitad del muro duerme: ni se elige, ni se manda, ni dispara, ni construye, ni
 *   la hieren, ni sale en `caidos`;
 * - dormida no cuenta para la derrota;
 * - al llegar el muro a la mitad despierta con un aviso, se maneja y ya no se apaga;
 * - si la partida empieza por encima de la mitad, despierta al empezar;
 * - caída, se puede levantar y sigue sin salir en `caidos`.
 *
 * Lo pasan las pruebas del servidor (`tests_muralla.py`).
 */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createServer } from 'vite'

const catalogo = JSON.parse(await readFile(
  new URL('../../backend/src/marsform/catalogo/muralla.json', import.meta.url)))
const vite = await createServer({
  root: new URL('..', import.meta.url).pathname,
  logLevel: 'silent',
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
  appType: 'custom',
})
const { crearPartida, DESPIERTA } = await vite.ssrLoadModule('/src/game/muralla/simulacion.js')

const DT = 1 / 30
const raso = catalogo.automatas.find((a) => a.key === 'raso')

/**
 * Una partida sin horda, con un autómata y la máquina dormida, con todos los tramos a `altura`. Sin
 * cañón: sin horda, la primera baja levantaría el muro entero.
 */
function monta(altura) {
  return crearPartida({
    semilla: 1,
    alturas: Array(7).fill(altura),
    automatas: [{ ...raso, id: 1, nombre: 'Trípode', disparo: 0 }],
    dormida: { ...raso, chasis: 'raso', nombre: 'Taller' },
    dificultad: {
      anillo: 3, horda: 0, gigantes: 0, tope: 40, vida_bichos: 1, velocidad_bichos: 1,
      duracion_maxima: 600,
    },
  })
}

function avanza(J, segundos) {
  const sucesos = []
  for (let t = 0; t < segundos; t += DT) {
    J.paso(DT)
    sucesos.push(...J.sucesos.splice(0))
  }
  return sucesos
}

const sube = (J, altura) => { for (const s of J.segs) s.h = altura }

// Dormida.
{
  const J = monta(DESPIERTA - 0.05)
  const b = J.bots[1]
  assert.ok(b.dormida && b.id === null, 'no empieza dormida')
  J.elige(1)
  assert.equal(J.mando.sel, 0, 'se puede elegir dormida')
  // Ni aunque se la fuerce como elegida se mueve.
  J.mando.sel = 1
  const [x, z] = [b.x, b.z]
  Object.assign(J.mando, { x: 4, z: 0 })
  J.manda()
  J.habilidad(b)
  // Con un bicho a tiro.
  const bicho = J.bicho(0, b.x + 4, b.z)
  bicho.stun = 99
  const sucesos = avanza(J, 2)
  assert.deepEqual([b.x, b.z], [x, z], 'se mueve dormida')
  assert.equal(b.c, 0, 'usa la habilidad dormida')
  assert.equal(J.shells.length, 0, 'lanza dormida')
  assert.equal(b.junto, null, 'construye dormida')
  assert.ok(!sucesos.some((e) => e.tipo === 'despierta'), 'despierta antes de la mitad')
  assert.ok(b.dormida, 'despierta antes de la mitad')

  // Los bichos encima no la tocan.
  Object.assign(bicho, { x: b.x + 0.5, z: b.z, stun: 0 })
  J.bots[0].down = true
  const antes = b.hp
  const fin = avanza(J, 0.2)
  assert.equal(b.hp, antes, 'hieren a la dormida')
  assert.ok(fin.every((e) => e.tipo !== 'despierta'), 'despierta antes de la mitad')
  // Caídos todos los demás, se pierde.
  assert.ok(J.S.end && !J.S.ganada, 'la dormida cuenta para la derrota')
  assert.deepEqual(J.resultado().caidos, [1], 'la dormida sale en caidos')
}

// Despierta al llegar a la mitad.
{
  const J = monta(DESPIERTA - 0.05)
  avanza(J, 1)
  sube(J, DESPIERTA)
  const sucesos = avanza(J, 0.1)
  const b = J.bots[1]
  assert.ok(!b.dormida, 'no despierta a la mitad')
  assert.equal(sucesos.filter((e) => e.tipo === 'despierta').length, 1)
  assert.ok(sucesos.some((e) => e.tipo === 'di' && e.texto.includes('Taller')), 'sin aviso')
  J.elige(1)
  assert.equal(J.mando.sel, 1, 'despierta y no se puede elegir')
  Object.assign(J.mando, { x: b.x + 5, z: b.z })
  const x = b.x
  J.manda()
  J.habilidad()
  avanza(J, 0.5)
  assert.ok(b.x > x + 1, 'despierta y no se mueve')
  assert.ok(b.c > 0, 'despierta y no usa la habilidad')
  // Aunque el muro baje, no se apaga, y no vuelve a avisar.
  sube(J, 0.2)
  assert.ok(!avanza(J, 0.2).some((e) => e.tipo === 'despierta'))
  assert.ok(!b.dormida, 'se vuelve a apagar')

  // Caída, la levanta el otro; y no se manda al servidor.
  Object.assign(b, { down: true, hp: 0 })
  assert.deepEqual(J.resultado().caidos, [], 'la del taller sale en caidos')
  Object.assign(J.bots[0], { x: b.x - 1.5, z: b.z, tx: b.x - 1.5, tz: b.z })
  avanza(J, 3)
  assert.ok(!b.down, 'no se levanta')
  // Sola en pie, la partida sigue.
  J.bots[0].down = true
  b.x += 10
  avanza(J, 0.2)
  assert.ok(!J.S.end, 'despierta y no cuenta como autómata en pie')
}

// Empezando por encima de la mitad.
{
  const J = monta(DESPIERTA + 0.1)
  const sucesos = avanza(J, DT)
  assert.ok(!J.bots[1].dormida, 'no despierta al empezar')
  assert.ok(sucesos.some((e) => e.tipo === 'despierta'))
}

await vite.close()
console.log('✓ máquina dormida')
