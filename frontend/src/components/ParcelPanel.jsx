import AutomatonArt from './AutomatonArt'
import Glyph from './Glyph'
import NieblaPanel from './NieblaPanel'
import CeldaMuralla from './CeldaMuralla'
import { Maquina, nombreDeMaquina } from './Maquinas'
import { inFog, knownCells } from '../game/niebla'
import { formatLeft, repairLeft } from '../game/clock'
import { cellKey } from '../game/city'
import { planosPara, tallerAlLado } from '../game/talleres'
import { formatAmount, MATERIALES, resourceMeta } from '../game/resources'
import ResourceIcon from './ResourceIcon'
import { useTicker } from '../hooks/useTicker'

/**
 * La ficha de la celda elegida: el Núcleo, la niebla, una celda libre (lo que hay que vencer y el
 * botón) o una celda tuya, que es el taller de una máquina o sitio donde construir (§23).
 */
export default function ParcelPanel({
  selected, parcel, player, config, busy, briefing,
  onConquer, onSquad, onLoot, onMachines, onMount, onShow, onBuild, onBuildModule, onUpgradeModule, onDemolish, error,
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
            modulo={modulo} reglas={config?.obras?.modulo} player={player} busy={busy}
            onShow={onShow} onUpgrade={() => onUpgradeModule(selected)}
            onDemolish={() => onDemolish(selected)}
          />
        ) : (
          <>
            {!extractor && (
              <Modulos
                selected={selected} reglas={config?.obras?.modulo} player={player} busy={busy}
                onBuild={(key) => onBuildModule(selected, key)}
              />
            )}
            <Extractor
              material={extractor} reglas={config?.obras?.extractor} player={player} busy={busy}
              onBuild={(material) => onBuild(selected, material)}
              onDemolish={() => onDemolish(selected)}
            />
          </>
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

/** Monedas y, si cuesta o devuelve material, toneladas del suyo. */
function Precio({ monedas, material, cantidad }) {
  return (
    <>
      <ResourceIcon resource="money" size={14} /> {formatAmount(monedas)}
      {material && <> <ResourceIcon resource={material} size={14} /> {cantidad}</>}
    </>
  )
}

/**
 * Levantar un módulo pegado a un taller (§24): la máquina la pone el sitio, así que solo salen los
 * planos de su chasis que aún no lleva.
 */
function Modulos({ selected, reglas, player, busy, onBuild }) {
  const taller = tallerAlLado(player, selected)
  if (!reglas || !taller) return null
  const planos = planosPara(player, taller)
  if (planos.length === 0) return null
  const tiene = (key) => Number(player.reservas?.find((one) => one.key === key)?.cantidad ?? 0)
  const alcanza = (key) => Number(player.money) >= reglas.monedas && tiene(reglas.de[key]) >= reglas.material
  return (
    <div className="card" data-testid="modulos">
      <p className="card-title">Módulo</p>
      {planos.map(({ key, nombre }) => (
        <button
          key={key} type="button" className="btn btn-block" disabled={busy || !alcanza(key)}
          onClick={() => onBuild(key)} data-plano={key}
        >
          {nombre} · <Precio monedas={reglas.monedas} material={reglas.de[key]} cantidad={reglas.material} />
        </button>
      ))}
    </div>
  )
}

/** El módulo construido en esta celda: su máquina, subirlo de nivel o demolerlo. */
function Modulo({ modulo, reglas, player, busy, onShow, onUpgrade, onDemolish }) {
  const soldier = (player?.soldiers ?? []).find((one) => one.id === modulo.soldier)
  const nombre = soldier?.modulos?.find((one) => one.key === modulo.key)?.nombre ?? 'Módulo'
  const material = reglas?.de[modulo.key]
  return (
    <div className="card" data-testid="modulo">
      <p className="card-title">{nombre} · {modulo.nivel}</p>
      {soldier && <Maquina soldier={soldier} onShow={onShow} />}
      {modulo.subir != null && (
        <button
          type="button" className="btn btn-block btn-go" data-subir
          disabled={busy || Number(player?.money ?? 0) < modulo.subir} onClick={onUpgrade}
        >
          Subir · <Precio monedas={modulo.subir} />
        </button>
      )}
      <button type="button" className="btn btn-block" disabled={busy} onClick={onDemolish}>
        Demoler · +<Precio
          monedas={modulo.devuelve.money} material={material} cantidad={modulo.devuelve[material]}
        />
      </button>
    </div>
  )
}

/** El extractor de una celda tuya (§23): construirlo, eligiendo qué saca, o demolerlo. */
function Extractor({ material, reglas, player, busy, onBuild, onDemolish }) {
  if (!reglas) return null
  if (material) {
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
  const alcanza = Number(player?.money ?? 0) >= reglas.monedas
  return (
    <div className="card" data-testid="extractor">
      <p className="card-title">
        Extractor · <ResourceIcon resource="money" size={14} /> {formatAmount(reglas.monedas)}
        <span className="note" style={{ display: 'block' }}>+{reglas.da} t por victoria</span>
      </p>
      {MATERIALES.map((key) => (
        <button
          key={key} type="button" className="btn btn-block" disabled={busy || !alcanza}
          onClick={() => onBuild(key)}
        >
          <ResourceIcon resource={key} size={16} /> {resourceMeta(key).label}
        </button>
      ))}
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
