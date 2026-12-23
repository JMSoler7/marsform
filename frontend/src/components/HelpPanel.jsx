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
  money: 'lo único que se guarda: paga edificios y niveles de taller',
}

export default function HelpPanel({ config, onReset, onGames, onNews, busy }) {
  const origin = config?.origin
  const market = config?.market
  const growth = Math.round((Number(config?.defence?.growth ?? 1) - 1) * 100)
  const holdAt = Number(config?.siege?.hold_at ?? 50)
  // Lo que cuesta cada rasgo, del servidor: es quien lo aplica. Copiar los porcentajes aquí sería
  // dejar la ayuda mintiendo el día que se toque el balance. Ver `bichos.VEIL_SHARE`.
  /*
   * **Cómo se conquista en este servidor**, que decide media ayuda.
   *
   * El juego tiene dos modelos de conquista y solo uno encendido (ver `GAME_CONQUEST_MODE`), así que
   * una ayuda que explique el que no se juega es peor que no tener ayuda: manda al jugador a buscar
   * un botón que no existe. Las secciones del asedio —el dinero del asedio, el tablero, dónde
   * plantar— solo salen en modo asedio, y la obra solo sale en modo obra.
   */
  const works = (config?.conquest?.mode ?? 'operations') === 'operations'
  const fronts = Number(config?.conquest?.fronts ?? 3)
  const traits = config?.siege?.traits
  const veil = Math.round(Number(traits?.veil_share ?? 0.35) * 100)
  const plate = Math.round(Number(traits?.plate_resist ?? 0.4) * 100)
  const brood = Number(traits?.brood_count ?? 2)

  return (
    <>
      {/* Arriba del todo: es lo único de la ayuda que cambia de un día para otro. */}
      {onNews && (
        <Section title="Novedades">
          <button type="button" className="btn btn-block" onClick={onNews}>
            Releer las novedades
          </button>
        </Section>
      )}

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
          <strong>Solo el dinero se guarda.</strong> La electricidad y los componentes no se
          acumulan: se producen y se consumen a la vez, así que de ellos no hay una cantidad que
          mirar — hay un <strong>caudal</strong>. Arriba verás lo que produces y lo que consumes por
          hora, y solo de lo que tu colonia ya toca.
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
          <strong>púlsalo para cobrar</strong>. No hay un botón que los cobre todos, así que
          tenerlos juntos y cerca del Núcleo te ahorra viajes.
        </p>
        <p className="note">
          Para producir más tienes <strong>dos caminos</strong>, y cuestan cosas distintas: pon otro
          edificio —eso cuesta una celda, o sea un asedio— o <strong>sube el que ya tienes</strong>,
          que cuesta monedas y tiempo de cuadrilla. Los cuatro productores llegan al nivel 10, y
          cada nivel da menos por moneda que el anterior: la escalera es un pozo sin fondo a
          propósito, para que el dinero del saqueo siempre tenga dónde ir.
        </p>
        <p className="note">
          Los <strong>edificios de apoyo no suben de nivel</strong>: lo que deciden es cuántos pones
          y dónde. Y las monedas se gastan además en <strong>subir tus talleres</strong>, que es lo
          que hace fuertes a tus autómatas y lo que te deja tomar celdas más duras.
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

      <Section title="La guerra">
        <p className="note">
          El suelo libre <strong>no está vacío: está infestado</strong>. Hay bichos en todas las
          celdas, y los de las celdas pegadas a tu muralla la <strong>asaltan</strong>: se te
          echan encima, chocan contra la piedra e intentan trepar. No la pasan — pero están ahí.
        </p>
        <p className="note">
          Lo que cuesta una celda <strong>se ve en ella</strong>: cuanto más grande es el nido y más
          devorado está el suelo, más defiende. Y para saberlo seguro, <strong>púlsala</strong>.
          {works ? (
            <> El informe te dice <strong>cuánto trabajo</strong> cuesta, qué máquinas te va a
              pedir, a qué contratiempos es propensa y lo que paga.</>
          ) : (
            <> El informe te dice si es <strong style={{ color: '#7FD07F' }}>fácil</strong>,{' '}
              <strong style={{ color: '#E8C15A' }}>media</strong> o{' '}
              <strong style={{ color: '#FF9F7F' }}>difícil</strong> para el parque que tienes ahora,
              te enseña el tablero donde se va a pelear y lo que paga.</>
          )}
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
          nadie dentro: {works
            ? <>trabajan fuera y vuelven al taller enteras. Lo único que se pierde ahí fuera
              es <strong>trabajo</strong>.</>
            : <>se colocan, disparan y vuelven al taller. Lo único que se puede perder es el
              terreno que controlas, así que perder un asedio solo cuesta tiempo.</>}
        </p>
        {works && (
          <p className="note">
            Y <strong>dentro del muro no pasa nada</strong>. La infestación no entra, no hay
            incursiones y no hay nada que defender en casa: la ciudad es el sitio tranquilo, y el
            riesgo está siempre en la obra.
          </p>
        )}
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
          máquina medio hundida, esa celda no se pelea como las demás: se juega en{' '}
          <strong>La Bóveda</strong> —tres brechas, y la roca forra los corredores, así que no hay
          dónde ponerse cerca del camino— y en la última oleada sale una <strong>reina</strong>.
        </p>
        <p className="note">
          Y la reina <strong>no trae más vida</strong>: trae la de su oleada metida en un cuerpo.
          Eso rompe la jugada que funciona en todo lo demás — repartir cobertura fina — porque
          veinte máquinas disparando cada una a un bicho distinto no la matan. Ahí hay que{' '}
          <strong>apilar fuego en un punto</strong> y aceptar que el resto pasa.
        </p>
        <p className="note">
          <strong>El nivel del taller es la serie que fabrica</strong>: subirlo sube lo que pega su
          máquina y, en ciertos niveles, cuántas pone en el tablero. Junto con los cuatro
          productores, es donde va el dinero de la colonia.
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

      {works && (
      <Section title="La obra de conquista">
        <p className="note">
          Conquistar una celda es <strong>una obra en el sitio</strong>: mandas máquinas, trabajan
          con el reloj corriendo, y cuando el trabajo llega al final la celda es tuya. No hay
          tablero aparte y no hay que estar delante: la obra avanza igual con la pestaña cerrada.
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
      )}

      {!works && (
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
      )}

      {!works && (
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
      )}

      {!works && (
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
      )}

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
        <p className="note">
          <strong>Y a partir del anillo 10 salen tres que no se contestan con más
          daño.</strong> Éstas no piden un taller más alto: piden <em>otra máquina</em>. El
          informe te dice cuál antes de entrar.
        </p>
        {works ? (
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
        ) : (
          <ul className="list">
            <li>
              <strong>Acechador</strong> — desvaído, como el polvo. Un disparo que no venga
              señalado le hace <strong>el {veil} %</strong>. Un <strong>Zumbador</strong> en el
              tablero —donde sea, no hace falta que cubra a nadie— destapa la oleada entera; y le
              da igual lo que <em>no apunta</em>: un <strong>Mortero</strong> o un{' '}
              <strong>Rodillo</strong> le pegan entero.
            </li>
            <li>
              <strong>Acorazado</strong> — gris y con placas. Se come{' '}
              <strong>el {plate} % de cada bala</strong>, y nada de un estallido: mortero, cargas
              de demolición y el peso del Rodillo pasan de largo.
            </li>
            <li>
              <strong>Nodriza</strong> — lleva {brood} crías a la vista en el abdomen y{' '}
              <strong>se abre en {brood} donde caiga</strong>. No trae vida de más — la mayor parte
              de la suya <em>es</em> la de ellas — así que lo que decide es{' '}
              <strong>dónde</strong> la mates: reventada en la entrada, las crías tienen todo el
              camino por delante.
            </li>
          </ul>
        )}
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

      {/*
        **Cambiar de partida**, encima de reiniciar y sin ninguna confirmación: no destruye nada, y
        es la salida que hace que reiniciar deje de ser la única forma de empezar otra colonia. Ver
        `pages/GamesPage`.
      */}
      {onGames && (
        <Section title="Tus partidas">
          <p className="note">
            Esta cuenta tiene <strong>tres ranuras</strong>, y cada una es una colonia en su propio
            planeta. Puedes dejar ésta como está y seguir en otra cuando quieras.
          </p>
          <button type="button" className="btn btn-block" disabled={busy} onClick={onGames}>
            Cambiar de partida
          </button>
        </Section>
      )}

      {onReset && (
        <Section title="Empezar de nuevo">
          <p className="note">
            Borra la colonia y vuelve a aterrizar debajo del Núcleo, con un taller y un autómata.
            Se pierden las celdas, los edificios, el parque, el dinero y la experiencia. Tu cuenta
            no se toca: la contraseña sigue siendo la misma.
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
