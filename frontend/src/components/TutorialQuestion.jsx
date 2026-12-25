import { useNewsBusy } from './News'

/**
 * «¿Tutorial?», al empezar. Sale una vez por cuenta: la respuesta la guarda el servidor.
 *
 * `waiting` es que hay otra ventana delante; la de novedades se mira aquí.
 */
export default function TutorialQuestion({ ask, waiting, busy, error, onAnswer }) {
  const news = useNewsBusy()
  if (!ask || waiting || news) return null

  return (
    <div className="notice-scrim tutorial-scrim" role="presentation">
      <div className="notice-card riveted tutorial-card" role="dialog" aria-label="¿Tutorial?">
        <h2 className="news-title">¿Tutorial?</h2>
        {error && <p className="alarm">{error}</p>}
        <button type="button" className="btn btn-go btn-block" disabled={busy}
          onClick={() => onAnswer(true)} autoFocus>
          Sí
        </button>
        <button type="button" className="btn btn-block" disabled={busy}
          onClick={() => onAnswer(false)}>
          No, ya sé jugar
        </button>
      </div>
    </div>
  )
}
