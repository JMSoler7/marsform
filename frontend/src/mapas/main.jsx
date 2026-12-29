/** PROTOTIPO. La batalla del juego con tres mapas nuevos: elegir, jugar y pasar al siguiente. */
import { useState } from 'react'
import ReactDOM from 'react-dom/client'
import Muralla from '../components/Muralla'
import { MAPAS } from '../game/muralla/mapas'
import '../index.css'
import './mapas.css'
import { eleccion, player } from './api'

const SIEMPRE = {
  nombre: 'El de siempre', lema: 'El campo abierto de ahora, para comparar',
  P: [[-12, -9], [-4, -10.6], [5, -10.2], [12, -5.2], [12, 5.2], [5, 10.2], [-4, 10.6], [-12, 9]], roca: [], rocas: [],
}
const TODOS = { ...MAPAS, siempre: SIEMPRE }
const ORDEN = ['desfiladero', 'hueco', 'noche', 'siempre']
const CLAVE = 'marsform.mapas_prototipo'
const lee = () => { try { return JSON.parse(localStorage.getItem(CLAVE)) ?? {} } catch { return {} } }
const q = new URLSearchParams(location.search)

/** El mapa desde arriba: roca, muro por levantar y la colonia a la izquierda. */
function Plano({ id }) {
  const m = TODOS[id]
  const lados = m.P.slice(0, -1).map((a, i) => [a, m.P[i + 1], m.roca.includes(i)])
  return (
    <svg viewBox="-16 -16 40 32" aria-hidden="true" className={`plano ${id}`}>
      <rect x="-16" y="-16" width="4" height="32" className="colonia" />
      {m.rocas.map((o, i) => <circle key={i} cx={o.x} cy={o.z} r={o.r + 0.3} className="roca" />)}
      <polygon points={m.P.map((p) => p.join()).join(' ')} className="celda" />
      {lados.map(([a, b, roca], i) => !roca && <line key={i} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} className="muro" />)}
      {id === 'hueco' && [[-3, -4], [8, -1], [0, 5]].map(([x, z]) => <circle key={x} cx={x} cy={z} r="1.9" className="tunel" />)}
      {id === 'noche' && <circle cx="6" cy="-4" r="6" className="foco" />}
    </svg>
  )
}

function App() {
  const [juega, setJuega] = useState(q.has('mapa') ? 1 : 0)
  const [mapa, setMapa] = useState(q.get('mapa') ?? 'desfiladero')
  const [nivel, setNivel] = useState(q.get('nivel') ?? lee().nivel ?? 'normal')
  const [ganado, setGanado] = useState(false)
  const [hechos, setHechos] = useState(() => lee().hechos ?? {})
  const guarda = (o) => { try { localStorage.setItem(CLAVE, JSON.stringify({ nivel, hechos, ...o })) } catch { /* Sin sitio, no se recuerda. */ } }
  const entra = (id) => {
    setMapa(id)
    setGanado(false)
    setJuega((n) => n + 1)
  }
  Object.assign(eleccion, { mapa, nivel, semilla: Number(q.get('s')) || null })
  if (juega && !ganado) {
    return (
      <Muralla
        key={juega} celda={{ x: 1, y: 1, escuadra: [] }} player={player} onPlayer={() => {}} onParcel={() => {}}
        onLoot={() => setJuega(0)} onClose={() => setJuega(0)} onRetry={() => entra(mapa)}
        onWon={() => {
          const nuevos = { ...hechos, [mapa]: (hechos[mapa] ?? 0) + 1 }
          setHechos(nuevos)
          guarda({ hechos: nuevos })
          setGanado(true)
        }}
      />
    )
  }
  const siguiente = ORDEN[(ORDEN.indexOf(mapa) + 1) % 3] ?? ORDEN[0]
  return (
    <main className="mapas">
      {ganado ? (
        <header>
          <h1>La celda es tuya</h1>
          <div className="acciones">
            <button type="button" className="btn btn-go" autoFocus onClick={() => entra(siguiente)}>Siguiente: {TODOS[siguiente].nombre}</button>
            <button type="button" className="btn" onClick={() => entra(mapa)}>Otra vez {TODOS[mapa].nombre}</button>
          </div>
        </header>
      ) : (
        <header>
          <h1>¿Qué celda conquistas?</h1>
          <p>Cada baja levanta muro. Ciérralo entero y es tuya.</p>
        </header>
      )}
      <div className="nivel" role="group" aria-label="Dificultad">
        {[['facil', 'Fácil'], ['normal', 'Normal']].map(([id, texto]) => (
          <button key={id} type="button" aria-pressed={nivel === id} onClick={() => { setNivel(id); guarda({ nivel: id }) }}>{texto}</button>
        ))}
      </div>
      <div className="cartas">
        {ORDEN.map((id) => (
          <button key={id} type="button" className="carta" onClick={() => entra(id)}>
            <Plano id={id} />
            <strong>{TODOS[id].nombre}</strong>
            <span>{TODOS[id].lema}</span>
            <em>{hechos[id] ? `Ganada ${hechos[id]} ${hechos[id] === 1 ? 'vez' : 'veces'}` : 'Sin conquistar'}</em>
          </button>
        ))}
      </div>
      <dl>
        <div><dt>Clic izquierdo</dt><dd>Disparar</dd></div>
        <div><dt>Clic derecho</dt><dd>Mover al autómata</dd></div>
        <div><dt>1 a 4</dt><dd>Cambiar de autómata</dd></div>
        <div><dt>Espacio</dt><dd>Su habilidad</dd></div>
      </dl>
    </main>
  )
}
ReactDOM.createRoot(document.getElementById('root')).render(<App />)
