import Glyph from './Glyph'
import { resourceMeta } from '../game/resources'

/** La forma de cada módulo; el color es el del material que pide, como su tejado en el mapa. */
const FORMAS = {
  blindaje: 'shield',
  cadencia: 'fast',
  municion: 'bala',
  refrigeracion: 'snow',
  optica: 'lens',
  motor: 'gear',
  reparacion: 'llave',
  propia: 'estrella',
}

/** El icono de un módulo. `obras` es `config.obras`. */
export default function ModuloIcono({ modulo, obras, size = 18, title }) {
  return (
    <span className="res-icon" style={{ color: resourceMeta(obras?.modulo.de[modulo] ?? 'metales').color }} title={title}>
      <Glyph name={FORMAS[modulo]} size={size} />
    </span>
  )
}
