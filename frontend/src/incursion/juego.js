/** PROTOTIPO. Mandos, pantalla y sonido de la incursión. */
import { enciendeSonido, silencia, silenciado, SONIDOS } from '../game/muralla/sonido'
import { crearEscena } from './escena'
import { crearIA } from './ia'
import { ARISTAS, NIDO, NODOS } from './mapa'
import { CARGA, crearIncursion, YO } from './simulacion'

const $ = (id) => document.getElementById(id)
const q = new URLSearchParams(location.search)
let semilla = Number(q.get('s') ?? 7)
let J = crearIncursion(semilla)
const E = crearEscena($('campo'), J)
let estado = 'inicio'
let raton = null
const teclas = new Set()

function pon(e) {
  estado = e
  $('inicio').hidden = e !== 'inicio'; $('pausa').hidden = e !== 'pausa'; $('final').hidden = e !== 'final'
  $('hud').hidden = e === 'inicio'
  document.body.classList.toggle('jugando', e === 'juego')
  if (e !== 'juego') { teclas.clear(); J.mando.fuego = false; $(e)?.querySelector('button')?.focus({ preventScroll: true }) }
}
function empieza(nueva) {
  enciendeSonido()
  if (nueva) { J = crearIncursion(++semilla); E.otra(J) }
  avisa('Llega al nido. Los que duermen despiertan con el ruido', 3.4)
  pon('juego')
}
$('empezar').onclick = () => empieza(false)
$('otra').onclick = () => empieza(true)
$('seguir').onclick = () => pon('juego')
const sonido = () => { const s = silenciado(); $('sonido').textContent = s ? 'Poner sonido' : 'Quitar sonido' }
$('sonido').onclick = () => { silencia(!silenciado()); sonido() }
try { sonido() } catch { $('sonido').hidden = true }

const MUEVE = { KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] }
addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && (estado === 'juego' || estado === 'pausa')) { pon(estado === 'juego' ? 'pausa' : 'juego'); return }
  if (estado !== 'juego') return
  if (MUEVE[e.code]) teclas.add(e.code)
  else if (e.code === 'Space') { if (!e.repeat) J.mando.canon = true } else if (e.code.startsWith('Shift')) { if (!e.repeat) J.mando.salto = true } else if (e.code === 'KeyE') J.manda()
  else return
  e.preventDefault()
})
addEventListener('keyup', (e) => teclas.delete(e.code))
addEventListener('blur', () => { if (estado === 'juego' && !q.has('ia')) pon('pausa') })
addEventListener('pointermove', (e) => { raton = [e.clientX, e.clientY]; $('mira').style.transform = `translate(${e.clientX}px, ${e.clientY}px)` })
$('campo').addEventListener('pointerdown', (e) => {
  raton = [e.clientX, e.clientY]
  if (estado !== 'juego') return
  if (e.button === 0) J.mando.fuego = true
  if (e.button === 2) { const p = E.apunta(...raton); if (p) J.manda(...p) }
})
addEventListener('pointerup', (e) => { if (e.button === 0) J.mando.fuego = false })
addEventListener('contextmenu', (e) => e.preventDefault())

let reloj = 0
function avisa(t, s) { $('aviso').textContent = t; $('aviso').hidden = false; reloj = s }
const SUENA = { muerte: 'baja', estallido: 'estallido', canonazo: 'disparo', recalentada: 'recalentada', armalista: 'armalista', hielo: 'hielo', mordisco: 'mordisco', pisoton: 'aplasta', gigante: 'rugido', oleada: 'oleada', caida: 'caida', levanta: 'metal', recambio: 'metal', sellado: 'romper', impulso: 'embestida', pita: 'senuelo' }
let dano = 0
function oye() {
  for (const e of J.sucesos) {
    if (e.tipo === 'di') avisa(e.texto, e.s)
    else if (e.tipo === 'tiro') SONIDOS[e.yo ? 'ametralladora' : 'rafaga']()
    else if (e.tipo === 'golpe') dano = Math.min(1, dano + 0.35)
    else if (e.tipo === 'fin') { if (e.ganada) SONIDOS.victoria(); else SONIDOS.caida(); acaba() } else SONIDOS[SUENA[e.tipo]]?.()
  }
}
const reloj2 = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
function acaba() {
  const { S } = J
  const de = J
  $('titulo').textContent = { ganas: 'Nido destruido', caes: 'Tu Trípode ha caído', revienta: 'No has salido a tiempo' }[S.fin]
  $('detalle').textContent = S.fin === 'ganas' ? `Has salido con ${Math.ceil(S.cuenta)} s de sobra.` : { ida: 'Ibas de camino al nido.', carga: `La carga estaba al ${Math.round(S.carga * 100)} %.`, huida: 'La carga ya estaba puesta.' }[S.fase]
  $('datos').innerHTML = [['Tiempo', reloj2(S.t)], ['Bichos', S.muertos], ['Túneles sellados', `${S.sellados} de ${J.tuneles.length}`]].map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')
  setTimeout(() => { if (J === de) pon('final') }, S.fin === 'caes' ? 1300 : 3000)
}

// ---------- el mapa pequeño: solo se ve lo que ya has pisado ----------
const mapa = $('mapa'); const cx = mapa.getContext('2d'); let visto = new Set([0]); let deQuien = J
function pintaMapa() {
  if (deQuien !== J) { deQuien = J; visto = new Set([0]) }
  NODOS.forEach(([x, z, r], i) => { if (Math.hypot(x - J.yo.x, z - J.yo.z) < r + 9) visto.add(i) })
  const k = 2 * (240 / 146); cx.setTransform(k, 0, 0, k, 9 * k, 41 * k); cx.clearRect(-9, -41, 146, 70)
  cx.lineCap = 'round'
  for (const [i, j] of ARISTAS) {
    if (!visto.has(i) && !visto.has(j)) continue
    const [a, b] = [NODOS[i], NODOS[j]]; cx.strokeStyle = visto.has(i) && visto.has(j) ? '#3f6d80' : '#20394a'; cx.lineWidth = 8
    cx.beginPath(); cx.moveTo(a[0], a[1]); cx.lineTo(b[0], b[1]); cx.stroke()
  }
  for (const i of visto) { cx.fillStyle = '#3f6d80'; cx.beginPath(); cx.arc(NODOS[i][0], NODOS[i][1], NODOS[i][2] * 0.85, 0, 7); cx.fill() }
  const punto = (x, z, r, c) => { cx.fillStyle = c; cx.beginPath(); cx.arc(x, z, r, 0, 7); cx.fill() }
  for (const t of J.tuneles) if (Math.hypot(t.x - J.yo.x, t.z - J.yo.z) < 30 || t.visto) { t.visto = true; punto(t.x, t.z, 2.6, t.sellado ? '#7a8a92' : '#ff8064') }
  for (const b of J.bichos) if (!b.dead && !b.dormido && Math.hypot(b.x - J.yo.x, b.z - J.yo.z) < 30) punto(b.x, b.z, b.k === 2 ? 3 : 1, '#d4f04a')
  if (J.S.recambio && visto.has(3)) punto(NODOS[10][0], NODOS[10][1], 2.6, '#6ff0b4')
  const huye = J.S.fase === 'huida'; const s = 3 + Math.sin(J.S.t * 5) * 0.7
  punto(huye ? 0 : NIDO[0], huye ? 0 : NIDO[1], s, '#ffb03a')
  for (const m of J.escolta) punto(m.x, m.z, 1.8, m.down ? '#ff8064' : '#e2f6fc')
  punto(J.yo.x, J.yo.z, 2.6, '#ffffff')
}
function pintaHud(dt) {
  const { S, yo } = J
  $('vida').style.width = `${(yo.hp / yo.max) * 100}%`; $('vida').classList.toggle('mal', yo.hp < yo.max * 0.35); $('nvida').textContent = Math.ceil(yo.hp)
  for (const [id, falta, total] of [['canon', yo.canon, YO.canon], ['salto', yo.salto, YO.salto]]) { const o = $(id); o.style.setProperty('--k', `${(1 - falta / total) * 100}%`); o.classList.toggle('listo', falta <= 0) }
  J.escolta.forEach((m, i) => { const o = $(`e${i}`); o.style.setProperty('--k', `${m.down ? (m.rev / 2) * 100 : (m.hp / m.max) * 100}%`); o.classList.toggle('caido', m.down); o.lastElementChild.textContent = m.down ? 'Caído: acércate' : '' })
  $('meta').textContent = S.fase === 'ida' ? 'Llega al nido' : S.fase === 'carga' ? `Carga al ${Math.round(S.carga * 100)} %` : 'Vuelve a la salida'
  $('cuenta').hidden = S.fase !== 'huida'; $('cuenta').textContent = S.cuenta.toFixed(1).replace('.', ','); $('cuenta').classList.toggle('mal', S.cuenta < 10)
  $('pone').hidden = S.fase !== 'carga'; $('pone').firstElementChild.style.width = `${S.carga * 100}%`
  $('calor').style.strokeDashoffset = 132 * (1 - yo.calor); $('mira').classList.toggle('bloqueada', yo.bloqueo > 0)
  dano = Math.max(0, dano - dt * 1.8); $('dano').style.opacity = dano * 0.7
  if (reloj > 0) { reloj -= dt; if (reloj <= 0) $('aviso').hidden = true }
  pintaMapa()
}

const ia = q.has('ia') ? { de: null, f: null } : null
const PASO = 1 / 60
let antes = 0; let resto = 0; let lentos = 0; let n = 0
function avanza(dt) {
  if (estado === 'juego' || (estado === 'final' && J.S.fin)) {
    if (ia) { if (ia.de !== J) { ia.de = J; ia.f = crearIA(J) } ia.f(dt) } else {
      let x = 0; let z = 0
      for (const t of teclas) { x += MUEVE[t][0]; z += MUEVE[t][1] }
      J.mando.x = Math.sign(x); J.mando.z = Math.sign(z)
      const p = raton && E.apunta(...raton)
      if (p) [J.mando.ax, J.mando.az] = p
    }
    resto = Math.min(0.1, resto + dt)
    while (resto >= PASO) { J.paso(PASO); resto -= PASO }
    oye(); E.pinta(dt); J.sucesos.length = 0; pintaHud(dt)
  }
}
function cuadro(t) {
  const dt = Math.min(0.1, (t - antes) / 1000 || 0); antes = t
  avanza(dt)
  // Si durante un par de segundos no llega a 40 por segundo, baja la calidad.
  if (estado === 'juego') { n++; if (dt > 1 / 40) lentos++; if (n >= 90) { if (lentos > 50) E.afloja(); n = lentos = 0 } }
  requestAnimationFrame(cuadro)
}
E.pinta(0.001)
if (q.has('foto')) {
  // Para las capturas: juega sola hasta ese segundo, sin pintar, y se queda ahí.
  pon('juego'); const f = crearIA(J); const hasta = Number(q.get('foto')); const fase = q.get('fase')
  while (!J.S.fin && (fase ? J.S.fase !== fase : J.S.t < hasta)) { f(PASO); J.paso(PASO); J.sucesos.length = 0 }
  if (fase) for (let i = 0; i < hasta * 60 && !J.S.fin; i++) { f(PASO); J.paso(PASO); J.sucesos.length = 0 }
  for (let i = 0; i < 24; i++) { f(1 / 30); J.paso(1 / 30); oye(); E.pinta(i ? 1 / 30 : 9); J.sucesos.length = 0; pintaHud(1 / 30) }
  document.documentElement.dataset.listo = '1'
} else { pon('inicio'); requestAnimationFrame(cuadro); if (q.has('ia')) empieza(false) }
if (q.has('mide')) window.mide = () => J
