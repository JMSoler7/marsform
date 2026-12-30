import Glyph from './Glyph'

/**
 * Adelantar el reloj un minuto, de golpe.
 *
 * ### Por qué hace falta un botón para esto
 *
 * Casi todo lo que este juego hace tarda: una perforadora llena el almacén, una obra se levanta, una brigada
 * vacía un nido, una celda machacada se cura. Todo eso se calcula al leer —no hay proceso de fondo—
 * así que probar **lo que pasa después** significaba esperar de verdad, con el cronómetro del
 * mundo real, una y otra vez.
 *
 * El servidor lo hace moviendo las marcas de tiempo un minuto atrás y dejando que la petición
 * cuente (ver `views.skip_clock`), así que lo que sale no es un estado inventado: es el mismo que
 * saldría esperando, con las mismas fórmulas.
 *
 * Como los otros tres de esta esquina, solo aparece si el servidor concede las herramientas de
 * depuración: regala producción y termina obras.
 */
export default function DebugClock({ config, onSkip, busy }) {
  if (!config?.debug?.tools) return null

  return (
    <button
      type="button"
      className="hud-debug is-clock"
      disabled={busy}
      onClick={onSkip}
      title="Depuración: adelanta el reloj un minuto (silos, obras, brigadas y curación)"
    >
      <Glyph name="play" size={12} />
      debug: +1 minuto
    </button>
  )
}
