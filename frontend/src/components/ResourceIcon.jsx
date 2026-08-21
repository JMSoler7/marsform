import { resourceMeta } from '../game/resources'
import Glyph from './Glyph'

/**
 * El icono de un recurso: rayo, gota, brote, moneda.
 *
 * Sustituye a la pastilla de color, que obligaba al jugador a aprenderse un código de
 * colores antes de poder leer su propio HUD. El color se conserva - sigue siendo cómo se
 * reconoce un recurso de un vistazo en una fila larga - pero ahora va *dentro* de una forma
 * que ya dice lo que es.
 *
 * `framed` lo mete en un pozo hundido, para el grupo de instrumentos del HUD; sin marco es
 * un icono en línea, para las etiquetas de coste y el texto.
 */
export default function ResourceIcon({ resource, size = 15, framed = false, title }) {
  const meta = resourceMeta(resource)
  const icon = (
    <Glyph name={meta.glyph} size={size} title={title === undefined ? undefined : title} />
  )

  if (!framed) {
    return (
      <span className="res-icon" style={{ color: meta.color }} title={title}>
        {icon}
      </span>
    )
  }

  return (
    <span
      className="res-icon res-icon-framed"
      style={{ color: meta.color, '--res': meta.color }}
      title={title}
    >
      {icon}
    </span>
  )
}
