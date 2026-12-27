import Glyph from './Glyph'

/** El aviso de que los colonos que acaban de llegar forman una cuadrilla más. Se va solo. */
export default function CrewNotice({ count }) {
  return (
    <div className="aviso-explorador riveted" role="status">
      <div className="aviso-umbral">
        <Glyph name="nave" size={20} />
        <Glyph name="build" size={20} />
        <b>+{count} {count === 1 ? 'cuadrilla' : 'cuadrillas'}</b>
      </div>
    </div>
  )
}
