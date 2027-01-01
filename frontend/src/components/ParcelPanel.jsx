import AutomatonArt from './AutomatonArt'
import Glyph from './Glyph'
import NieblaPanel from './NieblaPanel'
import CeldaMuralla from './CeldaMuralla'
import { Maquina, nombreDeMaquina } from './Maquinas'
import { inFog, knownCells } from '../game/niebla'
import { formatLeft, repairLeft } from '../game/clock'
import { cellKey } from '../game/city'
import { formatAmount, resourceMeta } from '../game/resources'
import ResourceIcon from './ResourceIcon'
import { useTicker } from '../hooks/useTicker'

/**
 * La ficha de la celda elegida: el Núcleo, la niebla, una celda libre (lo que hay que vencer y el
 * botón) o una celda tuya, que es el taller de una máquina o sitio donde construir (§23).
 */
export default function ParcelPanel({
  selected, parcel, player, config, busy, briefing,
  onConquer, onSquad, onLoot, onMachines, onShow, onDemolish, error,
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
    const { modulo, extractor } = parcel
    // Vacía, se abre «Construir» (ver `GamePage`); aquí queda lo ya construido.
    return (
      <>
        {error && <p className="console-error">{error}</p>}
        {modulo && (
          <Modulo
            modulo={modulo} reglas={config?.obras?.modulo} player={player} busy={busy}
            onShow={onShow} onDemolish={() => onDemolish(selected)}
          />
        )}
        {extractor && (
          <Extractor
            material={extractor} reglas={config?.obras?.extractor} busy={busy}
            onDemolish={() => onDemolish(selected)}
          />
        )}
      </>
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
        ? <p className="note">Sin módulos todavía.</p>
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

/** Lo que cuesta un módulo: monedas y toneladas de su material. */
function Precio({ modulo, reglas }) {
  return (
    <>
      <ResourceIcon resource="money" size={14} /> {formatAmount(reglas.monedas)}{' '}
      <ResourceIcon resource={reglas.de[modulo]} size={14} /> {reglas.material}
    </>
  )
}

/** El módulo construido en esta celda: la máquina que lo lleva y la opción de demolerlo. */
function Modulo({ modulo, reglas, player, busy, onShow, onDemolish }) {
  const soldier = (player?.soldiers ?? []).find((one) => one.id === modulo.soldier)
  const nombre = soldier?.modulos?.find((one) => one.key === modulo.key)?.nombre ?? 'Módulo'
  return (
    <div className="card" data-testid="modulo">
      <p className="card-title">{nombre}</p>
      {soldier && <Maquina soldier={soldier} onShow={onShow} />}
      {reglas && (
        <button type="button" className="btn btn-block" disabled={busy} onClick={onDemolish}>
          Demoler · <Precio modulo={modulo.key} reglas={{
            ...reglas, monedas: Math.floor(reglas.monedas / 2), material: Math.floor(reglas.material / 2),
          }} />
        </button>
      )}
    </div>
  )
}

/** El extractor de esta celda (§23): qué da y la opción de demolerlo. */
function Extractor({ material, reglas, busy, onDemolish }) {
  if (!reglas) return null
  return (
    <div className="card" data-testid="extractor">
      <p className="card-title">
        <ResourceIcon resource={material} size={18} /> Extractor de {resourceMeta(material).label.toLowerCase()}
        <span className="note" style={{ display: 'block' }}>+{reglas.da} por victoria</span>
      </p>
      <button type="button" className="btn btn-block" disabled={busy} onClick={onDemolish}>
        Demoler · <ResourceIcon resource="money" size={14} /> {formatAmount(Math.floor(reglas.monedas / 2))}
      </button>
    </div>
  )
}
