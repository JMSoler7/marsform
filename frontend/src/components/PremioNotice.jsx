import { Maquina } from './Maquinas'
import { useEscape } from '../hooks/useEscape'

/**
 * **Lo que guardaba la celda** (#831), al volver de ganarla: un módulo. No se sabe cuál hasta
 * ganarla. Enseña las tarjetas de las máquinas en las que cabe, con lo que ganaría cada una sobre
 * su barra: **se pulsa una, se monta ahí y el aviso se cierra**. Con una sola máquina de su chasis
 * ya viene montado, y su tarjeta enseña lo ganado; sin ninguna, queda guardado hasta encontrar su
 * taller.
 */
export default function PremioNotice({ premio, player, busy, onMount, onClose }) {
  useEscape(onClose, !!premio)
  if (!premio?.modulo) return null
  const { modulo } = premio
  const soldiers = player?.soldiers ?? []
  const suyas = soldiers.filter((one) => one.type?.key === modulo.chasis)
  const puesto = soldiers.find((one) => one.id === premio.soldier)
  // Sigue guardado: hay que decir en cuál va.
  const pendiente = premio.elegir && premio.indice != null
  const gana = { key: modulo.modulo, niveles: modulo.niveles }

  return (
    <div className="notice-scrim" onClick={pendiente ? undefined : onClose} role="presentation">
      <div
        className="notice-card premio"
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-label={`Módulo encontrado: ${modulo.nombre}`}
        data-testid="premio"
      >
        <span className="notice-eyebrow">Módulo encontrado</span>
        <span className="notice-name">
          {modulo.nombre}{modulo.niveles > 1 ? ` +${modulo.niveles}` : ''}
        </span>
        <span className="notice-power">
          {pendiente && '¿En cuál lo montas?'}
          {puesto && 'Ya está montado'}
          {!pendiente && !puesto && 'Guardado: aún no tienes su máquina. La verás en la niebla.'}
        </span>

        {pendiente && (
          <div className="premio-elegir">
            {suyas.map((soldier) => (
              <Maquina
                key={soldier.id} soldier={soldier} gana={gana} busy={busy}
                onPick={() => onMount(premio.indice, soldier.id)}
              />
            ))}
          </div>
        )}
        {puesto && (
          <div className="premio-elegir">
            <Maquina soldier={puesto} gana={{ ...gana, puesto: true }} onPick={onClose} />
          </div>
        )}
        {pendiente
          ? <button type="button" className="btn btn-sm" disabled={busy} onClick={onClose}>Luego</button>
          : !puesto && <button type="button" className="btn btn-go btn-block" onClick={onClose} autoFocus>Al mapa</button>}
      </div>
    </div>
  )
}
