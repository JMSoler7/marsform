import Glyph from './Glyph'

/** El aviso de que han llegado colonos, y los mecánicos que forman. Se va solo. */
export default function CrewNotice({ people, mechanics }) {
  return (
    <div className="aviso-explorador riveted" role="status">
      <div className="aviso-hallazgo">
        {people > 0 && (
          <>
            <Glyph name="nave" size={20} />
            <b>+{people} {people === 1 ? 'colono' : 'colonos'}</b>
          </>
        )}
        {mechanics > 0 && (
          <>
            <Glyph name="build" size={20} />
            <b>+{mechanics} {mechanics === 1 ? 'mecánico' : 'mecánicos'}</b>
          </>
        )}
      </div>
    </div>
  )
}
