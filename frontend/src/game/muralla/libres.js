/** Los autómatas que pueden entrar ahora en una partida: ni trabajando, ni jugando, ni averiados. */
export function automatasLibres(player) {
  return (player?.soldiers ?? []).reduce(
    (total, one) => total + Math.max(0, Number(one.slots ?? 0) - Number(one.out ?? 0)), 0)
}
