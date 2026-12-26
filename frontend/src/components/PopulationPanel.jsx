import { useState } from 'react'
import { formatLeft } from '../game/clock'
import { formatAmount } from '../game/resources'
import Glyph from './Glyph'

/**
 * La gente de la colonia en una línea: cuántas personas hay, las plazas libres sobre las que hay y
 * la nave. Sin plazas (antes del primer módulo de vivienda), solo las personas. Al tocar, el detalle:
 * una fila por cosa, con su icono y su cifra, y lo que falta para que salga la nave.
 *
 * Todo llega del servidor (`serialize_population`) y se pone al día con la sincronización, como las
 * reservas: la cuenta atrás es la de la última.
 *
 * Si faltan plazas (`faltas`), el detalle tiene un botón que llama a `onShowSources`, como en `PlanetPanel`.
 *
 * Con `compact` la cuenta atrás de la nave se queda en su primera unidad («7 h»), para caber en la
 * misma fila que la cabecera del hito (ver `PlanetPanel`).
 */
export default function PopulationPanel({ population, onShowSources, compact = false }) {
  const [open, setOpen] = useState(false)
  if (!population) return null
  const { personas, plazas, faltas } = population
  const left = population.segundos_para_la_nave
  const missing = faltas.length > 0
  const housed = Number(plazas) > 0
  let ship = missing ? 'Sin nave' : 'Nave lista'
  if (left != null) ship = left > 0 ? formatLeft(left) : 'Aterriza'
  const shipLabel = left != null && left > 0 ? `nave en ${ship}` : ship.toLowerCase()
  const shipShort = compact ? ship.replace(/^(\d+ (?:d|h|min|s)) .*$/, '$1') : ship

  return (
    <section className="hud-people" aria-label="La población">
      <button
        type="button"
        className="hud-people-line"
        aria-label={`Colonia: ${personas} personas` + (housed
          ? `, ${population.plazas_libres} de ${plazas} plazas libres, ${shipLabel}`
          : '')}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span><Glyph name="poblacion" size={14} />{formatAmount(personas)}</span>
        {housed && (
          <>
            <span>
              <Glyph name="plaza" size={14} />
              {formatAmount(population.plazas_libres)}/{formatAmount(plazas)}
            </span>
            <span className={missing ? 'is-missing' : undefined}>
              <Glyph name="nave" size={14} />{shipShort}
            </span>
          </>
        )}
      </button>
      {open && (
        <div className="hud-people-detail">
          <div className="hud-people-row">
            <Glyph name="plaza" size={14} title="Plazas libres" />
            {formatAmount(population.plazas_libres)}/{formatAmount(plazas)}
            {faltas.includes('plazas') && (
              <button type="button" onClick={() => onShowSources()}>Vivienda{'\u00a0'}›</button>
            )}
          </div>
          {faltas.includes('comida') && (
            <div className="hud-people-row is-missing">
              <Glyph name="sprout" size={14} />Sin comida
            </div>
          )}
          {population.huertos > 0 && (
            <div className="hud-people-row">
              <Glyph name="harvest" size={14} title="Huertos con gente" />
              {formatAmount(population.huertos_atendidos)}/{formatAmount(population.huertos)}
            </div>
          )}
          {left != null && !missing && (
            <div className="hud-people-row">
              <Glyph name="nave" size={14} title="Personas en la nave" />
              +{formatAmount(population.colonos_por_nave)}
            </div>
          )}
        </div>
      )}
    </section>
  )
}
