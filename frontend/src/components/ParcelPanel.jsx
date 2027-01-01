import AutomatonArt from './AutomatonArt'
import Glyph from './Glyph'
import NieblaPanel from './NieblaPanel'
import CeldaMuralla, { Premio } from './CeldaMuralla'
import ModuloIcono from './ModuloIcono'
import Precio from './Precio'
import { Tramos, nombreDeMaquina } from './Maquinas'
import { inFog, knownCells } from '../game/niebla'
import { formatLeft, repairLeft } from '../game/clock'
import { cellKey } from '../game/city'
import { alrededor, estaVacia, loQueFalta, precioDe, precioDeSubir, tienePlano } from '../game/construir'
import { formatAmount } from '../game/resources'
import { inWorld } from '../game/terrain'
import ResourceIcon from './ResourceIcon'
import { useTicker } from '../hooks/useTicker'

/**
 * La ficha de la celda elegida: el Núcleo, la niebla, una celda libre (lo que hay que vencer y el
 * botón) o una celda tuya con algo dentro: un extractor, o el taller de una máquina. Un módulo abre
 * la ficha de su taller, con su fila marcada: es la misma, se entre por donde se entre. Las vacías
 * no tienen ficha: se construye desde el taller o desde la barra. El taller no se demuele: es su
 * máquina.
 */
export default function ParcelPanel({
  selected, parcel, parcels, player, config, busy, briefing,
  onConquer, onSquad, onLoot, onPick, onBuildModule, onUpgradeModule, onDemolish, error,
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

  const elegido = parcel.modulo
  const machine = (player?.soldiers ?? []).find((one) => (elegido
    ? one.id === elegido.soldier
    : one.x === selected.x && one.y === selected.y))
  if (!machine) {
    return (
      <>
        {error && <p className="console-error">{error}</p>}
        {parcel.extractor && (
          <Extractor
            material={parcel.extractor} reglas={config?.obras?.extractor} busy={busy}
            cuantos={[...(parcels?.values() ?? [])].filter((one) => one.owner && one.extractor === parcel.extractor).length}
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
      {error && <p className="console-error">{error}</p>}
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
        elegida={selected}
      />
      <ul className="taller-lista" aria-label="Módulos" data-testid="taller-lista">
        {(machine.modulos ?? []).map((one) => (
          <FilaDeModulo
            key={one.key} one={one} machine={machine} libre={libre} player={player}
            obras={config?.obras} busy={busy} onUpgrade={onUpgradeModule} onBuild={onBuildModule}
            elegido={elegido?.key === one.key}
            puesto={one.nivel > 0 && parcels?.get(cellKey(one.x, one.y))?.modulo}
            onDemolish={onDemolish}
          />
        ))}
      </ul>
    </div>
  )
}

/** Un módulo en la lista del taller: qué hace, su barra y lo que se puede hacer con él. */
function FilaDeModulo({
  one, machine, libre, player, obras, busy, elegido, puesto: enCelda, onUpgrade, onBuild, onDemolish,
}) {
  const plano = tienePlano(player, machine.type.key, one.key)
  const puesto = one.nivel > 0
  const estado = `${puesto || plano ? '' : 'is-sin-plano'} ${elegido ? 'is-elegida' : ''}`
  return (
    <li className={estado} data-fila={one.key}>
      <ModuloIcono modulo={one.key} obras={obras} size={20} />
      <span className="taller-modulo">
        <b>{one.nombre}</b>
        {/* La pieza propia no tiene cifra: su efecto es su nombre. */}
        <span className="taller-efecto">{one.siguiente !== one.nombre && (puesto ? one.efecto : one.siguiente)}</span>
        <span className="taller-barra"><Tramos nivel={one.nivel} />{puesto && <b>{one.nivel}</b>}</span>
      </span>
      {puesto ? (
        <span className="taller-botones">
          <Subir one={one} player={player} busy={busy} onUpgrade={onUpgrade} />
          {enCelda && (
            <Demoler one={one} devuelve={enCelda.devuelve} obras={obras} busy={busy} onDemolish={onDemolish} />
          )}
        </span>
      ) : plano ? (
          <Levantar
            one={one} libre={libre} player={player} obras={obras} busy={busy} onBuild={onBuild}
          />
        ) : <span className="taller-candado"><Glyph name="lock" size={14} /> Sin plano</span>}
    </li>
  )
}

function Subir({ one, player, busy, onUpgrade }) {
  if (one.subir == null) return <span className="taller-candado">Al máximo</span>
  const precio = precioDeSubir(one)
  const falta = loQueFalta(player, precio)
  return (
    <button
      type="button" className="btn btn-sm btn-go" title={one.siguiente} data-subir={one.key}
      disabled={busy || !!falta}
      onClick={() => onUpgrade({ x: one.x, y: one.y })}
    >
      {falta
        ? <>Faltan {formatAmount(falta.cantidad)} <ResourceIcon resource={falta.recurso} size={14} /></>
        : <>Subir <Precio {...precio} /></>}
    </button>
  )
}

/** Quitar el módulo de su celda: vuelve la mitad de lo gastado, y lo dice al pasar por encima. */
function Demoler({ one, devuelve, obras, busy, onDemolish }) {
  const material = obras?.modulo.de[one.key]
  const vuelve = `Demoler: vuelven ${formatAmount(devuelve.money)} monedas`
    + (devuelve[material] ? ` y ${formatAmount(devuelve[material])} t` : '')
  return (
    <button
      type="button" className="btn btn-sm btn-ghost taller-demoler" title={vuelve} aria-label={vuelve}
      disabled={busy} data-demoler={one.key} onClick={() => onDemolish({ x: one.x, y: one.y })}
    >
      Demoler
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
function Huecos({ machine, parcels, player, config, elegida, onPick }) {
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
            key={key} type="button" title={titulo} aria-label={titulo}
            className={`hueco ${estado} ${elegida.x === x && elegida.y === y ? 'is-elegida' : ''}`}
            onClick={() => onPick(x, y)} data-hueco={key}
          >
            {dibujo}
          </button>
        )
      })}
    </div>
  )
}

/** El extractor de una celda tuya (§23): qué saca, cuánto y lo que suman todos los de su material. */
function Extractor({ material, reglas, cuantos, busy, onDemolish }) {
  if (!reglas) return null
  return (
    <div className="card" data-testid="extractor">
      <p className="card-title">
        Extractor de {material}
        <span className="note" style={{ display: 'block' }}>Da cada vez que ganas una batalla</span>
      </p>
      <div className="celda-premio">
        <Premio icono={<ResourceIcon resource={material} size={26} />} cifra={`+${reglas.da} t`} nombre={cuantos > 1 ? 'Este' : 'Por victoria'} />
        {cuantos > 1 && (
          <Premio
            icono={<ResourceIcon resource={material} size={26} />} cifra={`+${formatAmount(reglas.da * cuantos)} t`}
            nombre={`Entre los ${cuantos}`}
          />
        )}
      </div>
      <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={onDemolish}>
        Demoler: vuelven {formatAmount(Math.floor(reglas.monedas / 2))} monedas
      </button>
    </div>
  )
}
