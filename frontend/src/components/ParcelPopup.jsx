import Glyph from './Glyph'
import NidoPanel from './NidoPanel'
import ParcelPanel from './ParcelPanel'
import { ofreceSaqueo } from '../game/muralla/libres'
import { inFog, knownCells, nestAt } from '../game/niebla'

/**
 * **La celda elegida, en su propia ventana.**
 *
 * > «Creo que cuando clicas a una celda ya no debería ser en el menú, sinó como un popup también a
 * > la derecha. El menú será básicamente para la construcción.»
 *
 * Antes era una pestaña de la consola, y esa era la raíz del problema: la consola tiene **un** sitio
 * para contenido, así que la celda y el catálogo se turnaban. Abrir el catálogo tapaba la celda que
 * estabas mirando, y volver a la celda cerraba el catálogo — justo las dos cosas que hay que
 * comparar para decidir qué construir. Dos superficies, dos trabajos: la consola es de dónde salen
 * los edificios y esto es qué hay en la casilla.
 *
 * ### Dónde se pone, y por qué se aparta
 *
 * A la derecha, sobre el mapa, en la misma columna que la consola, y **se corre a la izquierda
 * cuando la consola está abierta** (`--dock-w`, lo mismo que hacen los indicadores del HUD): las dos
 * juntas son 700 px de los que ninguna tapa a la otra, y así se puede leer el precio de una placa
 * con la parcela vacía a la vista.
 *
 * ### Se cierra sola
 *
 * No tiene «cancelar»: la cruz cierra, Escape cierra —y de paso contrae la consola, que es el gesto
 * de «déjame ver el mapa» completo (ver `GamePage`)— y pulsar otra celda la cambia. Lo que no hace
 * es tapar el mapa con un velo: no es un diálogo modal, es lo que hay ahí fuera. Se puede pulsar
 * otra celda con esto abierto, y eso es lo normal.
 *
 * Los props van en bloque (`...panel`) y no enumerados a mano **a propósito**: este componente cae
 * justo en el sitio donde este proyecto ha perdido tres props seguidos —`onAttach`, `onEnterArena`,
 * `onAssign`—, cada uno apagando un botón en silencio, sin error y sin aviso. Un intermediario que
 * no enumera no puede olvidarse de ninguno.
 */
export default function ParcelPopup({ onClose, onRaid, ...panel }) {
  const { x, y } = panel.selected
  // Un nido a tiro tiene su ficha; en la niebla no hay nada más que contar.
  const nido = nestAt(panel.player, x, y)
  const tapada = inFog(knownCells(panel.player), x, y)
  // Bajo la ficha del nido, la de la celda libre.
  const conConquista = !tapada && !panel.parcel?.owner
  return (
    <div className="plate riveted parcel-pop">
      <button
        type="button"
        className="pop-close"
        onClick={onClose}
        title="Cerrar (Escape)"
        aria-label="Cerrar"
      >
        <Glyph name="close" size={12} />
      </button>
      <div className="well pop-body">
        {nido && (
          <NidoPanel
            key={`${x},${y}`}
            nido={nido}
            player={panel.player}
            config={panel.config}
            busy={panel.busy}
            onEnter={onRaid}
            onLoot={panel.onLoot}
            conConquista={conConquista}
            conSaqueo={conConquista && ofreceSaqueo(panel.briefing, panel.player)}
          />
        )}
        {!(nido && tapada) && <ParcelPanel {...panel} />}
      </div>
    </div>
  )
}
