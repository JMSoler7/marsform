/**
 * Arnés para mirar la pantalla de asedio sin servidor ni sesión.
 *
 * No entra en el build - Vite solo toma index.html - y existe por lo mismo que mapcheck: la
 * colocación es lo más difícil de revisar leyendo código, porque depende del cursor.
 *
 * `?pick=1` elige la primera tropa, `?cell=x,y` pone el ratón en esa casilla.
 */
import React from 'react'
import ReactDOM from 'react-dom/client'
import BattleScreen from './components/BattleScreen'
import './index.css'

const BOARD = {"width": 13, "height": 11, "centre": [6, 5], "entries": [[0, 5], [12, 5]], "rubble": [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [5, 0], [6, 0], [7, 0], [8, 0], [9, 0], [10, 0], [11, 0], [12, 0], [0, 1], [12, 1], [0, 2], [2, 2], [3, 2], [4, 2], [5, 2], [6, 2], [7, 2], [8, 2], [9, 2], [10, 2], [12, 2], [0, 3], [10, 3], [12, 3], [0, 4], [2, 4], [3, 4], [4, 4], [6, 4], [7, 4], [8, 4], [9, 4], [10, 4], [12, 4], [2, 5], [3, 5], [4, 5], [8, 5], [9, 5], [10, 5], [0, 6], [2, 6], [3, 6], [4, 6], [5, 6], [6, 6], [8, 6], [9, 6], [10, 6], [12, 6], [0, 7], [2, 7], [12, 7], [0, 8], [2, 8], [3, 8], [4, 8], [5, 8], [6, 8], [7, 8], [8, 8], [9, 8], [10, 8], [12, 8], [0, 9], [12, 9], [0, 10], [1, 10], [2, 10], [3, 10], [4, 10], [5, 10], [6, 10], [7, 10], [8, 10], [9, 10], [10, 10], [11, 10], [12, 10]], "ring": 5, "archetype": "pinzas", "archetype_name": "Las Pinzas", "paths": [[[0, 5], [1, 5], [1, 4], [1, 3], [2, 3], [3, 3], [4, 3], [5, 3], [5, 4], [5, 5], [6, 5]], [[12, 5], [11, 5], [11, 6], [11, 7], [10, 7], [9, 7], [8, 7], [7, 7], [7, 6], [7, 5], [6, 5]]], "route": [[0, 5], [1, 3], [1, 4], [1, 5], [2, 3], [3, 3], [4, 3], [5, 3], [5, 4], [5, 5], [6, 5], [7, 5], [7, 6], [7, 7], [8, 7], [9, 7], [10, 7], [11, 5], [11, 6], [11, 7], [12, 5]]}

const CONFIG = { siege: { tick_ms: 110, hold_at: '50' } }

const soldier = (id, name, role, level, reach, cost, power) => ({
  id, level, role, reach, power: String(power), cadence: role === 'mortar' ? 6 : 1,
  splash: role === 'mortar' ? 1 : 0, deploy_cost: String(cost), deployed: false,
  type: { key: role, name, role, reach, deploy_cost: String(cost) },
})

const PLAYER = {
  username: 'joan', level: 4, xp: 900, xp_into: 60, xp_next: 480, siege_funds: '255',
  resources: { energy: '1284', parts: '960', coolant: '2107', money: '418' },
  soldiers: [
    soldier(1, 'Raso', 'shooter', 3, 2, 40, 12),
    soldier(2, 'Criotorreta', 'freezer', 1, 2, 55, 0),
    soldier(3, 'Mortero', 'mortar', 2, 5, 85, 8),
    soldier(4, 'Raso', 'shooter', 1, 2, 40, 4),
  ],
}

const SIEGE = {
  x: 3, y: 5, board: BOARD, wave: 0, total_waves: 3, control: '100.0', budget: '135.00',
  hold_at: '50', active: true, outcome: '',
  units: [{ id: 9, soldier: 1, x: 4, y: 3, level: 3, type: 'raso', role: 'shooter',
            icon: '', power: '12', reach: 2, since: 0 }],
}

/**
 * Una grabación de mentira, para poder mirar la reproducción y lo que pasa encima de ella:
 * que se pueda seguir plantando en caliente, que un refuerzo con `since` no aparezca antes de
 * su tick, y que las monedas de una baja suban donde cayó el bicho.
 */
function fakeWave() {
  const walk = [[1, 5], [2, 5], [3, 5], [4, 5], [5, 5], [5, 5], [5, 5], [5, 5]]
  return {
    number: 1,
    revision: 0,
    since: 0,
    loot: null,
    earned: '6',
    cleared: false,
    survivors: 1,
    leaked: '0',
    enemies: [
      { id: 1, health: '12', power: '1', caste: 'milicia', bounty: '6' },
      { id: 2, health: '30', power: '1', caste: 'bruto', bounty: '22' },
    ],
    units: SIEGE.units,
    frames: walk.map(([x, y], t) => ({
      t,
      control: String(100 - t),
      enemies: t < 5
        ? [{ i: 1, x, y, k: 'milicia', h: String(12 - t * 2) },
           { i: 2, x: x - 1, y, k: 'bruto', h: '30' }]
        : [{ i: 2, x: x - 1, y, k: 'bruto', h: '30' }],
      shots: t > 1 ? [[9, 1]] : [],
      killed: t === 5 ? [1] : [],
      chilled: [],
      blasts: [],
      bounty: t === 5 ? '6' : '0',
    })),
  }
}

function Harness() {
  const params = new URLSearchParams(window.location.search)
  const wave = params.get('wave') ? fakeWave() : null

  React.useEffect(() => {
    if (params.get('pick')) {
      const cards = document.querySelectorAll('.troop')
      cards[Number(params.get('pick')) - 1]?.click()
    }
    const cell = params.get('cell')
    if (!cell) return
    const [cx, cy] = cell.split(',').map(Number)
    const canvas = document.querySelector('.arena-canvas')
    if (!canvas) return

    // Con retardo: el lienzo se dimensiona por ResizeObserver, así que un mousemove disparado en
    // el primer efecto usa la geometría provisional del primer render. Es cosa del arnés — un
    // ratón de verdad se mueve cuando la pantalla ya está montada.
    const timer = setTimeout(() => {
      const rect = canvas.getBoundingClientRect()
      // Mismo cálculo que SiegeCanvas: celda cuadrada, tablero centrado en el hueco.
      const tile = Math.min(72, Math.max(26, Math.floor(
        Math.min(rect.width / BOARD.width, rect.height / BOARD.height))))
      const ox = Math.floor((rect.width - tile * BOARD.width) / 2)
      const oy = Math.floor((rect.height - tile * BOARD.height) / 2)
      canvas.dispatchEvent(new MouseEvent('mousemove', {
        bubbles: true,
        clientX: rect.left + ox + (cx + 0.5) * tile,
        clientY: rect.top + oy + (cy + 0.5) * tile,
      }))
    }, 900)
    return () => clearTimeout(timer)
  })

  return (
    <BattleScreen
      siege={SIEGE}
      player={PLAYER}
      config={CONFIG}
      wave={wave}
      busy={false}
      error={null}
      onPlace={() => {}}
      onRecall={() => {}}
      onWave={() => {}}
      onAbandon={() => {}}
      onSettle={() => {}}
      onLeave={() => {}}
    />
  )
}

ReactDOM.createRoot(document.getElementById('root')).render(<Harness />)
