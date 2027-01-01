import AutomatonArt from './AutomatonArt'
import Glyph from './Glyph'
import NieblaPanel from './NieblaPanel'
import CeldaMuralla from './CeldaMuralla'
import ModuloIcono from './ModuloIcono'
import Precio from './Precio'
import { Tramos, nombreDeMaquina } from './Maquinas'
import { inFog, knownCells } from '../game/niebla'
import { formatLeft, repairLeft } from '../game/clock'
import { cellKey } from '../game/city'
import { alrededor, estaVacia, loQueFalta, precioDe, tienePlano } from '../game/construir'
import { formatAmount } from '../game/resources'
import { inWorld } from '../game/terrain'
import ResourceIcon from './ResourceIcon'
import { useTicker } from '../hooks/useTicker'

/**
 * La ficha de la celda elegida: el Núcleo, la niebla, una celda libre (lo que hay que vencer y el
 * botón) o una celda tuya con algo dentro: el taller de una máquina, un módulo o un extractor. Las
 * vacías no tienen ficha: se construye desde el taller o desde la barra.
 */
export default function ParcelPanel({
  selected, parcel, parcels, player, config, busy, briefing,
  onConquer, onSquad, onLoot, onShow, onPick, onBuildModule, onUpgradeModule, onDemolish, error,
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
    return (
      <>
        {error && <p className="console-error">{error}</p>}
        {modulo ? (
          <Modulo
            modulo={modulo} obras={config?.obras} player={player} busy={busy}
            onShow={onShow} onUpgrade={() => onUpgradeModule(selected)}
            onDemolish={() => onDemolish(selected)}
          />
        ) : extractor && (
          <Extractor
            material={extractor} reglas={config?.obras?.extractor} busy={busy}
            onDemolish={() => onDemolish(selected)}
          />
        )}
      </>
    )
  }

  const left = repairLeft(machine)
  // Donde irá lo que se construya desde la lista; luego se puede arrastrar a otro hueco.
  const libre = alrededor(machine)
    .find((cell) => estaVacia(parcels?.get(cellKey(cell.x, cell.y)), { player, origin }))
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
      <Huecos
        machine={machine} parcels={parcels} player={player} config={config} onPick={onPick}
      />
      <ul className="taller-lista" aria-label="Módulos" data-testid="taller-lista">
        {(machine.modulos ?? []).map((one) => (
          <FilaDeModulo
            key={one.key} one={one} machine={machine} libre={libre} player={player}
            obras={config?.obras} busy={busy} onUpgrade={onUpgradeModule} onBuild={onBuildModule}
          />
        ))}
      </ul>
    </div>
  )
}

/** Un módulo en la lista del taller: qué hace, su barra y lo que se puede hacer con él. */
function FilaDeModulo({ one, machine, libre, player, obras, busy, onUpgrade, onBuild }) {
  const plano = tienePlano(player, machine.type.key, one.key)
  const puesto = one.nivel > 0
  return (
    <li className={puesto || plano ? '' : 'is-sin-plano'} data-fila={one.key}>
      <ModuloIcono modulo={one.key} obras={obras} size={20} />
      <span className="taller-modulo">
        <b>{one.nombre}</b>
        {/* La pieza propia no tiene cifra: su efecto es su nombre. */}
        <span className="taller-efecto">{one.siguiente !== one.nombre && (puesto ? one.efecto : one.siguiente)}</span>
        <span className="taller-barra"><Tramos nivel={one.nivel} />{puesto && <b>{one.nivel}</b>}</span>
      </span>
      {puesto ? <Subir one={one} player={player} busy={busy} onUpgrade={onUpgrade} />
        : plano ? (
          <Levantar
            one={one} libre={libre} player={player} obras={obras} busy={busy} onBuild={onBuild}
          />
        ) : <span className="taller-candado"><Glyph name="lock" size={14} /> Sin plano</span>}
    </li>
  )
}

function Subir({ one, player, busy, onUpgrade }) {
  if (one.subir == null) return <span className="taller-candado">Al máximo</span>
  return (
    <button
      type="button" className="btn btn-sm btn-go" title={one.siguiente} data-subir={one.key}
      disabled={busy || Number(player?.money ?? 0) < one.subir}
      onClick={() => onUpgrade({ x: one.x, y: one.y })}
    >
      Subir <Precio monedas={one.subir} />
    </button>
  )
}

/** Construir el módulo en el hueco `libre`. Apagado, dice qué falta. */
function Levantar({ one, libre, player, obras, busy, onBuild }) {
  if (!libre) return <span className="taller-candado">Sin huecos</span>
  const precio = precioDe({ tipo: 'modulo', key: one.key }, obras)
  const falta = loQueFalta(player, precio)
  return (
    <button
      type="button" className="btn btn-sm" disabled={busy || !!falta} data-levantar={one.key}
      onClick={() => onBuild(one.key, libre)}
    >
      {falta
        ? <>Faltan {formatAmount(falta.cantidad)} <ResourceIcon resource={falta.recurso} size={14} /></>
        : <>Construir <Precio {...precio} /></>}
    </button>
  )
}

/** El 3×3 del taller (§24): qué hay en cada hueco y cuáles faltan por conquistar. */
function Huecos({ machine, parcels, player, config, onPick }) {
  const huecos = alrededor(machine)
  // El taller, en el centro.
  huecos.splice(4, 0, { x: machine.x, y: machine.y, taller: true })
  return (
    <div className="huecos" data-testid="huecos">
      {huecos.map(({ x, y, taller }) => {
        const key = `${x},${y}`
        if (taller) {
          return <span key={key} className="hueco is-taller"><AutomatonArt size={40} level={1} role={machine.role} /></span>
        }
        const origin = config?.origin
        if (!inWorld(x, y, config, origin)) return <span key={key} />
        if (origin && x === origin.x && y === origin.y) {
          return <span key={key} className="hueco" title={origin.name}><Glyph name="flag" size={18} /></span>
        }
        const parcel = parcels?.get(key)
        const tuya = parcel?.owner === player?.username
        const modulo = tuya && parcel.modulo
        const nombre = modulo && machine.modulos?.find((one) => one.key === modulo.key)?.nombre
        const [estado, titulo, dibujo] = !tuya
          ? ['is-ajena', 'Sin conquistar', <Glyph name="lock" size={16} />]
          : modulo
            ? ['is-modulo', `${nombre} ${modulo.nivel}`, (
              <><ModuloIcono modulo={modulo.key} obras={config?.obras} /><b>{modulo.nivel}</b></>
            )]
            : parcel.extractor
              ? ['', 'Extractor', <ResourceIcon resource={parcel.extractor} size={18} />]
              : ['is-libre', 'Libre', '+']
        return (
          <button
            key={key} type="button" className={`hueco ${estado}`} title={titulo} aria-label={titulo}
            onClick={() => onPick(x, y)} data-hueco={key}
          >
            {dibujo}
          </button>
        )
      })}
    </div>
  )
}

/** El módulo de esta celda: su máquina, su nivel, lo que gana con el siguiente y subirlo. */
function Modulo({ modulo, obras, player, busy, onShow, onUpgrade, onDemolish }) {
  const soldier = (player?.soldiers ?? []).find((one) => one.id === modulo.soldier)
  const suyo = soldier?.modulos?.find((one) => one.key === modulo.key)
  const material = obras?.modulo.de[modulo.key]
  return (
    <div className="card" data-testid="modulo">
      <p className="card-title">
        <ModuloIcono modulo={modulo.key} obras={obras} /> {suyo?.nombre ?? 'Módulo'} · Nivel {modulo.nivel}
      </p>
      {soldier && (
        <button type="button" className="maquina-cabeza" title="Ver su taller" onClick={() => onShow?.(soldier.x, soldier.y)}>
          <AutomatonArt size={40} level={1} role={soldier.role} />
          <span><b>{nombreDeMaquina(soldier)}</b></span>
        </button>
      )}
      {suyo && (
        <p className="modulo-efecto" data-testid="efecto">
          {suyo.efecto}
          {modulo.subir != null && suyo.siguiente !== suyo.efecto && <> → <b>{suyo.siguiente}</b></>}
        </p>
      )}
      {modulo.subir != null ? (
        <button
          type="button" className="btn btn-block btn-go" data-subir
          disabled={busy || Number(player?.money ?? 0) < modulo.subir} onClick={onUpgrade}
        >
          <Glyph name="upgrade" size={13} /> Subir · <Precio monedas={modulo.subir} />
        </button>
      ) : <p className="note">Al máximo</p>}
      <button type="button" className="btn btn-block" disabled={busy} onClick={onDemolish}>
        Demoler · +<Precio
          monedas={modulo.devuelve.money} material={material} cantidad={modulo.devuelve[material]}
        />
      </button>
    </div>
  )
}

/** El extractor de una celda tuya (§23). */
function Extractor({ material, reglas, busy, onDemolish }) {
  if (!reglas) return null
  return (
    <div className="card" data-testid="extractor">
      <p className="card-title">
        <ResourceIcon resource={material} size={18} /> Extractor
        <span className="note" style={{ display: 'block' }}>+{reglas.da} t por victoria</span>
      </p>
      <button type="button" className="btn btn-block" disabled={busy} onClick={onDemolish}>
        Demoler · +{formatAmount(Math.floor(reglas.monedas / 2))}
      </button>
    </div>
  )
}
