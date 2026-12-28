import { repairLeft } from '../clock'

/** Los autómatas que pueden entrar ahora en una partida: ni trabajando, ni jugando, ni averiados. */
export function automatasLibres(player) {
  return (player?.soldiers ?? []).reduce(
    (total, one) => total + Math.max(0, Number(one.slots ?? 0) - Number(one.out ?? 0)), 0)
}

/** Segundos hasta que vuelve el primer autómata averiado, o `null` si no hay ninguno. */
export function primerRegreso(player) {
  const esperas = (player?.soldiers ?? [])
    .map((one) => repairLeft(one)).filter((left) => left != null)
  return esperas.length > 0 ? Math.min(...esperas) : null
}
