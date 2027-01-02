/** Los sonidos de la partida, sintetizados al vuelo (`docs/diseno.md` §15). */
const VOLUMEN = 0.35
// El silencio se recuerda entre partidas.
const CLAVE_SILENCIO = 'marsform.muralla_silencio'
let ac
let salida
let ruido

export const silenciado = () => localStorage.getItem(CLAVE_SILENCIO) === '1'

export function silencia(si) {
  if (si) localStorage.setItem(CLAVE_SILENCIO, '1')
  else localStorage.removeItem(CLAVE_SILENCIO)
  if (salida) salida.gain.value = si ? 0 : VOLUMEN
}

/** Abre el audio. El navegador solo lo deja tras un gesto del jugador. */
export function enciendeSonido() {
  if (ac) {
    ac.resume()
    return
  }
  try {
    ac = new AudioContext()
    salida = ac.createGain()
    salida.gain.value = silenciado() ? 0 : VOLUMEN
    salida.connect(ac.createDynamicsCompressor()).connect(ac.destination)
    ruido = ac.createBuffer(1, ac.sampleRate, ac.sampleRate)
    const d = ruido.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  } catch {
    ac = undefined
  }
}

/** Ruido filtrado. */
function n(f, len, v, q = 1, f2 = f, tipo = 'bandpass') {
  if (!ac) return
  const t = ac.currentTime
  const s = ac.createBufferSource()
  const b = ac.createBiquadFilter()
  const g = ac.createGain()
  s.buffer = ruido
  b.type = tipo
  b.Q.value = q
  b.frequency.setValueAtTime(f, t)
  b.frequency.exponentialRampToValueAtTime(Math.max(30, f2), t + len)
  g.gain.setValueAtTime(v, t)
  g.gain.exponentialRampToValueAtTime(0.001, t + len)
  s.connect(b).connect(g).connect(salida)
  s.start(t, Math.random() * 0.4, len)
}

/** Un tono que resbala. */
function o(f, f2, len, v, tipo = 'sine', espera = 0) {
  if (!ac) return
  const t = ac.currentTime + espera
  const s = ac.createOscillator()
  const g = ac.createGain()
  s.type = tipo
  s.frequency.setValueAtTime(f, t)
  s.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + len)
  g.gain.setValueAtTime(v, t)
  g.gain.exponentialRampToValueAtTime(0.001, t + len)
  s.connect(g).connect(salida)
  s.start(t)
  s.stop(t + len)
}

/** `toca`, como mucho una vez cada `cada` segundos: con la horda, lo que sobra satura. */
function sinPisarse(cada, toca) {
  let siguiente = 0
  return () => {
    if (!ac || ac.currentTime < siguiente) return
    siguiente = ac.currentTime + cada
    toca()
  }
}

export const SONIDOS = {
  disparo: () => n(1900, 0.09, 0.35, 1, 500),
  // La ráfaga del Trípode: cada tiro, corto y bajo.
  rafaga: sinPisarse(0.09, () => n(1700 + Math.random() * 500, 0.055, 0.2, 1, 500)),
  // La ametralladora del tirador: más grave y más gorda que la del Trípode.
  ametralladora: sinPisarse(0.07, () => {
    n(1100 + Math.random() * 300, 0.09, 0.55, 0.7, 180, 'lowpass')
    o(150, 45, 0.09, 0.5, 'square')
  }),
  impacto: sinPisarse(0.08, () => n(2400, 0.05, 0.22, 4, 900)),
  // En el punto débil del gigante: un tintineo agudo sobre la ráfaga.
  debil: sinPisarse(0.08, () => { o(1760, 1320, 0.1, 0.35, 'triangle'); n(5200, 0.05, 0.4, 6, 2600) }),
  // Cortado el pisotón: cruje y se queja hacia abajo, sin el estallido del golpe.
  tambaleo: () => {
    n(3000, 0.3, 0.8, 2, 600)
    ;[0, 0.28, 0.56].forEach((t, i) => o(420 - i * 90, 170 - i * 40, 0.3, 0.4, 'square', t))
  },
  // Vapor al bloquearse y el cerrojo al volver.
  recalentada: () => { n(6000, 1, 0.5, 0.8, 1500, 'highpass'); o(520, 180, 0.3, 0.3, 'square') },
  armalista: () => { o(600, 600, 0.05, 0.25, 'square'); o(900, 900, 0.07, 0.25, 'square', 0.08) },
  // Los que caen uno tras otro.
  baja: sinPisarse(0.08, () => n(700, 0.12, 0.3, 2, 200)),
  // A pie: te muerden, cae un gigante, descarga un pilón y se recoge una moneda.
  herido: sinPisarse(0.18, () => { o(210, 85, 0.16, 0.5, 'square'); n(500, 0.1, 0.5, 1, 160, 'lowpass') }),
  caegigante: () => { o(130, 24, 1.5, 1, 'sawtooth'); n(320, 1.3, 1.1, 0.7, 50, 'lowpass'); n(1400, 0.4, 0.5, 2, 200) },
  descarga: sinPisarse(0.12, () => { o(1500, 190, 0.13, 0.22, 'sawtooth'); n(4200, 0.08, 0.25, 3, 1500) }),
  moneda: sinPisarse(0.06, () => { o(1180, 1180, 0.05, 0.16, 'triangle'); o(1760, 1760, 0.1, 0.16, 'triangle', 0.045) }),
  // El cargado que asoma: un campanilleo; abatido, las monedas en cascada.
  cargado: () => [0, 0.12, 0.24, 0.36].forEach((t, i) => o(i % 2 ? 2090 : 1570, i % 2 ? 2090 : 1570, 0.18, 0.2, 'triangle', t)),
  premio: () => { n(2600, 0.25, 0.7); [660, 880, 1320, 1760].forEach((f, i) => o(f, f, 0.35, 0.35, 'square', i * 0.07)) },
  oleada: () => { o(75, 48, 1, 0.55, 'sawtooth'); n(180, 0.9, 0.6, 1, 90) },
  // Una bombona: revienta la chapa y retumba más hondo que un cañonazo.
  bombona: () => {
    n(3200, 0.18, 1, 1, 700); o(340, 70, 0.25, 0.5, 'square')
    n(900, 1.1, 1.5, 0.5, 40, 'lowpass'); o(90, 22, 0.9, 1)
  },
  estallido: () => { n(500, 0.6, 1.3, 0.5, 60, 'lowpass'); o(120, 32, 0.5, 1) },
  hielo: () => { n(5200, 0.5, 0.6, 3, 1800); o(1500, 2600, 0.25, 0.12) },
  romper: () => { n(3800, 0.3, 0.8, 1.5, 900); o(240, 60, 0.2, 0.6) },
  embestida: () => n(300, 0.4, 0.9, 0.8, 1500),
  aplasta: () => n(700, 0.14, 0.4, 2, 200),
  metal: () => { o(520, 500, 0.3, 0.35, 'square'); o(790, 770, 0.45, 0.25, 'triangle'); n(2600, 0.12, 0.6) },
  mordisco: sinPisarse(0.12, () => n(900, 0.1, 0.35, 3, 300)),
  rugido: () => { o(110, 38, 1.3, 0.9, 'sawtooth'); n(240, 1.2, 0.9, 1, 80) },
  senuelo: () => [0, 0.16, 0.32].forEach((t) => o(700, 1300, 0.12, 0.3, 'triangle', t)),
  barrera: () => { n(900, 0.25, 0.8, 1, 200); o(180, 90, 0.2, 0.6, 'square'); o(620, 600, 0.2, 0.25, 'square', 0.08) },
  barreracae: () => { n(1400, 0.35, 0.5, 1, 150); o(300, 70, 0.3, 0.35, 'triangle') },
  despierta: () => {
    o(60, 420, 0.9, 0.5, 'sawtooth'); n(1200, 0.3, 0.4, 2, 400)
    ;[330, 494, 660].forEach((f, i) => o(f, f, 0.3, 0.35, 'square', 0.6 + i * 0.1))
  },
  caida: () => o(400, 60, 0.6, 0.5, 'square'),
  // La carga puesta: el cerrojo y tres notas que suben.
  puesta: () => { n(2600, 0.12, 0.7); [520, 780, 1040].forEach((f, i) => o(f, f, 0.35, 0.4, 'square', i * 0.09)) },
  victoria: () => [330, 415, 494, 660].forEach((f, i) => o(f, f, 0.9, 0.3, 'triangle', i * 0.13)),
}
