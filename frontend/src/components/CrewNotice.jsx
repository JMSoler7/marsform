import Glyph from './Glyph'

/** El aviso de que han llegado colonos, y las cuadrillas que forman. Se va solo. */
export default function CrewNotice({ people, crews }) {
  return (
    <div className="aviso-explorador riveted" role="status">
      <div className="aviso-umbral">
        {people > 0 && (
          <>
            <Glyph name="nave" size={20} />
            <b>+{people} {people === 1 ? 'colono' : 'colonos'}</b>
          </>
        )}
        {crews > 0 && (
          <>
            <Glyph name="build" size={20} />
            <b>+{crews} {crews === 1 ? 'cuadrilla' : 'cuadrillas'}</b>
          </>
        )}
      </div>
    </div>
  )
}
