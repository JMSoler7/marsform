import AutomatonArt from './AutomatonArt'
import { Soldado } from './Combate'
import { formatLeft, repairLeft } from '../game/clock'
import { formatAmount } from '../game/resources'
import { useTicker } from '../hooks/useTicker'

/** «Trípode 2»: el nombre de su chasis y su número entre las de ese chasis. */
export function nombreDeMaquina(soldier) {
  return `${soldier.type?.name ?? 'Máquina'} ${soldier.numero ?? 1}`
}

/**
 * **Las máquinas y el tirador** (#831): lo que antes era «Construir». Aquí se ve qué lleva montado
 * cada máquina, se montan los módulos guardados y se gastan las monedas en la ametralladora.
 *
 * No hay nada más que comprar: un taller es una máquina y se encuentra en el mapa; cada celda ganada
 * da un módulo; las monedas solo mejoran al tirador.
 */
export default function Maquinas({
  player, busy, error, onMount, onUpgrade, onShow,
}) {
  // Las averías corren solas entre sincronizaciones.
  useTicker(1000)
  const soldiers = player?.soldiers ?? []
  const guardados = player?.modulos_guardados ?? []
  const money = Number(player?.money ?? 0)

  return (
    <div className="bandeja maquinas">
      {error && <p className="console-error">{error}</p>}
      <div className="plate maquinas-caja" role="group" aria-label="Máquinas">
        <div className="maquinas-fila">
          <Tirador tirador={player?.tirador} money={money} busy={busy} onUpgrade={onUpgrade} />
          {soldiers.map((soldier) => (
            <Maquina key={soldier.id} soldier={soldier} onShow={onShow} />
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

/** Los tramos de cada barra: se va llenando al subir de nivel; pasado el último, sigue la cifra. */
const TRAMOS = 10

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
                {one.tope ? 'Máx.' : `+ ${formatAmount(one.precio)}`}
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** Una máquina: su retrato, su número, si está averiada y sus ocho módulos. */
function Maquina({ soldier, onShow }) {
  const left = repairLeft(soldier)
  const puestos = (soldier.modulos ?? []).filter((one) => one.nivel > 0)
  const total = (soldier.modulos ?? []).reduce((sum, one) => sum + Number(one.nivel ?? 0), 0)
  return (
    <div className="well maquina" data-chasis={soldier.type?.key} data-testid="maquina">
      <button
        type="button"
        className="maquina-cabeza"
        title="Ver su taller en el mapa"
        onClick={() => onShow?.(soldier.x, soldier.y)}
      >
        <AutomatonArt size={44} level={1} role={soldier.role} />
        <span>
          <b>{nombreDeMaquina(soldier)}</b>
          <span className="maquina-estado">
            {left != null && left > 0
              ? `Averiada · ${formatLeft(left)}`
              : `${total} ${total === 1 ? 'módulo' : 'módulos'}`}
          </span>
        </span>
      </button>
      <ul className="maquina-modulos" aria-label="Módulos">
        {(soldier.modulos ?? []).map((one) => (
          <li
            key={one.key}
            className={one.nivel > 0 ? 'is-puesto' : ''}
            title={one.nivel > 0 ? `${one.nombre} ${one.nivel}: ${one.efecto}` : `${one.nombre}: sin montar`}
          >
            <span>{one.nombre}</span>
            <b>{one.nivel > 0 ? one.nivel : '·'}</b>
          </li>
        ))}
      </ul>
      {puestos.length > 0 && (
        <p className="maquina-efectos">{puestos.map((one) => one.efecto).join(' · ')}</p>
      )}
    </div>
  )
}
