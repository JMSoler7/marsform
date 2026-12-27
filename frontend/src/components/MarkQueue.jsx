import Glyph from './Glyph'

/**
 * **La cola de celdas marcadas**: cuántas caben y el botón de abrirlas todas.
 *
 * > «Si selecciono más de una celda con ctrl, el programa debe calcular, con las unidades
 * > disponibles, hasta cuántas celdas puedo iniciar la obra. La idea es que voy a dejar el juego un
 * > rato y dejo conquistando el máximo de celdas posible.»
 *
 * Aparece **solo cuando hay algo marcado** —una barra permanente para un gesto ocasional es ruido— y
 * tiene en cuenta las tres cosas que hacen falta para pulsar sin miedo:
 *
 * 1. **Cuántas hay marcadas** y cuántas se abren ahora («4 de 7»). El número sale de la misma cuenta
 *    que el servidor hará al abrir (`planFronts`), así que el botón no promete lo que no puede.
 * 2. **Por qué las otras no**, en dos palabras. Dos motivos y dos remedios distintos: «sin
 *    cuadrilla» —trae una máquina de vuelta— o «sin frente», ya hay demasiadas obras abiertas
 *    —termina una—. Si caben todas, no se escribe nada.
 * 3. **Que las que no entren se quedan marcadas.** Es lo que convierte esto en una cola de verdad:
 *    se pulsa, se abren las que caben, y en cuanto vuelva una máquina se vuelve a pulsar.
 */
export default function MarkQueue({ marks, plan, busy, onStart, onClear }) {
  if (!marks || marks.length === 0) return null

  const ready = plan?.ok?.length ?? 0
  const short = (plan?.no ?? []).filter((cell) => cell.why === 'crew').length
  const full = (plan?.no ?? []).filter((cell) => cell.why === 'fronts').length

  return (
    <div className="plate riveted mark-queue">
      <span className="mark-queue-count">
        <strong>{ready}</strong> de {marks.length}
      </span>
      {ready < marks.length && (
        <span className="mark-queue-why">
          {full > 0 ? `${full} sin frente` : `${short} sin cuadrilla`}
        </span>
      )}
      <button
        type="button"
        className="btn btn-sm btn-go"
        disabled={busy || ready === 0}
        onClick={onStart}
      >
        <Glyph name="build" size={12} /> Abrir {ready}
      </button>
      <button type="button" className="btn btn-sm" disabled={busy} onClick={onClear}>
        Quitar
      </button>
    </div>
  )
}
