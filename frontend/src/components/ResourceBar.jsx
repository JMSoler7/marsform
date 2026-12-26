import { useState } from 'react'
import { liveMoney } from '../game/economy'
import { FLOW_ORDER, formatAmount, resourceMeta } from '../game/resources'
import { useTicker } from '../hooks/useTicker'
import Glyph from './Glyph'
import ResourceIcon from './ResourceIcon'

/** Los únicos pozos con rótulo. Los demás se reconocen por su icono. */
const LABELS = { energy: 'Luz', parts: 'Piezas' }

/**
 * El HUD de la colonia: una fila arriba, sobre el mapa.
 *
 * Lo que sobra de cada caudal, las cuadrillas libres y las monedas. Nada más:
 * cobrar ya no se hace desde aquí, se hace pulsando el banco. Las reservas y el planeta van aparte,
 * en `SituationColumn`.
 *
 * **Los caudales no llevan cifra absoluta y es el cambio que importa.** La electricidad y los
 * componentes no se acumulan: se producen y se consumen a la vez, así que «tengo 960 de piezas» no
 * significaría nada. Lo que decide si puedes construir es si te sobra caudal.
 *
 * La comida sale aparte, y solo cuando hay alguna celda verde o colonos que la coman.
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
 * Solo Luz y Piezas llevan rótulo. El gasto, la producción y lo demás salen al tocar el pozo, en una
 * línea bajo la fila (en el móvil no hay `title`). Las cuadrillas enseñan las libres.
 *
 * Se fueron el indicador de parque y el de estabilidad de la colonia. El del parque
 * repetía lo que ya cuenta la pestaña de Parque, y encima medía puntos de vida, que ya no
 * existen. El de estabilidad mostraba una cuenta atrás de reservas que solo tiene sentido
 * mirando la cadena de producción entera — y para eso está el panel, no una esquina.
 *
 * `player` llega por props y no por contexto, para que el arnés de `mapcheck` pueda montar el
 * HUD sin envolverlo en un AuthProvider ni tener un token.
 */
export default function ResourceBar({ player, spotlight = null, onSpotlight }) {
  // El pozo tocado que no enciende nada en el mapa; los que sí, van por `spotlight`.
  const [picked, setPicked] = useState(null)
  const open = spotlight ?? picked
  const tapMap = (key) => {
    setPicked(null)
    onSpotlight?.(spotlight === key ? null : key)
  }
  const tapOwn = (key) => {
    onSpotlight?.(null)
    setPicked(open === key ? null : key)
  }
  // La cartera se drena y los depósitos se llenan entre sincronizaciones; hay que repintar.
  useTicker(500)

  // Producción y consumo **por hora**, que es como llegan del servidor y como se piensan: por
  // segundo son décimas que no dicen nada.
  const production = player?.production ?? {}
  const consumption = player?.consumption ?? {}
  const money = liveMoney(player)

  const level = player?.level ?? 1
  const into = Number(player?.xp_into ?? 0)
  const needed = Number(player?.xp_next ?? 0)
  // Cero significa «al tope»: la barra se pinta llena y no hay que inventar un infinito.
  const share = needed > 0 ? Math.max(0, Math.min(1, into / needed)) : 1

  // El sector: cuánto mundo llevas de cuánto mundo hay. Sin `config` todavía, se enseña el
  // contador a secas — es lo que había antes — y la barra aparece cuando llega el total.
  // Las cuadrillas, que son el reloj de la colonia.
  const crews = Number(player?.crews ?? 0)
  const busyCrews = Number(player?.crews_busy ?? 0)
  // Cuántas ponen los colonos y cuántas personas faltan para otra.
  const peopleCrews = Number(player?.poblacion?.cuadrillas ?? 0)
  const missingPeople = Number(player?.poblacion?.para_otra_cuadrilla ?? 0)
  const fromPeople = missingPeople > 0
    ? ` · ${peopleCrews} ${peopleCrews === 1 ? 'viene' : 'vienen'} de la gente; `
      + `${missingPeople === 1 ? 'falta 1 persona' : `faltan ${missingPeople} personas`} `
      + 'para la siguiente'
    : ''

  // La comida, que dan las celdas verdes y comen los colonos. Sin ni una cosa ni otra, no hay pozo.
  const foodGain = Number(player?.comida?.produccion ?? 0)
  const foodDrain = Number(player?.comida?.consumo ?? 0)
  const food = resourceMeta('comida')

  // Lo que dice cada pozo al tocarlo.
  const flows = FLOW_ORDER.filter((key) => (
    // La electricidad siempre: es el suelo de todo y el módulo de aterrizaje ya la produce.
    // Los componentes, en cuanto la colonia los produce. Antes no: el chasis con el que se
    // aterriza ya consume piezas, y eso pintaba un déficit sin que se hubiera construido nada.
    key === 'energy' || Number(production[key] ?? 0) > 0
  ))
  const details = {
    level: needed > 0
      ? `Nivel ${level} · ${into} / ${needed} de experiencia`
      : `Nivel ${level}, el máximo`,
    comida: `${food.label}: comen ${formatAmount(foodDrain)} de ${formatAmount(foodGain)} a la hora`,
    crews: `Obras: ${busyCrews} de ${crews} cuadrillas ocupadas${fromPeople}`,
    money: `${resourceMeta('money').label}: ${formatAmount(money)}`,
  }
  flows.forEach((key) => {
    details[key] = `${resourceMeta(key).label}: gastas ${formatAmount(consumption[key] ?? 0)} de `
      + `${formatAmount(production[key] ?? 0)} a la hora`
  })

  return (
    <>
      <div className="hud-bar">
        {/*
          El nivel, primero de la fila.
          
          Es una cifra del estado de la partida, del mismo orden que la energía o el agua. Y el galón con la barra dice las dos cosas que hay que saber de un nivel -
          en cuál estás y cuánto falta - sin ningún número que haya que leer.
        */}
        <button
          type="button"
          className="well hud-level is-tap"
          title={details.level}
          aria-label={details.level}
          aria-expanded={open === 'level'}
          onClick={() => tapOwn('level')}
        >
          <span className="hud-level-badge">{level}</span>
          <span className="hud-level-body">
            <span className="hud-xp-track">
              <span className="hud-xp-fill" style={{ width: `${share * 100}%` }} />
            </span>
          </span>
        </button>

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
              aria-label={`${details[key]}, sobran ${formatAmount(spare)}`}
              title={`${details[key]} · pulsa para ${lit ? 'apagar' : 'ver quién lo produce en el mapa'}`}
            >
              <ResourceIcon resource={key} size={17} framed />
              <Figure label={LABELS[key]} value={spare} />
            </button>
          )
        })}

        {/*
          La comida. No señala nada en el mapa: no hay edificios que encender.
        */}
        {(foodGain > 0 || foodDrain > 0) && (
          <button
            type="button"
            className={`well res is-tap${foodGain < foodDrain ? ' is-missing' : ''}`}
            style={{ '--res': food.color }}
            aria-label={`${details.comida}, sobran ${formatAmount(foodGain - foodDrain)}`}
            aria-expanded={open === 'comida'}
            onClick={() => tapOwn('comida')}
            title={`${food.label}: la dan tus celdas verdes, ${player.comida.por_celda_verde} `
              + `raciones cada una, y tus huertos con gente (una ración alimenta a una persona). `
              + `Se consumen `
              + `${formatAmount(foodDrain)} de ${formatAmount(foodGain)} · no se guarda`}
          >
            <ResourceIcon resource="comida" size={17} framed />
            <Figure value={foodGain - foodDrain} />
          </button>
        )}

        {/*
          Las cuadrillas: cuántas quedan libres.

          Va en la fila de arriba porque es del mismo orden que la energía o el dinero — decide lo
          que se puede empezar ahora mismo — y porque con una sola cuadrilla es la cifra que el
          jugador consulta más veces: «¿está libre?».
        */}
        {crews > 0 && (
          <button
            type="button"
            className={`well res is-tap hud-crews${busyCrews >= crews ? ' is-busy' : ''}`}
            aria-label={details.crews}
            aria-expanded={open === 'crews'}
            onClick={() => tapOwn('crews')}
            title={(busyCrews >= crews
              ? 'Todas tus cuadrillas están ocupadas. Una grúa añade otra'
              : `${crews - busyCrews} de ${crews} cuadrillas libres`) + fromPeople}
          >
            <Glyph name="build" size={16} />
            <Figure value={crews - busyCrews} />
          </button>
        )}

        {/* El dinero, aparte: se guarda, así que lleva la cantidad.
            Y se pulsa como los demás: enciende los bancos, que es de donde sale. */}
        <button
          type="button"
          className={`well res res-money is-tap${spotlight === 'money' ? ' is-lit' : ''}`}
          style={{ '--res': resourceMeta('money').color }}
          onClick={() => tapMap('money')}
          aria-label={details.money}
          title="Monedas en la colonia · pulsa para ver los bancos en el mapa"
        >
          <ResourceIcon resource="money" size={17} framed />
          <Figure value={money} />
        </button>

        {/*
          Aquí estaban el contador de cosecha y el botón de «Recolectar todo». Se han ido, y no por
          simplificar: **cobrar es ir al banco**.
          
          Con un botón global, dónde estuvieran los bancos daba exactamente igual — la distribución
          de la colonia no tenía ni una consecuencia. Ahora cada banco lleva su contador encima y se
          cobra pulsándolo, así que un banco en la esquina del mapa es un viaje de cámara cada vez
          que se llena, y tenerlos juntos y cerca del Núcleo pasa a valer algo. Es la primera
          decisión de urbanismo que el juego tiene.
        */}
      </div>

      {details[open] && <p className="plate hud-tip" role="status">{details[open]}</p>}
    </>
  )
}

/** Lo que va a la derecha del icono: la cifra y, en Luz y Piezas, el rótulo encima. */
function Figure({ label, value }) {
  return (
    <span className="res-body">
      {label && <span className="stencil">{label}</span>}
      <b className="res-fig">{formatAmount(value)}</b>
    </span>
  )
}
