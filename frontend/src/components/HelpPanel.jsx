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
  water: 'se saca del hielo con electricidad, y riega los huertos',
  food: 'la comen los bancos, y solo la dan los huertos',
  money: 'lo único que se guarda: paga edificios y niveles de taller',
}

export default function HelpPanel({ config }) {
  const origin = config?.origin
  const market = config?.market
  const growth = Math.round((Number(config?.defence?.growth ?? 1) - 1) * 100)
  const holdAt = Number(config?.siege?.hold_at ?? 50)

  return (
    <>
      <Section title="Controles">
        <p className="note">
          Arrastra el mapa para moverte y usa la <strong>rueda del ratón</strong> para acercar y
          alejar. El botón de diana te devuelve al Núcleo.
        </p>
        <p className="note">
          Al pulsar una parcela tuya con un edificio, se recolecta sola.
        </p>
        <p className="note">
          <strong>El mapa no tiene cuadrícula</strong> a propósito: es terreno. La rejilla
          aparece sola cuando abres <strong>Construir</strong>, y solo en las parcelas donde
          cabe algo.
        </p>
      </Section>

      <Section title="Recursos">
        <p className="note">
          <strong>Solo el dinero se guarda.</strong> Energía, agua y comida no se acumulan: se
          producen y se consumen a la vez, así que de ellas no hay una cantidad que mirar — hay un{' '}
          <strong>caudal</strong>. Arriba verás lo que produces y lo que consumes por hora.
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

      <Section title="La cadena">
        <p className="note">
          Cada eslabón necesita el anterior, y la placa solar no necesita nada, así que siempre
          se puede empezar por ahí:
        </p>
        <p className="chain">
          <Chip resource="energy" />
          <span className="chain-arrow">→</span>
          <Chip resource="water" />
          <span className="chain-arrow">→</span>
          <Chip resource="food" />
          <span className="chain-arrow">→</span>
          <Chip resource="money" />
        </p>
        <p className="note">
          Un productor da para dos o tres consumidores. Y el eslabón se paga solo: un pozo bebe
          luz y da agua, así que al levantarlo cuenta lo que trae además de lo que se lleva.
        </p>
        <p className="note">
          El módulo de aterrizaje trae su <strong>reactor</strong>, y esa energía es con la que
          empiezas: da para el taller con el que aterrizas y para las primeras placas.
        </p>
        <p className="note">
          Al final de la cadena está el <strong>banco</strong>, que es lo único que llena un
          depósito. Cada banco lleva su contador encima:{' '}
          <strong>púlsalo para cobrar</strong>. No hay un botón que los cobre todos, así que
          tenerlos juntos y cerca del Núcleo te ahorra viajes.
        </p>
        <p className="note">
          <strong>Los edificios de recursos no suben de nivel.</strong> Para producir más,
          conquista otra parcela y pon otro — eso es el juego. Las monedas se gastan en edificios y
          en <strong>subir tus talleres</strong>, que es lo que hace fuertes a tus autómatas y lo
          que te deja tomar celdas más duras.
        </p>
      </Section>

      <Section title="La terraformación">
        <p className="note">
          Dentro de tu muralla el suelo <strong>cambia</strong>. Tomar una celda la nivela,
          construir la humedece, subir de nivel le saca líquenes, y rodearla de ciudad la pone
          verde con agua superficial. Fuera de la muralla no crece nada.
        </p>
        <p className="note">
          Así que el mapa es el marcador de tu partida: una mancha verde creciendo en un
          desierto naranja. Y <strong>retrocede</strong> — una parcela sin suministro pierde una
          etapa, y se ve.
        </p>
      </Section>

      <Section title={origin?.name ?? 'El Núcleo'}>
        <p className="note">
          El módulo de aterrizaje del centro del mapa es terreno neutral que nadie puede
          conquistar, y queda <strong>dentro de tu muralla</strong>. Allí tienes dos cosas: una{' '}
          <strong>subvención</strong> que se acumula sola hasta {market?.stipend_cap ?? '...'}{' '}
          monedas y nunca te deja sin salida, y un <strong>mercado</strong> que compra comida a{' '}
          {market?.food_price ?? '...'} monedas la unidad.
        </p>
        <p className="note">
          Vender es un cambio malo a propósito: un banco bien alimentado renta más que vender la
          cosecha. Y ojo, la comida que vendes es la que comen tus bancos.
        </p>
      </Section>

      <Section title="La guerra">
        <p className="note">
          El suelo libre <strong>no está vacío: está infestado</strong>. Hay bichos en todas las
          celdas, y los de las celdas pegadas a tu muralla la <strong>asaltan</strong>: se te
          echan encima, chocan contra la piedra e intentan trepar. No la pasan — pero están ahí.
        </p>
        <p className="note">
          Lo que cuesta una celda <strong>se ve en ella</strong>: cuanto más grande es el nido y más
          devorado está el suelo, más defiende. Y para saberlo seguro,{' '}
          <strong>púlsala</strong> — el informe te dice si es{' '}
          <strong style={{ color: '#7FD07F' }}>fácil</strong>,{' '}
          <strong style={{ color: '#E8C15A' }}>media</strong> o{' '}
          <strong style={{ color: '#FF9F7F' }}>difícil</strong> para el parque que tienes ahora, te
          enseña el tablero donde se va a pelear y lo que paga.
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
          nadie dentro: se colocan, disparan y vuelven al taller. Lo único que se puede perder es
          el terreno que controlas, así que perder un asedio solo cuesta tiempo y puedes probar.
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
          <strong>El nivel del taller es la serie que fabrica</strong>: subirlo sube lo que pega su
          máquina y, en ciertos niveles, cuántas pone en el tablero. Es lo único que se sube de
          nivel en toda la colonia, y por eso es donde va el dinero.
        </p>
        <p className="note">
          <strong>Hay seis chasis y cada uno hace algo distinto.</strong> En el mapa, cada taller
          lleva su chapa encima: dice <em>qué hace</em> su máquina, que es lo que un número de
          daño no cuenta — una Nevera y un Zumbador pegan los dos cero y hacen cosas opuestas.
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
          Más allá de dos celdas de lo tuyo hay <strong>tormenta de polvo</strong>: no se ve el
          terreno, ni quién lo tiene, ni qué hay construido. Se despeja sola conforme avanza la
          muralla.
        </p>
      </Section>

      <Section title="Tu nivel">
        <p className="note">
          El galón de la barra de arriba es tu <strong>nivel</strong>, y la barrita de al lado lo
          que falta para el siguiente. Se gana <strong>tomando terreno</strong> —por punto de
          defensa, así que la frontera dura sube más rápido— y, bastante más despacio,
          construyendo y mejorando.
        </p>
        <p className="note">
          Sirve para una cosa concreta: <strong>con cuánto dinero empiezas cada asedio</strong>.
          Cada nivel da para algo menos de media unidad más sobre el tablero.
        </p>
      </Section>

      <Section title="El dinero del asedio">
        <p className="note">
          Cada asedio tiene <strong>su propio dinero</strong>, que empieza según tu nivel y{' '}
          <strong>muere con el asedio</strong>. No es el dinero de la colonia: perder no te cuesta
          monedas, te cuesta tiempo, igual que antes.
        </p>
        <p className="note">
          Plantar una unidad cuesta. <strong>No caben todas</strong>, y ahí está la decisión: ¿tres
          tiradores, o un mortero y una criogénica? Retirar a alguien{' '}
          <strong>antes</strong> de la oleada devuelve lo que costó, así que probar reparticiones
          es gratis.
        </p>
        <p className="note">
          Y se gana: <strong>cada bicho que cae paga</strong> —un tanque mucho más que un
          saltador— y cerrar una oleada paga una prima, mayor cuanto más avanzada. Así que se
          empieza con poco y las bajas financian el resto.
        </p>
        <p className="note">
          <strong>Puedes plantar con la oleada corriendo.</strong> Cuesta lo mismo, pero llega
          tarde: la unidad entra donde va la grabación y no hace nada de lo que ya ha pasado.
          Guardarse dinero para reforzar por donde se rompa la línea es una jugada de verdad.
        </p>
      </Section>

      <Section title="El asedio">
        <p className="note">
          Atacar abre un <strong>tablero de batalla</strong> que es el interior del nido.
          Plantas una cabeza de puente en el centro y la guarnición contraataca en 3 oleadas: si
          al final aguantas más del {holdAt}% del terreno, la celda es tuya.
        </p>
        <p className="note">
          <strong>No hay nada que destruir.</strong> Cada atacante que llega a tu cabeza de
          puente te va quitando terreno mientras siga ahí, así que las fugas se pagan pero nunca
          te echan de golpe. Todas las oleadas se juegan hasta el final.
        </p>
      </Section>

      <Section title="Dónde poner las máquinas">
        <p className="note">
          Elige una tropa en la bandeja y <strong>se te queda en el cursor</strong>. La casilla
          bajo el ratón se pone <strong style={{ color: '#7FC96B' }}>verde</strong> si vale y{' '}
          <strong style={{ color: '#FF9F7F' }}>roja</strong> si no, y la mancha grande es{' '}
          <strong>hasta dónde llegaría desde ahí</strong>: es la respuesta a «¿desde aquí cubro el
          camino?» antes de gastar. Un clic la deposita.
        </p>
        <p className="note">
          Aquí está todo el juego. Los atacantes solo golpean lo que tienen{' '}
          <strong>justo al lado</strong>, y un Trípode dispara a <strong>dos casillas</strong>.
          Así que puesto a distancia 2 del camino dispara todo el rato y{' '}
          <strong>no recibe ni un golpe</strong>. Uno pegado al camino se lleva la paliza.
        </p>
        <p className="note">
          En el tablero no hay que adivinarlo: la <strong>franja rojiza</strong> es hasta dónde
          llegan sus golpes. Coloca <strong>justo fuera</strong> de ella.
        </p>
        <p className="note">
          <strong>Repártelos a lo largo del recorrido</strong> en vez de amontonarlos: a un
          atacante bajo fuego durante todo el camino le da tiempo a morir mucho antes de llegar.
        </p>
        <p className="note">
          Los montículos y las torres del nido no frenan a nadie, <strong>desvían por dónde
          pasan</strong>. Y <strong>en el camino solo se planta el Rodillo</strong>: todo lo demás
          lo cubre desde fuera. Por eso su alcance es de una casilla — ahí fuera no llegaría a
          nada, y en medio del paso le pasan todos por el lado.
        </p>
        <p className="note">
          Hay <strong>tres arenas</strong>, y cada celda tiene siempre la misma, así que se
          aprenden. <strong>La Serpiente</strong> dobla el camino tres veces: los pasillos que
          quedan entre pliegues cubren dos tramos a la vez.{' '}
          <strong>Las Pinzas</strong> te ataca por dos lados que solo se juntan al final: no
          puedes cubrir los dos de lejos, elige. <strong>El Desfiladero</strong> es un pasillo
          corto con cuatro alcobas cerradas a los lados — desde ahí se dispara y no te alcanzan,
          porque <strong>un muro te protege pero no frena tu disparo</strong>.
        </p>
        <p className="note">
          Los dos primeros anillos son siempre La Serpiente: con una sola máquina no se pueden
          cubrir dos frentes.
        </p>
      </Section>

      <Section title="Los bichos">
        <p className="note">
          Los tres tableros son fijos. Lo que cambia de una celda a otra es{' '}
          <strong>la guarnición que sale de ellos</strong>, y una celda siempre trae la misma,
          así que también se aprende.
        </p>
        <p className="note">
          Cada casta se ve distinta a propósito, para que puedas leer la oleada sin abrir nada:
        </p>
        <ul className="list">
          <li><strong>Guerrero</strong> — el bicho de siempre, sin nada raro.</li>
          <li>
            <strong>Saltador</strong> — pequeño y alado: la mitad de vida y{' '}
            <strong>el doble de rápido</strong>. Pasa por delante de una torreta la mitad de
            veces, así que cobertura fina y repartida no lo frena.
          </li>
          <li><strong>Guerrero blindado</strong> — más duro, mismo paso. Pide daño sostenido.</li>
          <li>
            <strong>Tanque</strong> — enorme y lento: se lleva la vida de cuatro guerreros, así
            que cuando viene uno vienen menos cuerpos.
          </li>
          <li>
            <strong>Escupidor</strong> — frágil, pero si llega a tu cabeza de puente se lleva{' '}
            <strong>el triple de terreno</strong>. Contra estos, una fuga que aguantarías te
            cuesta el asedio.
          </li>
        </ul>
        <p className="note">
          La dificultad del informe <strong>no miente</strong> aunque el enemigo cambie: la misma
          defensa trae siempre la misma vida total que disparar. Lo que cambia es en cuántos
          cuerpos viene, a qué velocidad y lo que cuesta que se cuele uno.
        </p>
      </Section>

      <Section title="El terreno">
        <p className="note">
          La defensa crece un {growth}% por cada anillo que te alejas del Núcleo, y dentro de un
          mismo anillo cada celda tiene la suya: hay puntos blandos que merece la pena buscar.
        </p>
        <p className="note">
          El propio paisaje te ayuda: las <strong>dunas claras</strong> son terreno blando, el{' '}
          <strong>basalto oscuro</strong> es duro, y las <strong>vetas de hielo</strong> marcan
          dónde rinde bien un pozo.
        </p>
        <p className="note">
          Como el anillo 1 solo tiene ocho celdas, el terreno fácil se acaba. Expandirse tiene
          freno solo: cada frontera nueva es más dura que la anterior.
        </p>
      </Section>
    </>
  )
}
