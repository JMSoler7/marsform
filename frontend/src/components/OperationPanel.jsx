import AutomatonArt from './AutomatonArt'
import Glyph from './Glyph'
import ResourceIcon from './ResourceIcon'
import RoleBadge from './RoleBadge'
import { formatLeft } from '../game/clock'
import {
  liveLeft, livePhase, liveProgress, onSite, phaseTimes, slotsFree, tradeChassis, tradeName,
} from '../game/operations'
import { formatAmount } from '../game/resources'
import { colonyPace, machinePace } from '../game/heat'

/**
 * La conquista sin tablero: **una obra en el sitio**.
 *
 * Este panel es el juego entero del modo `operations` (ver `operations.py`), y está montado sobre
 * una decisión: aquí no se coloca nada. Lo que se decide es **quién va y a qué frente**.
 *
 * ### Lo que se aprendió de la primera versión: las fases no se leen, se ven
 *
 * La primera versión contaba la obra en prosa. Tres tarjetas de texto: un párrafo explicando el
 * rendimiento, otro por cada requisito de la celda —«Prospección: sin ojos esta fase no avanza»— y
 * cuatro más para los contratiempos, con su frase entera cada uno. Era honesto y era **ilegible**:
 * catorce líneas de texto para decidir a qué celda mandas dos máquinas, y encima delante de un mapa
 * al que el jugador ya está mirando.
 *
 * Ahora todo eso es **una sola pieza**, `PhasePlan`, y la misma en los dos estados: antes de abrir
 * es el plan y después es el progreso. Cada fase es una fila con su oficio, su parte del trabajo, y
 * dos marcas cuando las hay — un candado si la celda pide una máquina concreta y un aviso donde cae
 * un contratiempo. El color de esas marcas dice lo único que hay que saber: si lo tienes, si está
 * en el sitio, o si te falta. Las frases siguen existiendo, en el `title` de cada marca, que es
 * donde se busca una explicación **cuando ya sabes qué mirar**.
 *
 * Y una cosa que no hace: prometer un resultado. Igual que el informe del asedio, lo que se puede
 * decir antes de empezar es el terreno y lo que cuesta, no cómo va a salir.
 */
export default function OperationPanel({
  selected, briefing, operation, player, config, busy,
  onOpen, onAssign, onCrew, onAbandon,
}) {
  const machines = player?.soldiers ?? []
  // Los oficios que la colonia sabe hacer, que es lo que decide si un candado es un recado o una
  // pared. Un requisito de un chasis que no has encontrado todavía no es lo mismo que uno que
  // tienes en casa sin mandar, y el panel tiene que distinguirlos.
  const owned = new Set(machines.map((soldier) => soldier.role))

  if (!operation) {
    return (
      <Report
        work={briefing?.work} briefing={briefing} busy={busy} onOpen={onOpen} owned={owned}
        fronts={(player?.operations ?? []).length}
        cap={Number(player?.fronts ?? config?.conquest?.fronts ?? 3)}
        short={crewShort(briefing?.work, machines)}
        floor={workFloor(briefing?.work, player, config)}
        single={workSingle(briefing?.work, player, config)}
      />
    )
  }

  const done = liveProgress(operation)
  const total = Number(operation.total ?? 0)
  const phase = livePhase(operation)
  const left = liveLeft(operation)
  const here = new Set((operation.machines ?? []).map((machine) => machine.role))
  // Los roles que le faltan a la fase de ahora, siempre como lista.
  const stuck = operation.blocked ?? []
  /*
    * Los oficios que esta celda **todavía** pide: es el filtro de la brigada.
    *
    * Las fases cumplidas no cuentan. Al acabar el enfriado, la Nevera vuelve a casa sola
    * (`Operation.release_done`) y su fila se quedaba en la lista con el `+` vivo — invitando a
    * mandarla otra vez a hacer algo que ya está hecho, donde rendiría cero. Una fase cumplida no
    * pide nada, así que su oficio desaparece de la brigada igual que su candado se apaga en el plan.
    */
  const asked = new Set((operation.phases ?? [])
    .filter((phase) => liveProgress(operation) < Number(phase.to ?? 0))
    .flatMap((phase) => phase.needs ?? []))
  /*
   * **Y en qué fase trabaja cada oficio**, con su número: es lo que deja casar la brigada con el
   * plan de arriba sin leer nada. Las dos listas en el mismo orden y con el mismo número delante —
   * la chapa del oficio ya era la misma— así que «¿este autómata para qué fase es?» se contesta
   * emparejando dos filas a la misma altura.
   *
   * El número es el de la fase en el plan (1..N), no la posición en la lista corta: si el enfriado
   * ya está hecho y su fila se ha ido, el Trípode sigue siendo el de la fase 3 y el plan sigue
   * enseñándola como la 3.
   */
  const trades = new Map()
  ;(operation.phases ?? []).forEach((phase, index) => {
    (phase.needs ?? []).forEach((role) => {
      if (!trades.has(role)) trades.set(role, { step: index + 1, name: phase.name })
    })
  })
  // Y si la obra **todavía no tiene brigada**, no está parada: está sin empezar. Ver el bloque de
  // los avisos.
  const empty = (operation.machines ?? []).length === 0

  return (
    <>
      <div className="card">
        <div className="card-head">
          <div className="card-frame" style={{ borderColor: '#D9A94A66' }}>
            <Glyph name="build" size={22} />
          </div>
          <div style={{ minWidth: 0 }}>
            <p className="card-title">
              {phase ? phase.name : 'Obra'}
              {/*
                Si la celda es de un barrido, se dice: lo que el jugador tiene delante no es una obra
                de una celda, es **una de las N** de un área que se está trabajando entera. Sin esto,
                la brigada de este panel parece toda la brigada del barrido.
              */}
              {operation.batch && (
                <span className="card-tag">
                  barrido · {sweepSize(player, operation.batch)} celdas
                </span>
              )}
            </p>
            <p className="card-sub" style={{ color: '#D9A94A' }}>
              {/* «Parada» es una obra que tenía brigada y no avanza. Una que todavía no la ha
                  tenido está **sin empezar**, que no es lo mismo ni para el jugador ni para lo que
                  hay que hacer a continuación. */}
              {operation.waiting
                ? 'hecha · esperando a que la ciudad llegue'
                : left == null
                  ? (empty ? 'sin empezar' : 'parada')
                  : `queda ${formatLeft(left)}`}
            </p>
          </div>
        </div>

        {/*
          El plan, **con un reloj por fase**. Ver `operations.phaseTimes`: el panel tenía un solo
          reloj —lo que queda de obra— y con eso la pregunta que se hace uno mirando una obra de
          veinte minutos no tiene respuesta, que es *¿de quién es la culpa?*. Con el tiempo por fase
          se ve que la limpieza son dos minutos y el desescombro diecisiete, y la espera pasa a ser
          una decisión: subir ese taller, o mandar otra máquina.
        */}
        <PhasePlan
          phases={operation.phases} setbacks={operation.setbacks} owned={owned} here={here}
          done={done} total={total} now={phase?.key}
          times={phaseTimes(operation, config)}
        />

        <div className="stat">
          <span className="stat-label">Trabajo</span>
          <span className="stat-value">
            {Math.floor(done)} / {Math.floor(total)}
            {Number(operation.lost) > 0 && (
              <span className="stat-next" title="Trabajo perdido en contratiempos">
                −{Math.floor(Number(operation.lost))}
              </span>
            )}
          </span>
        </div>
        <div className="stat">
          <span className="stat-label">Ritmo</span>
          <span className="stat-value">
            {Number(operation.rate) > 0
              ? `${Number(operation.rate).toFixed(1)} por segundo`
              : '—'}
          </span>
        </div>

        {/*
          Los avisos que piden algo **ahora**. Van en palabras porque son lo único de la pantalla
          que cambia lo que hay que hacer en este momento, y una marca de color no basta para decir
          «ve a por el Rodillo».

          Y son **uno como máximo**. Dos cosas se arreglaron aquí:

          - `blocked` es una **lista** de roles, y una lista vacía es `true` en JavaScript. Así que
            la línea roja salía en todas las obras, siempre, y como no había rol que nombrar decía
            «Limpieza no avanza. Manda un  a esta obra». Un aviso rojo que sale cuando no pasa nada
            es peor que no tener avisos: enseña a no leerlos.
          - Y el del contratiempo **calla mientras la obra está parada**. Los dos hablan de la misma
            máquina que falta —en una celda de una sola fase son literalmente el mismo Trípode— y
            dos líneas rojas para un solo problema se leen como dos problemas.

          **Y el rojo es para lo que va mal, no para lo que falta por hacer.** Una obra recién
          abierta no tiene brigada, y decirle en rojo «no avanza» a alguien que todavía no ha hecho
          ningún gesto es acusarle de un error que no ha cometido — el primer paso del juego,
          además. Así que sin máquinas dentro el aviso es **ámbar y es una invitación**: dice qué
          oficio pide la fase y que hay que mandarlo. El rojo se guarda para cuando la obra **sí**
          tiene brigada y aun así no avanza, que es lo único que de verdad es un fallo: trajiste la
          máquina equivocada, o te la llevaste a otro frente y aquí se está perdiendo el tiempo.
        */}
      </div>

      <Brigade
        operation={operation} busy={busy} phase={phase} onAssign={onAssign}
        trades={trades} onCrew={onCrew}
        // **Solo las que tienen fase donde pelear en esta celda.** Una máquina fuera de su fase
        // rinde cero (ver `operations.machine_yield`), así que listar las seis de la colonia en
        // cualquier obra era ofrecer cinco jugadas que no hacen nada. La lista corta **es** la
        // explicación: lo que sale aquí es lo que esta celda pide.
        machines={machines
          .filter((soldier) => asked.has(soldier.role))
          .sort((a, b) => (trades.get(a.role)?.step ?? 99) - (trades.get(b.role)?.step ?? 99))}
      />

      {/*
        **El aviso va debajo de la brigada, y es por el ratón.**

        Estaba arriba, dentro de la tarjeta de la obra, y ahí hacía algo que no se ve mirando una
        captura: al mandar la primera máquina el aviso desaparece —ya no falta nada— la brigada
        entera sube cuarenta píxeles, y el `+` de la segunda plaza se va de debajo del cursor. El
        jugador está pulsando dos veces seguidas en el mismo sitio y el sitio se mueve entre los dos
        clics, que es la clase de fallo que se nota en la mano antes que en la cabeza.

        Abajo no puede pasar: lo que cambia al asignar queda **después** de los botones, así que
        nada de lo que se está pulsando se mueve. Y no pierde nada por estar aquí — sigue siendo lo
        primero que se lee debajo de la brigada, justo encima de la única otra acción de la obra.
      */}
      {stuck.length > 0 ? (
        <p className={empty ? 'alarm is-soft' : 'alarm'} style={{ margin: '10px 0 0' }}>
          {empty ? (
            <>
              <strong>La obra está abierta.</strong> La{' '}
              {phase?.name?.toLowerCase() ?? 'obra'} la hace un{' '}
              <strong>{stuck.map(tradeChassis).join(' y un ')}</strong>: mándalo desde la brigada.
            </>
          ) : (
            <>
              <strong>{phase?.name} no avanza.</strong> Manda un{' '}
              <strong>{stuck.map(tradeChassis).join(' y un ')}</strong> a esta obra.
            </>
          )}
        </p>
      ) : operation.setback && !operation.setback.covered && (
        <p className="alarm" style={{ margin: '10px 0 0' }}>
          <strong>{operation.setback.name}.</strong> {operation.setback.note}
        </p>
      )}

      <button
        type="button"
        className="btn btn-block"
        disabled={busy}
        onClick={() => onAbandon?.(selected)}
        title="El trabajo hecho se queda en la celda, y desde ahí se cura poco a poco"
      >
        Levantar la obra
      </button>
    </>
  )
}

/**
 * Lo que cuesta la celda, antes de abrir nada.
 *
 * El botín, el plan y abrirla. Aquí no hay banda de dificultad —fácil, media, difícil— porque en una obra
 * la dificultad **es tiempo**, y el tiempo lo dice el trabajo total contra la brigada que vayas a
 * mandar. Dos escalas para la misma pregunta obligan a traducir entre ellas.
 */
function Report({
  work, briefing, busy, onOpen, owned, fronts, cap, short = [], floor = {}, single = {},
}) {
  if (!work) return <p className="note">Cargando el terreno…</p>
  const full = fronts >= cap
  const softened = Number(briefing?.softened ?? 0) > 0
  // Con botones, el tiempo va escrito en ellos y la fila «Tardarás» sobra.
  const openable = !full && briefing?.adjacent !== false && short.length === 0
  // Si quedan plazas libres útiles además de las que van al abrir, hay dos formas de abrir.
  const spare = floor.crew > single.crew

  return (
    <>
      <div className="card">
        {/*
          Sin botones que lo digan (brigada repartida, fuera de la muralla o falta un oficio), aquí
          va **lo que tardarás con lo que tienes**, o qué te falta. Ver `workFloor`. Con botones solo
          queda la marca de que una batería ha ablandado la celda, que es lo que acorta.
        */}
        {!openable && (
          <div className="stat">
            <span className="stat-label">Tardarás</span>
            <span
              className="stat-value"
              style={{ color: floor.seconds == null ? '#D9A94A' : '#6FBF7F' }}
              title="Lo que tardaría mandando todas las plazas libres que le sirven"
            >
              {floor.seconds == null
                ? `falta ${listOf(floor.missing.map((role) => tradeChassis(role)))}`
                : formatLeft(floor.seconds)}
              {floor.seconds != null && floor.crew > 1 && (
                <span className="stat-next">con {floor.crew} máquinas</span>
              )}
              {softened && <span className="stat-next">ablandada</span>}
            </span>
          </div>
        )}
        {openable && softened && (
          <div className="stat">
            <span className="stat-label">Defensa</span>
            <span className="stat-value" style={{ color: '#6FBF7F' }}>ablandada</span>
          </div>
        )}
        {briefing?.guarnicion && (
          <div className="stat">
            <span className="stat-label">Guarnición</span>
            <span className="stat-value">{briefing.guarnicion.name}</span>
          </div>
        )}
        <div className="stat">
          <span className="stat-label">Botín</span>
          <span className="stat-value" style={{ color: '#E0A33A' }}>
            <ResourceIcon resource="money" size={14} />
            {formatAmount(briefing?.loot ?? 0)}
          </span>
        </div>
        <PhasePlan
          phases={work.phases} setbacks={work.setbacks} owned={owned}
          here={new Set()} done={0} total={Number(work.total)} now={null} needs={work.needs}
          planning busy={new Set(short.filter((one) => one.owned).map((one) => one.role))}
        />
      </div>

      {Number(briefing?.chest ?? 0) > 0 && (
        <p className="note">
          <strong>Aquí hay un cofre.</strong> Se abre al terminar la obra y trae{' '}
          {formatAmount(briefing.chest)} monedas además del botín.
        </p>
      )}

      {briefing?.guarded && (
        <div className="alarm">
          <strong>Aquí hay algo enterrado, y lo guardan.</strong> El nido está crecido: esta celda
          es la obra más larga que vas a ver a esta distancia del Núcleo.
        </div>
      )}

      {full ? (
        <div className="alarm">
          <strong>La brigada está repartida.</strong> Ya tienes {fronts} obras abiertas, que son
          todas las que puede atender.
        </div>
      ) : briefing?.adjacent === false ? (
        <div className="alarm">
          <strong>Fuera de la muralla.</strong> Solo celdas pegadas a lo que ya tienes.
        </div>
      ) : short.length > 0 ? (
        /*
          **Abrir una obra es mandar la cuadrilla**, así que sin una máquina de cada oficio que la
          celda pide no hay obra que abrir — y el botón no se apaga a secas, dice por qué. El
          servidor rechaza lo mismo (ver `views.start_operation`); esto es para que el jugador no
          tenga que pulsar para enterarse.

          Y distingue los dos motivos, porque el remedio no es el mismo: si el chasis no lo tienes,
          está enterrado ahí fuera; si lo tienes y no hay plaza, está trabajando en otro frente.
        */
        <div className="alarm">
          <strong>Falta cuadrilla.</strong> Esta obra pide{' '}
          <strong>{listOf(short.map(({ role }) => tradeChassis(role)))}</strong>
          {short.every(({ owned: has }) => has)
            ? ' y todas tus plazas están ocupadas en otros frentes.'
            : ' y no lo tienes: está enterrado ahí fuera.'}
        </div>
      ) : (
        /*
          Cada botón dice lo que va a tardar **lo que hace**: el principal abre y manda todas las
          plazas libres que le sirven; el otro abre solo con la cuadrilla mínima, la que pone el
          servidor. Sin plazas de sobra las dos cosas son la misma, y hay un botón.

          `data-coach` es el asidero del tutorial: es lo que su máscara deja pulsable en este paso.
          Va en el marcado y no en una referencia porque el tutorial vive fuera de este componente
          y solo necesita saber *dónde está*, no quién es. Ver `Coach.jsx`.
        */
        <div className="open-actions pop-principal">
          <button
            type="button"
            className="btn btn-go btn-block"
            disabled={busy}
            onClick={() => onOpen?.({ all: spare })}
            data-coach="open"
          >
            <Glyph name="build" size={13} />
            {spare
              ? `Abrir con ${floor.crew} máquinas · ${formatLeft(floor.seconds)}`
              : `Abrir la obra · ${formatLeft(single.seconds)}`}
          </button>
          {spare && (
            <button
              type="button"
              className="btn btn-block"
              disabled={busy}
              onClick={() => onOpen?.({ all: false })}
            >
              Abrir con {single.crew} · {formatLeft(single.seconds)}
            </button>
          )}
        </div>
      )}
    </>
  )
}

/**
 * **El plan de la obra**, y la única pieza que hay que entender de este modo.
 *
 * Cuatro filas, una por fase, y cada fila dice cuatro cosas sin una frase:
 *
 * 1. **El oficio**, con la misma chapa que el mapa le pone a cada taller. Es la máquina que rinde
 *    el doble ahí, así que la columna de chapas *es* la composición que la celda quiere.
 * 2. **Cuánto pesa la fase**, en el ancho de su barra. La limpieza es casi la mitad de la obra y
 *    eso se ve antes de leer ningún número.
 * 3. **Lo que la celda exige**, con un candado. Rojo si no tienes ese chasis, ámbar si lo tienes y
 *    no está aquí, verde si está: los tres estados que hay, y cada uno lleva a algo distinto.
 * 4. **Dónde cae un contratiempo**, con un aviso en su fase. Antes de abrir dice su nombre («puede
 *    haber eclosión»), para no repetir la palabra del candado; en la obra, el oficio que lo cubre,
 *    salvo que el candado ya lo diga: entonces, su nombre. Apagado cuando ya ha pasado.
 *
 * Y es **la misma pieza antes y durante**: antes las barras están vacías y después se llenan. Eso
 * es lo que enseña las fases sin explicarlas — la primera obra las explica sola.
 */
function PhasePlan({
  phases, setbacks, owned, here, done, total, now, needs, times,
  // `planning` es la ficha de antes de abrir, y `busy` los oficios que tienes sin plaza libre.
  planning = false, busy = new Set(),
}) {
  const rows = phases ?? []
  if (rows.length === 0) return null
  const clocks = new Map((times ?? []).map((entry) => [entry.key, entry]))
  // La fase más gorda manda el ancho: es la referencia contra la que se leen las otras tres.
  const widest = Math.max(...rows.map((phase) => (
    Number(phase.to ?? 0) - Number(phase.from ?? 0) || Number(phase.share ?? 0) * total
  )), 1)
  return (
    <div className="phase-plan" data-coach="plan">
      {rows.map((phase, index) => {
        // Los requisitos vienen dentro de la fase cuando es una obra abierta, y en un diccionario
        // aparte cuando es el informe. Se aceptan las dos formas para que la pieza sea la misma —
        // y **son una lista**: una fase forzada por un rasgo podría pedir dos cosas.
        const asked = phase.needs ?? needs?.[phase.key] ?? []
        const locks = Array.isArray(asked) ? asked : [asked]
        const from = Number(phase.from ?? 0)
        const to = Number(phase.to ?? 0)
        const span = Math.max(0, to - from) || Number(phase.share ?? 0) * total
        const filled = span > 0 ? Math.max(0, Math.min(span, done - from)) : 0
        const mine = (setbacks ?? []).filter((setback) => setback.phase === phase.key)
        const weight = widest > 0 ? span / widest : 1
        return (
          <div className={`phase-line${phase.key === now ? ' is-now' : ''}`} key={phase.key}>
            <span className="phase-step">{index + 1}</span>
            <RoleBadge role={phase.role} size={20} />
            <span className="phase-body">
              <span className="phase-head">
                <span className="phase-name" title={phase.note || undefined}>{phase.name}</span>
                {locks.map((role) => (
                  <Lock
                    key={role}
                    role={role}
                    owned={owned}
                    here={here}
                    // Con un `to` de verdad: las fases del informe no lo traen, y `0 >= 0` las
                    // daba por cumplidas antes de abrir la obra.
                    settled={to > 0 && done >= to}
                    planning={planning}
                    busy={busy.has(role)}
                  />
                ))}
                {mine.map((setback) => (
                  <span
                    key={setback.key}
                    className={`phase-pip${setback.done ? ' is-done' : ''}`}
                    title={planning
                      ? `${setback.name}: ${setback.note}`
                      : `${setback.name}: ${setback.note} Lo cubre: ${tradeName(setback.needs)}.`}
                  >
                    <Glyph name="warn" size={9} />
                    {planning
                      ? `puede haber ${setback.name.toLowerCase()}`
                      // Si el candado ya dice ese oficio, repetirlo parece un error.
                      : locks.includes(setback.needs)
                        ? setback.name
                        : tradeName(setback.needs)}
                  </span>
                ))}
                <PhaseClock entry={clocks.get(phase.key)} role={phase.role} />
              </span>
              {/*
                **El ancho de la barra es el peso de la fase**, escalado a la mayor. Con las cuatro
                del mismo ancho, el plan de una obra sin empezar no decía nada: cuatro barras vacías
                iguales. Así, antes de abrir ya se ve que la limpieza es casi la mitad del trabajo
                y que la prospección se pasa en un rato.
              */}
              <span className="phase-bar" style={{ width: `${Math.round(weight * 100)}%` }}>
                <span
                  className="phase-bar-fill"
                  style={{ width: `${span > 0 ? (filled / span) * 100 : 0}%` }}
                />
              </span>
            </span>
          </div>
        )
      })}
    </div>
  )
}

/**
 * **El reloj de una fase**: lo que le queda con la brigada que hay puesta.
 *
 * Tres estados y tres respuestas distintas, que es lo que justifica que sea una chapa y no una
 * cifra: un tiempo (espera o manda más), un visto (esa fase ya no es asunto tuyo) y un guion ámbar
 * (**sin máquina de ese oficio**: esta fase no va a empezar nunca por sí sola). El tercero es el que
 * hacía falta y no existía — una obra puede estar avanzando la fase 1 y tener la 3 sin nadie, y el
 * único reloj que había decía «queda un rato» sin decir que ese rato es infinito.
 */
function PhaseClock({ entry, role }) {
  if (!entry) return null
  if (entry.done) {
    return (
      <span className="phase-clock is-done" title="Fase cumplida">
        <Glyph name="check" size={9} />
      </span>
    )
  }
  if (entry.seconds == null) {
    return (
      <span
        className="phase-clock is-stuck"
        title={`Sin ${tradeName(role)} en esta obra: esta fase no avanzará`}
      >
        —
      </span>
    )
  }
  return (
    <span className="phase-clock" title="Lo que le queda a esta fase con lo que hay puesto">
      {formatLeft(entry.seconds)}
    </span>
  )
}

/** Cuántas celdas tiene el barrido de esta obra. Ver `views.sweep_operations`. */
function sweepSize(player, batch) {
  return (player?.operations ?? []).filter((operation) => operation.batch === batch).length
}

/**
 * **El suelo del reloj de una celda**: lo que tardaría con todas las plazas libres que le sirven.
 *
 * El trabajo y las fases son los del informe del servidor (`briefing.work`), los mismos que se le
 * congelan a la obra al abrirla: ya llevan la prisa de la apertura y lo que acorte el planeta. No
 * sale de `cellHeat`, que ignora la prisa a propósito para pintar el mapa de calor y aquí daría
 * más tiempo del que va a tardar. El ritmo sí es el mismo, `colonyPace`.
 *
 * Devuelve además **cuántas máquinas** entran en ese suelo, porque «tardarás 12 min» sin saber si
 * son con dos máquinas o con nueve no dice nada. Con algún oficio sin plaza libre, `seconds` es `null` y
 * `missing` dice cuáles.
 */
function workFloor(work, player, config) {
  const phases = work?.phases ?? []
  if (phases.length === 0) return { seconds: null, missing: [], crew: 0 }
  const rates = colonyPace(player, config)
  const roles = new Set(phases.map((phase) => phase.role))
  const crew = (player?.soldiers ?? []).reduce((total, soldier) => (
    roles.has(soldier.role) ? total + slotsFree(soldier) : total
  ), 0)
  const missing = [...roles].filter((role) => !rates.get(role))
  if (missing.length > 0) return { seconds: null, missing, crew }
  return { seconds: phaseSum(work, rates), missing, crew }
}

/** Cada fase la hace su oficio y van una detrás de otra: se suman. `rates` es `{oficio: ritmo}`. */
function phaseSum(work, rates) {
  return Math.ceil(work.phases.reduce((sum, phase) => (
    sum + (Number(work.total) * Number(phase.share)) / rates.get(phase.role)
  ), 0))
}

/**
 * Lo que tardaría la **cuadrilla mínima**, la que manda el servidor al abrir: una máquina de cada
 * oficio, y de cada uno la primera de la lista con plaza libre (ver `motor.apertura.cuadrilla`).
 *
 * `seconds` es `null` si algún oficio no tiene plaza libre.
 */
function workSingle(work, player, config) {
  const phases = work?.phases ?? []
  const roles = [...new Set(phases.map((phase) => phase.role))]
  const rates = new Map()
  roles.forEach((role) => {
    const chosen = (player?.soldiers ?? [])
      .find((soldier) => soldier.role === role && slotsFree(soldier) > 0)
    if (chosen) rates.set(role, machinePace(chosen, config))
  })
  const complete = phases.length > 0 && rates.size === roles.length
  return { seconds: complete ? phaseSum(work, rates) : null, crew: rates.size }
}

/**
 * El candado de una fase: qué pide, y en qué estado estás respecto a eso.
 *
 * Tres colores y ninguna frase, porque las tres respuestas llevan a tres acciones distintas:
 * buscar el chasis por el mapa, mandarlo a esta obra, o nada.
 */
function Lock({ role, owned, here, settled = false, planning = false, busy = false }) {
  /*
   * **Una fase cumplida no pide nada.**
   *
   * Al acabar su fase, la máquina que la hizo **vuelve a casa sola** (`Operation.release_done`),
   * así que su candado pasaba de verde a ámbar — «la tienes, pero no está aquí» — y eso se lee como
   * un problema justo cuando lo que ha pasado es lo contrario: esa fase ya está hecha. Cumplida, el
   * candado se apaga y dice lo único que queda por decir de ella.
   */
  const state = settled ? 'settled'
    : here.has(role) ? 'ok' : owned.has(role) ? 'away' : 'missing'
  const label = {
    settled: `${tradeChassis(role)}: su fase ya está hecha, y volvió a casa`,
    ok: `${tradeChassis(role)}: está en la obra`,
    // Antes de abrir no hay nadie «aquí» y no es un problema: al abrir va sola una máquina.
    away: !planning ? `${tradeChassis(role)}: lo tienes, pero no está aquí. Sin él esta fase no avanza`
      : busy ? `${tradeChassis(role)}: ocupada, sin plazas libres`
        : `${tradeChassis(role)}: en casa y disponible`,
    missing: `Pide un ${tradeChassis(role)} y no lo tienes: está enterrado por el mapa`,
  }[state]
  return (
    <span className={`phase-lock is-${state}`} title={label}>
      {/* `stop` y no `warn`: un requisito **para** la fase, no avisa de nada. El aviso es el
          contratiempo, y con el mismo icono los dos se confundían — sobre todo cuando piden el
          mismo oficio, que pasa. */}
      <Glyph name={state === 'settled' ? 'chevron' : state === 'ok' ? 'target' : 'stop'} size={9} />
      {tradeName(role)}
    </span>
  )
}

/** «A», «A y B», «A, B y C». Una lista de tres con dos «y» se lee como un tartamudeo. */
function listOf(names) {
  if (names.length <= 1) return names.join('')
  return `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`
}

/**
 * Los oficios que esta celda pide y la colonia no puede poner **ahora mismo**.
 *
 * Abrir una obra manda una máquina de cada oficio que pide (ver `views.start_operation`), así que
 * esto es lo que decide si se puede abrir. Devuelve una entrada por oficio que falta, y dice si el
 * chasis existe en la colonia: sin él, la respuesta está enterrada en el mapa; con él y sin plaza,
 * está en otro frente. Son dos frases distintas porque son dos jugadas distintas.
 */
function crewShort(work, machines) {
  const wanted = [...new Set(Object.values(work?.needs ?? {}).flat())]
  return wanted
    .map((role) => {
      const mine = machines.filter((soldier) => soldier.role === role)
      const free = mine.reduce((sum, soldier) => sum + slotsFree(soldier), 0)
      return { role, owned: mine.length > 0, free }
    })
    .filter((one) => one.free < 1)
}

/**
 * La brigada: quién está en el sitio, con un botón por plaza.
 *
 * La cifra que manda en cada ficha es **cuánto rinde en la fase de ahora**, no su daño: en una obra
 * un Trípode de serie 3 no pega, cava. Y el aviso de plazas libres es el que hace visible el coste
 * de repartir — una máquina que está en otro frente no está aquí.
 */
function Brigade({ operation, machines, busy, phase, trades, onAssign, onCrew }) {
  if (machines.length === 0) {
    return (
      <p className="note">
        No tienes máquinas de las que esta celda pide. Los talleres están enterrados por el mapa:
        tomar su celda es lo que los levanta.
      </p>
    )
  }
  // La primera máquina con plaza libre: es la que el tutorial señala, porque es la que hay que
  // mandar. Si no queda ninguna libre, no señala nada y su paso ya habrá pasado.
  const first = machines.find((soldier) => slotsFree(soldier) > 0)
  // Lo que «todo» mandaría: la suma de plazas libres de los oficios que esta obra todavía pide.
  const free = machines.reduce((sum, soldier) => sum + slotsFree(soldier), 0)
  return (
    <div className="card">
      <div className="brigade-head">
        <p className="card-title" style={{ margin: 0 }}>La brigada</p>
        {/*
          **Ir con todo.** Abrir una obra manda una máquina de cada oficio —lo justo para que no
          nazca muerta— y ésta es la otra decisión, la de después: toda la brigada aquí. Una celda de
          tres fases con dos Trípodes, una Nevera y una Oruga libres se llena con esto en un clic en
          vez de en seis.

          El informe ofrece lo mismo al abrir («Abrir con N máquinas»); este es para después,
          cuando vuelve una máquina de otro frente.
        */}
        <button
          type="button"
          className={`btn btn-sm${free > 0 ? ' btn-go' : ''}`}
          disabled={busy || free < 1}
          onClick={onCrew}
          title="Mandar a esta obra todas las plazas libres que le sirvan"
        >
          <Glyph name="fast" size={11} />
          Todo
        </button>
      </div>
      {machines.map((soldier) => {
        const count = onSite(operation, soldier.id)
        const free = slotsFree(soldier)
        const isTrade = phase && phase.role === soldier.role
        return (
          <div className="brigade-row" key={soldier.id}>
            {/* El número de su fase, el mismo que lleva esa fila en el plan de arriba: las dos
                listas van en el mismo orden, así que casarlas es mirar dos números iguales. */}
            <span className="phase-step">{trades?.get(soldier.role)?.step ?? '·'}</span>
            <AutomatonArt size={34} level={soldier.level} role={soldier.role} />
            <span className="brigade-body">
              <span className="brigade-name">
                {/*
                  **La chapa del oficio, al lado del nombre.** Es la misma que encabeza su fase en el
                  plan de arriba, así que la pregunta «¿esta máquina para qué fase es?» se contesta
                  emparejando dos dibujos iguales en la misma pantalla — sin leer, y sin una leyenda.
                */}
                <RoleBadge role={soldier.role} size={17} />
                {soldier.type?.name ?? soldier.role}
                {/* «×2 aquí» decía esto cuando una máquina fuera de su fase rendía la mitad. Ya no
                    rinde nada, así que el doble no es una ventaja comparativa: es **la** que
                    trabaja. La chapa lo dice así. */}
                {isTrade && (
                  <span
                    className="brigade-trade"
                    title="Es su fase: ahora mismo es la única que trabaja aquí"
                  >
                    ahora
                  </span>
                )}
              </span>
              <span className="brigade-sub">
                {count} aquí · {free}/{soldier.slots} libres
              </span>
            </span>
            {/*
              El asidero del tutorial es **el grupo de botones** y no el `+`: con el foco puesto
              solo en el `+`, la máscara del tour dejaba «máx» apagado justo en el paso que enseña a
              mandar máquinas — enseñarle un botón nuevo al jugador y no dejarle usarlo. El paso se
              cierra igual cuando las dos plazas están dentro, se llegue con dos clics o con uno.
            */}
            <span
              className="brigade-controls"
              data-coach={soldier.id === first?.id ? 'assign' : undefined}
            >
              <button
                type="button"
                className="btn btn-sm"
                disabled={busy || count < 1}
                onClick={() => onAssign?.(soldier.id, { remove: true })}
                title="Traerla de vuelta"
              >
                −
              </button>
              <button
                type="button"
                className={`btn btn-sm${free > 0 ? ' btn-go' : ''}`}
                disabled={busy || free < 1}
                onClick={() => onAssign?.(soldier.id, {})}
                title="Mandarla a la obra"
              >
                +
              </button>
              {/*
                **Y dejar una sola.** Es la jugada de recoger sin parar la obra: con una máquina la
                fase sigue avanzando, así que la celda se completa igual —más despacio— y las plazas
                que vuelven abren otro frente. Con el `−` se llega contando de uno en uno y con el
                riesgo de pasarse: quitar la última para la obra en seco.
              */}
              <button
                type="button"
                className="btn btn-sm brigade-word"
                disabled={busy || count < 2}
                onClick={() => onAssign?.(soldier.id, { min: true })}
                title="Dejar una sola aquí y traer las demás de vuelta"
              >
                mín
              </button>
              {/*
                **Y el taller entero, de un golpe.** Es la jugada normal —«este chasis, todo, aquí»—
                y hacerla a base de pulsar el + una vez por plaza es tres clics para una decisión.

                Va **siempre puesto y apagado cuando no hace nada**, en vez de aparecer solo cuando
                sobra más de una plaza: un botón que aparece y desaparece mueve a sus vecinos justo
                cuando el jugador está pulsándolos, que es el mismo fallo que sacó el aviso ámbar de
                esta tarjeta.
              */}
              <button
                type="button"
                className={`btn btn-sm brigade-word${free > 1 ? ' btn-go' : ''}`}
                disabled={busy || free < 2}
                onClick={() => onAssign?.(soldier.id, { all: true })}
                title="Mandar todas las plazas libres de este taller"
              >
                máx
              </button>
            </span>
          </div>
        )
      })}
    </div>
  )
}
