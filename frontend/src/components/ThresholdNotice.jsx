import Glyph from './Glyph'

/** El aviso de un umbral recién cruzado: su nombre y, si abre edificios, cuáles. Se va solo. */
export default function ThresholdNotice({ goals }) {
  return (
    <div className="aviso-explorador riveted" role="status">
      {goals.map((goal) => (
        <div key={goal.key} className="aviso-umbral">
          <b>{goal.name}</b>
          {goal.desbloquea.length > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <Glyph name="unlock" size={12} title="Desbloquea" />
              <span>{goal.desbloquea.join(', ')}</span>
            </>
          )}
        </div>
      ))}
    </div>
  )
}
