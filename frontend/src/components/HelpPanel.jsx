import { useEffect, useRef, useState } from 'react'
import Glyph from './Glyph'
import ResourceIcon from './ResourceIcon'
import RoleBadge from './RoleBadge'
import { ROLE_HINT } from '../render/automata'
import { RESOURCE_ORDER, resourceMeta } from '../game/resources'

function Section({ title, children }) {
  return (
    <div style={{ marginBottom: 18 }}>
      <p className="section-title">{title}</p>
      {children}
    </div>
  )
}

/** Una ficha de recurso en línea, para que el texto no tenga que nombrar un emoji. */
function Chip({ resource }) {
  const meta = resourceMeta(resource)
  return (
    <span className="tag" style={{ '--res': meta.color }}>
      <ResourceIcon resource={resource} size={14} />
      {meta.label}
    </span>
  )
}

/**
 * Los seis chasis, en el orden en el que se desbloquean por precio.
 *
 * La frase de cada uno **no se escribe aquí**: sale de `ROLE_HINT`, que vive al lado del
 * pictograma. Si el dibujo dice una cosa y el texto otra, la chapa del mapa pasa de ser
 * información a ser adorno, y la única forma de que no se separen es que compartan la fuente.
 */
const CHASSIS = [
  ['shooter', 'Trípode'],
  ['freezer', 'Nevera'],
  ['mortar', 'Oruga'],
  ['scout', 'Zumbador'],
  ['roller', 'Rodillo'],
  ['mender', 'Remachadora'],
]

const DESCRIPTIONS = {
  energy: 'la raíz de todo; la dan las placas y el reactor del Núcleo',
  parts: 'chapa y engranajes: los pide todo taller, y los da la fábrica de piezas',
  coolant: 'lo pide la Nevera, y lo da la planta de refrigerante',
  blast: 'los pide la Oruga (y el silo de cargas), y los da la fábrica de explosivos',
  optics: 'las pide el Zumbador, y las da el taller óptico',
  fluid: 'la pide el Rodillo, y la da la planta hidráulica',
  rivets: 'los pide la Remachadora, y los da la forja de remaches',
  money: 'se guardan: pagan edificios y niveles, que a veces piden además reservas',
}

export default function HelpPanel({ config, player, onReset, onNews, onTutorial, onLogout, busy }) {
  const origin = config?.origin
  const market = config?.market
  const growth = Math.round((Number(config?.defence?.growth ?? 1) - 1) * 100)
  const fronts = Number(config?.conquest?.fronts ?? 3)
  // Del servidor, que es quien lo aplica. Ver `bichos.BROOD_COUNT`.
  const brood = Number(config?.conquest?.brood_count ?? 2)

  return (
    <>
      {onTutorial && (
        <button type="button" className="btn btn-block" onClick={onTutorial} disabled={busy}
          style={{ marginBottom: 18 }}>
          Volver a ver el tutorial
        </button>
      )}

      {onLogout && (
        <button type="button" className="btn btn-block" onClick={onLogout}
          style={{ marginBottom: 18 }}>
          <Glyph name="exit" size={13} />
          Salir
        </button>
      )}

      <Section title="Controles">
        {window.matchMedia('(pointer: coarse)').matches ? (
          <p className="note">
            Arrastra el mapa con un dedo para moverte y pellizca para acercar o alejar, o usa los
            botones <strong>+</strong> y <strong>−</strong>. El botón de diana te devuelve al Núcleo.
          </p>
        ) : (
          <p className="note">
            Arrastra el mapa para moverte y usa la <strong>rueda del ratón</strong> para acercar y
            alejar, o los botones <strong>+</strong> y <strong>−</strong> del mapa. El botón de diana
            te devuelve al Núcleo.
          </p>
        )}
        <p className="note">
          Al pulsar una parcela tuya con un edificio, se recolecta sola.
        </p>
        <p className="note">
          <strong>El mapa no tiene cuadrícula</strong> a propósito: es terreno. Al arrastrar una
          ficha, la celda sale en verde si cabe y en rojo si no.
        </p>
      </Section>

      <Section title="Recursos">
        <p className="note">
          <strong>Se guardan las monedas y las reservas</strong> (hielo, metales y minerales). La
          electricidad y los componentes no se acumulan: se producen y se consumen a la vez, así
          que de ellos no hay una cantidad que mirar, sino un <strong>caudal</strong>.
        </p>
        <p className="note">
          Y esa es la regla del juego: <strong>si no te sobra caudal, no puedes construir</strong>.
          Un edificio que no podrías sostener no se levanta, así que tu colonia nunca se queda a
          medias ni se apaga sola. La ficha de construir te dice qué te falta antes de gastar.
        </p>
        <ul className="list">
          {RESOURCE_ORDER.map((key) => (
            <li key={key}>
              <Chip resource={key} /> — {DESCRIPTIONS[key]}
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Las reservas">
        <p className="note">
          La <strong>Perforadora</strong>, sobre un yacimiento, saca hielo, metales o minerales
          mientras tenga luz. Caben hasta el techo que ves al tocar cada una; cada{' '}
          <strong>Nave de acopio</strong> lo sube 800 t. Lleno no se pierde nada más que lo que
          dejas de sacar.
        </p>
      </Section>

      <Section title="La escalera">
        <p className="note">
          Cada eslabón necesita el anterior, y la placa solar no necesita nada, así que siempre
          se puede empezar por ahí:
        </p>
        <p className="chain">
          <Chip resource="energy" />
          <span className="chain-arrow">→</span>
          <Chip resource="money" />
          <span className="chain-arrow">→</span>
          <Chip resource="parts" />
          <span className="chain-arrow">→</span>
          <Chip resource="coolant" />
        </p>
        <p className="note">
          La <strong>electricidad</strong> la consume todo, y el <strong>banco</strong> es lo único
          que hace monedas: ésos son los dos que ninguna colonia puede no tener. Lo demás es{' '}
          <strong>la escalera de los componentes</strong>, y ahí ya eliges tú.
        </p>
        <p className="note">
          Cada chasis se mantiene con su componente <em>y con los de todos los anteriores</em>: un
          Trípode pide piezas, una Nevera pide piezas y refrigerante, y una Remachadora pide los
          seis. Y como el consumo sube con la serie, <strong>subir un taller es ampliar su
          fábrica</strong> — ésa es la decisión que se repite toda la partida.
        </p>
        <p className="note">
          La fábrica de un componente <strong>llega con su máquina</strong>: hasta que no
          desentierres la Nevera no hay planta de refrigerante que construir. Un productor da para
          dos o tres consumidores, y el eslabón se paga solo: una fábrica bebe luz y da su
          componente, así que al levantarla cuenta lo que trae además de lo que se lleva.
        </p>
        <p className="note">
          El módulo de aterrizaje trae su <strong>reactor</strong>, y esa energía es con la que
          empiezas: da para el taller con el que aterrizas y para las primeras placas.
        </p>
        <p className="note">
          Y el <strong>banco</strong> es lo único que llena un
          depósito. Cada banco lleva su contador encima:{' '}
          <strong>púlsalo para cobrar</strong>. El <strong>Recolector</strong> los cobra todos de
          golpe.
        </p>
        <p className="note">
          Para producir más tienes <strong>dos caminos</strong>, y cuestan cosas distintas: pon otro
          edificio —eso cuesta una celda, o sea una obra— o <strong>sube el que ya tienes</strong>,
          que cuesta monedas y tiempo de cuadrilla. Los cuatro productores llegan al nivel 10, y
          cada nivel da menos por moneda que el anterior: la escalera es un pozo sin fondo a
          propósito, para que el dinero del botín siempre tenga dónde ir.
        </p>
        <p className="note">
          Los <strong>edificios de apoyo no suben de nivel</strong>: lo que deciden es cuántos pones
          y dónde. Y las monedas se gastan además en <strong>subir tus talleres</strong>, que es lo
          que hace fuertes a tus autómatas y lo que te deja tomar celdas más duras.
        </p>
      </Section>

      <Section title="Marte">
        <p className="note">
          Cuatro cifras, iguales para todo el planeta y lentas: temperatura (Calefactor), presión
          (Extractor de gas), agua (Condensador) y oxígeno (Invernadero de algas, que pide agua
          líquida). Al cruzar un umbral cambian las reglas; el panel «Marte» dice cuánto falta.
        </p>
        <p className="note">
          La <strong>fuga</strong> resta presión. La <strong>evaporación</strong> resta agua por
          debajo de −50 °C. Nunca bajan de como empezó Marte ni de un umbral ya cruzado.
        </p>
        <p className="note">
          Con las <strong>primeras plantas</strong> los bichos responden: cerca del Núcleo algunas
          guarniciones se repliegan a una más floja, y lejos algunas mutan y traen velo, coraza o
          prole, así que la celda puede pedir una máquina más. La ficha de la celda dice quién la
          defiende. Las obras ya abiertas y las celdas con hallazgo no cambian.
        </p>
      </Section>

      <Section title="La terraformación">
        <p className="note">
          Dentro de tu muralla el suelo <strong>cambia</strong>. Tomar una celda la nivela,
          construir la humedece, subir de nivel le saca líquenes, y rodearla de ciudad la pone
          verde con agua superficial. Fuera de la muralla no crece nada. Pero <strong>el planeta pone
          el tope</strong>: sin agua líquida ninguna celda pasa de explanada, y con ella, de suelo
          húmedo. Para los líquenes y el verde hacen falta las <strong>primeras plantas</strong>, que
          piden temperatura y agua: mira cuánto falta en el panel del planeta.
        </p>
        <p className="note">
          En una <strong>celda verde</strong> el edificio rinde más: produce, extrae o terraforma un{' '}
          {(Number(player?.planeta?.rendimiento_en_verde ?? 1.25) - 1)
            .toLocaleString('es-ES', { style: 'percent' })}{' '}
          más, y consume lo mismo. Para que lo sea no basta con el planeta: pide un edificio de
          nivel 3 o más y al menos cinco vecinas tuyas. Las celdas verdes dan además la comida de
          los colonos.
        </p>
        <p className="note">
          Así que el mapa es el marcador de tu partida: una mancha verde creciendo en un
          desierto naranja. Y <strong>retrocede</strong> — una parcela sin suministro pierde una
          etapa, y se ve.
        </p>
      </Section>

      <Section title="La colonia">
        <p className="note">
          Las naves traen gente solo si hay plazas libres (Módulo de vivienda, seis plazas) y
          comida (celdas verdes). La tripulación con la que aterrizas no gasta ni una cosa ni la
          otra.
        </p>
        <p className="note">
          Con el aire respirable puedes levantar <strong>huertos al aire libre</strong>: cada uno
          ocupa a cuatro de los llegados como hortelanos, sin que tengas que asignarlos, y da ocho
          raciones. Si no hay gente para todos, los que sobran no producen.
        </p>
      </Section>

      <Section title={origin?.name ?? 'El Núcleo'}>
        <p className="note">
          El módulo de aterrizaje del centro del mapa es terreno neutral que nadie puede
          conquistar, y queda <strong>dentro de tu muralla</strong>. De ahí sale una{' '}
          <strong>subvención</strong> que se acumula sola hasta {market?.stipend_cap ?? '...'}{' '}
          monedas y nunca te deja sin salida. Lleva su contador encima igual que un banco, y se
          cobra igual: <strong>púlsalo en el mapa</strong>.
        </p>
        <p className="note">
          Y de ahí sale también lo que te mantiene en pie el primer rato: el{' '}
          <strong>reactor</strong> del módulo da electricidad, y su <strong>pañol</strong> unas
          pocas piezas a la hora — las justas para el Trípode con el que aterrizas y sus dos o tres
          primeras series. Cuando eso se queda corto, toca fábrica.
        </p>
      </Section>

      <Section title="Los nidos">
        <p className="note">
          El suelo libre <strong>no está vacío: está infestado</strong>. Hay bichos en todas las
          celdas. Los de las celdas pegadas a tu muralla se ven pegados a ella, pero no entran.
        </p>
        <p className="note">
          Lo que cuesta una celda <strong>se ve en ella</strong>: cuanto más grande es el nido y más
          devorado está el suelo, más defiende. Y para saberlo seguro, <strong>púlsala</strong>.
          {' '}El informe te dice <strong>cuánto trabajo</strong> cuesta, qué máquinas te va a
          pedir, a qué contratiempos es propensa y lo que paga.
        </p>
        <p className="note">
          Los <strong>nidos</strong> —montículos, torres de quitina, arcos y puestas— marcan las{' '}
          <strong>celdas de jefe</strong>, repartidas por todo el mapa. Son las colmenas de
          verdad, y se ven a cualquier zoom para que puedas orientarte por ellas. Hoy se
          conquistan como cualquier otra celda; lo que sueltan de más está por decidir.
        </p>
        <p className="note">
          Un nido que dejaste tocado se queda con túneles derrumbados y vaho, y se rehace poco a
          poco: si vuelves pronto encontrarás menos resistencia.
        </p>
        <p className="note">
          <strong>Tus autómatas no tienen vida.</strong> No los mandas a morir porque no hay
          nadie dentro: trabajan fuera y vuelven al taller enteras. Lo único que se pierde ahí
          fuera es <strong>trabajo</strong>.
        </p>
        <p className="note">
          Y <strong>dentro del muro no pasa nada</strong>. La infestación no entra, no hay
          incursiones y no hay nada que defender en casa: la ciudad es el sitio tranquilo, y el
          riesgo está siempre en la obra.
        </p>
      </Section>

      <Section title="El parque de máquinas">
        <p className="note">
          <strong>Nadie sale de la muralla.</strong> La colonia son once personas y ninguna es
          reemplazable, así que fuera van máquinas: chasis montados con lo que trajo la nave.
        </p>
        <p className="note">
          <strong>Los talleres no se construyen: se encuentran.</strong> Por el mapa hay una
          máquina perdida de cada chasis, medio enterrada en la arena y con la óptica encendida.
          Conquistar esa celda levanta su taller ahí mismo. De cada uno solo hay uno.
        </p>
        <p className="note">
          <strong>Y no son lo único enterrado.</strong> Ahí fuera hay también tres{' '}
          <strong>grúas</strong> —cada una es una cuadrilla más—, tres <strong>torres de
          vigía</strong> y un <strong>recolector</strong>: púlsalo en el mapa y cobra todos tus
          bancos de golpe, sin ir banco por banco. Ninguno de los tres se puede comprar: se
          toman. Cuanto más lejos, más tarde: la primera grúa está a dos o tres anillos y la
          última pasado el doce.
        </p>
        <p className="note">
          <strong>Todo lo enterrado está guardado.</strong> Si ves un nido crecido junto a una
          máquina medio hundida, ahí la obra es la más larga que vas a ver a esa distancia del
          Núcleo.
        </p>
        <p className="note">
          <strong>El nivel del taller es la serie que fabrica</strong>: subirlo sube lo que rinde
          su máquina y, en ciertos niveles, cuántas plazas tiene. Junto con los cuatro
          productores, es donde va el dinero de la colonia.
        </p>
        <p className="note">
          <strong>Hay seis chasis y cada uno hace algo distinto.</strong> En el mapa, cada taller
          lleva su chapa encima: dice <em>qué hace</em> su máquina.
        </p>
        <ul className="list">
          {CHASSIS.map(([role, name]) => (
            <li key={role} style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
              <RoleBadge role={role} size={26} />
              <span>
                <strong>{name}</strong> — {ROLE_HINT[role]}
              </span>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="La muralla y la niebla">
        <p className="note">
          Todo lo que conquistas queda dentro de una <strong>muralla</strong>, con o sin
          edificio: la colonia es una ciudad, no parcelas sueltas. Por eso solo puedes atacar
          celdas <strong>pegadas a lo que ya tienes</strong> — las diagonales valen. La ciudad
          crece por la frontera, no a saltos.
        </p>
        <p className="note">
          De lo que está en la <strong>niebla</strong> no se sabe qué hay, y no se puede
          conquistar. Pulsa una celda en la niebla que toque una reconocida y dale a{' '}
          <strong>Reconocer</strong>: un explorador tarda de 1 a 4 horas, ocupa una máquina
          mientras tanto, y lo reconocido no se vuelve a tapar.
        </p>
      </Section>

      <Section title="Tu nivel">
        <p className="note">
          El galón de la barra de arriba es tu <strong>nivel</strong>, y la barrita de al lado lo
          que falta para el siguiente. Se gana <strong>tomando terreno</strong> —por punto de
          defensa, así que la frontera dura sube más rápido— y, bastante más despacio,
          construyendo y mejorando.
        </p>
      </Section>

      <Section title="La obra de conquista">
        <p className="note">
          Conquistar una celda es <strong>una obra en el sitio</strong>: mandas máquinas, trabajan
          con el reloj corriendo, y cuando el trabajo llega al final la celda es tuya. No hay
          que estar delante: la obra avanza igual con la pestaña cerrada.
        </p>
        <p className="note">
          <strong>Cuatro fases, y cada una tiene su oficio.</strong> Prospección (ojos), brecha
          (artillería), limpieza (escolta) y consolidación (peso). La máquina del oficio{' '}
          <strong>rinde el doble</strong> en su fase, así que llevar la correcta vale más que
          llevar dos de cualquiera.
        </p>
        <p className="note">
          <strong>Lo que escasea son las plazas.</strong> Cada taller tiene las suyas —subirlo da
          más— y una máquina que está en un frente no está en otro. Puedes tener{' '}
          <strong>{fronts} obras abiertas</strong> a la vez, y ahí está la decisión de verdad: a
          cuál le das la escolta.
        </p>
        <p className="note">
          <strong>Algunas celdas piden una máquina concreta</strong>, y sin ella esa fase no
          avanza: el informe te lo dice antes de empezar. Y a mitad de fase pueden salir{' '}
          <strong>contratiempos</strong> —un derrumbe, una veta de gas, una avería— que piden otra
          máquina en el sitio; si no está, cuesta trabajo de más. Son siempre los mismos en la
          misma celda, así que volver preparado funciona.
        </p>
        <p className="note">
          <strong>Levantar la obra no tira el trabajo.</strong> Lo que llevabas hecho se queda en
          la celda como defensa derribada, y desde ahí se rehace poco a poco: volver pronto es
          encontrarte media obra hecha, volver tarde es empezar de cero.
        </p>
      </Section>

      <Section title="Los bichos">
        <p className="note">
          Cada celda tiene <strong>siempre los mismos bichos</strong>, así que se aprenden.
        </p>
        <p className="note">
          <strong>Y a partir del anillo 10 salen tres que no se contestan con más
          nivel.</strong> Éstas no piden un taller más alto: piden <em>otra máquina</em>. El
          informe te dice cuál antes de entrar.
        </p>
        <ul className="list">
          <li>
            <strong>Acechador</strong> — desvaído, como el polvo. Donde hay acechadores{' '}
            <strong>no se puede prospectar sin ojos</strong>: hace falta un Zumbador en la obra
            o la fase no arranca.
          </li>
          <li>
            <strong>Acorazado</strong> — gris y con placas. Su quitina forra la boca del nido,
            así que <strong>hay que romper antes de entrar</strong>: sin una Oruga, la brecha no
            avanza.
          </li>
          <li>
            <strong>Nodriza</strong> — lleva {brood} crías a la vista en el abdomen. Donde crían,
            los túneles vuelven a llenarse: <strong>la consolidación pide un Rodillo</strong> que
            los selle, o la celda no queda tomada.
          </li>
        </ul>
      </Section>

      <Section title="El terreno">
        <p className="note">
          La defensa crece un {growth}% por cada anillo que te alejas del Núcleo, y dentro de un
          mismo anillo cada celda tiene la suya: hay puntos blandos que merece la pena buscar.
        </p>
        <p className="note">
          El propio paisaje te ayuda: las <strong>dunas claras</strong> son terreno blando, el{' '}
          <strong>basalto oscuro</strong> es duro, y las <strong>vetas de hielo</strong> son
          terreno blando de la mejor clase: se rompen antes que la roca.
        </p>
        <p className="note">
          Como el anillo 1 solo tiene ocho celdas, el terreno fácil se acaba. Expandirse tiene
          freno solo: cada frontera nueva es más dura que la anterior.
        </p>
      </Section>

      {/* `onNews` es `null` mientras no haya novedades que releer. */}
      {onNews && (
        <Section title="Historial de versiones">
          <p className="note">
            Todo lo que ha cambiado en el juego, lo último primero. Lo marcado «Por dentro» no se
            nota jugando.
          </p>
          <button type="button" className="btn btn-block" onClick={onNews}>
            Ver las novedades
          </button>
        </Section>
      )}

      {onReset && (
        <Section title="Empezar de nuevo">
          <p className="note">
            Borra la colonia y vuelve a aterrizar debajo del Núcleo, con un taller y un autómata.
            Se pierden las celdas, los edificios, el parque, el dinero y la experiencia. Tu cuenta
            {player?.username ? ` (${player.username})` : ''} no se toca: la contraseña sigue siendo
            la misma.
          </p>
          <ResetButton onReset={onReset} busy={busy} />
        </Section>
      )}
    </>
  )
}

/**
 * El botón de reiniciar, en dos pulsaciones.
 *
 * Es la única acción del juego que destruye lo que el jugador ha hecho, y no hay deshacer ni
 * copia: un clic accidental le cuesta la partida. Así que se arma primero y se dispara después, y
 * el botón **cambia de texto y de color** entre los dos estados — «Empezar de nuevo» es una
 * opción, «Sí: borrar la colonia» es una frase que nadie pulsa sin querer.
 *
 * Dos detalles que lo hacen seguro de verdad:
 *
 * 1. **Se desarma solo.** A los cinco segundos vuelve a su sitio. Un botón que se queda armado es
 *    una trampa esperando el siguiente clic distraído, y el temporizador se limpia al desmontar
 *    para no tocar un componente que ya no está.
 * 2. **Y se puede cancelar.** Armado sale un «déjalo» al lado: si el segundo paso es el único
 *    camino de salida, la confirmación deja de ser una pregunta.
 *
 * `window.confirm` habría sido una línea, pero es un diálogo del navegador encima de un juego de
 * chapa remachada: rompe la ilusión justo en el momento en que hay que leer con atención.
 */
const ARMED_MS = 5000

function ResetButton({ onReset, busy }) {
  const [armed, setArmed] = useState(false)
  const timer = useRef(null)

  useEffect(() => {
    if (!armed) return undefined
    timer.current = setTimeout(() => setArmed(false), ARMED_MS)
    return () => clearTimeout(timer.current)
  }, [armed])

  if (!armed) {
    return (
      <button
        type="button"
        className="btn btn-block"
        disabled={busy}
        onClick={() => setArmed(true)}
      >
        <Glyph name="build" size={13} />
        Empezar de nuevo
      </button>
    )
  }

  return (
    <div className="reset-confirm">
      <button
        type="button"
        className="btn btn-danger btn-block"
        disabled={busy}
        onClick={() => { setArmed(false); onReset() }}
      >
        Sí: borrar la colonia
      </button>
      <button type="button" className="btn btn-ghost" onClick={() => setArmed(false)}>
        Déjalo
      </button>
    </div>
  )
}
