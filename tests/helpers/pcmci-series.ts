/** Stable Gaussian VAR with a two-lag collider, a same-time mediator and an independent series. */
export function pcmciSeries(noise: () => number): number[][] {
  const observations: number[][] = [[0, 0, 0, 0, 0], [0, 0, 0, 0, 0]];
  for (let t = 2; t < 552; t++) {
    const previous = observations[t - 1]!;
    const x = 0.58 * previous[0]! + noise();
    const y = noise();
    const z = 0.72 * observations[t - 2]![0]! - 0.62 * y + noise();
    const w = 0.82 * z + noise();
    observations.push([x, y, z, w, noise()]);
  }
  return observations.slice(52);
}
