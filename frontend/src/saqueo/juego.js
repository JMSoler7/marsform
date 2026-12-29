/** PROTOTIPO. Mandos, pantalla, base y sonido del saqueo. */
import { enciendeSonido, silencia, silenciado, SONIDOS } from '../game/muralla/sonido'
import { datosDe, MEJORAS, nueva, ofertas, precio, RECURSOS } from './base'
import { crearEscena } from './escena'
import { crearIA } from './ia'
import { crearSaqueo, SALVA, TIPOS } from './simulacion'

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
const LEMA = { tranquilo: 'Pocos bichos y menos botín', enjambre: 'Muchísimos, pero menudos', blindados: 'Pocos y muy duros', alerta: 'El ruido sube más deprisa', guarida: 'Dos gigantes, con premio' }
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
  J = crearSaqueo(datosDe(g, o)); E = crearEscena(lienzo, J)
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
  else if (e.code === 'KeyF') { if (!e.repeat) J.mando.nave = true } else return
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
    if (e.tipo === 'vacia' && !J.S.pleno && !J.S.nave) avisa(`Veta vacía: quedan ${J.vetas.length - J.S.vacias}`, 2)
    if (e.tipo === 'oleada' && !J.S.nave) avisa(`Horda ${J.S.hordas}: os han oído`, 2.2)
  }
}
const minutos = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
function acaba() {
  const { S } = J; const de = J; const gana = S.fin === 'ganas'
  const oro = Math.floor(S.monedas); const mat = oferta.recurso === 'monedas' ? 0 : Math.floor(S.material)
  if (gana) g.sale = (g.sale ?? 0) + 1
  g.viajes++; g.monedas += oro; if (mat) g[oferta.recurso] += mat
  const mejor = gana && oro > g.record; if (mejor) g.record = oro
  guarda()
  $('titulo').textContent = S.pleno && gana ? 'Campo vacío' : gana ? 'Botín a salvo' : 'Tu Trípode ha caído'
  $('detalle').textContent = gana ? (S.pleno ? `Te llevas ${num(S.extra)} monedas de más por vaciar las seis vetas.` : mejor && g.viajes > 1 ? 'Es tu mejor viaje hasta ahora.' : 'Te has ido con lo que llevabas.') : `Has perdido ${num(S.perdido)} monedas. Solo se salva una quinta parte.`
  $('datos').innerHTML = [['Monedas', `+${num(oro)}`], ...(mat ? [[RECURSOS[oferta.recurso], `+${num(mat)}`]] : []), ['Vetas', `${S.vacias} de ${J.vetas.length}`], ['Tiempo', minutos(S.t)], ['Bichos', num(S.muertos)]].map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')
  setTimeout(() => { if (J === de) pon('final') }, gana ? 1900 : 1300)
}

// ---------- el mapa pequeño: el campo entero ----------
function pintaMapa() {
  const c = $('mapa').getContext('2d'); const { yo, S, canon } = J; const k = 400 / 116
  c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, 400, 400); c.setTransform(k, 0, 0, k, 200, 200)
  c.fillStyle = '#3f6d80'; c.beginPath()
  for (let i = 0; i < 60; i++) { const a = (i / 60) * Math.PI * 2; const r = canon.borde(a); c[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r) }
  c.fill()
  const punto = (x, z, r, color) => { c.fillStyle = color; c.beginPath(); c.arc(x, z, r, 0, 7); c.fill() }
  for (const [x, z, r] of canon.penas) punto(x, z, r, '#14303e')
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '700 8px "Chakra Petch", sans-serif'
  for (const b of J.bichos) if (!b.dormido) punto(b.x, b.z, b.k === 2 ? 3 : 1.1, '#d4f04a')
  for (const v of J.vetas) { punto(v.x, v.z, 5, v.vacia ? '#5b7078' : '#ffb03a'); if (!v.vacia) { c.fillStyle = '#0b1420'; c.fillText(v.i + 1, v.x, v.z + 0.6) } }
  if (S.nave) punto(S.nave.x, S.nave.z, 4 + Math.sin(S.t * 6), '#7df0ff')
  for (const m of J.escolta) punto(m.x, m.z, 1.8, m.down ? '#ff8064' : '#bff3ff')
  punto(yo.x, yo.z, 3, '#ffffff')
}
/** Las flechas: de dónde viene la horda y dónde está la nave si no se ve. */
function pintaFlechas() {
  const { S, yo } = J; const L = []
  const hacia = (o) => Math.atan2((o.z - yo.z) * 0.82, o.x - yo.x)
  if (S.viene) for (const o of [S.viene, S.viene.otro]) if (o) L.push([hacia(o), S.nave ? '' : `${Math.ceil(S.viene.falta)} s`, ''])
  if (S.nave && Math.hypot(S.nave.x - yo.x, S.nave.z - yo.z) > 14) L.push([hacia(S.nave), 'Nave', 'azul'])
  $('flechas').innerHTML = S.fin ? '' : L.map(([a, t, k]) => `<div class="flecha ${k}" style="transform:translate(${Math.cos(a) * Math.min(innerWidth * 0.36, 520)}px,${Math.sin(a) * innerHeight * 0.23 - 30}px)"><svg viewBox="0 0 24 24" aria-hidden="true" style="transform:rotate(${a}rad)"><path fill="currentColor" d="M5 3l15 9-15 9 4-9z"/></svg>${t}</div>`).join('')
}
/** Los primeros viajes, una frase que dice qué toca. */
function consejo() {
  const { S } = J
  if (S.fin) return ''
  if (S.nave) return S.nave.falta > 0 ? `Aguanta <b>${Math.ceil(S.nave.falta)} s</b> y súbete en el círculo azul` : 'Entra en el <b>círculo azul</b> para irte'
  if ((g.sale ?? 0) >= 2) return ''
  if (S.picando) return S.hordas || S.vacias ? '' : 'Quédate al lado: el botín va cayendo en la bodega'
  if (!S.vacias) return 'Ve a una veta: la <b>1</b> del mapa es la más fácil, y la 6, la que más vale'
  return 'Sigue con otra veta, o pulsa <b>F</b> y aguanta 10 s para irte con lo que llevas'
}
let oroVisto = 0; let dicho = null
function pintaHud(dt) {
  const { S, yo } = J
  $('vida').style.width = `${(yo.hp / yo.max) * 100}%`; $('vida').classList.toggle('mal', yo.hp < yo.max * 0.35); $('nvida').textContent = Math.ceil(yo.hp)
  for (const [id, falta, total] of [['canon', yo.canon, yo.recarga], ['salto', yo.salto, 2.2]]) { const o = $(id); o.style.setProperty('--k', `${(1 - falta / total) * 100}%`); o.classList.toggle('listo', falta <= 0) }
  J.escolta.forEach((m, i) => { const o = $(`e${i}`); o.style.setProperty('--k', `${m.down ? (m.rev / 2) * 100 : (m.hp / m.max) * 100}%`); o.classList.toggle('caido', m.down); o.lastElementChild.textContent = m.down ? 'Caída: acércate' : '' })
  const n = S.nave; const o = $('nave')
  o.classList.toggle('listo', !n); o.classList.toggle('viene', !!n && n.falta > 0); o.classList.toggle('lista', !!n && n.falta <= 0)
  if (n) o.style.setProperty('--k', `${(1 - n.falta / n.tarda) * 100}%`)
  $('nnave').textContent = !n ? 'Irme en la nave' : n.falta > 0 ? 'La nave viene' : 'Súbete ya'
  o.lastElementChild.textContent = !n ? 'F' : `${Math.ceil(n.falta > 0 ? n.falta : n.espera)} s`
  $('meta').textContent = S.picando ? `Picando la ${S.picando.i + 1}: ${num(S.picando.valor * S.picando.pica)} de ${num(S.picando.valor)}` : `Vetas: ${S.vacias} de ${J.vetas.length}`
  const r = $('ruido'); const viene = S.viene || n
  r.className = viene ? 'viene' : S.ruido > 0.7 ? 'alto' : ''
  r.firstElementChild.textContent = n ? 'Os oyen' : S.viene ? 'Horda' : 'Ruido'
  r.querySelector('.barra>*').style.width = `${viene ? 100 : S.ruido * 100}%`
  ;[...$('salas').children].forEach((e, i) => { e.className = `${J.vetas[i].vacia ? 'hecha' : ''} ${S.picando?.i === i ? 'aqui' : ''}` })
  const t = consejo(); if (t !== dicho) { dicho = t; $('consejo').innerHTML = t; $('consejo').hidden = !t }
  $('salva').textContent = S.monedas >= 5 ? `Si caes, salvas ${num(S.monedas * SALVA)}` : ''
  pintaFlechas()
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
  const ya = () => (cuando === 'pica' ? J.S.picando?.i === Number(q.get('sala')) && J.S.picando.pica > 0.5 : cuando === 'horda' ? J.S.viene && J.S.vacias >= Number(q.get('sala')) && J.S.viene.falta < 2.8 : cuando === 'nave' ? J.S.nave && J.S.nave.falta < 0.9 : J.S.t >= Number(q.get('foto')))
  while (!J.S.fin && !ya()) { f(PASO); J.paso(PASO); J.sucesos.length = 0 }
  for (let i = 0; i < 24 && !J.S.fin; i++) { f(1 / 30); J.paso(1 / 30); oye(); E.pinta(i ? 1 / 30 : 9, 0); J.sucesos.length = 0; pintaHud(1 / 30) }
  document.documentElement.dataset.listo = '1'
} else { pon('inicio'); requestAnimationFrame(cuadro) }
