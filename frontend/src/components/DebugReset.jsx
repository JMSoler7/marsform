import Glyph from './Glyph'

/**
 * Reiniciar la partida **al momento y sin preguntar**, encima del interruptor de obra instantánea.
 *
 * ### Por qué existe si ya hay un botón de reiniciar
 *
 * El de la ayuda es de dos pasos a propósito: borra la partida de alguien. Éste es una herramienta
 * de trabajo — probar el tutorial son cuatro conquistas y una cadena, y llegar hasta el final para
 * ver el último paso hay que hacerlo veinte veces seguidas. Con la confirmación de dos pasos, cada
 * vuelta cuesta tres clics y una lectura; aquí cuesta uno.
 *
 * Y por eso sale **solo si el servidor concede las herramientas de depuración** (`config.debug
 * .tools`, que únicamente enciende `settings/development.py`): un botón que borra una partida sin
 * preguntar no puede existir donde hay partidas que importan.
 *
 * Va en rojo y dice «debug» en el propio texto, que es lo único que lo separa del interruptor de al
 * lado: dos botones morados pegados en la misma esquina se pulsan mal.
 */
export default function DebugReset({ config, onReset, busy }) {
  if (!config?.debug?.tools) return null

  return (
    <button
      type="button"
      className="hud-debug is-reset"
      disabled={busy}
      onClick={onReset}
      title="Depuración: reinicia la partida ahora mismo, sin confirmación"
    >
      <Glyph name="stable" size={12} />
      debug: reiniciar
    </button>
  )
}
