import { useEffect } from 'react'
import { liveMoney } from '../game/economy'
import { FLOW_ORDER, formatAmount, resourceMeta } from '../game/resources'
import { closeDetail, useDetail } from '../hooks/useDetail'
import { useEscape } from '../hooks/useEscape'
import { useTicker } from '../hooks/useTicker'
import { ReloadButton } from './News'
import ResourceIcon from './ResourceIcon'

/**
 * El HUD de la colonia: una fila arriba, sobre el mapa.
 *
 * Lo que sobra de cada caudal y las monedas. Nada más:
 * las reservas entran como `children` en escritorio; en el móvil van, con el planeta, en
 * `SituationColumn`.
 *
 * **Los caudales no llevan cifra absoluta y es el cambio que importa.** La electricidad y los
 * componentes no se acumulan: se producen y se consumen a la vez, así que «tengo 960 de piezas» no
 * significaría nada. Lo que decide si puedes construir es si te sobra caudal.
 *
 *
 * **Y no salen los siete.** La escalera de los componentes tiene seis escalones y una colonia recién
 * aterrizada solo conoce el primero, así que la fila enseña la electricidad y **los componentes que
 * esta colonia ya produce**. Seis huecos a cero no informan de nada: son seis cosas que el
 * jugador todavía no puede hacer, ocupando el sitio de las dos que sí. Cada fábrica que levanta
 * añade su pozo, y la fila crece con la partida.
 *
 * ### Cómo se escribe: el icono y lo que sobra
 *
 * Cada pozo enseña **el icono y el sobrante**, que es la cifra que contesta «¿me llega para esto?».
 * En los caudales, en escritorio, la sigue «/h», para no confundirla con lo guardado.
 * Ninguno lleva rótulo a la vista: el nombre va en `aria-label`, `title` y el detalle. El gasto, la producción y lo demás salen al tocar el pozo, en una
 * línea bajo la fila (en el móvil no hay `title`).
 *
 * Se fueron el indicador de parque y el de estabilidad de la colonia. El del parque
 * repetía lo que ya cuentan los talleres, y encima medía puntos de vida, que ya no
 * existen. El de estabilidad mostraba una cuenta atrás de reservas que solo tiene sentido
 * mirando la cadena de producción entera — y para eso está el panel, no una esquina.
 *
 * `player` llega por props y no por contexto, para que el arnés de `mapcheck` pueda montar el
 * HUD sin envolverlo en un AuthProvider ni tener un token.
 */
export default function ResourceBar({ player, spotlight = null, onSpotlight, children }) {
  // El pozo tocado que no enciende nada en el mapa; los que sí, van por `spotlight`. Las monedas
  // encienden los bancos sin globo.
  const { open: picked, other } = useDetail('bar')
  const lamp = spotlight === 'money' ? null : spotlight
  const open = lamp ?? picked
  const tapMap = (key) => {
    closeDetail()
    onSpotlight?.(spotlight === key ? null : key)
  }
  // Al abrirse el detalle de otro panel, se apaga lo encendido aquí.
  useEffect(() => {
    if (other) onSpotlight?.(null)
  }, [other]) // eslint-disable-line react-hooks/exhaustive-deps
  useEscape(() => onSpotlight?.(null), lamp != null)
  // La cartera se drena y los depósitos se llenan entre sincronizaciones; hay que repintar.
  useTicker(500)

  // Producción y consumo **por hora**, que es como llegan del servidor y como se piensan: por
  // segundo son décimas que no dicen nada.
  const production = player?.production ?? {}
  const consumption = player?.consumption ?? {}
  const money = liveMoney(player)

  // El sector: cuánto mundo llevas de cuánto mundo hay. Sin `config` todavía, se enseña el
  // contador a secas — es lo que había antes — y la barra aparece cuando llega el total.
  // Lo que dice cada pozo al tocarlo: corto, en una línea. La frase entera va en `spoken`.
  const flows = FLOW_ORDER.filter((key) => (
    // La electricidad siempre: es el suelo de todo y el módulo de aterrizaje ya la produce.
    // Los componentes, en cuanto la colonia los produce. Antes no: el chasis con el que se
    // aterriza ya consume piezas, y eso pintaba un déficit sin que se hubiera construido nada.
    key === 'energy' || Number(production[key] ?? 0) > 0
  ))
  const details = {}
  // Lo que oye un lector de pantalla.
  const spoken = {
    money: `${resourceMeta('money').label}: ${formatAmount(money)}`,
  }
  flows.forEach((key) => {
    const { label } = resourceMeta(key)
    const spent = formatAmount(consumption[key] ?? 0)
    const made = formatAmount(production[key] ?? 0)
    details[key] = `${label} · ${spent} / ${made} /h`
    spoken[key] = `${label}: gastas ${spent} de ${made} a la hora`
  })

  return (
    <>
      <div className="hud-bar">
        {/*
          Los caudales: **lo que sobra**. No hay una cifra absoluta porque no hay nada que acumular.
          Se colorea en rojo si falta, aunque el servidor no deja llegar ahí.
        */}
        {flows.map((key) => {
          const meta = resourceMeta(key)
          const spare = Number(production[key] ?? 0) - Number(consumption[key] ?? 0)
          const lit = spotlight === key
          /*
           * **Y el pozo se pulsa**: enciende en el mapa quién produce esto y dice gasto y
           * producción. Pulsar otra vez apaga. Ver `MapCanvas` y `render/spotlight.js`.
           */
          return (
            <button
              type="button"
              key={key}
              className={`well res is-tap${spare < 0 ? ' is-missing' : ''}${lit ? ' is-lit' : ''}`}
              style={{ '--res': meta.color }}
              onClick={() => tapMap(key)}
              aria-label={`${spoken[key]}, sobran ${formatAmount(spare)}`}
              title={details[key]}
            >
              <ResourceIcon resource={key} size={17} framed />
              <Figure value={spare} perHour />
            </button>
          )
        })}

        {/* El dinero, aparte: se guarda, así que lleva la cantidad.
            Y se pulsa como los demás: enciende los bancos, que es de donde sale. */}
        <button
          type="button"
          className={`well res res-money is-tap${spotlight === 'money' ? ' is-lit' : ''}`}
          style={{ '--res': resourceMeta('money').color }}
          onClick={() => tapMap('money')}
          aria-label={spoken.money}
          title="Monedas en la colonia · pulsa para ver los bancos en el mapa"
        >
          <ResourceIcon resource="money" size={17} framed />
          <Figure value={money} />
        </button>

        {/* En escritorio, las reservas (`Reserves`). */}
        {children}

        {/* En la fila y no flotando: así no queda encima de nada. */}
        <ReloadButton />

      </div>

      {details[open] && <p className="plate hud-tip" role="status">{details[open]}</p>}
    </>
  )
}

/** Lo que va a la derecha del icono: la cifra. Los caudales, con «/h»: no es algo guardado. */
function Figure({ value, perHour = false }) {
  return (
    <b className="res-fig">
      {formatAmount(value)}
      {perHour && <span className="res-unit">/h</span>}
    </b>
  )
}
