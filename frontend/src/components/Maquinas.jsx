import AmountTags from './AmountTags'
import AutomatonArt from './AutomatonArt'
import Glyph from './Glyph'
import { formatLeft, repairLeft } from '../game/clock'
import { formatAmount, walletOf } from '../game/resources'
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
  const wallet = walletOf(player)
  const money = Number(player?.money ?? 0)

  return (
    <div className="bandeja maquinas">
      {error && <p className="console-error">{error}</p>}
      <div className="plate maquinas-caja" role="group" aria-label="Máquinas">
        <Tirador tirador={player?.tirador} money={money} wallet={wallet} busy={busy} onUpgrade={onUpgrade} />

        <div className="maquinas-fila">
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

/** La ametralladora del jugador: una barra por mejora, con lo que da, lo siguiente y su precio. */
function Tirador({ tirador, money, wallet, busy, onUpgrade }) {
  const barras = tirador?.barras ?? []
  return (
    <div className="well maquinas-tirador" data-coach="gunner">
      <p className="maquinas-rotulo">
        <Glyph name="flag" size={13} />
        Tu ametralladora
      </p>
      <div className="tirador-barras">
        {barras.map((one) => {
          const alcanza = Number(one.precio) <= money
          const hint = one.tope
            ? `${one.nombre}: al máximo`
            : `${one.nombre} ${one.nivel + 1}: ${one.siguiente}. ${formatAmount(one.precio)} monedas`
          return (
            <button
              key={one.key}
              type="button"
              className={`btn tirador-barra${!one.tope && alcanza ? ' btn-go' : ''}`}
              disabled={busy || one.tope || !alcanza}
              title={hint}
              aria-label={hint}
              onClick={() => onUpgrade(one.key)}
              data-barra={one.key}
            >
              <span className="tirador-nombre">
                <b>{one.nombre}</b>
                <span className="tirador-nivel">{one.nivel}</span>
              </span>
              <span className="tirador-efecto">{one.nivel > 0 ? one.efecto : '—'}</span>
              {one.tope
                ? <span className="tirador-efecto">Máx.</span>
                : <AmountTags amounts={{ money: one.precio }} wallet={wallet} />}
            </button>
          )
        })}
      </div>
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
