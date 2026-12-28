/**
 * PROPUESTAS, para elegir y tirar. Enseña una pieza con la luz del juego:
 * `/propuestas.html?tema=tirador&v=A&vista=frente`, o dentro de una partida con `vista=partida`.
 */
import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { M, malla, materiales } from '../game/muralla/modelos'
import { crearEscena } from '../game/muralla/escena'
import { crearPartida } from '../game/muralla/simulacion'
import { juegaPaso } from '../../scripts/muralla-ia.mjs'
import { cuerpoTirador } from './tirador'
import { MURALLAS, murallaEntera, pieza, tramo } from './muralla'
import { une } from './piezas'
import { cuerpoAutomata } from './automatas'
import { campo, colonia, efectos, gore, luz } from './mundo'
import { bichoNuevo, CASTAS, castaMalla, ceniza, conNuevos } from './bichos'
import { colono, salida } from './colonos'
import { MAPAS, pintaMapa } from './mapa'

const q = new URLSearchParams(location.search)
const v = q.get('v') ?? 'A'
const vista = q.get('vista') ?? 'frente'
const lienzo = document.querySelector('canvas')

/** Por tema: qué se monta, desde dónde se mira (posición y punto) y qué cambia en la partida. */
const TEMAS = {
  tirador: {
    monta(g, mat) {
      const t = cuerpoTirador(v)(2.1, mat)
      t.boca.visible = q.has('fuego')
      g.add(t.g)
    },
    vistas: { frente: [5.2, 4.5, 5.2, 0.3, 2.2, 0], espalda: [-5, 4.8, 4.2, 0, 2.2, 0], cara: [2.1, 3.7, 2.5, -0.6, 2.8, 0] },
    propuesta: () => ({ tirador: cuerpoTirador(v) }),
  },
  muralla: {
    monta(g, mat) {
      const a = (o, x, z = 0) => { o.position.set(x, 0, z); g.add(o) }
      a(murallaEntera(v, 7, mat), -4.2)
      a(murallaEntera(v, 7, mat), 4.8)
      a(pieza(v, 'torre', mat), 0.3)
      a(pieza(v, 'poste', mat), 8.6)
    },
    vistas: { frente: [6, 7, 19, 1, 2.7, 0], cerca: [6.4, 3.6, 5.6, 2.8, 1.7, 0] },
    propuesta: () => ({
      muro: (len) => une(MURALLAS[v].muro(len)), poste: () => une(MURALLAS[v].poste()),
      torre: (mat) => pieza(v, 'torre', mat), tirador: cuerpoTirador('B'),
    }),
  },
  tramos: {
    monta(g, mat) {
      ['medias', 'cerrado', 'roido', 'roto'].forEach((e, i) => {
        const o = tramo(v, e, 4.6, mat)
        o.position.set(i % 2 ? 3 : -3, 0, i < 2 ? -3.2 : 2.6)
        g.add(o)
      })
    },
    vistas: { frente: [0, 8, 12.6, 0, 0.9, -0.2] },
  },
}
const SEIS = ['raso', 'cryo', 'mortero', 'zumbador', 'rodillo', 'remachadora']
TEMAS.automatas = {
  monta(g, mat) {
    SEIS.forEach((c, i) => {
      const { b } = cuerpoAutomata(v)(c, mat)
      b.position.set(((i % 3) - 1) * 3.9, 0, i < 3 ? -2.2 : 2)
      b.rotation.y = -0.6
      g.add(b)
    })
  },
  vistas: { frente: [1, 9.4, 16.4, 0.3, 0.9, 0.1] },
  propuesta: () => ({ automata: cuerpoAutomata(v), tirador: cuerpoTirador('B') }),
}
// Por filas: Trípode, Nevera y Remachadora; por columnas, niveles 1, 2 y 3 y averiado.
TEMAS.niveles = {
  monta(g, mat) {
    ;['raso', 'cryo', 'remachadora'].forEach((c, j) => [1, 2, 3, 0].forEach((n, i) => {
      const { b } = cuerpoAutomata(v, n || 1, !n)(c, mat)
      b.position.set((i - 1.5) * 3.7, 0, (j - 1) * 3.9)
      b.rotation.y = -0.6
      g.add(b)
    }))
  },
  vistas: { frente: [0.5, 14.5, 19.5, 0.3, 0.6, 0.4] },
}
// Lo que solo se entiende dentro de una batalla: `partida`, y otra vista propia de cada tema.
const base = () => ({ automata: cuerpoAutomata('B'), tirador: cuerpoTirador('B') })
TEMAS.efectos = { recorte: [0.3, 0.12, 0.5, 0.68], propuesta: () => ({ ...base(), ...efectos(v) }) }
TEMAS.campo = { propuesta: () => ({ ...base(), ...campo(v, vista === 'lejos') }) }
TEMAS.colonia = { propuesta: () => ({ ...base(), ...colonia(v) }) }
TEMAS.luz = { propuesta: () => ({ ...base(), ...luz(v) }) }
TEMAS.nuevos = {
  monta(g, mat) {
    ;[['volador', -5, -0.5, 1], ['artillero', -1.6, 0.6, 1], ['excavador', 2.6, 2.4, 1], ['reina', 4.2, -4.4, 1]].forEach(([c, x, z, k]) => { const o = bichoNuevo(c, v, mat); o.position.set(x, 0, z); o.scale.setScalar(k); o.rotation.y = -0.75; g.add(o) })
  },
  vistas: { frente: [-0.5, 10, 23, -0.6, 1.7, -0.6] },
  propuesta: () => ({ ...base(), ...conNuevos(v) }),
}
TEMAS.ceniza = {
  monta(g, mat) { Object.keys(CASTAS).forEach((c, i) => { const o = castaMalla(c, v, mat); o.position.set(i < 4 ? -6 + i * 4 : -4.6 + (i - 4) * 4.4, 0, i < 4 ? 2.4 : -2.6); o.rotation.y = -0.75; g.add(o) }) },
  vistas: { frente: [0.6, 12, 25, 0.6, 1.4, -0.4] },
  propuesta: () => ({ ...base(), ...ceniza(v) }),
}
TEMAS.colonos = {
  monta(g, mat) { for (let i = 0; i < 6; i++) { const o = colono(v, i, mat, i === 1 || i === 4); o.position.set(-3.2 + i * 1.28, 0, i % 2 ? -0.5 : 0.35); o.rotation.y = -1.25; g.add(o) } },
  vistas: { frente: [0, 3, 10.6, 0, 1.2, 0] },
  propuesta: () => ({ ...base(), ...colonia('A'), ...salida(v), recorte: [0.02, 0.2, 0.66, 0.66] }),
}
// Lo elegido el 28/12/2026, todo junto; `v` es la luz.
TEMAS.elegido = {
  recorte: [0.36, 0.1, 0.5, 0.68],
  propuesta() {
    const f = efectos('A'); const c = campo('A', vista === 'lejos')
    return {
      ...colonia('A'), ...luz(v), suelo: c.suelo, roca: c.roca, automata: cuerpoAutomata('B'), tirador: cuerpoTirador('A'),
      muro: (len) => une(MURALLAS.C.muro(len)), poste: () => une(MURALLAS.C.poste()), torre: (mat) => pieza('C', 'torre', mat),
      campo(scene, mat) { c.campo(scene, mat); f.campo(scene, mat); gore(scene, mat) },
    }
  },
}
// Tema 16: los fondos de la entrada, con cámara de cine.
const CINE = {
  A: { desde: [-17.5, 8.2, 6.5], a: [2, 1.6, -4], fov: 44, l: 'B1' },
  B: { desde: [15.5, 2.6, -9.5], a: [-8, 2.6, 0.5], fov: 40, l: 'A2' },
  C: { desde: [-6.4, 4, 4], a: [-10.4, 5.3, -0.8], fov: 46, l: 'B3' },
}
TEMAS.portada = { propuesta: () => ({ ...base(), ...luz(CINE[v].l, true), camara: CINE[v] }) }
const deMapa = MAPAS[q.get('tema')]
const tema = TEMAS[q.get('tema') ?? 'tirador']

function estudio() {
  const ren = new THREE.WebGLRenderer({ canvas: lienzo, antialias: true })
  ren.setPixelRatio(1)
  ren.setSize(innerWidth, innerHeight, false)
  ren.shadowMap.enabled = true
  ren.toneMapping = THREE.ACESFilmicToneMapping
  ren.toneMappingExposure = 1.12
  const scene = new THREE.Scene()
  const frio = q.get('tema') === 'ceniza'
  const fondo = frio ? '#7f93aa' : '#c9724c'
  scene.background = new THREE.Color(fondo)
  scene.fog = new THREE.Fog(fondo, frio || q.get('tema') === 'nuevos' ? 26 : 14, frio || q.get('tema') === 'nuevos' ? 60 : 40)
  scene.add(frio ? new THREE.HemisphereLight('#dceaff', '#3a3450', 1.4) : new THREE.HemisphereLight('#ffd2b8', '#7a4a78', 1.9))
  const sol = new THREE.DirectionalLight(frio ? '#eef4ff' : '#ffd0a0', frio ? 2.4 : 3.6)
  sol.position.set(-6, 12, 9)
  sol.castShadow = true
  sol.shadow.mapSize.set(2048, 2048)
  Object.assign(sol.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 1, far: 40 })
  sol.shadow.normalBias = 0.02
  scene.add(sol)
  malla(scene, new THREE.CircleGeometry(40, 40).rotateX(-Math.PI / 2), M(frio ? '#5a6c82' : '#a85a3a', { roughness: 0.95 })).castShadow = false
  const g = new THREE.Group()
  scene.add(g)
  tema.monta(g, materiales())
  const c = tema.vistas[vista]
  const cam = new THREE.PerspectiveCamera(32, innerWidth / innerHeight, 0.1, 100)
  cam.position.set(...c.slice(0, 3))
  cam.lookAt(...c.slice(3))
  const comp = new EffectComposer(ren)
  comp.addPass(new RenderPass(scene, cam))
  comp.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.34, 0.5, 0.92))
  comp.addPass(new OutputPass())
  comp.render()
}

async function partida() {
  const caso = await (await fetch('/_caso.json')).json()
  const J = crearPartida(caso)
  const E = crearEscena(lienzo, J, { semilla: caso.semilla, propuesta: { ...tema.propuesta(), ...(vista === 'cerca' ? { recorte: tema.recorte } : {}) } })
  if (q.has('mide')) console.log(J.S.t)
  const t = vista === 'cierre' ? 400 : Number(q.get('t') ?? 12)
  while (J.S.t < t && !J.S.end) {
    juegaPaso(J)
    J.paso(1 / 30)
    J.sucesos.length = 0
  }
  // El cierre se mira a los dos segundos y pico de ganar.
  if (vista === 'cierre') for (let i = 0; i < 70; i++) { J.paso(1 / 30); J.sucesos.length = 0 }
  for (let i = 0; i < 6; i++) {
    juegaPaso(J)
    J.paso(1 / 30)
    E.pinta(1 / 30, 0.01)
    J.sucesos.length = 0
  }
}

if (deMapa) pintaMapa(lienzo, deMapa(v))
else await (tema.vistas?.[vista] ? estudio() : partida())
document.documentElement.dataset.listo = '1'
