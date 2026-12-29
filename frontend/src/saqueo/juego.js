/** PROTOTIPO. Mandos, pantalla, base y sonido del saqueo. */
import { enciendeSonido, silencia, silenciado, SONIDOS } from '../game/muralla/sonido'
import { datosDe, MEJORAS, nueva, ofertas, precio, RECURSOS } from './base'
import { crearEscena } from './escena'
import { crearIA } from './ia'
import { crearSaqueo, TIPOS } from './simulacion'

const $ = (id) => document.getElementById(id)
const q = new URLSearchParams(location.search)
const num = (n) => Math.floor(n).toLocaleString('es-ES', { useGrouping: 'always' })
const CLAVE = 'saqueo-1'
let g = nueva()
try { g = { ...g, ...JSON.parse(localStorage.getItem(CLAVE) ?? '{}') } } catch { /* sin memoria: partida nueva */ }
const guarda = () => { try { localStorage.setItem(CLAVE, JSON.stringify(g)) } catch { /* da igual */ } }
let J = null
let E = null
let oferta = null
let estado = 'inicio'
let raton = null
const teclas = new Set()

function pon(e) {
  estado = e
  for (const id of ['inicio', 'base', 'pausa', 'final']) $(id).hidden = e !== id
  $('hud').hidden = !J || e === 'inicio' || e === 'base'
  document.body.classList.toggle('jugando', e === 'juego')
  if (e !== 'juego') { teclas.clear(); if (J) J.mando.fuego = false; $(e)?.querySelector('button:not(:disabled)')?.focus({ preventScroll: true }) }
}

// ---------- la base ----------
const LEMA = { tranquilo: 'Pocos bichos y menos botín', enjambre: 'Muchísimos, pero menudos', blindados: 'Pocos y muy duros', colmena: 'Túneles en todas las salas', guarida: 'Dos gigantes, con premio' }
function pintaBase() {
  const alto = { monedas: g.monedas, metales: g.metales, hielo: g.hielo }
  $('cartera').innerHTML = Object.entries(RECURSOS).map(([k, n]) => `<div><dt>${n}</dt><dd>${num(alto[k])}</dd></div>`).join('') + (g.viajes ? `<div><dt>Viajes</dt><dd>${g.viajes}</dd></div><div><dt>Mejor botín</dt><dd>${num(g.record)}</dd></div>` : '')
  $('canones').innerHTML = ofertas(g).map((o, i) => `<div class="ficha"><h3>${TIPOS[o.tipo].nombre}</h3><p class="trae ${o.recurso}">${o.recurso === 'monedas' ? 'Monedas' : `${RECURSOS[o.recurso]} y algunas monedas`}</p><p>${LEMA[o.tipo]}</p><p class="niv">Nivel ${o.nivel} · botín ×${(TIPOS[o.tipo].paga * (1 + 0.22 * (o.nivel - 1))).toFixed(1).replace('.', ',')}</p><button type="button" data-i="${i}">Entrar</button></div>`).join('')
  $('mejoras').innerHTML = Object.entries(MEJORAS).map(([k, m]) => {
    const n = g.mejoras[k]; const p = precio(k, n); const lleno = n >= m.max
    const falta = lleno ? '' : g.monedas < p.monedas ? 'Faltan monedas' : g[p.de] < p[p.de] ? `Falta${p.de === 'metales' ? 'n metales' : ' hielo'}` : ''
    return `<div class="ficha"><h3>${m.nombre}</h3><p class="niv">Nivel ${n} de ${m.max}</p><p>${n ? `${m.da(n)}${lleno ? '' : ` → ${m.da(n + 1)}`}` : m.da(1)}</p><p>${lleno ? 'Al máximo' : `${num(p.monedas)} monedas${p[p.de] ? ` y ${p[p.de]} de ${p.de}` : ''}`}</p><button type="button" data-k="${k}" ${lleno || falta ? 'disabled' : ''}>${lleno ? 'Completa' : falta || 'Mejorar'}</button></div>`
  }).join('')
}
function aLaBase() { pintaBase(); pon('base'); $('base').scrollTop = 0 }
$('mejoras').onclick = (e) => {
  const k = e.target.closest('button')?.dataset.k
  if (!k) return
  const p = precio(k, g.mejoras[k])
  if (g.monedas < p.monedas || g[p.de] < p[p.de]) return
  g.monedas -= p.monedas; g[p.de] -= p[p.de]; g.mejoras[k]++
  SONIDOS.metal(); guarda(); pintaBase()
  $('mejoras').querySelector(`[data-k=${k}]`)?.focus({ preventScroll: true })
}
$('canones').onclick = (e) => { const i = e.target.closest('button')?.dataset.i; if (i !== undefined) entra(ofertas(g)[i]) }
$('borra').onclick = () => {
  if ($('borra').dataset.seguro) { g = nueva(); guarda(); delete $('borra').dataset.seguro; $('borra').textContent = 'Empezar de cero'; aLaBase(); return }
  $('borra').dataset.seguro = '1'; $('borra').textContent = '¿Seguro? Pierdes las mejoras'
}
function entra(o) {
  enciendeSonido()
  oferta = o
  E?.cierra()
  // Un lienzo nuevo cada vez: el contexto del anterior ya no sirve.
  const viejo = $('campo'); const lienzo = viejo.cloneNode(false); viejo.replaceWith(lienzo); escucha(lienzo)
  J = crearSaqueo(datosDe(g, o)); E = crearEscena(lienzo, J); mapaDe = null
  if (q.has('mide')) window.J = J
  $('salas').innerHTML = J.vetas.map(() => '<i></i>').join('')
  $('aviso').hidden = true; dano = 0; resto = 0
  pon('juego')
}
$('empezar').onclick = () => { enciendeSonido(); aLaBase() }
$('vuelve').onclick = aLaBase
$('seguir').onclick = () => pon('juego')
const sonido = () => { $('sonido').textContent = silenciado() ? 'Poner sonido' : 'Quitar sonido' }
$('sonido').onclick = () => { silencia(!silenciado()); sonido() }
try { sonido() } catch { $('sonido').hidden = true }

// ---------- mandos ----------
const MUEVE = { KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] }
addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && (estado === 'juego' || estado === 'pausa')) { pon(estado === 'juego' ? 'pausa' : 'juego'); return }
  if (estado !== 'juego') return
  if (MUEVE[e.code]) teclas.add(e.code)
  else if (e.code === 'Space') { if (!e.repeat) J.mando.canon = true } else if (e.code.startsWith('Shift')) { if (!e.repeat) J.mando.salto = true } else if (e.code === 'KeyE') J.manda()
  else if (e.code === 'KeyF') { if (!e.repeat) { if (J.S.sala < 0 && !J.S.nave) avisa('La nave solo baja en una sala', 1.6); J.mando.nave = true } } else return
  e.preventDefault()
})
addEventListener('keyup', (e) => teclas.delete(e.code))
addEventListener('blur', () => { if (estado === 'juego' && !q.has('ia')) pon('pausa') })
addEventListener('pointermove', (e) => { raton = [e.clientX, e.clientY]; $('mira').style.transform = `translate(${e.clientX}px, ${e.clientY}px)` })
function escucha(lienzo) {
  lienzo.addEventListener('pointerdown', (e) => {
    raton = [e.clientX, e.clientY]
    if (estado !== 'juego') return
    if (e.button === 0) J.mando.fuego = true
    if (e.button === 2) { const p = E.apunta(...raton); if (p) J.manda(p.x, p.z) }
  })
}
addEventListener('pointerup', (e) => { if (e.button === 0 && J) J.mando.fuego = false })
addEventListener('contextmenu', (e) => e.preventDefault())

// ---------- avisos y sonido ----------
let reloj = 0
function avisa(t, s) { $('aviso').textContent = t; $('aviso').hidden = false; reloj = s }
const SUENA = { muerte: 'baja', estallido: 'estallido', canonazo: 'disparo', recalentada: 'recalentada', armalista: 'armalista', hielo: 'hielo', mordisco: 'mordisco', pisoton: 'aplasta', gigante: 'rugido', oleada: 'oleada', caida: 'caida', levanta: 'metal', sellado: 'romper', impulso: 'embestida', trozo: 'impacto', vacia: 'metal', llama: 'senuelo', aterriza: 'estallido' }
let dano = 0
function oye() {
  for (const e of J.sucesos) {
    if (e.tipo === 'di') avisa(e.texto, e.s)
    else if (e.tipo === 'tiro') SONIDOS[e.yo ? 'ametralladora' : 'rafaga']()
    else if (e.tipo === 'golpe') dano = Math.min(1, dano + 0.35)
    else if (e.tipo === 'fin') { if (e.ganada) SONIDOS.victoria(); else SONIDOS.caida(); acaba() } else SONIDOS[SUENA[e.tipo]]?.()
    if (e.tipo === 'vacia') avisa(e.i + 1 < J.vetas.length ? `F llama a la nave. La siguiente veta vale ${num(J.vetas[e.i + 1].valor)}` : 'Era la última: F llama a la nave', 4)
  }
}
const minutos = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
function acaba() {
  const { S } = J; const de = J; const gana = S.fin === 'ganas'
  const oro = Math.floor(S.monedas); const mat = oferta.recurso === 'monedas' ? 0 : Math.floor(S.material)
  g.viajes++; g.monedas += oro; if (mat) g[oferta.recurso] += mat
  const mejor = gana && oro > g.record; if (mejor) g.record = oro
  guarda()
  $('titulo').textContent = gana ? 'Botín a salvo' : 'Tu Trípode ha caído'
  $('detalle').textContent = gana ? (mejor && g.viajes > 1 ? 'Es tu mejor viaje hasta ahora.' : `Has llegado a la sala ${S.honda + 1} de ${J.vetas.length}.`) : `Has perdido ${num(S.perdido)} monedas. Solo se salva una quinta parte.`
  $('datos').innerHTML = [['Monedas', `+${num(oro)}`], ...(mat ? [[RECURSOS[oferta.recurso], `+${num(mat)}`]] : []), ['Sala', `${S.honda + 1} de ${J.vetas.length}`], ['Tiempo', minutos(S.t)], ['Bichos', num(S.muertos)]].map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')
  setTimeout(() => { if (J === de) pon('final') }, gana ? 1900 : 1300)
}

// ---------- el mapa pequeño: solo lo pisado ----------
let mapaDe = null; let visto = null
function pintaMapa() {
  const lienzo = $('mapa'); const c = lienzo.getContext('2d'); const { nodos, aristas } = J.canon; const { yo, S } = J
  if (mapaDe !== J) { mapaDe = J; visto = new Set([0]) }
  const xs = nodos.map((n) => n[0]); const zs = nodos.map((n) => n[1])
  const x0 = Math.min(...xs) - 14; const z0 = Math.min(...zs) - 18; const k = Math.min(600 / (Math.max(...xs) + 16 - x0), 192 / (Math.max(...zs) + 18 - z0))
  nodos.forEach(([x, z, r], i) => { if (Math.hypot(x - yo.x, z - yo.z) < r + 9) visto.add(i) })
  c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, 600, 192); c.setTransform(k, 0, 0, k, -x0 * k, -z0 * k); c.lineCap = 'round'; c.lineWidth = 7
  for (const [i, j] of aristas) { if (!visto.has(i) && !visto.has(j)) continue; c.strokeStyle = visto.has(i) && visto.has(j) ? '#3f6d80' : '#20394a'; c.beginPath(); c.moveTo(nodos[i][0], nodos[i][1]); c.lineTo(nodos[j][0], nodos[j][1]); c.stroke() }
  const punto = (x, z, r, color) => { c.fillStyle = color; c.beginPath(); c.arc(x, z, r, 0, 7); c.fill() }
  for (const i of visto) punto(nodos[i][0], nodos[i][1], nodos[i][2] * 0.85, '#3f6d80')
  J.vetas.forEach((v, i) => { if (visto.has(J.canon.salas[i].i)) punto(v.x, v.z, 3.6, v.vacia ? '#7a8a92' : '#ffb03a') })
  for (const t of J.tuneles) if (!t.sellado && Math.hypot(t.x - yo.x, t.z - yo.z) < 30) punto(t.x, t.z, 3, '#ff8064')
  for (const b of J.bichos) if (!b.dormido && Math.hypot(b.x - yo.x, b.z - yo.z) < 34) punto(b.x, b.z, b.k === 2 ? 4 : 1.4, '#d4f04a')
  if (S.nave) punto(S.nave.x, S.nave.z, 5, '#7df0ff')
  for (const m of J.escolta) punto(m.x, m.z, 2.6, m.down ? '#ff8064' : '#bff3ff')
  punto(yo.x, yo.z, 4, '#ffffff')
}
let oroVisto = 0
function pintaHud(dt) {
  const { S, yo } = J
  $('vida').style.width = `${(yo.hp / yo.max) * 100}%`; $('vida').classList.toggle('mal', yo.hp < yo.max * 0.35); $('nvida').textContent = Math.ceil(yo.hp)
  for (const [id, falta, total] of [['canon', yo.canon, yo.recarga], ['salto', yo.salto, 2.2]]) { const o = $(id); o.style.setProperty('--k', `${(1 - falta / total) * 100}%`); o.classList.toggle('listo', falta <= 0) }
  J.escolta.forEach((m, i) => { const o = $(`e${i}`); o.style.setProperty('--k', `${m.down ? (m.rev / 2) * 100 : (m.hp / m.max) * 100}%`); o.classList.toggle('caido', m.down); o.lastElementChild.textContent = m.down ? 'Caída: acércate' : '' })
  const n = S.nave; const o = $('nave')
  o.classList.toggle('listo', !n && S.sala >= 0); o.classList.toggle('viene', !!n && n.falta > 0); o.classList.toggle('lista', !!n && n.falta <= 0)
  if (n) o.style.setProperty('--k', `${(1 - n.falta / 10) * 100}%`)
  o.lastElementChild.textContent = !n ? 'F' : n.falta > 0 ? `${Math.ceil(n.falta)} s` : `${Math.ceil(n.espera)} s`
  $('meta').textContent = n ? (n.falta > 0 ? `La nave llega en ${Math.ceil(n.falta)} s` : 'Súbete a la nave') : S.picando ? `Veta de ${num(S.picando.valor)}` : S.sala >= 0 ? (J.vetas[S.sala].vacia ? `Sala ${S.sala + 1}: vacía` : `Sala ${S.sala + 1}: pica la veta`) : S.honda < 0 ? 'Entra en la mina' : 'Más adentro, más botín'
  $('pone').hidden = !S.picando; if (S.picando) $('pone').firstElementChild.style.width = `${S.picando.pica * 100}%`
  ;[...$('salas').children].forEach((e, i) => { e.className = `${J.vetas[i].vacia ? 'hecha' : ''} ${S.sala === i ? 'aqui' : ''}` })
  if (!S.fin) { $('oro').textContent = num(S.monedas); $('bodega').classList.toggle('sube', S.monedas > oroVisto + 0.01); oroVisto = S.monedas }
  $('mat').hidden = J.recurso === 'monedas'; $('mat').textContent = `${num(S.material)} de ${J.recurso}`
  $('calor').style.strokeDashoffset = 132 * (1 - yo.calor); $('mira').classList.toggle('bloqueada', yo.bloqueo > 0)
  dano = Math.max(0, dano - dt * 1.8); $('dano').style.opacity = dano * 0.7
  if (reloj > 0) { reloj -= dt; if (reloj <= 0) $('aviso').hidden = true }
  pintaMapa()
}

// ---------- el bucle ----------
const PASO = 1 / 60
let antes = 0; let resto = 0; let ia = null
function avanza(dt, real) {
  if (!J || !(estado === 'juego' || estado === 'final')) return
  if (ia?.de !== J) ia = { de: J, f: q.has('ia') ? crearIA(J, { hasta: Number(q.get('ia') || 3) }) : null }
  if (ia.f) { if (!J.S.fin) ia.f(dt) } else {
    let x = 0; let z = 0
    for (const t of teclas) { x += MUEVE[t][0]; z += MUEVE[t][1] }
    J.mando.x = Math.sign(x); J.mando.z = Math.sign(z)
    const p = raton && E.apunta(...raton)
    if (p) { J.mando.ax = p.x; J.mando.az = p.z }
  }
  resto = Math.min(0.1, resto + dt)
  while (resto >= PASO) { J.paso(PASO); resto -= PASO }
  oye(); E.pinta(dt, real); J.sucesos.length = 0; pintaHud(dt)
}
function cuadro(t) {
  const real = (t - antes) / 1000 || 0; antes = t
  avanza(Math.min(0.1, real), real)
  requestAnimationFrame(cuadro)
}
escucha($('campo'))
if (q.has('foto')) {
  // Para las capturas: juega sola hasta ese segundo, o hasta que se cumpla `cuando`, y se queda ahí.
  if (q.has('mejoras')) for (const k in g.mejoras) g.mejoras[k] = Number(q.get('mejoras'))
  entra({ tipo: q.get('tipo') ?? 'tranquilo', recurso: q.get('recurso') ?? 'monedas', semilla: Number(q.get('s') ?? 7), nivel: 1 })
  const f = crearIA(J, { hasta: Number(q.get('hasta') ?? 3) }); const cuando = q.get('cuando')
  const ya = () => (cuando === 'pica' ? J.S.picando?.i === Number(q.get('sala')) && J.S.picando.pica > 0.5 : cuando === 'nave' ? J.S.nave && J.S.nave.falta < 0.9 : J.S.t >= Number(q.get('foto')))
  while (!J.S.fin && !ya()) { f(PASO); J.paso(PASO); J.sucesos.length = 0 }
  for (let i = 0; i < 24 && !J.S.fin; i++) { f(1 / 30); J.paso(1 / 30); oye(); E.pinta(i ? 1 / 30 : 9, 0); J.sucesos.length = 0; pintaHud(1 / 30) }
  document.documentElement.dataset.listo = '1'
} else { pon('inicio'); requestAnimationFrame(cuadro) }
