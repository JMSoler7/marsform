import AutomatonArt from './AutomatonArt'
import Glyph from './Glyph'
import ModuloIcono from './ModuloIcono'
import Precio from './Precio'
import ResourceIcon from './ResourceIcon'
import { nombreDeMaquina } from './Maquinas'
import { alrededor, nivelDe, precioDe, sePuedeElegir, tienePlano } from '../game/construir'
import { MATERIALES, resourceMeta } from '../game/resources'

/**
 * **El menú de construir** (§24): los módulos, agrupados por autómata, y los extractores. Primero
 * se elige qué; dónde, en el mapa.
 *
 * Con `celda` (una tuya y vacía) solo sale lo que cabe ahí, y elegir construye.
 */
export default function Construir({
  player, config, soldierTypes, celda, busy, error, onElige, onTodo,
}) {
  const obras = config?.obras
  if (!obras) return null
  const maquinas = player?.soldiers ?? []
  const suya = celda && maquinas.find((one) => alrededor(one).some((c) => c.x === celda.x && c.y === celda.y))
  const conPlano = (player?.planos ?? []).map((one) => one.chasis)
  const grupos = Object.entries(config.modulos ?? {})
    .map(([chasis, modulos]) => {
      const propias = celda
        ? (suya?.type?.key === chasis ? [suya] : [])
        : maquinas.filter((one) => one.type?.key === chasis)
      return {
        chasis,
        tipo: soldierTypes.find((one) => one.key === chasis),
        propias,
        modulos: celda ? modulos.filter((one) => suya && !nivelDe(suya, one.key)) : modulos,
      }
    })
    .filter(({ chasis, propias, modulos }) => modulos.length > 0
      && (propias.length > 0 || (!celda && conPlano.includes(chasis))))

  const ficha = (opcion) => ({
    type: 'button',
    disabled: busy || !sePuedeElegir(opcion, { player, config }),
    onClick: () => onElige(opcion),
  })

  return (
    <div className="bandeja">
      {error && <p className="console-error">{error}</p>}
      <div className="plate construir-caja" role="group" aria-label="Construir" data-testid="construir">
        {celda && (
          <div className="construir-aqui">
            <b>Aquí</b>
            <button type="button" className="btn btn-sm" onClick={onTodo}>Ver todo</button>
          </div>
        )}
        <div className="construir-modulos" data-testid="construir-modulos">
          {grupos.map(({ chasis, tipo, propias, modulos }) => (
            <div key={chasis} className="construir-grupo" data-chasis={chasis}>
              <span className="construir-automata">
                <AutomatonArt size={36} level={1} role={tipo?.role} />
                <b>{tipo?.name}</b>
                {propias.length === 0 && <span className="construir-sin">Sin taller</span>}
              </span>
              <div className="construir-fila">
                {modulos.map((one) => {
                  const opcion = { tipo: 'modulo', chasis, key: one.key }
                  const plano = tienePlano(player, chasis, one.key)
                  const puestas = propias.filter((maquina) => nivelDe(maquina, one.key))
                  const completo = propias.length > 0 && puestas.length === propias.length
                  return (
                    <button
                      key={one.key} {...ficha(opcion)} data-modulo={one.key}
                      className={`btn construir-ficha${plano || puestas.length ? '' : ' is-sin-plano'}`}
                      title={plano || puestas.length ? one.efecto : `${one.efecto} · Sin plano`}
                    >
                      <span className="construir-nombre">
                        <ModuloIcono modulo={one.key} obras={obras} />
                        <b>{one.nombre}</b>
                        {!plano && !puestas.length && <Glyph name="lock" size={12} title="Sin plano" />}
                      </span>
                      {one.efecto !== one.nombre && <span className="construir-efecto">{one.efecto}</span>}
                      {puestas.map((maquina) => (
                        <span key={maquina.id} className="construir-nivel" title={nombreDeMaquina(maquina)}>
                          {propias.length > 1 ? `${maquina.numero} · ` : ''}Nivel {nivelDe(maquina, one.key)}
                        </span>
                      ))}
                      {!completo && <span><Precio {...precioDe(opcion, obras, player)} player={player} /></span>}
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
        <div className="construir-fila" data-testid="construir-extractores">
          {MATERIALES.map((material) => {
            const opcion = { tipo: 'extractor', material }
            return (
              <button
                key={material} {...ficha(opcion)} data-extractor={material}
                className="btn construir-ficha" title={`+${obras.extractor.da} t por victoria`}
              >
                <span className="construir-nombre">
                  <ResourceIcon resource={material} size={18} />
                  <b>Extractor</b>
                </span>
                <span className="construir-efecto">+{obras.extractor.da} t {resourceMeta(material).label.toLowerCase()}</span>
                <span><Precio {...precioDe(opcion, obras, player)} player={player} /></span>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
