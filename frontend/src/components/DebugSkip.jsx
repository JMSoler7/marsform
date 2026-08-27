import Glyph from './Glyph'

/**
 * Saltarse el tutorial: **deja la partida donde el tour la deja**, de golpe.
 *
 * No es un botón de «no me lo enseñes» —ése es la ✕ de la propia tarjeta del tour— sino el atajo
 * para trabajar en lo que hay *después*: cuatro celdas tomadas, la cadena en pie, el banco cobrado
 * y el taller en serie 2. Lo hace el servidor por las mismas puertas que el jugador (ver
 * `views.skip_tutorial`), así que lo que queda es una partida que se podría haber jugado a mano —y
 * por eso sirve para probar lo de después.
 *
 * Como los otros dos de esta esquina, sale **solo si el servidor concede las herramientas de
 * depuración**: regala cuatro celdas y un ascenso, así que fuera de una máquina de desarrollo la
 * ruta contesta 403 y el botón no tendría nada que pulsar.
 */
export default function DebugSkip({ config, onSkip, busy }) {
  if (!config?.debug?.tools) return null

  return (
    <button
      type="button"
      className="hud-debug is-skip"
      disabled={busy}
      onClick={onSkip}
      title="Depuración: deja la colonia como la deja el tutorial, sin jugarlo"
    >
      <Glyph name="fast" size={12} />
      debug: saltar tuto
    </button>
  )
}
