import { formatAmount } from '../game/resources'

/** Lo que cambió con las cocheras, una vez al entrar: no se va hasta que se cierra. */
export default function GarageNotice({ notice, busy, onClose }) {
  const gone = Number(notice.quitadas ?? 0)
  return (
    <div className="aviso-explorador riveted" role="status" data-testid="aviso-cocheras">
      <div className="aviso-hallazgo">
        <span>
          <b>Las cocheras ya no dan autómatas: los mejoran.</b>
          {gone > 0 && (
            ` Sobraban ${gone}: +${formatAmount(notice.devuelto)} monedas.`
          )}
        </span>
        <button type="button" className="btn btn-sm" disabled={busy} onClick={onClose}>Vale</button>
      </div>
    </div>
  )
}
