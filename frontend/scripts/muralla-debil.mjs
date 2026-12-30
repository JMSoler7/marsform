/**
 * Comprueba el punto débil del gigante de «La muralla avanza» sin pintar nada:
 *
 *   node frontend/scripts/muralla-debil.mjs
 *
 * - una bala en el punto durante la levantada quita el daño entero, también con menudos alrededor;
 * - la misma bala fuera de la levantada, o fuera del punto, quita lo de siempre;
 * - con daño suficiente no hay pisotón (ni autómatas heridos ni tramos bajados) y se tambalea, sin
 *   pisar ni andar;
 * - sin daño suficiente, pisa.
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
const { crearPartida, puntoDebil, enPlano, DEBIL } = await vite.ssrLoadModule(
  '/src/game/muralla/simulacion.js')

const DT = 1 / 30
const arma = catalogo.tirador
const raso = catalogo.automatas.find((a) => a.key === 'raso')

/** Una partida sin horda, con un gigante en (6, 0) y un autómata quieto y sin cañón a su lado. */
function monta() {
  const J = crearPartida({
    semilla: 1,
    alturas: [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5],
    automatas: [{ ...raso, id: 1, nombre: 'Trípode', disparo: 0, vida: 1000 }],
    tirador: arma,
    dificultad: {
      anillo: 3, horda: 0, gigantes: 0, tope: 40, vida_bichos: 1, velocidad_bichos: 1,
      duracion_maxima: 600,
    },
  })
  const g = J.bicho(2, 6, 0)
  Object.assign(J.bots[0], { x: 9.5, z: 0, tx: 9.5, tz: 0 })
  return { J, g, sucesos: [] }
}

function paso({ J, sucesos }) {
  J.paso(DT)
  sucesos.push(...J.sucesos.splice(0))
}

/** Avanza hasta que el gigante empieza a levantar las patas. */
function levanta(M) {
  for (let t = 0; t < 10 && !(M.g.wind > 0); t += DT) paso(M)
  assert.ok(M.g.wind > 0, 'el gigante no levanta las patas')
  return M
}

/** Dónde hay que apuntar para dar en su punto débil. */
const diana = (g) => {
  const p = puntoDebil(g)
  return enPlano(p.x, p.y, p.z)
}

/** Un tiro suelto a (x, z): lo que le quita al gigante. */
function tiro(M, [x, z]) {
  const antes = M.g.hp
  Object.assign(M.J.mando, { tiro: { x, z }, pulso: true })
  M.J.tirador.fire = 0
  paso(M)
  return antes - M.g.hp
}

const cerca = (a, b, que) => assert.ok(Math.abs(a - b) < 1e-9, `${que}: ${a} en vez de ${b}`)

// En el punto, durante la levantada.
const M = levanta(monta())
const punto = diana(M.g)
cerca(tiro(M, punto), arma.dano, 'en el punto')

// Con menudos encima del punto, sigue dando en el punto.
const menudos = [0, 1, 2, 3].map((i) => M.J.bicho(0, punto[0] + Math.cos(i) * 0.3, punto[1] + Math.sin(i) * 0.3))
cerca(tiro(M, punto), arma.dano, 'con menudos alrededor')
assert.ok(menudos.every((b) => b.hp === b.hp0), 'la bala del punto se la lleva un menudo')

// Fuera del punto, en la levantada.
const F = levanta(monta())
cerca(tiro(F, [F.g.x, F.g.z + 1]), arma.dano * arma.gigante, 'fuera del punto')

// La misma bala, con el gigante en el mismo sitio y sin levantar las patas.
assert.equal(puntoDebil(monta().g), null, 'el punto está abierto sin levantar las patas')
const S = levanta(monta())
const sitio = diana(S.g)
Object.assign(S.g, { wind: 0, slam: 99 })
assert.equal(puntoDebil(S.g), null, 'el punto sigue abierto al bajar las patas')
cerca(tiro(S, sitio), arma.dano * arma.gigante, 'fuera de la levantada')

/** Lo que hay que mirar para saber si ha pisado. */
const estado = ({ J }) => ({ vida: J.bots[0].hp, muro: J.segs.map((s) => s.h) })

/** Dispara al punto, en una levantada, las balas que se digan y espera a que acabe. */
function levantada(balas) {
  const M = levanta(monta())
  // Un tramo a los pies, para que el pisotón tenga qué tumbar.
  Object.assign(M.g, { sx: M.J.segs[3].mx, sz: M.J.segs[3].mz })
  Object.assign(M.J.bots[0], { x: M.g.sx - 1, z: M.g.sz, tx: M.g.sx - 1, tz: M.g.sz })
  const antes = estado(M)
  const p = diana(M.g)
  for (let i = 0; i < balas; i++) tiro(M, p)
  for (let t = 0; t < DEBIL.levanta && M.g.wind > 0; t += DT) paso(M)
  return { M, antes, pisotones: M.sucesos.filter((e) => e.tipo === 'pisoton').length }
}

// Con daño suficiente: ni pisotón, ni heridos, ni tramos; parado un rato.
const bastan = Math.ceil(DEBIL.corta / arma.dano)
const corta = levantada(bastan)
assert.equal(corta.pisotones, 0, 'pisa aunque le han dado bastante')
assert.deepEqual(estado(corta.M), corta.antes, 'hiere o tumba sin pisar')
assert.ok(corta.M.g.tambaleo > 0, 'no se tambalea')
assert.equal(puntoDebil(corta.M.g), null, 'el punto sigue abierto')
const { x, z } = corta.M.g
for (let t = 0; t < DEBIL.tambaleo - 0.2; t += DT) paso(corta.M)
assert.ok(Math.hypot(corta.M.g.x - x, corta.M.g.z - z) < 0.2, 'anda tambaleándose')
assert.ok(!(corta.M.g.wind > 0), 'vuelve a levantar las patas tambaleándose')
for (let t = 0; t < 6 && !(corta.M.g.wind > 0); t += DT) paso(corta.M)
assert.ok(corta.M.g.wind > 0 && corta.M.g.picado === 0, 'no vuelve a pisar, o arrastra el daño')

// Sin daño suficiente, pisa como antes.
const pisa = levantada(bastan - 1)
assert.equal(pisa.pisotones, 1, 'no pisa')
assert.ok(pisa.M.J.bots[0].hp < pisa.antes.vida, 'el pisotón no hiere')
assert.ok(pisa.M.J.segs[3].h < pisa.antes.muro[3], 'el pisotón no tumba')
assert.ok(!(pisa.M.g.tambaleo > 0), 'se tambalea sin daño suficiente')

await vite.close()
console.log('✓ punto débil del gigante')
