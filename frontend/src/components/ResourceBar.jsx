import { liveMoney } from '../game/economy'
import { FLOW_ORDER, formatAmount, resourceMeta } from '../game/resources'
import { useTicker } from '../hooks/useTicker'
import Glyph from './Glyph'
import ResourceIcon from './ResourceIcon'

/** Rótulos de los pozos que no usan el nombre del recurso tal cual. */
const SHORT_LABELS = { energy: 'Luz' }

/**
 * El HUD de la colonia: una fila arriba, sobre el mapa.
 *
 * Los caudales — lo que necesito contra lo que genero, por hora — y las monedas. Nada más:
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
 * ### Cómo se escribe: una fracción y un margen
 *
 * `gasto / producción` apilados como una fracción de verdad, y al lado, entre paréntesis, **lo que
 * sobra**. Tres decisiones:
 *
 * 1. **El rótulo nombra, no explica.** Cada pozo dice de qué es («Luz», «Piezas», «Obras»…), porque
 *    el `title` no existe en el móvil. Decía además «necesito/genero», y eso se quitó: una fracción
 *    no necesita que le digan que es una fracción — el arriba-entre-abajo ya lo dice.
 * 2. **Apilada y no con barra.** Con `480 / 2.100` en línea hay que decidir cada vez cuál de los
 *    dos es cuál. Apilada con su raya, la posición lo dice: lo de arriba se consume de lo de abajo.
 * 3. **El margen manda.** Es la cifra que contesta la única pregunta que se le hace al HUD — «¿me
 *    llega para esto?» — así que se lleva el peso tipográfico y la fracción se apaga. Antes había
 *    que restar dos números a ojo para saberlo.
 *
 * Las cuadrillas llevan la misma forma —ocupadas sobre totales, libres entre paréntesis— porque es
 * la misma pregunta con otras unidades, y una fila donde cada pozo se lee igual se lee de un golpe.
 *
 * Se fueron el indicador de parque y el de estabilidad de la colonia. El del parque
 * repetía lo que ya cuenta la pestaña de Parque, y encima medía puntos de vida, que ya no
 * existen. El de estabilidad mostraba una cuenta atrás de reservas que solo tiene sentido
 * mirando la cadena de producción entera — y para eso está el panel, no una esquina.
 *
 * `player` llega por props y no por contexto, para que el arnés de `mapcheck` pueda montar el
 * HUD sin envolverlo en un AuthProvider ni tener un token.
 */
export default function ResourceBar({ player, config, spotlight = null, onSpotlight }) {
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

  const owned = Number(player?.parcels_owned ?? 0)
  const total = Number(config?.world?.cells ?? 0)
  const conquered = total > 0 ? Math.min(1, owned / total) : 0

  return (
    <>
      <div className="hud-bar">
        {/*
          El nivel, primero de la fila.
          
          Es una cifra del estado de la partida, del mismo orden que la energía o el agua. Y el galón con la barra dice las dos cosas que hay que saber de un nivel -
          en cuál estás y cuánto falta - sin ningún número que haya que leer.
        */}
        <div
          className="well hud-level"
          title={needed > 0
            ? `Nivel ${level} · ${into} / ${needed} de experiencia`
            : `Nivel ${level}, el máximo`}
        >
          <span className="hud-level-badge">{level}</span>
          <span className="hud-level-body">
            <span className="stencil">Nivel</span>
            <span className="hud-xp-track">
              <span className="hud-xp-fill" style={{ width: `${share * 100}%` }} />
            </span>
          </span>
        </div>

        {/*
          Los tres caudales: **lo que consumes sobre lo que produces, y lo que sobra**.

          No hay una cifra absoluta porque no hay nada que acumular. La fracción está para poder
          juzgar el margen — sobrar 200 no es lo mismo cuando produces 300 que cuando produces
          3.000 — y el margen está porque es la respuesta. Se colorea en rojo si falta, aunque el
          servidor no deja llegar ahí: no se construye lo que no se puede sostener.
        */}
        {FLOW_ORDER.filter((key) => (
          // La electricidad siempre: es el suelo de todo y el módulo de aterrizaje ya la produce.
          // Los componentes, en cuanto la colonia los produce. Antes no: el chasis con el que se
          // aterriza ya consume piezas, y eso pintaba un déficit sin que se hubiera construido nada.
          key === 'energy' || Number(production[key] ?? 0) > 0
        )).map((key) => {
          const meta = resourceMeta(key)
          const gain = Number(production[key] ?? 0)
          const drain = Number(consumption[key] ?? 0)
          const spare = gain - drain
          const lit = spotlight === key
          /*
           * **Y el pozo se pulsa**: enciende en el mapa quién produce esto.
           *
           * Es la pregunta que el HUD dejaba sin contestar. La fila dice «te sobran 12 de piezas» y
           * lo siguiente que uno quiere saber es *cuáles son mis fábricas de piezas* — y con
           * cincuenta edificios en la ciudad, eso era pasar el ratón por encima de todos. Pulsar el
           * pozo las señala; volver a pulsarlo apaga. Ver `MapCanvas` y `render/spotlight.js`.
           */
          return (
            <button
              type="button"
              key={key}
              className={`well res is-tap${spare < 0 ? ' is-missing' : ''}${lit ? ' is-lit' : ''}`}
              style={{ '--res': meta.color }}
              onClick={() => onSpotlight?.(lit ? null : key)}
              title={`${meta.label}: gastas ${formatAmount(drain)} a la hora de los `
                + `${formatAmount(gain)} que generas · te sobran ${formatAmount(spare)}`
                + ` · pulsa para ${lit ? 'apagar' : 'ver quién lo produce en el mapa'}`}
            >
              <ResourceIcon resource={key} size={17} framed />
              <Labelled label={SHORT_LABELS[key] ?? meta.label}>
                <Gauge used={drain} total={gain} spare={spare} />
              </Labelled>
            </button>
          )
        })}

        {/*
          La comida. No se pulsa como los caudales: no hay edificios que señalar en el mapa.
        */}
        {(foodGain > 0 || foodDrain > 0) && (
          <div
            className={`well res${foodGain < foodDrain ? ' is-missing' : ''}`}
            style={{ '--res': food.color }}
            title={`${food.label}: la dan tus celdas verdes, ${player.comida.por_celda_verde} `
              + `raciones cada una, y tus huertos con gente (una ración alimenta a una persona). `
              + `Se consumen `
              + `${formatAmount(foodDrain)} de ${formatAmount(foodGain)} · no se guarda`}
          >
            <ResourceIcon resource="comida" size={17} framed />
            <Labelled label={food.label}>
              <Gauge used={foodDrain} total={foodGain} spare={foodGain - foodDrain} />
            </Labelled>
          </div>
        )}

        {/*
          Las cuadrillas: cuántas obras lleva la colonia de las que puede llevar.

          Va en la fila de arriba porque es del mismo orden que la energía o el dinero — decide lo
          que se puede empezar ahora mismo — y porque con una sola cuadrilla es la cifra que el
          jugador consulta más veces: «¿está libre?».
        */}
        {crews > 0 && (
          <div
            className={`well res hud-crews${busyCrews >= crews ? ' is-busy' : ''}`}
            title={(busyCrews >= crews
              ? 'Todas tus cuadrillas están ocupadas. Una grúa añade otra'
              : `${crews - busyCrews} de ${crews} cuadrillas libres`) + fromPeople}
          >
            <Glyph name="build" size={16} />
            <Labelled label="Obras">
              <Gauge used={busyCrews} total={crews} spare={crews - busyCrews} />
            </Labelled>
          </div>
        )}

        {/* El dinero, aparte: se guarda, así que lleva una cifra sola.
            Y se pulsa como los demás: enciende los bancos, que es de donde sale. */}
        <button
          type="button"
          className={`well res res-money is-tap${spotlight === 'money' ? ' is-lit' : ''}`}
          style={{ '--res': resourceMeta('money').color }}
          onClick={() => onSpotlight?.(spotlight === 'money' ? null : 'money')}
          title="Monedas en la colonia · pulsa para ver los bancos en el mapa"
        >
          <ResourceIcon resource="money" size={17} framed />
          <Labelled label={resourceMeta('money').label}>
            <span className="res-fig">{formatAmount(money)}</span>
          </Labelled>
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

      {/*
        Quién eres y **cuánto sector llevas**.

        Antes decía «312 parcelas», que es una cifra sin escala: no se sabe si es mucho. El mapa
        es finito — 101 × 101 celdas — así que la cifra puede llevar su denominador, y con
        denominador deja de ser un contador y pasa a ser un progreso. Es la razón de que el
        mundo tenga borde: sin total no hay porcentaje, y sin porcentaje no hay final.
      */}
      <div className="plate riveted hud-user">
        <span className="hud-user-name">{player?.username}</span>
        {player?.parcels_owned != null && (
          <span className="hud-sector" title={total
            ? `${owned} de las ${formatAmount(total)} celdas del sector`
            : `${owned} parcelas`}>
            <span className="stencil">
              {total ? `${formatAmount(owned)} / ${formatAmount(total)}` : `${owned} parcelas`}
            </span>
            {total > 0 && (
              <span className="hud-sector-track">
                <span className="hud-sector-fill" style={{ width: `${conquered * 100}%` }} />
              </span>
            )}
          </span>
        )}
      </div>
    </>
  )
}

/** Lo que va a la derecha del icono: el nombre del recurso arriba y sus cifras debajo. */
function Labelled({ label, children }) {
  return (
    <span className="res-body">
      <span className="stencil">{label}</span>
      {children}
    </span>
  )
}

/**
 * El instrumento de la fila: `usado / total` apilado, y al lado el margen entre paréntesis.
 *
 * Uno solo para los cuatro pozos que son una fracción — los tres caudales y las cuadrillas —
 * porque son la misma lectura con otras unidades, y con cuatro copias del mismo `span` anidado
 * cualquier ajuste de la fila había que hacerlo cuatro veces.
 *
 */
function Gauge({ used, total, spare }) {
  return (
    <span className="res-gauge">
      <span className="res-frac">
        <span className="res-frac-top">{formatAmount(used)}</span>
        <span className="res-frac-bottom">{formatAmount(total)}</span>
      </span>
      <b className="res-fig res-spare">({formatAmount(spare)})</b>
    </span>
  )
}
