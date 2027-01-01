import { useState } from 'react'
import AutomatonArt from './AutomatonArt'
import Glyph from './Glyph'
import NieblaPanel from './NieblaPanel'
import CeldaMuralla from './CeldaMuralla'
import { Maquina, nombreDeMaquina } from './Maquinas'
import { inFog, knownCells } from '../game/niebla'
import { formatLeft, repairLeft } from '../game/clock'
import { cellKey } from '../game/city'
import { formatAmount, MATERIALES, resourceMeta } from '../game/resources'
import ResourceIcon from './ResourceIcon'
import { useTicker } from '../hooks/useTicker'

/**
 * La ficha de la celda elegida (#831). Ya no se construye nada, así que solo hay cuatro casos: el
 * Núcleo, la niebla, una celda libre (lo que hay que vencer y el botón) y una celda tuya, que es el
 * taller de una máquina o la que dio un módulo (`PremioDeCelda`).
 */
export default function ParcelPanel({
  selected, parcel, player, config, busy, briefing,
  onConquer, onSquad, onLoot, onMachines, onMount, onShow, onBuild, onBuildModule, onDemolish, error,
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
            onShow={onShow} onDemolish={() => onDemolish(selected)}
          />
        ) : (
          <>
            {!extractor && (
              <Modulos
                key={cellKey(selected.x, selected.y)}
                reglas={config?.obras?.modulo} player={player} busy={busy}
                onBuild={(key, soldier) => onBuildModule(selected, key, soldier)}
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

/** Lo que cuesta un módulo: monedas y toneladas de su material. */
function Precio({ modulo, reglas }) {
  return (
    <>
      <ResourceIcon resource="money" size={14} /> {formatAmount(reglas.monedas)}{' '}
      <ResourceIcon resource={reglas.de[modulo]} size={14} /> {reglas.material}
    </>
  )
}

/**
 * Levantar un módulo en una celda vacía (§23): primero el plano y luego la máquina, con la misma
 * tarjeta de «Máquinas», que enseña sobre la barra lo que va a ganar.
 */
function Modulos({ reglas, player, busy, onBuild }) {
  const [elegido, setElegido] = useState(null)
  const planos = player?.planos ?? []
  if (!reglas || planos.length === 0) return null
  const tiene = (key) => Number(player.reservas?.find((one) => one.key === key)?.cantidad ?? 0)
  const alcanza = (key) => Number(player.money) >= reglas.monedas && tiene(reglas.de[key]) >= reglas.material
  const suyas = elegido
    ? (player.soldiers ?? []).filter((one) => (one.modulos ?? []).some(
      (m) => m.key === elegido && m.nivel < reglas.tope))
    : []
  return (
    <div className="card" data-testid="modulos">
      <p className="card-title">Módulo</p>
      {planos.map(({ key, nombre }) => (
        <button
          key={key} type="button" className={`btn btn-block${elegido === key ? ' btn-go' : ''}`}
          disabled={busy || !alcanza(key)} onClick={() => setElegido(elegido === key ? null : key)}
          data-plano={key}
        >
          {nombre} · <Precio modulo={key} reglas={reglas} />
        </button>
      ))}
      {elegido && alcanza(elegido) && (
        <>
          <p className="note">{suyas.length ? '¿Para cuál?' : 'Ninguna máquina puede llevarlo.'}</p>
          {suyas.map((soldier) => (
            <Maquina
              key={soldier.id} soldier={soldier} gana={{ key: elegido, niveles: 1 }} busy={busy}
              onPick={() => { setElegido(null); onBuild(elegido, soldier.id) }}
            />
          ))}
        </>
      )}
    </div>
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
