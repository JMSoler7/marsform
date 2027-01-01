import AutomatonArt from './AutomatonArt'
import Glyph from './Glyph'
import NieblaPanel from './NieblaPanel'
import CeldaMuralla from './CeldaMuralla'
import ModuloIcono from './ModuloIcono'
import Precio from './Precio'
import { Maquina, nombreDeMaquina } from './Maquinas'
import { inFog, knownCells } from '../game/niebla'
import { formatLeft, repairLeft } from '../game/clock'
import { cellKey } from '../game/city'
import { alrededor, tienePlano } from '../game/construir'
import { formatAmount } from '../game/resources'
import { inWorld } from '../game/terrain'
import ResourceIcon from './ResourceIcon'
import { useTicker } from '../hooks/useTicker'

/**
 * La ficha de la celda elegida: el Núcleo, la niebla, una celda libre (lo que hay que vencer y el
 * botón) o una celda tuya, que es el taller de una máquina, lo construido en ella o sitio donde
 * construir (§24).
 */
export default function ParcelPanel({
  selected, parcel, parcels, player, config, busy, briefing,
  onConquer, onSquad, onLoot, onMachines, onMount, onShow, onPick, onOpenBuild, onUpgradeModule, onDemolish, error,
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
    const { premio, modulo, extractor } = parcel
    return (
      <>
        {/* Las celdas ganadas antes de la §23 dieron un módulo; las de ahora, material y plano. */}
        {premio?.modulo ? (
          <PremioDeCelda
            premio={premio} player={player} busy={busy} error={error}
            onMount={onMount} onShow={onShow}
          />
        ) : premio && <Botin premio={premio} />}
        {error && !premio?.modulo && <p className="console-error">{error}</p>}
        {modulo ? (
          <Modulo
            modulo={modulo} obras={config?.obras} player={player} busy={busy}
            onShow={onShow} onUpgrade={() => onUpgradeModule(selected)}
            onDemolish={() => onDemolish(selected)}
          />
        ) : extractor ? (
          <Extractor
            material={extractor} reglas={config?.obras?.extractor} busy={busy}
            onDemolish={() => onDemolish(selected)}
          />
        ) : (
          <button type="button" className="btn btn-block btn-go" onClick={onOpenBuild} data-construir>
            <Glyph name="build" size={13} />
            Construir
          </button>
        )}
      </>
    )
  }

  const left = repairLeft(machine)
  const faltan = (machine.modulos ?? []).filter((one) => !one.nivel)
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
      {faltan.length > 0 && (
        <p className="faltan" data-testid="faltan">
          Faltan
          {faltan.map((one) => (
            <span key={one.key} className={tienePlano(player, machine.type.key, one.key) ? 'is-con-plano' : ''}>
              <ModuloIcono
                modulo={one.key} obras={config?.obras} size={16}
                title={`${one.nombre}${tienePlano(player, machine.type.key, one.key) ? '' : ' · Sin plano'}`}
              />
            </span>
          ))}
        </p>
      )}
      <button type="button" className="btn btn-block" onClick={onMachines}>
        <Glyph name="maquinas" size={13} />
        Máquinas
      </button>
    </div>
  )
}

/** Lo que dio la celda al ganarla (§23): material y, a veces, un plano. */
function Botin({ premio }) {
  return (
    <div className="card premio-ficha" data-testid="premio-ficha">
      <p className="card-title">
        {premio.nombre ? `Plano: ${premio.nombre}` : 'Celda asegurada'}
        <span className="note" style={{ display: 'block' }}>
          <ResourceIcon resource={premio.material} size={12} /> +{premio.cantidad} t
        </span>
      </p>
    </div>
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

/**
 * **Lo que guardaba la celda** (#878): el módulo y, con su barra subiendo, la máquina donde quedó.
 * Si sigue guardado y hay varias de su chasis, se elige aquí; cerrar la ficha lo deja guardado. De
 * las celdas ganadas antes de apuntarlo no se sabe la máquina, y solo sale el módulo.
 */
function PremioDeCelda({ premio, player, busy, error, onMount, onShow }) {
  const soldiers = player?.soldiers ?? []
  // Su sitio entre los guardados es lo que pide el servidor para montarlo.
  const indice = (player?.modulos_guardados ?? []).findIndex((one) => one.celda === premio?.celda)
  const guardado = !!premio && indice >= 0
  const suyas = guardado ? soldiers.filter((one) => one.type?.key === premio.chasis) : []
  const puesta = !guardado && soldiers.find((one) => one.id === premio?.soldier)
  const gana = premio && { key: premio.modulo, niveles: premio.niveles }

  return (
    <div className="card premio-ficha" data-testid="premio-ficha">
      <p className="card-title">
        {premio ? `${premio.nombre}${premio.niveles > 1 ? ` +${premio.niveles}` : ''}` : 'Celda asegurada'}
      </p>
      {guardado && (
        <p className="note">
          {suyas.length > 0 ? '¿En cuál lo montas?' : 'Guardado: aún no tienes su máquina.'}
        </p>
      )}
      {error && <p className="console-error">{error}</p>}
      {suyas.map((soldier) => (
        <Maquina
          key={soldier.id} soldier={soldier} gana={gana} busy={busy}
          onPick={() => onMount(indice, soldier.id)}
        />
      ))}
      {puesta && <Maquina soldier={puesta} gana={{ ...gana, puesto: true }} onShow={onShow} />}
    </div>
  )
}
