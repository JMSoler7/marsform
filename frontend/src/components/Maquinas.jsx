import { useState } from 'react'
import AutomatonArt from './AutomatonArt'
import Glyph from './Glyph'
import { Soldado } from './Combate'
import Precio from './Precio'
import ResourceIcon from './ResourceIcon'
import { formatLeft, repairLeft } from '../game/clock'
import { loQueFalta, precioDeSubir } from '../game/construir'
import { formatAmount, resourceMeta } from '../game/resources'
import { CHASSIS } from '../game/muralla/chasis'
import { useTicker } from '../hooks/useTicker'

/** «Trípode 2»: el nombre de su chasis y su número entre las de ese chasis. */
export function nombreDeMaquina(soldier) {
  return `${soldier.type?.name ?? 'Máquina'} ${soldier.numero ?? 1}`
}

/**
 * **Las máquinas y el tirador** (#831): lo que antes era «Construir». Aquí se ve qué lleva montado
 * cada máquina, se montan los módulos guardados y se gastan las monedas en la ametralladora.
 *
 * Los módulos se construyen pegados a su taller (§24), desde «Construir»; aquí se ve lo que lleva
 * cada máquina y se suben. Un taller es una máquina y se encuentra en el mapa.
 */
export default function Maquinas({
  player, busy, error, onMount, onUpgrade, onUpgradeModule, onShow,
}) {
  // Las averías corren solas entre sincronizaciones.
  useTicker(1000)
  // La pestaña abierta: tú, o el papel de un chasis.
  const [pestana, setPestana] = useState('tu')
  const soldiers = player?.soldiers ?? []
  const guardados = player?.modulos_guardados ?? []
  const money = Number(player?.money ?? 0)

  return (
    <div className="bandeja maquinas">
      {error && <p className="console-error">{error}</p>}
      <div className="plate maquinas-caja" role="group" aria-label="Máquinas">
        <div className="maquinas-pestanas" role="tablist">
          <Pestana activa={pestana === 'tu'} onClick={() => setPestana('tu')} nombre="Tú">
            <Soldado size={28} />
          </Pestana>
          {CHASSIS.map(({ role, name }) => {
            // Descubierto es tener al menos una; hasta entonces, candado y sin nombre.
            const tienes = soldiers.some((soldier) => soldier.role === role)
            return (
              <Pestana
                key={role} chasis={role} activa={pestana === role} bloqueada={!tienes}
                nombre={tienes ? name : 'Sin descubrir'} onClick={() => setPestana(role)}
              >
                {tienes ? <AutomatonArt size={28} level={1} role={role} /> : <Glyph name="lock" size={16} />}
              </Pestana>
            )
          })}
        </div>

        <div className={`maquinas-fila${pestana === 'tu' ? ' is-tu' : ''}`} role="tabpanel">
          {pestana === 'tu'
            ? <Tirador tirador={player?.tirador} money={money} busy={busy} onUpgrade={onUpgrade} />
            : soldiers.filter((soldier) => soldier.role === pestana).map((soldier) => (
              <Maquina
                key={soldier.id} soldier={soldier} onShow={onShow} busy={busy}
                player={player} onUpgrade={onUpgradeModule}
              />
            ))}
        </div>

        {guardados.length > 0 && (
          <div className="well maquinas-guardados" data-testid="guardados">
            <p className="maquinas-rotulo">Módulos por montar</p>
            {guardados.map((one, indice) => {
              const suyas = soldiers.filter((soldier) => soldier.type?.key === one.chasis)
              return (
                // El índice es su sitio en la lista del servidor: es lo que pide `maquinas/montar/`.
                <div key={indice} className="maquinas-guardado">
                  <b>{one.nombre}{one.niveles > 1 ? ` +${one.niveles}` : ''}</b>
                  {suyas.length === 0 && (
                    <span className="note">Espera a su taller: lo verás en la niebla.</span>
                  )}
                  {suyas.map((soldier) => (
                    <button
                      key={soldier.id}
                      type="button"
                      className="btn btn-sm btn-go"
                      disabled={busy}
                      onClick={() => onMount(indice, soldier.id)}
                    >
                      → {nombreDeMaquina(soldier)}
                    </button>
                  ))}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

/** Una pestaña del menú. La bloqueada no se abre. */
function Pestana({ activa, bloqueada, nombre, chasis, onClick, children }) {
  return (
    <button
      type="button" role="tab" aria-selected={activa} disabled={bloqueada}
      className={`maquinas-pestana${activa ? ' is-activa' : ''}`} onClick={onClick}
      data-pestana={chasis ?? 'tu'}
    >
      {children}
      <span>{nombre}</span>
    </button>
  )
}

/** Los tramos de cada barra: se va llenando al subir de nivel; pasado el último, sigue la cifra. */
const TRAMOS = 10

/** La barra de un módulo, sin más: los tramos llenos son su nivel. */
export function Tramos({ nivel }) {
  return (
    <span className="tirador-tramos" role="img" aria-label={`Nivel ${nivel}`}>
      {Array.from({ length: TRAMOS }, (_, i) => <i key={i} className={i < nivel ? 'is-lleno' : ''} />)}
    </span>
  )
}

/**
 * Tú, el soldado: **una tarjeta más, la primera**, con una barra por habilidad que se llena al subir
 * de nivel, y el botón con lo que cuesta el siguiente.
 */
function Tirador({ tirador, money, busy, onUpgrade }) {
  const barras = tirador?.barras ?? []
  const total = barras.reduce((sum, one) => sum + Number(one.nivel ?? 0), 0)
  return (
    <div className="well maquina maquina-tu" data-coach="gunner">
      <div className="maquina-cabeza">
        <Soldado size={44} />
        <span>
          <b>Tú</b>
          <span className="maquina-estado">Ametralladora · nivel {total}</span>
        </span>
      </div>
      <ul className="tirador-barras">
        {barras.map((one) => {
          const alcanza = Number(one.precio) <= money
          const hint = one.tope
            ? `${one.nombre}: al máximo`
            : `${one.nombre} ${one.nivel + 1}: ${one.siguiente}. ${formatAmount(one.precio)} monedas`
          const lleno = one.tope ? TRAMOS : Math.min(TRAMOS, one.nivel)
          return (
            <li key={one.key} title={one.nivel > 0 ? `${one.nombre} ${one.nivel}: ${one.efecto}` : one.nombre}>
              <span className="tirador-nombre">{one.nombre}</span>
              <span className="tirador-efecto">{one.tope ? one.efecto : one.siguiente}</span>
              <span className="tirador-tramos" aria-label={`Nivel ${one.nivel}`}>
                {Array.from({ length: TRAMOS }, (_, i) => <i key={i} className={i < lleno ? 'is-lleno' : ''} />)}
              </span>
              <b className="tirador-nivel">{one.nivel}</b>
              <button
                type="button"
                className={`btn btn-sm tirador-sube${!one.tope && alcanza ? ' btn-go' : ''}`}
                disabled={busy || one.tope || !alcanza}
                title={hint}
                aria-label={hint}
                onClick={() => onUpgrade(one.key)}
                data-barra={one.key}
              >
                {one.tope ? 'Máx.' : (
                  <>
                    <ResourceIcon resource="money" />
                    {formatAmount(one.precio)}
                  </>
                )}
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/**
 * Una máquina: su retrato, su número, si está averiada y sus módulos, **cada uno con su barra**.
 * `gana` (`{ key, niveles, puesto }`) enseña sobre la barra lo que da un módulo recién encontrado:
 * lo que ganaría, o lo que acaba de ganar si ya está `puesto`. Con `onPick`, toda la tarjeta es un
 * botón. Con `onUpgrade`, cada módulo construido lleva su botón de subir.
 */
export function Maquina({ soldier, onShow, gana, onPick, busy, player, onUpgrade }) {
  const left = repairLeft(soldier)
  const lista = soldier.modulos ?? []
  const puestos = lista.filter((one) => one.nivel > 0)
  const total = lista.reduce((sum, one) => sum + Number(one.nivel ?? 0), 0)
  const cabeza = (
    <>
      <AutomatonArt size={44} level={1} role={soldier.role} />
      <span>
        <b>{nombreDeMaquina(soldier)}</b>
        <span className="maquina-estado">
          {left != null && left > 0
            ? `Averiada · ${formatLeft(left)}`
            : `${total} ${total === 1 ? 'nivel de módulos' : 'niveles de módulos'}`}
        </span>
      </span>
    </>
  )
  const cuerpo = (
    <>
      {onPick
        ? <span className="maquina-cabeza">{cabeza}</span>
        : (
          <button type="button" className="maquina-cabeza" title="Ver su taller en el mapa" onClick={() => onShow?.(soldier.x, soldier.y)}>
            {cabeza}
          </button>
        )}
      <ul className={`tirador-barras maquina-barras${onUpgrade ? ' is-subible' : ''}`} aria-label="Módulos">
        {lista.map((one) => {
          const suyo = gana && gana.key === one.key
          // Lo que ya tenía y lo nuevo: si ya está puesto, lo nuevo son sus últimos niveles.
          const antes = suyo && gana.puesto ? Math.max(0, one.nivel - gana.niveles) : one.nivel
          const despues = suyo ? antes + gana.niveles : one.nivel
          const precio = onUpgrade && one.subir != null ? precioDeSubir(one) : null
          const falta = precio && loQueFalta(player, precio)
          return (
            <li
              key={one.key}
              className={`${despues > 0 ? 'is-puesto' : ''}${suyo ? ' is-gana' : ''}`}
              title={one.nivel > 0 ? `${one.nombre} ${one.nivel}: ${one.efecto}` : `${one.nombre}: sin montar`}
            >
              <span className="tirador-nombre">{one.nombre}</span>
              <span className="tirador-tramos" aria-label={`Nivel ${one.nivel}`}>
                {Array.from({ length: TRAMOS }, (_, i) => (
                  <i key={i} className={i < Math.min(TRAMOS, antes) ? 'is-lleno' : i < Math.min(TRAMOS, despues) ? 'is-nuevo' : ''} />
                ))}
              </span>
              <b className="tirador-nivel">{suyo ? `${antes}→${despues}` : one.nivel || '·'}</b>
              {precio && (
                <button
                  type="button"
                  className={`btn btn-sm tirador-sube${falta ? '' : ' btn-go'}`}
                  disabled={busy || !!falta}
                  title={`Subir ${one.nombre}: ${one.siguiente}`}
                  aria-label={`Subir ${one.nombre}: ${one.siguiente}. ${formatAmount(one.subir)} monedas y ${precio.cantidad} t de ${resourceMeta(precio.material).label.toLowerCase()}`}
                  onClick={() => onUpgrade({ x: one.x, y: one.y })}
                  data-subir={one.key}
                >
                  <Precio {...precio} player={player} />
                </button>
              )}
            </li>
          )
        })}
      </ul>
      {!gana && puestos.length > 0 && (
        <p className="maquina-efectos">{puestos.map((one) => one.efecto).join(' · ')}</p>
      )}
    </>
  )
  if (onPick) {
    return (
      <button
        type="button" className="well maquina maquina-elige" disabled={busy} onClick={onPick}
        data-chasis={soldier.type?.key} data-testid="maquina-elige"
      >
        {cuerpo}
      </button>
    )
  }
  return <div className="well maquina" data-chasis={soldier.type?.key} data-testid="maquina">{cuerpo}</div>
}
