import { hintAt, hintText } from '../game/niebla'

/** La ventana de una celda en la niebla: lo que se intuye de ella, y nada más. */
export default function NieblaPanel({ selected, player }) {
  return (
    <>
      <p className="card-title">En la niebla ({selected.x}, {selected.y})</p>
      <p className="note">{hintText(hintAt(player, selected.x, selected.y))}</p>
    </>
  )
}
