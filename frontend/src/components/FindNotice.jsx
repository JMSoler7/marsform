import { FAMILIES } from '../game/families'
import Glyph from './Glyph'

/** El aviso de un edificio recién desenterrado: su familia y su nombre. Se va solo. */
export default function FindNotice({ finds }) {
  return (
    <div className="aviso-explorador riveted" role="status">
      {finds.map((find) => {
        const family = FAMILIES[find.familia]
        return (
          <div key={find.key} className="aviso-hallazgo">
            {family && (
              <span className="family-mark" role="img" aria-label={family.name} style={{ color: family.color }}>
                <Glyph name={family.glyph} size={14} />
              </span>
            )}
            <b>{find.name}</b>
            {find.key === 'grua' && (
              <>
                <span aria-hidden="true">·</span>
                <span>Averías −15 %</span>
              </>
            )}
          </div>
        )
      })}
    </div>
  )
}
