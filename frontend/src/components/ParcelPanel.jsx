import AutomatonArt from './AutomatonArt'
import Glyph from './Glyph'
import NieblaPanel from './NieblaPanel'
import CeldaMuralla from './CeldaMuralla'
import { nombreDeMaquina } from './Maquinas'
import { inFog, knownCells } from '../game/niebla'
import { formatLeft, repairLeft } from '../game/clock'
import { cellKey } from '../game/city'
import { useTicker } from '../hooks/useTicker'

/**
 * La ficha de la celda elegida (#831). Ya no se construye nada, así que solo hay cuatro casos: el
 * Núcleo, la niebla, una celda libre (lo que hay que vencer y el botón) y una celda tuya, que es el
 * taller de una máquina o terreno asegurado.
 */
export default function ParcelPanel({
  selected, parcel, player, config, busy, briefing,
  onConquer, onSquad, onLoot, onMachines,
}) {
  useTicker(500)
  const origin = config?.origin

  if (origin && selected.x === origin.x && selected.y === origin.y) {
    return (
      <div className="card-head">
        <p className="card-title" style={{ flex: 1 }}>{origin.name}</p>
      </div>
    )
  }

  if (inFog(knownCells(player), selected.x, selected.y)) {
    return <NieblaPanel selected={selected} player={player} />
  }

  if (!parcel?.owner) {
    // La `key` por celda vuelve a plegar la escuadra al elegir otra.
    return onConquer && (
      <CeldaMuralla
        key={cellKey(selected.x, selected.y)}
        briefing={briefing} parcel={parcel} player={player} busy={busy}
        onConquer={() => onConquer(selected)}
        onSquad={(chasis) => onSquad?.(selected, chasis)}
        onLoot={onLoot}
      />
    )
  }

  const machine = (player?.soldiers ?? [])
    .find((one) => one.x === selected.x && one.y === selected.y)
  if (!machine) {
    return (
      <div className="card" data-testid="celda-asegurada">
        <p className="card-title">Celda asegurada</p>
        <p className="note">Su módulo ya está en tus máquinas.</p>
      </div>
    )
  }

  const left = repairLeft(machine)
  const puestos = (machine.modulos ?? []).filter((one) => one.nivel > 0)
  return (
    <div className="card" data-testid="celda-taller">
      <div className="card-head">
        <AutomatonArt size={48} level={1} role={machine.role} />
        <p className="card-title" style={{ flex: 1 }}>
          {nombreDeMaquina(machine)}
          <span className="note" style={{ display: 'block' }}>
            {left != null && left > 0 ? `Averiada · ${formatLeft(left)}` : 'Lista'}
          </span>
        </p>
      </div>
      {puestos.length === 0
        ? <p className="note">Sin módulos todavía: cada celda que ganes da uno.</p>
        : (
          <ul className="maquina-modulos">
            {puestos.map((one) => (
              <li key={one.key} className="is-puesto" title={one.efecto}>
                <span>{one.nombre}</span>
                <b>{one.nivel}</b>
              </li>
            ))}
          </ul>
        )}
      <button type="button" className="btn btn-block" onClick={onMachines}>
        <Glyph name="maquinas" size={13} />
        Máquinas
      </button>
    </div>
  )
}
