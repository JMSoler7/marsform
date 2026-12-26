import ArmyPanel from './ArmyPanel'
import BuildingsPanel from './BuildingsPanel'
import Glyph from './Glyph'
import HelpPanel from './HelpPanel'
import { useNarrow } from '../hooks/useNarrow'
import { buildState } from '../game/catalogue'
import { walletOf } from '../game/resources'

export const SECTIONS = {
  BUILD: 'build',
  ARMY: 'army',
  HELP: 'help',
}

export function isBuildSection(section) {
  return section === SECTIONS.BUILD
}

/*
 * El raíl: construir, el parque y la ayuda.
 *
 * **Y no hay pestaña de parcela**: lo que se ve al pulsar una celda es un popup aparte (ver
 * `ParcelPopup`), para que abrir el catálogo no tape lo que estabas mirando.
 */
const TABS = [
  { id: SECTIONS.BUILD, glyph: 'build', label: 'Construir' },
  { id: SECTIONS.ARMY, glyph: 'army', label: 'Parque' },
  { id: SECTIONS.HELP, glyph: 'help', label: 'Ayuda' },
]

/**
 * La consola de la colonia: **el menú de construcción**, más el parque y la ayuda.
 *
 * Va **encima** del mapa y no al lado: el mundo ocupa toda la pantalla y la interfaz flota
 * sobre él, que es lo que hace que se lea como un juego y no como una web con dos columnas.
 * El material es el mismo del HUD - chapa remachada y pozos hundidos - para que las dos
 * cosas sean el mismo objeto.
 *
 * **En estrecho no hay asa lateral**: se cierra con una «×», y cerrada queda un botón para
 * reabrirla. El catálogo es una hoja inferior (`is-sheet`), para que la parcela elegida se quede a
 * la vista encima; el parque y la ayuda ocupan la pantalla entera (`is-full`).
 *
 * `onLogout` llega por props en vez de sacarse del contexto, para que el arnés de `mapcheck`
 * pueda montar la consola sin AuthProvider.
 */
export default function SidePanel({
  section, onSection, error, player, config, blueprints, soldierTypes,
  busy, buildTarget, collapsed, onToggle,
  onBuild, onArm, onShowSoldier, onLogout,
  onReset, onNews, onTutorial, colony,
  // La ficha que se queda cogida: se instala con un clic en el mapa, y con Ctrl no se suelta. Ver
  // `GamePage` y `MapCanvas`.
  armed,
  // La ficha que hay que dejar a la vista y señalada. Ver `usePointedCard`.
  pointed,
}) {
  const narrow = useNarrow()
  // En estrecho, el parque y la ayuda abiertos. Cerrada, la consola es siempre el mismo botón.
  const full = narrow && !collapsed && !isBuildSection(section)
  const reopen = () => {
    if (!isBuildSection(section)) onSection(SECTIONS.BUILD)
    onToggle()
  }
  const wallet = walletOf(player)
  const crewsFree = Number(player?.crews ?? 1) - Number(player?.crews_busy ?? 0)
  const goals = player?.planeta?.metas
  // Cuántas fichas se pueden levantar ahora. Va en la chapa de «Construir».
  const ready = (blueprints ?? []).filter((blueprint) => buildState(
    blueprint, { wallet, headroom: player?.headroom, crewsFree, goals }).can).length

  return (
    <div className={`dock${narrow ? (full ? ' is-full' : ' is-sheet') : ''}${collapsed ? ' is-collapsed' : ''}`}>
      {!narrow && (
        <button
          type="button"
          className="dock-handle"
          onClick={onToggle}
          title={collapsed ? 'Abrir la consola' : 'Cerrar la consola'}
          aria-expanded={!collapsed}
        >
          <Glyph name="chevron" size={15} />
        </button>
      )}
      {narrow && collapsed && (
        <button type="button" className="sheet-open" onClick={reopen} aria-expanded={false}>
          <Glyph name="build" size={18} />
          Catálogo
        </button>
      )}
      <aside className="plate riveted console">
      {narrow && (
        <button
          type="button"
          className="sheet-close"
          onClick={onToggle}
          title={full ? 'Cerrar la consola' : 'Cerrar el catálogo'}
          aria-label={full ? 'Cerrar la consola' : 'Cerrar el catálogo'}
        >
          <Glyph name="close" size={16} />
        </button>
      )}
      <nav className="console-rail">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={`console-tab${section === tab.id ? ' is-active' : ''}`}
            onClick={() => onSection(tab.id)}
            // El asidero del tutorial: el tour ilumina la pestaña que toca abrir. Ver `Coach.jsx`.
            data-coach={`tab-${tab.id}`}
          >
            <Glyph name={tab.glyph} size={15} className="console-tab-glyph" />
            {tab.label}
            {isBuildSection(tab.id) && ready > 0 && (
              <span className="console-tab-count" title={`Se pueden levantar ahora: ${ready}`}>
                {ready}
              </span>
            )}
          </button>
        ))}
      </nav>

      {error && <p className="console-error">{error}</p>}

      {/* min-height:0 es lo que permite que esto haga scroll en vez de desbordar la
          ventana y esconder lo que no cabe. */}
      <div className="well console-body">
        {isBuildSection(section) && (
          <BuildingsPanel
            blueprints={blueprints}
            wallet={wallet}
            headroom={player?.headroom}
            target={buildTarget}
            busy={busy}
            armed={armed}
            pointed={pointed}
            crewsFree={crewsFree}
            onBuild={onBuild}
            onArm={onArm}
            goals={goals}
          />
        )}
        {section === SECTIONS.ARMY && (
          <ArmyPanel
            player={player}
            config={config}
            colony={colony}
            origin={config?.origin}
            soldierTypes={soldierTypes}
            onShowSoldier={onShowSoldier}
          />
        )}
        {/* Reiniciar vive en Ayuda, y no en el raíl junto a las pestañas. Es la única acción que
            destruye la partida, así que quererla tiene que costar dos pasos —abrir la pestaña y
            confirmar— y no puede estar a un píxel del botón que se pulsa cada día. */}
        {section === SECTIONS.HELP && (
          <HelpPanel
            player={player}
            config={config}
            onReset={onReset}
            onNews={onNews}
            onTutorial={onTutorial}
            onLogout={onLogout}
            busy={busy}
          />
        )}
        </div>
      </aside>
    </div>
  )
}
