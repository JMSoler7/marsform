import ArmyPanel from './ArmyPanel'
import BuildingsPanel from './BuildingsPanel'
import Glyph from './Glyph'
import HelpPanel from './HelpPanel'
import ParcelPanel from './ParcelPanel'

export const SECTIONS = {
  PARCEL: 'parcel',
  BUILDINGS: 'buildings',
  ARMY: 'army',
  HELP: 'help',
}

const TABS = [
  { id: SECTIONS.PARCEL, glyph: 'parcel', label: 'Parcela' },
  { id: SECTIONS.BUILDINGS, glyph: 'build', label: 'Construir' },
  { id: SECTIONS.ARMY, glyph: 'army', label: 'Parque' },
  { id: SECTIONS.HELP, glyph: 'help', label: 'Ayuda' },
]

/**
 * La consola de la colonia.
 *
 * Va **encima** del mapa y no al lado: el mundo ocupa toda la pantalla y la interfaz flota
 * sobre él, que es lo que hace que se lea como un juego y no como una web con dos columnas.
 * El material es el mismo del HUD - chapa remachada y pozos hundidos - para que las dos
 * cosas sean el mismo objeto.
 *
 * `onLogout` llega por props en vez de sacarse del contexto, para que el arnés de `mapcheck`
 * pueda montar la consola sin AuthProvider.
 */
export default function SidePanel({
  section, onSection, error, selected, parcel, player, config, blueprints, soldierTypes,
  busy, buildTarget, briefing, collapsed, onToggle,
  onSiege, onBuild, onShowSoldier, onUpgrade, onCollect, onClaim, onLogout,
  onCancelWork, onRushWork, aiming, onAimStart, onCease,
}) {
  return (
    <div className={`dock${collapsed ? ' is-collapsed' : ''}`}>
      <button
        type="button"
        className="dock-handle"
        onClick={onToggle}
        title={collapsed ? 'Abrir la consola' : 'Cerrar la consola'}
        aria-expanded={!collapsed}
      >
        <Glyph name="chevron" size={15} />
      </button>
      <aside className="plate riveted console">
      <nav className="console-rail">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={`console-tab${section === tab.id ? ' is-active' : ''}`}
            onClick={() => onSection(tab.id)}
          >
            <Glyph name={tab.glyph} size={15} className="console-tab-glyph" />
            {tab.label}
          </button>
        ))}
        <button
          type="button"
          className="console-tab is-exit"
          title="Salir"
          onClick={onLogout}
        >
          <Glyph name="exit" size={15} className="console-tab-glyph" />
          Salir
        </button>
      </nav>

      {error && <p className="console-error">{error}</p>}

      {/* min-height:0 es lo que permite que esto haga scroll en vez de desbordar la
          ventana y esconder lo que no cabe. */}
      <div className="well console-body">
        {section === SECTIONS.BUILDINGS && (
          <BuildingsPanel
            blueprints={blueprints}
            wallet={{ money: Number(player?.money ?? 0) }}
            headroom={player?.headroom}
            target={buildTarget}
            busy={busy}
            crewsFree={Number(player?.crews ?? 1) - Number(player?.crews_busy ?? 0)}
            onBuild={onBuild}
          />
        )}
        {section === SECTIONS.ARMY && (
          <ArmyPanel player={player} onShowSoldier={onShowSoldier} />
        )}
        {section === SECTIONS.HELP && <HelpPanel config={config} />}
        {section === SECTIONS.PARCEL && (
          <ParcelPanel
            selected={selected}
            parcel={parcel}
            player={player}
            config={config}
            busy={busy}
            briefing={briefing}
            onSiege={onSiege}
            onUpgrade={onUpgrade}
            onCollect={onCollect}
            onCancel={onCancelWork}
            onRush={onRushWork}
            aiming={aiming}
            onAimStart={onAimStart}
            onCease={onCease}
            onClaim={onClaim}
            onShowBuildings={() => onSection(SECTIONS.BUILDINGS)}
          />
        )}
        </div>
      </aside>
    </div>
  )
}
