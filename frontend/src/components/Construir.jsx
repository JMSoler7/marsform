import { useState } from 'react'
import Glyph from './Glyph'
import ResourceIcon from './ResourceIcon'
import { Maquina } from './Maquinas'
import { useEscape } from '../hooks/useEscape'
import { formatAmount, MATERIALES, resourceMeta } from '../game/resources'

/**
 * **Construir en una celda tuya vacía** (§23): todo lo que existe a la vista, con lo que hace, lo
 * que cuesta y, si no se puede, por qué. Un módulo se elige y luego se dice para qué máquina.
 */
export default function Construir({ player, config, busy, error, onBuild, onBuildModule, onClose }) {
  const [elegido, setElegido] = useState(null)
  useEscape(elegido ? () => setElegido(null) : onClose, true)

  const obras = config?.obras
  if (!obras || !player) return null
  const tengo = {
    money: Number(player.money),
    ...Object.fromEntries((player.reservas ?? []).map((one) => [one.key, Number(one.cantidad)])),
  }
  const planos = new Set((player.planos ?? []).map((one) => one.key))
  const soldiers = player.soldiers ?? []
  const maquinasPara = (key) => soldiers.filter((one) => (one.modulos ?? []).some(
    (m) => m.key === key && m.nivel < obras.modulo.tope))
  const faltaDe = (coste) => Object.entries(coste)
    .filter(([key, n]) => (tengo[key] ?? 0) < n)
    .map(([key, n]) => `${formatAmount(n - Math.floor(tengo[key] ?? 0))} ${key === 'money' ? 'monedas' : resourceMeta(key).label.toLowerCase()}`)
  const costeDe = (key) => ({ money: obras.modulo.monedas, [obras.modulo.de[key]]: obras.modulo.material })

  const modulos = [...(config.modulos ?? [])].sort((a, b) => planos.has(b.key) - planos.has(a.key))
  const modulo = modulos.find((one) => one.key === elegido)

  return (
    <div className="notice-scrim" onClick={onClose} role="presentation">
      <div
        className="notice-card construir" role="dialog" aria-label="Construir" data-testid="construir"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="construir-cabeza">
          <span className="notice-name">{modulo ? `${modulo.nombre}: ¿para qué máquina?` : 'Construir en esta celda'}</span>
          <span className="construir-tengo" aria-label="Tienes">
            {['money', ...MATERIALES].map((key) => (
              <span key={key}><ResourceIcon resource={key} size={16} /> {formatAmount(Math.floor(tengo[key] ?? 0))}</span>
            ))}
          </span>
          <button type="button" className="pop-close" onClick={onClose} aria-label="Cerrar">
            <Glyph name="close" size={12} />
          </button>
        </div>
        {error && <p className="console-error">{error}</p>}

        {modulo ? (
          <>
            <div className="construir-maquinas">
              {maquinasPara(modulo.key).map((soldier) => (
                <Maquina
                  key={soldier.id} soldier={soldier} gana={{ key: modulo.key, niveles: 1 }} busy={busy}
                  onPick={() => onBuildModule(modulo.key, soldier.id)}
                />
              ))}
            </div>
            <button type="button" className="btn btn-block" onClick={() => setElegido(null)}>Volver</button>
          </>
        ) : (
          <>
            <h3 className="construir-rotulo">Módulos <span>mejoran a una máquina · cada copia, un nivel</span></h3>
            <div className="construir-rejilla">
              {modulos.map((one) => {
                const tienePlano = planos.has(one.key)
                const coste = costeDe(one.key)
                const falta = faltaDe(coste)
                const sirve = maquinasPara(one.key).length > 0
                return (
                  <Opcion
                    key={one.key} testid={`modulo-${one.key}`} titulo={one.nombre} efecto={one.efecto}
                    coste={tienePlano ? coste : null} tengo={tengo} busy={busy}
                    motivo={!tienePlano ? 'Sin plano: conquista celdas'
                      : !sirve ? 'Ninguna máquina lo admite'
                        : falta.length ? `Faltan ${falta.join(' y ')}` : null}
                    onClick={() => setElegido(one.key)}
                  />
                )
              })}
            </div>

            <h3 className="construir-rotulo">Extractores <span>dan material cada vez que ganas</span></h3>
            <div className="construir-rejilla">
              {MATERIALES.map((key) => {
                const coste = { money: obras.extractor.monedas }
                const falta = faltaDe(coste)
                return (
                  <Opcion
                    key={key} testid={`extractor-${key}`} icono={key} titulo={resourceMeta(key).label}
                    efecto={`+${obras.extractor.da} por victoria`} coste={coste} tengo={tengo} busy={busy}
                    motivo={falta.length ? `Faltan ${falta.join(' y ')}` : null}
                    onClick={() => onBuild(key)}
                  />
                )
              })}
            </div>
          </>
        )}
      </div>
    </div>
  )
}

/** Una cosa que se puede levantar: qué es, qué hace, qué cuesta y el botón, o por qué no. */
function Opcion({ testid, icono, titulo, efecto, coste, tengo, motivo, busy, onClick }) {
  return (
    <div className={`well construir-opcion${motivo ? ' is-no' : ''}`} data-testid={testid}>
      <b>{icono && <ResourceIcon resource={icono} size={16} />} {titulo}</b>
      <span className="construir-efecto">{efecto}</span>
      {coste && (
        <span className="construir-coste">
          {Object.entries(coste).map(([key, n]) => (
            <span key={key} className={(tengo[key] ?? 0) < n ? 'is-falta' : ''}>
              <ResourceIcon resource={key} size={14} /> {formatAmount(n)}
            </span>
          ))}
        </span>
      )}
      {motivo
        ? <span className="construir-motivo">{motivo}</span>
        : <button type="button" className="btn btn-sm btn-go" disabled={busy} onClick={onClick}>Construir</button>}
    </div>
  )
}
