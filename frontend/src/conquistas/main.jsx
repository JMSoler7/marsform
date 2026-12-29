/** PROTOTIPO. Tres maneras de conquistar una celda andando: elegir, jugar y pasar a la siguiente. */
import { useState } from 'react'
import ReactDOM from 'react-dom/client'
import AutomatonArt from '../components/AutomatonArt'
import { Botones, Campo, Pausa, Tarjeta, tarjetas } from '../components/Combate'
import { useCombate } from '../hooks/useCombate'
import { crearConquista } from '../game/conquistas/simulacion'
import { crearEscena } from '../game/conquistas/escena'
import { crearMinimapa } from '../game/conquistas/minimapa'
import { SITIOS } from '../game/conquistas/mapas'
import { creaTerreno } from '../game/conquistas/terreno'
import datos from '../mapas/datos.json'
import '../index.css'
import '../components/Muralla.css'
import '../components/Incursion.css'
import '../components/Saqueo.css'
import './conquistas.css'

const ORDEN = ['mesetas', 'crater', 'oruga', 'caza']
const MANDOS = [
  ['Andar', 'W A S D, flechas'], ['Disparar', 'Clic izquierdo'], ['Cañonazo', 'Espacio, Q'], ['Impulso', 'Mayús'],
  ['Elegir a uno', '1, 2, 3'], ['Mandarlo a un sitio', 'Clic derecho'], ['Que vuelva', 'E'], ['Pausa', 'P, Esc'], ['Silencio', 'M'],
]
const CLAVE = 'marsform.conquistas_prototipo'
const lee = () => { try { return JSON.parse(localStorage.getItem(CLAVE)) ?? {} } catch { return {} } }
const q = new URLSearchParams(location.search)
const TERRENOS = Object.fromEntries(ORDEN.map((id) => { const M = SITIOS[id].crea(7); return [id, { M, C: creaTerreno(M) }] }))

function Plano({ id }) {
  const { M, C } = TERRENOS[id]
  const punta = (o) => (typeof o === 'number' ? M.pilones[o] : o)
  const [x, z] = [Math.min(...C.xs) - 3, Math.min(...C.zs) - 3]
  return (
    <svg viewBox={`${x} ${z} ${Math.max(...C.xs) + 3 - x} ${Math.max(...C.zs) + 3 - z}`} aria-hidden="true" className="plano">
      {C.pasos.map(([a, b, c, d, w], i) => <line key={i} x1={a} y1={b} x2={c} y2={d} className="suelo" strokeWidth={w * 2} />)}
      {C.claros.map(([a, b, r], i) => <circle key={i} cx={a} cy={b} r={r} className="claro" />)}
      {M.penas.map(([a, b, r], i) => <circle key={i} cx={a} cy={b} r={r} className="roca" />)}
      {M.nidos?.map(([a, b], i) => <circle key={i} cx={a} cy={b} r="2.6" className="nido" />)}
      {M.muros?.map(([a, b], i) => <line key={i} x1={punta(a)[0]} y1={punta(a)[1]} x2={punta(b)[0]} y2={punta(b)[1]} className="muro" />)}
      {M.pilones?.map(([a, b], i) => <circle key={i} cx={a} cy={b} r="3" className="pilon" />)}
      {M.ruta && <polyline points={M.ruta.map((p) => p.join()).join(' ')} className="ruta" />}
      {M.ruta && <rect x={M.ruta[0][0] - 4} y={M.ruta[0][1] - 3} width="8" height="6" className="maquina" />}
      {M.guarida && <circle cx={M.guarida[0]} cy={M.guarida[1]} r="6" className="jefe" />}
    </svg>
  )
}

function flechas(J) {
  const { S, yo, modo } = J
  if (S.fin) return []
  const hacia = (o, texto, clase) => {
    const a = Math.atan2((o.z - yo.z) * 0.82, o.x - yo.x)
    return { a, texto, clase, x: Math.cos(a) * Math.min(innerWidth * 0.36, 520), y: Math.sin(a) * innerHeight * 0.23 - 30 }
  }
  const lejos = (o) => Math.hypot(o.x - yo.x, o.z - yo.z)
  const out = []
  for (const v of S.vienen) if (lejos(v) > 12 && !out.some((f) => Math.abs(f.a - hacia(v).a) < 0.35)) out.push(hacia(v, '', ''))
  for (const p of modo.pilones ?? []) if (!p.down && p.calma < 1.5 && lejos(p) > 14) out.push(hacia(p, 'Atacan el pilón', ''))
  if (modo.pilones && !S.encendiendo && !J.bichos.some((b) => lejos(b) < 9)) {
    const p = modo.pilones.filter((o) => o.down).sort((a, b) => lejos(a) - lejos(b))[0]
    if (p && lejos(p) > 12) out.push(hacia(p, 'Pilón', 'azul'))
  }
  if (modo.oruga && lejos(modo.oruga) > 13) out.push(hacia(modo.oruga, 'Oruga', 'azul'))
  if (modo.jefe && lejos(modo.jefe) > 19) out.push(hacia(modo.jefe, 'La presa', ''))
  return out
}

function mision(J) {
  const { S, modo } = J
  if (modo.pilones) {
    const n = modo.pilones.filter((p) => !p.down).length
    const todos = n === modo.pilones.length
    return {
      texto: todos ? `Aguanta ${Math.max(0, Math.ceil(8 - S.aguanta))} s` : S.encendiendo ? 'Encendiendo: no te alejes' : 'Enciende los pilones',
      casillas: modo.pilones.map((p) => ({ hecha: !p.down, lleno: p.down ? p.carga : null, mal: !p.down && p.calma < 1.5 })),
    }
  }
  if (modo.oruga) {
    return {
      texto: S.parada === 'sola' ? 'Vuelve con la oruga' : S.parada === 'derrumbe' ? 'Rompe el derrumbe' : 'Escolta la oruga',
      barra: S.parte, vida: modo.oruga.hp / modo.oruga.max, etiquetas: ['Muro', 'Oruga'], alerta: !!S.parada,
    }
  }
  const quedan = modo.patas.filter((p) => !p.rota).length
  return {
    texto: S.expuesto ? '¡Dispara a la tripa!' : quedan ? 'Que choque o rómpele las patas' : 'Que choque contra las rocas',
    vida: modo.jefe.hp / modo.jefe.max, etiquetas: ['', 'Presa'], casillas: modo.patas.map((p) => ({ hecha: p.rota, lleno: 1 - p.hp / p.max })), alerta: S.expuesto,
  }
}

function consejo(J, hechos) {
  if (!hechos.has('andar')) return ['W A S D', 'para andar']
  if (!hechos.has('disparar')) return ['Clic izquierdo', 'para disparar']
  if (!hechos.has('canon') && J.S.t > 8) return ['Espacio', 'para el cañonazo']
  if (!hechos.has('escolta') && J.S.t > 20) return ['1, 2, 3 y clic derecho', 'para dejar a uno de guardia']
  return null
}

function Partida({ id, nivel, onFin, onMenu }) {
  const [partida] = useState(() => {
    const semilla = Number(q.get('s')) || Math.floor(Math.random() * 1e9)
    const J = crearConquista({ sitio: id, nivel, semilla, automatas: structuredClone(datos.normal.automatas) })
    J.sitio = id
    return { J, crearEscena, pintaMapa: crearMinimapa(J) }
  })
  const { J } = partida
  const combate = useCombate(partida, {
    foto: (juego, hechos) => ({
      automatas: tarjetas(juego), salto: 1 - juego.yo.salto / 2.2, mision: mision(juego), flechas: flechas(juego),
      elegido: juego.S.elegido, mandados: juego.escolta.map((_, i) => !!juego.ordenes[i]), consejo: consejo(juego, hechos),
    }),
    alTerminar: () => { if (J.S.fin === 'ganas') onFin() },
    espera: { ganas: 3, caes: 1.6 }, guarda: () => {},
    tecla: (codigo, juego, quieto) => {
      const n = ['Digit1', 'Digit2', 'Digit3'].indexOf(codigo.replace('Numpad', 'Digit'))
      if (n < 0 || !juego.escolta[n]) return false
      if (!quieto) juego.S.elegido = juego.S.elegido === n ? null : n
      return true
    },
    prueba: '__conquista',
  })
  const { hud, mensaje, fin, pausa, seguir } = combate
  const siguiente = ORDEN[(ORDEN.indexOf(id) + 1) % ORDEN.length]
  return (
    <div className={`muralla incursion saqueo conquista${fin ? ' muralla-entera' : ''}`}>
      <Campo combate={combate} partida={partida} fin={fin} mapa="El mapa de la celda" />
      {fin && <div className="muralla-velo" />}
      {!fin && hud && (
        <div className="muralla-barra">
          <Botones combate={combate} acabada={!!J.S.fin}>
            <button type="button" className="btn cq-salir" onClick={() => onMenu()}>Salir</button>
          </Botones>
          <div className="muralla-tarjetas">
            {hud.automatas.map((a, i) => (a.yo ? <Tarjeta key="yo" a={a} impulso={hud.salto} /> : (
              <button
                key={i} type="button" tabIndex={-1} aria-label={`${i}: ${a.nombre}${a.estado ? `, ${a.estado}` : ''}`} aria-pressed={hud.elegido === i - 1}
                className={`combate-ficha${a.caido ? ' caida' : ''}`} onClick={() => { J.S.elegido = J.S.elegido === i - 1 ? null : i - 1 }}
              >
                <kbd className={hud.mandados[i - 1] ? 'guardia' : ''}>{i}</kbd>
                <span className="muralla-icono-automata"><AutomatonArt size={42} chasis={a.chasis} level={a.nivel} /></span>
                <span className="muralla-vida"><s className={!a.caido && a.vida < 0.35 ? 'poca' : ''} style={{ width: `${(a.caido ? a.carga : a.vida) * 100}%` }} /></span>
              </button>
            )))}
          </div>
        </div>
      )}
      {!fin && hud && (
        <>
          <div className={`saqueo-mision cq-mision${hud.mision.alerta ? ' alerta' : ''}`}>
            <strong>{hud.mision.texto}</strong>
            {hud.mision.casillas && (
              <span className="saqueo-vetas">
                {hud.mision.casillas.map((v, i) => <i key={i} className={`${v.hecha ? 'hecha' : ''}${v.mal ? ' mal' : ''}`}>{v.lleno != null && <u style={{ width: `${v.lleno * 100}%` }} />}</i>)}
              </span>
            )}
            {hud.mision.barra != null && <span className="cq-barra"><em>{hud.mision.etiquetas[0]}</em><span><s style={{ width: `${hud.mision.barra * 100}%` }} /></span></span>}
            {hud.mision.vida != null && <span className="cq-barra vida"><em>{hud.mision.etiquetas[1]}</em><span><s className={hud.mision.vida < 0.35 ? 'poca' : ''} style={{ width: `${hud.mision.vida * 100}%` }} /></span></span>}
          </div>
          {!pausa && hud.flechas.map((f, i) => (
            <div key={i} className={`saqueo-flecha ${f.clase}`} style={{ transform: `translate(${f.x}px, ${f.y}px)` }}>
              <svg viewBox="0 0 24 24" aria-hidden="true" style={{ transform: `rotate(${f.a}rad)` }}><path fill="currentColor" d="M5 3l15 9-15 9 4-9z" /></svg>
              {f.texto}
            </div>
          ))}
          <div className="muralla-arriba cq-arriba"><p className="muralla-mensaje" role="status">{pausa ? '' : mensaje}</p></div>
          {pausa && !J.S.fin && <Pausa mandos={MANDOS} onSeguir={seguir} />}
          {hud.consejo && !pausa && !J.S.fin && <div className="muralla-ayuda incursion-ayuda"><kbd>{hud.consejo[0]}</kbd> {hud.consejo[1]}</div>}
        </>
      )}
      {fin && (
        <div className="muralla-panel">
          <h2 className={J.S.fin === 'ganas' ? undefined : 'perdida'}>{J.S.fin === 'ganas' ? 'La celda es tuya' : 'Celda perdida'}</h2>
          <p>{J.S.fin === 'ganas' ? `En ${Math.floor(J.S.t / 60)}:${String(Math.floor(J.S.t % 60)).padStart(2, '0')}` : J.S.causa}</p>
          <div className="muralla-acciones">
            {J.S.fin === 'ganas' && <button type="button" className="btn btn-go" autoFocus onClick={() => onMenu(siguiente)}>Siguiente: {SITIOS[siguiente].nombre}</button>}
            <button type="button" className={J.S.fin === 'ganas' ? 'btn' : 'btn btn-go'} onClick={() => onMenu(id)}>Otra vez</button>
            <button type="button" className="btn" onClick={() => onMenu()}>Elegir otra</button>
          </div>
        </div>
      )}
    </div>
  )
}

function App() {
  const [juega, setJuega] = useState(q.get('sitio'))
  const [nivel, setNivel] = useState(q.get('nivel') ?? lee().nivel ?? 'facil')
  const [hechos, setHechos] = useState(() => lee().hechos ?? {})
  const [vez, setVez] = useState(0)
  const guarda = (o) => { try { localStorage.setItem(CLAVE, JSON.stringify({ nivel, hechos, ...o })) } catch { /* Sin sitio, no se recuerda. */ } }
  if (juega) {
    return (
      <Partida
        key={vez} id={juega} nivel={nivel}
        onFin={() => { const n = { ...hechos, [juega]: (hechos[juega] ?? 0) + 1 }; setHechos(n); guarda({ hechos: n }) }}
        onMenu={(id = null) => { setVez(vez + 1); setJuega(id) }}
      />
    )
  }
  return (
    <main className="conquistas">
      <header>
        <h1>¿Cómo conquistas la celda?</h1>
        <p>Llevas tú el Trípode y te siguen tres autómatas.</p>
      </header>
      <div className="nivel" role="group" aria-label="Dificultad">
        {[['facil', 'Fácil'], ['normal', 'Normal']].map(([id, texto]) => (
          <button key={id} type="button" aria-pressed={nivel === id} onClick={() => { setNivel(id); guarda({ nivel: id }) }}>{texto}</button>
        ))}
      </div>
      <div className="cartas">
        {ORDEN.map((id) => (
          <button key={id} type="button" className="carta" onClick={() => { setVez(vez + 1); setJuega(id) }}>
            <Plano id={id} />
            <strong>{SITIOS[id].nombre}</strong>
            <span>{SITIOS[id].lema}</span>
            {hechos[id] > 0 && <em>Conquistada {hechos[id]} {hechos[id] === 1 ? 'vez' : 'veces'}</em>}
          </button>
        ))}
      </div>
      <dl>
        {MANDOS.slice(0, 6).map(([a, b]) => <div key={a}><dt>{b}</dt><dd>{a}</dd></div>)}
      </dl>
    </main>
  )
}
ReactDOM.createRoot(document.getElementById('root')).render(<App />)
